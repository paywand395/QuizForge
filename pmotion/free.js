// PMotion Team: free, unlimited meeting engine.
// Brain: Google Gemini (free key from AI Studio, stored only on this device).
// Voices: the phone's built-in voices (free). Ears: the mic is recorded, turned into a small WAV and sent to Gemini,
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

  async function listModels(key) {
    const r = await fetch(`${API}/models?pageSize=200&key=${encodeURIComponent(key)}`);
    if (!r.ok) throw new Error(r.status === 400 || r.status === 403 ? "That Gemini key doesn't work. Check it in Google AI Studio." : "Gemini answered " + r.status);
    const j = await r.json();
    const names = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent") && /gemini/i.test(m.name) && !/image|tts|audio|live|embed|think/i.test(m.name)).map(m => m.name.replace(/^models\//, ""));
    const out = []; for (const re of PREF) for (const n of names) if (re.test(n) && !out.includes(n)) out.push(n);
    return out.slice(0, 6);
  }
  async function ask(parts) {
    const key = ui.get("gkey", ""); if (!key) throw new Error("Add your free Gemini key in Setup first.");
    if (!models.length) models = await listModels(key);
    if (!models.length) throw new Error("No free Gemini model found for this key.");
    hist.push({ role: "user", parts });
    let lastErr = null;
    for (const m of [...models]) {
      const r = await fetch(`${API}/models/${m}:generateContent?key=${encodeURIComponent(key)}`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents: hist, generationConfig: { temperature: .8, maxOutputTokens: 1400 } }) });
      if (r.ok) {
        const j = await r.json(); const txt = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("").trim();
        if (!txt) { lastErr = new Error("Empty answer"); continue }
        hist.push({ role: "model", parts: [{ text: txt }] });
        // keep the history light: drop old audio and images, keep their text
        hist.forEach((h, i) => { if (i < hist.length - 6) h.parts = h.parts.filter(p => p.text) .length ? h.parts.filter(p => p.text) : [{ text: "(media)" }] });
        if (hist.length > 60) { hist = hist.slice(-60); while (hist.length && hist[0].role !== "user") hist.shift() }
        return txt;
      }
      lastErr = new Error(r.status === 429 ? "Gemini free limit reached for now" : "Gemini error " + r.status);
      if (r.status === 429 || r.status === 404 || r.status >= 500) { models.push(models.shift()); continue }
      break;
    }
    hist.pop(); throw lastErr || new Error("Gemini didn't answer");
  }

  /* ---- speaking ---- */
  function say(segs) {
    return new Promise(res => {
      if (!("speechSynthesis" in window) || !segs.length) { res(); return }
      speaking = true; cut = false; let i = 0;
      // short pieces: Chrome stops long utterances, and the cards glow per teammate
      const parts = []; segs.forEach(([who, text]) => { if (ui.isMuted(who)) return; (text.match(/[^.!?؟\n]+[.!?؟]*\s*/g) || [text]).forEach(p => { p = p.trim(); if (!p) return; const l = parts[parts.length - 1]; if (l && l[0] === who && (l[1] + " " + p).length < 180) l[1] += " " + p; else parts.push([who, p]) }) });
      const next = () => {
        if (!on || cut || i >= parts.length) { speaking = false; ui.talking(null); res(); return }
        const [who, text] = parts[i++];
        const u = new SpeechSynthesisUtterance(text); let v = vmap[who];
        if (/[\u0600-\u06FF]/.test(text)) { const ar = speechSynthesis.getVoices().find(x => /^ar/i.test(x.lang)); if (ar) v = ar }
        if (v) { u.voice = v; u.lang = v.lang }
        u.pitch = PITCH[who] || 1; u.rate = 1.04;
        // safety net: some browsers never fire onend
        let done = false; const fin = () => { if (done) return; done = true; clearTimeout(st); next() };
        const st = setTimeout(() => { try { speechSynthesis.cancel() } catch (_) {} fin() }, 4000 + text.length * 110);
        ui.talking(who); u.onend = fin; u.onerror = fin;
        speechSynthesis.speak(u);
      };
      next();
    });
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
    ui.teamSaid(segs, t);
    return segs;
  }
  async function turn(parts, label) {
    if (!on) return; busy = true; ui.status("Thinking…", true); stopListening();
    try {
      if (notes.length) { parts = [{ text: notes.splice(0).join("\n") }, ...parts] }
      const txt = await ask(parts); if (!on) return;
      ui.status("Live · free", true);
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
    unlock() { try { if ("speechSynthesis" in window) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u) } } catch (_) {} },
    async start() {
      if (!ui.get("gkey", "")) throw new Error("Add your free Gemini key in the Setup tab first (it takes a minute).");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const AC = window.AudioContext || window.webkitAudioContext; ac = (ui.ctx && ui.ctx()) || new AC(); try { await ac.resume() } catch (_) {}
      an = ac.createAnalyser(); an.fftSize = 1024; ac.createMediaStreamSource(stream).connect(an);
      models = []; hist = [{ role: "user", parts: [{ text: "(Meeting starts.)" }] }, { role: "model", parts: [{ text: FIRST }] }]; notes = []; queue = []; on = true; t0 = Date.now();
      ui.connected("free");
      busy = true; await say(handleReply(FIRST)); busy = false; listen();
    },
    async end() { on = false; stopListening(); try { speechSynthesis.cancel() } catch (_) {} if (stream) stream.getTracks().forEach(t => t.stop());  ui.disconnected("free") },
    interrupt() { if (!on) return; cut = true; try { speechSynthesis.cancel() } catch (_) {} },
    ctx(text) { if (on) notes.push(text) },
    user(text) { if (!on) return; const p = [{ text }]; if (busy || speaking) queue.push({ parts: p }); else turn(p) },
    image(b64, mime, label) { if (!on) return; const p = [{ inlineData: { mimeType: mime, data: b64 } }, { text: label }]; if (busy || speaking) queue.push({ parts: p }); else turn(p) },
    pauseMic(m) { if (m) stopListening(); else if (on && !busy && !speaking) listen() },
    get listening() { return !!rec }
  };
}
