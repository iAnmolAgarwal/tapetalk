// Spoken replies.
//
// say(text, lang) speaks one short line and resolves when it has finished. The voice comes from
// the server (/api/tts): the whole clip is fetched and kept in memory, then played through ONE
// shared AudioContext (decodeAudioData), or, if that cannot run, through ONE reused <audio>
// element. Both are unlocked by unlock(), which must run inside the user's tap, before any await:
// iPhone Safari only plays later audio on a context or element that was started inside a gesture.
//
// Order: the server's voice; if it has not STARTED within its window (short for a line already
// in memory, longer for one that must be fetched), the device's own voice (a female Hindi or
// English (India) voice when one exists); with no such voice, silence. Always resolves within
// HARD_MS when nothing starts (once a clip starts: its own length plus a little) and never throws.
//
// preload([{text, lang}]) fetches lines in the background (two at a time); it works before any
// tap, so the first line after the tap plays from memory. Every line say() fetches is kept too.
//
// A new say() stops the one before it; { queue: true } plays after it instead, and a later
// say() without queue, or stop(), drops the queued lines. speaking() stays true until TAIL_MS
// after the audio ends, so a listener that ignores the microphone meanwhile does not hear the
// end of the line from the speaker. { onStart } is called when sound actually starts.
//
// Every say() sends one short line to /api/client-log (kept by the server only with CLIENT_LOG=1):
// length, language, route (memory | tts | device | none), ms to the first sound, failures.

const START_MEMORY_MS = 1500; // a line in memory only needs decoding
const START_FETCH_MS = 4000; // a line to fetch: request, voice, download, decode on a phone network
const FETCH_MS = 7000;
const HARD_MS = 8000;
const TAIL_MS = 600; // the speaker's tail: the end of a line still in the room
const RESUME_MS = 400;
const KEEP = 120; // clips kept in memory

let ctx = null; // the one AudioContext, made and resumed inside the first tap
let el = null; // the one <audio> element, unlocked in the same tap
let turn = 0; // bumps on every cut; an older line sees the change and gives up
let playing = 0; // lines started and not finished
let waiting = 0; // queued lines not started yet
let busy = false;
let tailTimer = 0;
let cancelCurrent = null;
let ttsMissing = false; // the server has no /api/tts (404): straight to the device voice

const clips = new Map(); // `${lang}|${text}` -> { bytes: ArrayBuffer, type, buffer?: AudioBuffer }
const fetching = new Map(); // key -> Promise<clip|null>
const keyOf = (text, lang) => `${lang === 'hi' ? 'hi' : 'en'}|${String(text ?? '').trim()}`;

/* ---------- trace to the server log ---------- */

let traceOff = false;
/** Turns the trace lines on or off (the app passes /api/config's clientLog). */
export function setTrace(on) { traceOff = !on; }
function trace(line) {
  if (traceOff || !globalThis.fetch) return;
  try {
    fetch('/api/client-log', { method: 'POST', body: JSON.stringify(String(line).slice(0, 600)), keepalive: true })
      .then((r) => { if (r.status === 404) traceOff = true; }, () => {});
  } catch { /* tracing never matters */ }
}
const errName = (e) => String(e?.name || e?.message || e || 'error').slice(0, 40);

/* ---------- speaking() ---------- */

const watchers = new Set();
function setBusy(on) {
  clearTimeout(tailTimer);
  if (busy === on) return;
  busy = on;
  for (const fn of watchers) { try { fn(on); } catch { /* a watcher's error is not ours */ } }
}
// Called when a line ends: speaking() stays true for the speaker's tail, then goes false.
function settle() {
  clearTimeout(tailTimer);
  if (playing || waiting) return;
  tailTimer = setTimeout(() => { if (!playing && !waiting) setBusy(false); }, TAIL_MS);
}

/** Calls fn(true|false) when speaking starts or ends. Returns a function that unsubscribes. */
export function onSpeaking(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

export function speaking() { return busy; }

/* ---------- unlocking (inside the tap) ---------- */

function audioContext() {
  if (ctx && ctx.state !== 'closed') return ctx;
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC(); } catch { ctx = null; }
  return ctx;
}

// A short silent WAV, built here so no file is needed.
function silence() {
  const n = 800; // 0.1 s at 8 kHz
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const text = (o, s) => { for (let i = 0; i < s.length; i += 1) v.setUint8(o + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); v.setUint32(4, 36 + n, true); text(8, 'WAVE');
  text(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  text(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i += 1) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

function element() {
  if (el) return el;
  try {
    el = new Audio();
    el.preload = 'auto';
    el.setAttribute?.('playsinline', '');
  } catch { el = null; }
  return el;
}

/**
 * Call inside the user's tap, before any await (and before the microphone starts). Safe to call
 * more than once. The device voice is not touched here: it stays the last resort.
 */
export function unlock() {
  try {
    const c = audioContext();
    if (c) {
      c.resume?.().catch?.(() => {});
      // One silent sample started inside the gesture unlocks the context for good.
      const s = c.createBufferSource();
      s.buffer = c.createBuffer(1, 1, 22050);
      s.connect(c.destination);
      s.start(0);
    }
  } catch { /* no Web Audio */ }
  try {
    const a = element();
    if (a && !a.dataset?.unlocked) {
      a.src = silence();
      const p = a.play();
      if (p?.catch) p.catch(() => {});
      if (a.dataset) a.dataset.unlocked = '1';
    }
  } catch { /* nothing to unlock */ }
}

/** Stops whatever is being said now, and drops queued lines. */
export function stop() {
  turn += 1;
  const cancel = cancelCurrent;
  cancelCurrent = null;
  try { cancel?.(); } catch { /* already stopped */ }
  settle();
}

/* ---------- fetching clips ---------- */

function keep(key, clip) {
  clips.delete(key);
  clips.set(key, clip);
  while (clips.size > KEEP) clips.delete(clips.keys().next().value);
}

// The clip for a line: from memory, from a fetch already running, or a new fetch. null on failure.
function fetchClip(text, lang, errs = []) {
  const key = keyOf(text, lang);
  if (clips.has(key)) return Promise.resolve(clips.get(key));
  if (fetching.has(key)) return fetching.get(key);
  if (ttsMissing || !globalThis.fetch) { errs.push(ttsMissing ? 'tts404' : 'nofetch'); return Promise.resolve(null); }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_MS);
  const p = (async () => {
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: String(text).trim(), lang: lang === 'hi' ? 'hi' : 'en' }),
        signal: ctl.signal,
      });
      if (res.status === 404) ttsMissing = true;
      if (!res.ok) { errs.push(`tts${res.status}`); return null; }
      const bytes = await res.arrayBuffer();
      if (!bytes.byteLength) { errs.push('tts-empty'); return null; }
      const clip = { bytes, type: res.headers?.get?.('content-type') || 'audio/mpeg', buffer: null };
      keep(key, clip);
      return clip;
    } catch (e) {
      errs.push(`tts-${errName(e)}`);
      return null;
    } finally {
      clearTimeout(timer);
      fetching.delete(key);
    }
  })();
  fetching.set(key, p);
  return p;
}

let preloadQueue = [];
let preloadRunning = 0;
function pump() {
  while (preloadRunning < 2 && preloadQueue.length) {
    const { text, lang } = preloadQueue.shift();
    if (clips.has(keyOf(text, lang)) || fetching.has(keyOf(text, lang))) continue;
    preloadRunning += 1;
    fetchClip(text, lang).finally(() => { preloadRunning -= 1; pump(); });
  }
}
/** Fetches lines ahead of time, two at a time. lines: [{ text, lang }]. Works before any tap. */
export function preload(lines) {
  try {
    for (const l of Array.isArray(lines) ? lines : []) {
      const text = String(l?.text ?? '').trim();
      if (!text) continue;
      const lang = l.lang === 'hi' ? 'hi' : 'en';
      if (!clips.has(keyOf(text, lang)) && !preloadQueue.some((q) => q.text === text && q.lang === lang)) preloadQueue.push({ text, lang });
    }
    preloadQueue = preloadQueue.slice(-60);
    pump();
  } catch { /* preloading is only a head start */ }
}
/** True when the line is in memory (it will start at once). */
export function ready(text, lang) { return clips.has(keyOf(text, lang)); }

/* ---------- server voice ---------- */

const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);
function decode(c, clip) {
  if (clip.buffer) return Promise.resolve(clip.buffer);
  return new Promise((resolve, reject) => {
    // decodeAudioData takes the buffer away, so it gets a copy; old Safari only has callbacks.
    const p = c.decodeAudioData(clip.bytes.slice(0), resolve, reject);
    if (p?.then) p.then(resolve, reject);
  }).then((b) => { clip.buffer = b; return b; });
}

// Plays the server clip. Resolves { result: 'done' | 'fail' | 'stopped', via, startMs }.
// 'fail' when nothing has started by `startBy` (a time, ms).
function playServer(text, lang, myTurn, startBy, calledAt, onStart, errs, extend) {
  return new Promise((resolve) => {
    let finished = false;
    let started = false;
    let via = '';
    let startMs = -1;
    let stopSound = null;
    const startTimer = setTimeout(() => { if (!started) { errs.push('slow'); end('fail'); } }, Math.max(0, startBy - Date.now()));

    function end(result) {
      if (finished) return;
      finished = true;
      clearTimeout(startTimer);
      if (result !== 'done') { try { stopSound?.(); } catch { /* fine */ } }
      if (cancelCurrent === stopThis) cancelCurrent = null;
      resolve({ result: started && result === 'fail' ? 'done' : result, via, startMs });
    }
    function began(how) {
      if (started) return;
      started = true;
      via = how;
      startMs = Date.now() - calledAt;
      clearTimeout(startTimer);
      try { onStart?.(); } catch { /* fine */ }
    }
    const stopThis = () => end('stopped');
    cancelCurrent = stopThis;

    async function viaContext(clip) {
      const c = ctx && ctx.state !== 'closed' ? ctx : null; // only the one unlocked in a tap
      if (!c) throw new Error('nocontext');
      if (c.state !== 'running') await within(c.resume?.() ?? Promise.resolve(), RESUME_MS).catch(() => {});
      if (c.state !== 'running') throw new Error(`ctx-${c.state}`);
      const buffer = await decode(c, clip);
      if (finished || myTurn !== turn) return true;
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.connect(c.destination);
      src.onended = () => end('done');
      stopSound = () => { src.onended = null; try { src.stop(); } catch { /* fine */ } };
      src.start(0);
      began('webaudio');
      extend(buffer.duration);
      return true;
    }
    function viaElement(clip) {
      return new Promise((ok, bad) => {
        const a = element();
        if (!a) { bad(new Error('noelement')); return; }
        const url = URL.createObjectURL(new Blob([clip.bytes], { type: clip.type }));
        const clean = () => { a.onplaying = a.onended = a.onerror = null; try { URL.revokeObjectURL(url); } catch { /* fine */ } };
        stopSound = () => { try { a.pause(); } catch { /* fine */ } clean(); };
        a.onplaying = () => { began('element'); if (Number.isFinite(a.duration)) extend(a.duration); ok(true); };
        a.onended = () => { clean(); end('done'); };
        a.onerror = () => { clean(); bad(new Error('element-error')); };
        a.src = url;
        const p = a.play();
        if (p?.then) p.then(() => { began('element'); ok(true); }, (e) => { clean(); bad(e); });
      });
    }

    (async () => {
      const clip = await fetchClip(text, lang, errs);
      if (finished) return;
      if (myTurn !== turn) { end('stopped'); return; }
      if (!clip) { end('fail'); return; }
      try { await viaContext(clip); return; } catch (e) { errs.push(errName(e)); }
      if (finished || myTurn !== turn) return;
      try { await viaElement(clip); } catch (e) { errs.push(`el-${errName(e)}`); end('fail'); }
    })().catch((e) => { errs.push(errName(e)); end('fail'); });
  });
}

/* ---------- device voice (last resort) ---------- */

// Known voices by name. A female voice is used whenever one exists for the language.
const FEMALE = /lekha|veena|isha|kiyara|swara|kalpana|neerja|heera|aditi|raveena|sangeeta|priya|ananya|kajal|google\s*(हिन्दी|hindi)|\bfemale\b|\bwoman\b/i;
const MALE = /rishi|madhur|prabhat|\bravi\b|hemant|aarav|kunal|arjun|prakash|manohar|\bmale\b|\bman\b/i;
let voices = [];
function allVoices() {
  try { if (!voices.length) voices = globalThis.speechSynthesis?.getVoices?.() || []; } catch { voices = []; }
  return voices;
}
/** The device voice for 'hi-IN' or 'en-IN': this language first, then female over unknown over male. */
export function pickVoice(langCode, list = allVoices()) {
  const base = langCode.split('-')[0];
  const norm = (v) => (v.lang || '').replace('_', '-');
  const tier = (v) => (norm(v) === langCode ? 0 : norm(v).startsWith(base) && /IN/i.test(norm(v)) ? 1 : norm(v).startsWith(base) ? 2 : 9);
  const gender = (v) => (FEMALE.test(v.name || '') ? 0 : MALE.test(v.name || '') ? 2 : 1);
  return [...list].filter((v) => tier(v) < 9).sort((a, b) => (gender(a) - gender(b)) || (tier(a) - tier(b)))[0] ?? null;
}
try {
  globalThis.speechSynthesis?.addEventListener?.('voiceschanged', () => {
    try { voices = speechSynthesis.getVoices() || []; } catch { /* fine */ }
  });
} catch { /* no device voice */ }

function playDevice(text, lang, onStart, extend) {
  return new Promise((resolve) => {
    if (!globalThis.speechSynthesis || !globalThis.SpeechSynthesisUtterance) return resolve(false);
    const code = lang === 'hi' ? 'hi-IN' : 'en-IN';
    const voice = pickVoice(code);
    if (!voice) return resolve(false);
    let done = false;
    // Some browsers never fire 'end'; give up after a generous guess at the length.
    const guard = setTimeout(() => finish(), 2000 + text.length * 80);
    extend?.(2 + text.length * 0.08);
    function finish() {
      if (done) return;
      done = true;
      clearTimeout(guard);
      if (cancelCurrent === stopThis) cancelCurrent = null;
      resolve(true);
    }
    const stopThis = () => { try { speechSynthesis.cancel(); } catch { /* fine */ } finish(); };
    cancelCurrent = stopThis;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = code;
      u.voice = voice;
      u.rate = 1;
      u.onstart = () => { try { onStart?.(); } catch { /* fine */ } };
      u.onend = finish;
      u.onerror = finish;
      speechSynthesis.speak(u);
    } catch {
      finish();
    }
  });
}

/* ---------- say ---------- */

let tail = Promise.resolve(); // the line playing now (and any queued after it)

/**
 * Speaks text in 'hi' or 'en'. Resolves when it has finished, failed over, been stopped, or
 * after HARD_MS at most. Never throws.
 * @param {string} text
 * @param {'hi'|'en'} lang
 * @param {{ signal?: AbortSignal, queue?: boolean, onStart?: () => void }} [opts]
 */
export function say(text, lang, { signal, queue = false, onStart } = {}) {
  let run;
  try {
    const line = String(text ?? '').trim();
    const l = lang === 'hi' ? 'hi' : 'en';
    if (!queue) stop();
    const myTurn = turn;
    const before = tail;
    const calledAt = Date.now();
    if (queue) waiting += 1;
    if (line) setBusy(true);
    run = (async () => {
      if (queue) {
        await before;
        waiting -= 1;
      }
      if (!line || signal?.aborted || turn !== myTurn) { settle(); return; }
      playing += 1;
      setBusy(true);
      const onAbort = () => { if (turn === myTurn) stop(); };
      signal?.addEventListener?.('abort', onAbort, { once: true });
      const t0 = queue ? Date.now() : calledAt; // a queued line gets its window from its turn
      const inMemory = clips.has(keyOf(line, l));
      const startBy = t0 + (inMemory ? START_MEMORY_MS : START_FETCH_MS);
      const errs = [];
      let route = 'none';
      let startMs = -1;
      let via = '';
      // The cap: HARD_MS until sound starts; then the clip's own length and a little more.
      let hard = 0;
      let release = () => {};
      const capped = new Promise((r) => { release = r; });
      const cap = () => { errs.push('cap'); if (turn === myTurn) stop(); release(); };
      hard = setTimeout(cap, HARD_MS);
      const extend = (sec) => { if (Number.isFinite(sec) && sec > 0) { clearTimeout(hard); hard = setTimeout(cap, sec * 1000 + 1500); } };
      try {
        await Promise.race([capped, (async () => {
          const r = await playServer(line, l, myTurn, startBy, t0, onStart, errs, extend);
          if (r.result === 'done' || (r.result === 'stopped' && r.startMs >= 0)) { route = inMemory ? 'memory' : 'tts'; startMs = r.startMs; via = r.via; return; }
          if (r.result === 'fail' && turn === myTurn) {
            const s0 = Date.now();
            const spoke = await playDevice(line, l, () => { startMs = Date.now() - t0; }, extend);
            route = spoke ? 'device' : 'none';
            if (spoke && startMs < 0) startMs = Date.now() - s0;
          }
        })()]);
      } finally {
        clearTimeout(hard);
        signal?.removeEventListener?.('abort', onAbort);
        playing -= 1;
        settle();
        trace(`say n=${line.length} lang=${l} route=${route}${via ? ` via=${via}` : ''} start=${startMs}ms${errs.length ? ` err=${errs.join(',')}` : ''}`);
      }
    })().catch(() => { settle(); });
    tail = run;
  } catch {
    run = Promise.resolve();
  }
  return run;
}
