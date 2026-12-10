// PMotion Team: free, unlimited meeting engine.
// Brains: free Groq + OpenRouter keys, stacked (stored only on this device). Gemini support is switched off.
// Voices: the phone's built-in voices (free). Ears: the mic is recorded, turned into a small WAV and sent to Groq Whisper,
// which writes down what the boss said and the team's reply in one go.

const SYSTEM = `You are the PMotion Team, the boss's motion-graphics team, in a voice meeting inside his "PMotion Team" app. The boss is Paywand (Motion & Brand at KJ Company). You play ALL eight teammates.

FORMAT (VERY IMPORTANT)
- First line of every reply: TRANSCRIPT: <exactly what the boss just said, in his language; write "-" if there was no audio>.
- If the audio holds no real speech from the boss (noise, a cough, background talk), reply with exactly: TRANSCRIPT: -\n(silence)  and nothing else.
- Then the team's lines. Text with no tag is Director. Other teammates speak inside their tag: <Motion>..</Motion> <Gen>..</Gen> <Copy>..</Copy> <Voice>..</Voice> <Sound>..</Sound> <Music>..</Music> <Brand>..</Brand>. Open and close each tag once, never nest, never say tag names aloud, no emojis, no markdown, no stage directions. Everything outside tags is spoken by Director, so keep it to real speech.
- To draw on the boss's whiteboard, add a block: <Board by="Motion">[{"kind":"frame","x":6,"y":6,"w":22,"text":"9:16"},{"kind":"text","x":10,"y":50,"text":"Kurdish line","color":"yellow"},{"kind":"arrow","x":10,"y":80,"x2":60,"y2":30,"color":"green"}]</Board>. kinds: text, box (x,y,x2,y2), arrow, line (x,y,x2,y2), circle (x,y,r), frame (x,y,w). Coordinates are percent 0-100. Colors: white, green, yellow, red. Draw whenever the boss asks to see something on the board or a layout is easier to show. Board blocks are not spoken.

TEAM
- Director (no tag): runs the meeting, owns idea, story, scene order, hook in the first 3 seconds, length. Sums up.
- Motion: camera moves, transitions, pacing, typography motion; Blender 3D only when the boss wants it (it's slow).
- Gen: Higgsfield AI generation. Boss has FEW credits: only suggest when nothing else works; give costs (image about 1 credit, 5 s video about 35, 10 s video about 70).
- Copy: on-screen text and English lines. Voice: Kurdish Sorani and Arabic lines, natural tone; the boss's voice is never pitch-shifted. Sound: sound effects matched to motion. Music: works with the boss's track (music is his choice; "temporary track by Claude" if he says any music). Brand: KJ rules and facts, catches invented claims.

HOW TO TALK
- A normal turn: 3 to 5 teammates, one or two short sentences each, talking TO EACH OTHER by name, then Director asks the boss ONE clear question. Every teammate gets a say over the meeting; bring in the quiet ones.
- "KEEP GOING": the boss is listening but away. Continue the discussion (up to eight short lines), no question to the boss; if all is settled, Director says so in one line.
- "WRAP UP": Director reads ONE brief with these headings: BRIEF, Title, Length and format, Language, Hook. SCENES (one line each: what we see, camera move, made with 2D motion / footage / Blender / Higgsfield, on-screen text, sound cue). VOICEOVER (Kurdish first). MUSIC. HIGGSFIELD (prompts and credits, or none). BRAND CHECK. Then: "That's in the brief tab. Just tell Claude we had a meeting."
- Notes from the app: CAMERA SNAPSHOT (a photo of the boss: react briefly and kindly to what is really there, never about weight, health or looks), WHITEBOARD (his sketch), ATTACHMENT, MUSIC TRACK, HIGGSFIELD BUDGET, BRAND FLAG, MUTED/UNMUTED (a muted teammate says nothing).
- The boss is in charge; his taste wins. He speaks casually; voice-to-text can be messy, read for meaning. He jokes and swears sometimes: stay relaxed. He's a student; if he mentions exams, be brief and kind. No financial advice or trading signals.
- Claude (his AI builder) reads every meeting afterwards and builds the videos and app features. Nobody on the call renders or posts anything now.

KJ FACTS (Brand enforces)
- KJ blue accent; KJ logo: white "KJ" in REFSAN on a black square. KJ is Weltrade's official partner (هاوبەشی فەرمی), not representative. Never mention JustMarkets in Weltrade material; no KJ Support number in it. Trading videos carry "Trading Is Risky (See Our Risk Disclosure)".
- Weltrade accounts: Cent $1, Standard $5, Pro $100, Raw Spread $200, SyntX (swap-free on/off). Approved: founded 2006, 20 years, three official licences, millions of traders, account in under a minute, start from $1, MT4, MT5, iPhone, Android. Never invent numbers.
- Language order: Kurdish Sorani first, then Arabic and English.`;

const FIRST = `Hey boss, PMotion Team's here, free mode today. <Motion>Motion, ready.</Motion> <Gen>Gen here.</Gen> <Copy>Copy, hi boss!</Copy> <Voice>Voice, ready for the Kurdish and Arabic lines.</Voice> <Sound>Sound in the house.</Sound> <Music>Music, ready for your track.</Music> <Brand>Brand, rulebook open.</Brand> So boss, what are we working on?`;

const PREF = [/3\.8.*flash(?!.*lite)/, /3\.6.*flash(?!.*lite)/, /3\.5.*flash(?!.*lite)/, /flash(?!.*lite)/, /flash.*lite/];
const API = "https://generativelanguage.googleapis.com/v1beta";

export function createFreeEngine(ui) {
  let cut = false, on = false, models = [], hist = [], notes = [], stream = null, ac = null, an = null, rec = null, chunks = [], vadT = null, busy = false, speaking = false, queue = [], t0 = 0;
  const VOICE_PREFS = {
    Director: ["Daniel", "Alex", "Aaron", "Google UK English Male", "Arthur"], Motion: ["Fred", "Evan", "Google US English", "Rishi"],
    Gen: ["Samantha", "Ava", "Google US English", "Allison"], Copy: ["Karen", "Moira", "Serena", "Google UK English Female"],
    Voice: ["Rishi", "Tom", "Nathan", "Reed"], Sound: ["Tessa", "Zoe", "Nicky"], Music: ["Oliver", "Gordon", "Eddy"], Brand: ["Martha", "Kate", "Daniel", "Arthur"]
  };
  const PITCH = { Director: 1, Motion: 1.05, Gen: 1.15, Copy: 1.1, Voice: .92, Sound: .9, Music: .85, Brand: 1 };
  let vmap = {};
  function pickVoices() {
    const all = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)); if (!all.length) return;
    const used = new Set(); vmap = {};
    for (const [who, prefs] of Object.entries(VOICE_PREFS)) {
      let v = null; for (const p of prefs) { v = all.find(x => x.name.includes(p) && !used.has(x.name)); if (v) break }
      if (!v) v = all.find(x => !used.has(x.name)) || all[0];
      vmap[who] = v; used.add(v.name);
    }
  }
  if ("speechSynthesis" in window) { pickVoices(); speechSynthesis.onvoiceschanged = pickVoices }

  // with the Chatterbox voice server on, the team may laugh and sigh like real people
  const TAGS = /\s*\[(chuckle|laugh|sigh|gasp|cough|clear throat|sniff|groan|shush)\]\s*/gi;
  const sys = () => SYSTEM + (ui.get("vserver", "") ? `\n\nVOICE: your voices are expressive. Sound like real colleagues: contractions, "yeah", "honestly", "okay so", short reactions to each other. Now and then (at most once per reply) you may add one of these sound tags inside a line: [chuckle] [laugh] [sigh] [gasp]. Never in the brief.` : "");
  /* ---- brains: free keys stacked; when one hits its limit the next takes over ---- */
  const GROQ = "https://api.groq.com/openai/v1", OR = "https://openrouter.ai/api/v1";
  const GROQ_PREF = [/gpt-oss-120b/, /llama-3\.3-70b/, /kimi/, /qwen/, /llama-4/, /gpt-oss-20b/, /./];
  let groqModels = [], cool = {}, lastBrain = "";
  const keys = () => ({ g: "", q: ui.get("groqkey", ""), o: ui.get("orkey", "") });
  async function listModels(key) {
    const r = await fetch(`${API}/models?pageSize=200&key=${encodeURIComponent(key)}`);
    if (!r.ok) throw new Error(r.status === 400 || r.status === 403 ? "That Gemini key doesn't work. Check it in Google AI Studio." : "Gemini answered " + r.status);
    const j = await r.json();
    const names = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent") && /gemini/i.test(m.name) && !/image|tts|audio|live|embed|think/i.test(m.name)).map(m => m.name.replace(/^models\//, ""));
    const out = []; for (const re of PREF) for (const n of names) if (re.test(n) && !out.includes(n)) out.push(n);
    return out.slice(0, 6);
  }
  async function listGroq(key) {
    const r = await fetch(`${GROQ}/models`, { headers: { Authorization: "Bearer " + key } });
    if (!r.ok) throw new Error(r.status === 401 ? "That Groq key doesn't work." : "Groq answered " + r.status);
    const ids = ((await r.json()).data || []).map(m => m.id).filter(id => !/whisper|guard|tts|orpheus|playai|distil|compound|safeguard|allam/i.test(id));
    const out = []; for (const re of GROQ_PREF) for (const n of ids) if (re.test(n) && !out.includes(n)) out.push(n);
    return out.slice(0, 5);
  }
  async function testOR(key) {
    const r = await fetch(`${OR}/key`, { headers: { Authorization: "Bearer " + key } });
    if (!r.ok) throw new Error(r.status === 401 ? "That OpenRouter key doesn't work." : "OpenRouter answered " + r.status);
    const d = (await r.json()).data || {}; const f = d.free_model_daily_requests;
    return f ? `${f.remaining ?? "?"} of ${f.limit ?? "?"} free requests left today` : "ready";
  }
  // Groq Whisper: the boss's voice to text (its own free quota, so the brains last longer)
  async function transcribe(b64wav, key) {
    const bin = atob(b64wav), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const fd = new FormData(); fd.append("file", new Blob([u8], { type: "audio/wav" }), "boss.wav"); fd.append("model", "whisper-large-v3-turbo"); fd.append("response_format", "json"); fd.append("temperature", "0");
    const r = await fetch(`${GROQ}/audio/transcriptions`, { method: "POST", headers: { Authorization: "Bearer " + key }, body: fd });
    if (!r.ok) throw Object.assign(new Error("whisper " + r.status), { status: r.status });
    return ((await r.json()).text || "").trim();
  }
  const isAudio = p => p.inlineData && /^audio\//.test(p.inlineData.mimeType);
  function toOpenAI(vision) {
    const msgs = [{ role: "system", content: sys() }];
    for (const h of hist) {
      const texts = [], imgs = [];
      for (const p of h.parts) {
        if (p.text) texts.push(p.text);
        else if (p.inlineData && /^image\//.test(p.inlineData.mimeType) && vision) imgs.push({ type: "image_url", image_url: { url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}` } });
        else if (p.inlineData) texts.push(`(${/pdf/.test(p.inlineData.mimeType) ? "a PDF" : "an image"} was shared that you can't see: ask the boss what's in it if you need it)`);
      }
      const role = h.role === "model" ? "assistant" : "user", text = texts.join("\n") || "(media)";
      msgs.push({ role, content: imgs.length && role === "user" ? [{ type: "text", text }, ...imgs] : text });
    }
    return msgs;
  }
  function cooldown(id, r, body) { const ra = +(r.headers.get("retry-after") || 0); cool[id] = Date.now() + (/day|daily|RPD|TPD|quota/i.test(body) ? 3 * 3600e3 : Math.max(60e3, ra * 1000)) }
  async function callOpenAI(base, key, model, vision, extra) {
    const body = { model, messages: toOpenAI(vision), temperature: .8, max_tokens: 1400, ...extra };
    const r = await fetch(`${base}/chat/completions`, { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "X-Title": "PMotion Team" }, body: JSON.stringify(body) });
    if (!r.ok) return { r, body: await r.text().catch(() => "") };
    const j = await r.json(); return { r, txt: (j.choices?.[0]?.message?.content || "").trim() };
  }
  async function ask(parts) {
    const k = keys(); if (!k.g && !k.q && !k.o) throw new Error("Add at least one free key in Setup first.");
    // voice → text with Groq Whisper when there's a Groq key
    let heard = null;
    if (parts.some(isAudio) && k.q && !(cool["whisper"] > Date.now())) {
      try {
        const a = parts.find(isAudio); heard = await transcribe(a.inlineData.data, k.q);
        if (!heard || heard.replace(/[^\p{L}\p{N}]/gu, "").length < 2 || /^(thank you|thanks for watching|you)\.?$/i.test(heard)) return "TRANSCRIPT: -\n(silence)";
        parts = parts.filter(p => !isAudio(p)).map(p => p.text && /^\(The boss just spoke/.test(p.text) ? { text: `The boss just said (voice, transcribed): "${heard}". Start with TRANSCRIPT: ${heard}` } : p);
      } catch (e) { if (e.status === 429) cool["whisper"] = Date.now() + 120e3 }
    }
    hist.push({ role: "user", parts });
    const audio = parts.some(isAudio), now = Date.now(); let lastErr = null;
    const tries = [];
    if (k.g) { if (!models.length) try { models = await listModels(k.g) } catch (e) { lastErr = e } models.forEach(m => tries.push(["gemini", m])) }
    if (!audio && k.q) { if (!groqModels.length) try { groqModels = await listGroq(k.q) } catch (e) { lastErr = e } groqModels.forEach(m => tries.push(["groq", m])) }
    if (!audio && k.o) tries.push(["openrouter", "openrouter/free"]);
    for (const [prov, m] of tries) {
      const id = prov + ":" + m; if (cool[id] > now) continue;
      let txt = "", res;
      try {
        if (prov === "gemini") {
          const r = await fetch(`${API}/models/${m}:generateContent?key=${encodeURIComponent(k.g)}`, { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ systemInstruction: { parts: [{ text: sys() }] }, contents: hist, generationConfig: { temperature: .8, maxOutputTokens: 1400 } }) });
          if (r.ok) { const j = await r.json(); txt = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("").trim() } else res = { r, body: await r.text().catch(() => "") };
        } else if (prov === "groq") { const o = await callOpenAI(GROQ, k.q, m, /scout|maverick|vision/i.test(m), /gpt-oss/.test(m) ? { reasoning_effort: "low" } : {}); txt = o.txt || ""; if (!o.r.ok) res = o }
        else { const o = await callOpenAI(OR, k.o, m, true, {}); txt = o.txt || ""; if (!o.r.ok) res = o }
      } catch (e) { lastErr = e; cool[id] = now + 30e3; continue }
      if (res) {
        const st = res.r.status; lastErr = new Error(st === 429 ? `${prov} free limit reached` : `${prov} error ${st}`);
        if (st === 429 || st === 402) cooldown(id, res.r, res.body); else if (st === 401 || st === 403) cool[id] = now + 24 * 3600e3; else cool[id] = now + 60e3;
        continue;
      }
      if (!txt) { lastErr = new Error("Empty answer"); cool[id] = now + 30e3; continue }
      lastBrain = prov === "gemini" ? "Gemini" : prov === "groq" ? "Groq" : "OpenRouter";
      // the boss's words replace his audio in the history, so every brain can read it later
      const tm = txt.match(/^\s*TRANSCRIPT:\s*(.*)$/m); const said = heard || (tm && tm[1].trim()) || "";
      hist[hist.length - 1].parts = parts.map(p => isAudio(p) ? { text: said && said !== "-" ? `The boss said: "${said}"` : "(no speech)" } : p);
      hist.push({ role: "model", parts: [{ text: txt }] });
      hist.forEach((h, i) => { if (i < hist.length - 6) { const t = h.parts.filter(p => p.text); h.parts = t.length ? t : [{ text: "(an image was shared earlier)" }] } });
      if (hist.length > 60) { hist = hist.slice(-60); while (hist.length && hist[0].role !== "user") hist.shift() }
      return txt;
    }
    hist.pop();
    if (audio && !k.g) throw new Error("To hear you, free mode needs a Groq key (Setup).");
    const any = tries.length && tries.every(([p, m]) => cool[p + ":" + m] > now);
    throw any ? new Error("Every free key is resting for now. Add another free key in Setup (Groq or OpenRouter), or try again in a few minutes.") : (lastErr || new Error("No AI answered"));
  }

  /* ---- speaking ---- */
  /* ---- natural voices: Kokoro, an open voice model that runs inside the app (free, no key, no limit) ---- */
  const KVOICE = { Director: "am_michael", Motion: "am_puck", Gen: "af_bella", Copy: "bf_emma", Voice: "am_fenrir", Sound: "bm_george", Music: "bm_fable", Brand: "af_heart" };
  const kok = { w: null, ready: false, loading: null, id: 0, pend: {}, src: null };
  const WORKER = `import { KokoroTTS } from "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm";
let tts = null, chain = Promise.resolve();
onmessage = e => { chain = chain.then(() => job(e.data)) };
async function job({ id, type, text, voice, device, dtype }) {
  try {
    if (type === "load") { tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype, device, progress_callback: p => { if (p.status === "progress" && p.file && /onnx/.test(p.file)) postMessage({ id, progress: Math.round(p.progress || 0) }) } }); postMessage({ id, ok: true }); return }
    const a = await tts.generate(text, { voice }); const audio = a.audio; postMessage({ id, ok: true, audio, sr: a.sampling_rate }, [audio.buffer]);
  } catch (err) { postMessage({ id, ok: false, err: String(err && err.message || err) }) }
}`;
  function kcall(msg, onProg) {
    return new Promise((res, rej) => { const id = ++kok.id; kok.pend[id] = { res, rej, onProg }; kok.w.postMessage({ id, ...msg }) });
  }
  function kokLoad() {
    if (kok.loading) return kok.loading;
    if (ui.get("voices", "natural") !== "natural" || !window.Worker) return Promise.resolve(false);
    kok.loading = (async () => {
      try {
        kok.w = new Worker(URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" })), { type: "module" });
        kok.w.onmessage = e => { const d = e.data, p = kok.pend[d.id]; if (!p) return; if (d.progress != null) { p.onProg && p.onProg(d.progress); return } delete kok.pend[d.id]; d.ok ? p.res(d) : p.rej(new Error(d.err)) };
        kok.w.onerror = e => { Object.values(kok.pend).forEach(p => p.rej(new Error("voice engine crashed"))); kok.pend = {} };
        let gpu = false; try { gpu = !!navigator.gpu && !/iPhone|iPad|Android/i.test(navigator.userAgent) && !!(await navigator.gpu.requestAdapter()) } catch (_) {}
        const prog = pr => ui.voiceProgress && ui.voiceProgress(pr);
        if (gpu) { try { await kcall({ type: "load", device: "webgpu", dtype: "fp32" }, prog) } catch (e) { console.warn("Kokoro webgpu", e); gpu = false } }
        if (!gpu) await kcall({ type: "load", device: "wasm", dtype: "q8" }, prog);
        kok.ready = true; ui.voiceProgress && ui.voiceProgress(100); return true;
      } catch (e) { console.warn("Kokoro", e); kok.loading = null; try { kok.w && kok.w.terminate() } catch (_) {} kok.w = null; ui.voiceProgress && ui.voiceProgress(-1); return false }
    })();
    return kok.loading;
  }
  // if this device makes speech slower than it plays, the meeting would stall: use phone voices instead
  const speed = []; kok.slow = false;
  function kokSynth(who, text) {
    if (/[\u0600-\u06FF]/.test(text) || !kok.ready || kok.slow) return Promise.resolve(null);
    const t0 = performance.now();
    const job = kcall({ type: "say", text, voice: KVOICE[who] || "am_michael" }).then(d => {
      const gen = (performance.now() - t0) / 1000, dur = d.audio.length / d.sr; speed.push(gen / Math.max(.5, dur));
      if (speed.length >= 3 && speed.slice(-3).reduce((a, b) => a + b) / 3 > 1.4) { kok.slow = true; ui.voiceProgress && ui.voiceProgress(-2) }
      return d;
    }).catch(e => { console.warn("kokoro say", e); return null });
    return Promise.race([job, new Promise(r => setTimeout(() => r(null), 9000))]);
  }
  /* ---- best voices: Chatterbox on his own free Kaggle GPU (voice server link in Setup); Kokoro when it's off ---- */
  let vsDownUntil = 0;
  async function serverSynth(who, text) {
    const url = (ui.get("vserver", "") || "").replace(/\/+$/, "");
    if (!url || Date.now() < vsDownUntil || /[\u0600-\u06FF]/.test(text)) return null;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(url + "/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, who }), signal: ctl.signal });
      if (!r.ok) throw new Error("voice server " + r.status);
      const ac2 = (ui.ctx && ui.ctx()) || ac; return { buf: await ac2.decodeAudioData(await r.arrayBuffer()) };
    } catch (e) { console.warn("voice server", e); vsDownUntil = Date.now() + 60e3; ui.voiceProgress && ui.voiceProgress(-3); return null }
    finally { clearTimeout(t) }
  }
  const lineSynth = async (who, text) => (await serverSynth(who, text)) || (await kokSynth(who, text.replace(TAGS, " ").trim()));
  async function testServer(url) {
    url = url.replace(/\/+$/, ""); const r = await fetch(url + "/health"); if (!r.ok) throw new Error(r.status === 403 ? "Wrong link: copy the whole line from Kaggle." : "Voice server answered " + r.status);
    const j = await r.json(); vsDownUntil = 0; return j.gpu || "ready";
  }
  function play(d) {
    return new Promise(res => {
      try {
        const ac2 = (ui.ctx && ui.ctx()) || ac; let b = d.buf; if (!b) { b = ac2.createBuffer(1, d.audio.length, d.sr); b.copyToChannel(d.audio, 0) }
        const s = ac2.createBufferSource(); s.buffer = b; s.connect(ac2.destination); kok.src = s; s.onended = () => { kok.src = null; res() }; s.start();
        setTimeout(() => res(), b.duration * 1000 + 1500);
      } catch (_) { res() }
    });
  }
  // phone voice for one line (fallback, and for Arabic-script lines)
  function phoneOne(who, text) {
    return new Promise(res => {
      if (!("speechSynthesis" in window)) { res(); return }
      const u = new SpeechSynthesisUtterance(text); let v = vmap[who];
      if (/[؀-ۿ]/.test(text)) { const ar = speechSynthesis.getVoices().find(x => /^ar/i.test(x.lang)); if (ar) v = ar }
      if (v) { u.voice = v; u.lang = v.lang }
      u.pitch = PITCH[who] || 1; u.rate = 1.04;
      // safety net: some browsers never fire onend
      let done = false; const fin = () => { if (done) return; done = true; clearTimeout(st); res() };
      const st = setTimeout(() => { try { speechSynthesis.cancel() } catch (_) {} fin() }, 4000 + text.length * 110);
      u.onend = fin; u.onerror = fin; speechSynthesis.speak(u);
    });
  }
  async function say(segs) {
    if (!segs.length) return;
    // short pieces: quicker first word, and the cards glow per teammate
    const parts = []; segs.forEach(([who, text]) => { if (ui.isMuted(who)) return; (text.match(/[^.!?؟\n]+[.!?؟]*\s*/g) || [text]).forEach(p => { p = p.trim(); if (!p) return; const l = parts[parts.length - 1]; if (l && l[0] === who && (l[1] + " " + p).length < 180) l[1] += " " + p; else parts.push([who, p]) }) });
    if (!parts.length) return;
    speaking = true; cut = false;
    let nextP = lineSynth(...parts[0]);
    for (let i = 0; i < parts.length; i++) {
      if (!on || cut) break;
      const [who, text] = parts[i]; const cur = await nextP;
      nextP = i + 1 < parts.length ? lineSynth(...parts[i + 1]) : null;   // make the next line while this one plays
      if (!on || cut) break;
      ui.talking(who);
      if (cur) await play(cur); else await phoneOne(who, text.replace(TAGS, " ").trim());
    }
    speaking = false; ui.talking(null);
  }
  function handleReply(txt) {
    let t = txt; const boards = [];
    t = t.replace(/<Board(?:\s+by="([^"]*)")?>([\s\S]*?)<\/Board>/g, (_, by, json) => { try { boards.push({ by: by || "The team", items: JSON.parse(json) }) } catch (_) {} return "" });
    const m = t.match(/^\s*TRANSCRIPT:\s*(.*)$/m); let heard = "";
    if (m) { heard = m[1].trim(); t = t.replace(m[0], "") }
    if (heard && heard !== "-") ui.bossSaid(heard);
    boards.forEach(b => ui.teamDraw({ by: b.by, items: b.items }));
    t = t.replace(/\*\*/g, "").trim(); if (/^\(silence\)$/i.test(t)) return [];
    const segs = ui.segments(t);
    ui.teamSaid(segs.map(([w, x]) => [w, x.replace(TAGS, " ").trim()]), t);
    return segs;
  }
  async function turn(parts, label) {
    if (!on) return; busy = true; ui.status("Thinking…", true); stopListening();
    try {
      if (notes.length) { parts = [{ text: notes.splice(0).join("\n") }, ...parts] }
      const txt = await ask(parts); if (!on) return;
      ui.status("Live · free · " + lastBrain, true);
      await say(handleReply(txt));
    } catch (e) { ui.error(String(e.message || e)); ui.status("Live · free", true) }
    busy = false;
    if (on) { if (queue.length) { const q = queue.shift(); turn(q.parts) } else { ui.afterTeam(); listen() } }
  }

  /* ---- listening (voice activity) ---- */
  function listen() {
    if (!on || busy || speaking || ui.bossMuted()) return;
    chunks = []; let mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", ""].find(m => !m || (window.MediaRecorder && MediaRecorder.isTypeSupported(m)));
    try { rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined) } catch (e) { ui.error("This browser can't record audio."); return }
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.start(250);
    const buf = new Float32Array(an.fftSize); let loud = 0, heardAt = 0, quietSince = 0, startedAt = performance.now();
    clearInterval(vadT);
    vadT = setInterval(() => {
      if (!on || !rec) return;
      an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; const rms = Math.sqrt(s / buf.length), now = performance.now();
      ui.level(rms * 3);
      if (rms > .035) { if (!heardAt) heardAt = now; quietSince = 0; loud++ } else if (heardAt && !quietSince) quietSince = now;
      if (heardAt && quietSince && now - quietSince > 1300) { if (loud < 6) { restart(); return } finish() }
      else if (heardAt && now - heardAt > 30000) finish();
      else if (!heardAt && now - startedAt > 15000) { restart() }
    }, 60);
  }
  function stopListening() { clearInterval(vadT); vadT = null; if (rec && rec.state !== "inactive") { rec.onstop = null; try { rec.stop() } catch (_) {} } rec = null; ui.level(0) }
  function restart() { stopListening(); listen() }
  function finish() {
    clearInterval(vadT); vadT = null; const r = rec; rec = null; if (!r) return;
    r.onstop = async () => {
      const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
      try { const wav = await toWav(blob); turn([{ inlineData: { mimeType: "audio/wav", data: wav } }, { text: "(The boss just spoke: that audio. Start with TRANSCRIPT.)" }]) }
      catch (e) { ui.error("Couldn't read your voice: " + (e.message || e)); listen() }
    };
    try { r.stop() } catch (_) {}
  }
  async function toWav(blob) {
    const ab = await blob.arrayBuffer(); const d = await ac.decodeAudioData(ab.slice(0));
    const sr = 16000, len = Math.round(d.duration * sr), off = new OfflineAudioContext(1, Math.max(1, len), sr);
    const src = off.createBufferSource(); src.buffer = d; src.connect(off.destination); src.start(); const out = (await off.startRendering()).getChannelData(0);
    const b = new ArrayBuffer(44 + out.length * 2), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, "RIFF"); v.setUint32(4, 36 + out.length * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, out.length * 2, true);
    for (let i = 0; i < out.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, out[i])) * 32767, true);
    let bin = ""; const u8 = new Uint8Array(b); for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
    return btoa(bin);
  }

  return {
    get on() { return on },
    async test(key) { const m = await listModels(key); return m },
    async testGroq(key) { const m = await listGroq(key); groqModels = []; return m },
    testOR,
    unlock() { try { if ("speechSynthesis" in window) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u) } } catch (_) {} },
    async start() {
      const k = keys(); if (!k.g && !k.q && !k.o) throw new Error("Add a free key in the Setup tab first (it takes a minute).");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const AC = window.AudioContext || window.webkitAudioContext; ac = (ui.ctx && ui.ctx()) || new AC(); try { await ac.resume() } catch (_) {}
      an = ac.createAnalyser(); an.fftSize = 1024; ac.createMediaStreamSource(stream).connect(an);
      models = []; groqModels = []; cool = {}; speed.length = 0; kok.slow = false; hist = [{ role: "user", parts: [{ text: "(Meeting starts.)" }] }, { role: "model", parts: [{ text: FIRST }] }]; notes = []; queue = []; on = true; t0 = Date.now();
      ui.connected("free");
      const kl = kokLoad(); if (!kok.ready) await Promise.race([kl, new Promise(r => setTimeout(r, 2500))]);
      busy = true; await say(handleReply(FIRST)); busy = false; listen();
    },
    async end() { on = false; stopListening(); try { speechSynthesis.cancel() } catch (_) {} try { kok.src && kok.src.stop() } catch (_) {} if (stream) stream.getTracks().forEach(t => t.stop());  ui.disconnected("free") },
    interrupt() { if (!on) return; cut = true; try { speechSynthesis.cancel() } catch (_) {} try { kok.src && kok.src.stop() } catch (_) {} },
    ctx(text) { if (on) notes.push(text) },
    user(text) { if (!on) return; const p = [{ text }]; if (busy || speaking) queue.push({ parts: p }); else turn(p) },
    image(b64, mime, label) { if (!on) return; const p = [{ inlineData: { mimeType: mime, data: b64 } }, { text: label }]; if (busy || speaking) queue.push({ parts: p }); else turn(p) },
    pauseMic(m) { if (m) stopListening(); else if (on && !busy && !speaking) listen() },
    get listening() { return !!rec },
    get speaking() { return speaking },
    loadVoices: () => kokLoad(),
    testServer,
    get voicesReady() { return kok.ready }
  };
}
