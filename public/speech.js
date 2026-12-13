// Speech in and speech out.
//
// Speech in has two engines behind one listener:
//  - stream: microphone audio goes to the server's speech service over a socket opened with a
//    single-use token from /api/speech-token (the key itself stays on the server);
//  - browser: the browser's own SpeechRecognition.
// Both report the same way: onInterim(text) replaces the tentative words, onFinal(text) commits
// a stretch of speech. If streaming is not available or fails, the browser engine takes over.

import { readRecognition, readStreamMessage, contextTail } from '/core/transcript.js';
import { base64 } from '/core/pcm.js';

const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

export const speechSupported = Boolean(Recognition);
export const streamSupported = Boolean(
  globalThis.WebSocket && globalThis.AudioWorkletNode && globalThis.navigator?.mediaDevices?.getUserMedia,
);

const SAMPLE_RATE = 16000;
const OPEN_TIMEOUT_MS = 8000;
const FINAL_WAIT_MS = 2000;
// Second listen for Hindi sentences with numbers; `?verify=0` turns it off.
const VERIFY_HINDI = !/[?&]verify=0\b/.test(globalThis.location?.search ?? '');
const VERIFY_WAIT_MS = 2500;
const UTTER_MAX_BYTES = SAMPLE_RATE * 2 * 12;

/** 16-bit mono chunks as one WAV file, with the quiet lead-in cut. */
function wavOf(parts) {
  let total = 0;
  for (const p of parts) total += p.byteLength;
  const pcm = new Int16Array(total / 2);
  let at = 0;
  for (const p of parts) { pcm.set(new Int16Array(p), at); at += p.byteLength / 2; }
  let first = 0;
  while (first < pcm.length && Math.abs(pcm[first]) < 500) first += 1;
  const body = pcm.subarray(Math.max(0, first - SAMPLE_RATE * 0.3));
  const out = new DataView(new ArrayBuffer(44 + body.length * 2));
  const tag = (o, t) => { for (let i = 0; i < 4; i += 1) out.setUint8(o + i, t.charCodeAt(i)); };
  tag(0, 'RIFF'); out.setUint32(4, 36 + body.length * 2, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, SAMPLE_RATE, true); out.setUint32(28, SAMPLE_RATE * 2, true);
  out.setUint16(32, 2, true); out.setUint16(34, 16, true); tag(36, 'data'); out.setUint32(40, body.length * 2, true);
  for (let i = 0; i < body.length; i += 1) out.setInt16(44 + i * 2, body[i], true);
  return out.buffer;
}
const STREAM_PAUSE_MS = 60_000;
const STALL_BYTES = 160_000; // about four seconds of audio the socket could not send: the line has dropped // after a failure, the browser engine is used this long before streaming is tried again

/* ---------- trace to the server log, only when the server has CLIENT_LOG on ---------- */

// Off until the app's /api/config says the server keeps these lines (clientLog), so a normal
// run sends nothing and logs no 404.
let traceOff = true;
export function setTrace(on) { traceOff = !on; }
function trace(...parts) {
  if (traceOff || !globalThis.fetch) return;
  const line = parts.map((p) => (p instanceof Error ? `${p.name}: ${p.message}` : typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
  fetch('/api/client-log', { method: 'POST', body: JSON.stringify(line.slice(0, 600)), keepalive: true })
    .then((r) => { if (r.status === 404) traceOff = true; }, () => {});
}

/* ---------- browser engine ---------- */

// States: idle, starting, listening, paused, denied, nomic, error
function createBrowserListener({ onInterim, onFinal, onState, pick }) {
  let rec = null;
  let wantOn = false;
  let paused = false;
  let lang = 'en-IN';
  let restarts = [];
  let restartTimer = null;
  let lastState = 'idle';

  const setState = (state, detail = '') => { lastState = state; onState?.(state, detail); };

  function build() {
    const r = new Recognition();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = pick ? 3 : 1;

    r.onstart = () => { trace('browser rec start', lang); setState('listening'); };
    r.onresult = (event) => {
      const { finals, interim } = readRecognition(event.results, event.resultIndex, pick);
      for (const text of finals) onFinal?.(text);
      onInterim?.(interim);
    };
    r.onerror = (event) => {
      const code = event.error;
      trace('browser rec error', code);
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        wantOn = false;
        setState('denied');
      } else if (code === 'audio-capture') {
        wantOn = false;
        setState('nomic');
      } else if (code === 'network') {
        setState('error', 'Speech service could not be reached. Check the connection; typing still works.');
      }
      // no-speech and aborted end the session; onend restarts it when the mic is meant to be on.
    };
    r.onend = () => {
      onInterim?.('');
      rec = null;
      if (wantOn && !paused) scheduleRestart();
      else if (!paused && !['denied', 'nomic'].includes(lastState)) setState('idle');
    };
    return r;
  }

  function scheduleRestart() {
    const now = Date.now();
    restarts = restarts.filter((t) => now - t < 10000);
    restarts.push(now);
    // Chrome ends sessions after silence; restart at once, but back off if it keeps failing.
    const delay = restarts.length > 6 ? 1500 : 150;
    clearTimeout(restartTimer);
    restartTimer = setTimeout(() => { if (wantOn && !paused) begin(); }, delay);
  }

  function begin() {
    if (rec) return;
    try {
      rec = build();
      rec.start();
    } catch {
      rec = null;
      scheduleRestart();
    }
  }

  function halt() {
    clearTimeout(restartTimer);
    if (rec) {
      try { rec.stop(); } catch { /* already stopped */ }
    }
  }

  return {
    get on() { return wantOn; },
    start() {
      wantOn = true;
      paused = false;
      restarts = [];
      setState('starting');
      begin();
    },
    stop() {
      wantOn = false;
      paused = false;
      halt();
      setState('idle');
    },
    setLang(next) {
      lang = next;
      if (wantOn && rec) {
        // Restart with the new language; onend will begin a fresh session.
        try { rec.abort(); } catch { /* ignore */ }
      }
    },
    pause() {
      if (!wantOn) return;
      paused = true;
      halt();
      setState('paused');
    },
    resume() {
      if (!wantOn || !paused) return;
      paused = false;
      begin();
    },
  };
}

/* ---------- stream engine ---------- */

function createStreamListener({ onInterim, onFinal, onState, onFail }) {
  let lang = 'en-IN';
  let wantOn = false;
  let paused = false;
  let gen = 0;
  let media = null;
  let ctx = null;
  let ws = null; // the live socket
  let closing = null; // a socket finishing its last words after stop
  let started = false;
  let sentFirst = false;
  let queue = [];
  let lastPartial = '';
  let heard = ''; // committed words so far, for previous_text on a new session
  let reconnects = [];
  // The sound of the sentence being said, kept so a finished Hindi sentence can be heard a second time.
  let utter = [];
  let utterBytes = 0;
  let settling = Promise.resolve();
  let waiting = 0;

  const short = () => (lang.startsWith('hi') ? 'hi' : 'en');

  async function fetchToken() {
    const res = await fetch(`/api/speech-token?lang=${short()}`, { method: 'POST' });
    if (!res.ok) {
      const err = new Error(`speech token ${res.status}`);
      err.status = res.status;
      throw err;
    }
    const t = await res.json();
    if (!t?.token || !t?.url) throw new Error('speech token missing');
    return t;
  }

  // iPhone only lets sound start from inside a tap, so start() makes the context before any waiting.
  function primeContext() {
    try {
      ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
      ctx.resume().catch(() => {});
    } catch { ctx = null; }
  }

  const settle = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

  async function openAudio() {
    media = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    trace('mic open', media.getAudioTracks()[0]?.getSettings?.() ?? {});
    let source;
    try {
      if (!ctx || ctx.state === 'closed') ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
      await ctx.audioWorklet.addModule('/pcm-worklet.js');
      source = ctx.createMediaStreamSource(media);
    } catch (err) {
      trace('16k context failed', err);
      // Some browsers will not join a microphone to a 16 kHz context; the worklet resamples instead.
      try { await ctx?.close(); } catch { /* ignore */ }
      ctx = new AudioContext();
      await ctx.audioWorklet.addModule('/pcm-worklet.js');
      source = ctx.createMediaStreamSource(media);
    }
    const node = new AudioWorkletNode(ctx, 'pcm-tap');
    let chunks = 0;
    let peak = 0;
    node.port.onmessage = (e) => {
      chunks += 1;
      if (chunks <= 40) { for (const v of new Int16Array(e.data)) { const a = v < 0 ? -v : v; if (a > peak) peak = a; } }
      if (chunks === 1 || chunks === 40) trace('audio chunks', chunks, 'peak', peak, 'ctx', ctx?.state, ctx?.sampleRate);
      sendAudio(e.data);
    };
    const mute = ctx.createGain();
    mute.gain.value = 0;
    source.connect(node).connect(mute).connect(ctx.destination);
    // Never wait for ever: a context that will not start must not hold the socket back.
    await settle(ctx.resume().catch(() => {}), 1500);
    trace('audio ready', ctx.state, ctx.sampleRate);
  }

  function stopAudio() {
    for (const track of media?.getTracks() ?? []) track.stop();
    media = null;
    const c = ctx;
    ctx = null;
    c?.close().catch(() => {});
  }

  function sendChunk(sock, buf, commit = false) {
    const msg = { message_type: 'input_audio_chunk', audio_base_64: base64(new Uint8Array(buf)), commit, sample_rate: SAMPLE_RATE };
    if (!sentFirst) {
      sentFirst = true;
      const prev = contextTail(heard);
      if (prev) msg.previous_text = prev;
    }
    try { sock.send(JSON.stringify(msg)); } catch { /* the close handler deals with it */ }
  }

  function sendAudio(buf) {
    // While the card is read aloud, the service hears silence, so the socket stays open.
    if (paused) new Int16Array(buf).fill(0);
    else if (verifyOn()) {
      utter.push(buf.slice(0));
      utterBytes += buf.byteLength;
      while (utterBytes > UTTER_MAX_BYTES && utter.length > 1) utterBytes -= utter.shift().byteLength;
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (ws.bufferedAmount > STALL_BYTES) { reconnect(); return; }
      while (queue.length) sendChunk(ws, queue.shift());
      sendChunk(ws, buf);
    } else if (wantOn) {
      queue.push(buf);
      if (queue.length > 50) queue.shift();
    }
  }

  // Words still tentative when a socket ends are kept: they were heard.
  function keepPartial() {
    const text = lastPartial;
    lastPartial = '';
    // Commit first, then clear: the words never leave the transcript in between.
    settleFinal(text);
    if (!waiting) onInterim?.('');
  }

  function commitText(text) {
    heard = `${heard} ${text}`.slice(-400);
    onFinal?.(text);
  }

  const verifyOn = () => VERIFY_HINDI && short() === 'hi';

  function takeUtterance() {
    const parts = utter;
    utter = [];
    utterBytes = 0;
    return parts;
  }

  // The live stream writes Hindi number words as digits and gets halves and quarters wrong
  // ("साढ़े चालीस" comes back as 45). A sentence with a number in it is heard once more by the
  // upload model, which keeps the words. Slow or failed: the live words stand.
  function settleFinal(text) {
    const parts = takeUtterance();
    if (!text) return;
    if (!verifyOn() || !/[0-9०-९]/.test(text) || !parts.length) {
      // Nothing waiting: commit at once, as before. Otherwise keep the spoken order.
      if (!waiting) commitText(text);
      else settling = settling.then(() => commitText(text));
      return;
    }
    onInterim?.(text);
    const started = Date.now();
    waiting += 1;
    settling = settling.then(async () => {
      let better = '';
      try {
        const res = await fetch('/api/transcribe?lang=hi&verify=1', {
          method: 'POST',
          headers: { 'Content-Type': 'audio/wav' },
          body: wavOf(parts),
          signal: AbortSignal.timeout(VERIFY_WAIT_MS),
        });
        if (res.ok) better = String((await res.json())?.text ?? '').trim();
      } catch { /* the live words stand */ }
      trace('second listen', Date.now() - started, 'ms', better ? 'used' : 'kept live');
      waiting -= 1;
      commitText(better || text);
      if (!lastPartial) onInterim?.('');
    });
  }

  function drop(sock) {
    if (!sock) return;
    sock.onmessage = null;
    sock.onclose = null;
    try { sock.close(); } catch { /* ignore */ }
  }

  function fail(reason) {
    trace('stream fail', reason);
    keepPartial();
    const sock = ws;
    ws = null;
    drop(sock);
    stopAudio();
    queue = [];
    if (!wantOn) return;
    wantOn = false;
    onFail?.(reason);
  }

  function onMessage(sock, event) {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    const m = readStreamMessage(msg);
    if (sock === closing) {
      if (m.kind === 'committed' || m.kind === 'error') {
        lastPartial = '';
        settleFinal(m.text);
        onInterim?.('');
        closing = null;
        drop(sock);
      } else if (m.kind === 'partial') lastPartial = m.text;
      return;
    }
    if (sock !== ws) return;
    if (m.kind !== 'partial') trace('stream msg', m.kind, m.error ?? '', (m.text ?? '').slice(0, 60));
    if (m.kind === 'started') {
      started = true;
      onState?.(paused ? 'paused' : 'listening');
    } else if (m.kind === 'partial') {
      lastPartial = m.text;
      onInterim?.(m.text);
    } else if (m.kind === 'committed') {
      lastPartial = '';
      settleFinal(m.text);
      if (!waiting) onInterim?.('');
    } else if (m.kind === 'error') {
      if (m.action === 'fallback') fail(m.error);
      else if (m.action === 'reconnect') reconnect();
    }
  }

  function openSocket(t, my) {
    started = false;
    sentFirst = false;
    const sock = new WebSocket(`${t.url}&token=${encodeURIComponent(t.token)}`);
    ws = sock;
    const timer = setTimeout(() => { if (ws === sock && !started && my === gen) fail('timeout'); }, OPEN_TIMEOUT_MS);
    sock.onopen = () => {
      trace('socket open');
      if (ws !== sock) return;
      while (queue.length) sendChunk(sock, queue.shift());
    };
    sock.onmessage = (e) => onMessage(sock, e);
    sock.onclose = (ev) => {
      trace('socket close', ev?.code, ev?.reason, 'started', started);
      clearTimeout(timer);
      if (sock === closing) { closing = null; keepPartial(); return; }
      if (ws !== sock) return;
      ws = null;
      if (!wantOn) return;
      // Closed before it began: streaming is not working here. Closed later: the line dropped.
      if (!started) fail('closed');
      else reconnect();
    };
    sock.onerror = () => { /* onclose follows */ };
  }

  async function reconnect() {
    keepPartial();
    const old = ws;
    ws = null;
    drop(old);
    if (!wantOn) return;
    const now = Date.now();
    reconnects = reconnects.filter((t) => now - t < 60_000);
    reconnects.push(now);
    if (reconnects.length > 3) { fail('unstable'); return; }
    const my = ++gen;
    try {
      const t = await fetchToken();
      if (my !== gen || !wantOn) return;
      openSocket(t, my);
    } catch (err) {
      if (my === gen) fail(err.status === 429 ? 'busy' : 'offline');
    }
  }

  async function begin() {
    const my = ++gen;
    onState?.('starting');
    const token = fetchToken().then((t) => ({ t }), (err) => ({ err }));
    try {
      await openAudio();
    } catch (err) {
      trace('open audio failed', err);
      stopAudio();
      if (my !== gen) return;
      wantOn = false;
      if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') onState?.('denied');
      else if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') onState?.('nomic');
      else onFail?.('audio');
      return;
    }
    if (my !== gen || !wantOn) { stopAudio(); return; }
    const { t, err } = await token;
    if (my !== gen || !wantOn) return;
    if (err) { fail(err.status === 429 ? 'busy' : 'token'); return; }
    openSocket(t, my);
  }

  function finish() {
    gen += 1;
    const sock = ws;
    ws = null;
    stopAudio();
    queue = [];
    if (sock && sock.readyState === WebSocket.OPEN && started) {
      // Ask for the last words at once instead of waiting for the silence timer.
      sendChunk(sock, new Int16Array(SAMPLE_RATE / 10).buffer, true);
      closing = sock;
      setTimeout(() => {
        if (closing !== sock) return;
        closing = null;
        drop(sock);
        keepPartial();
      }, FINAL_WAIT_MS);
    } else {
      drop(sock);
      keepPartial();
    }
  }

  // A dropped connection can leave the socket looking open; the browser's own signal is quicker.
  globalThis.addEventListener?.('offline', () => { if (wantOn && ws) reconnect(); });

  return {
    get on() { return wantOn; },
    start() {
      if (wantOn) return;
      wantOn = true;
      paused = false;
      reconnects = [];
      trace('stream start', lang, 'standalone', Boolean(globalThis.navigator?.standalone), globalThis.navigator?.userAgent ?? '');
      primeContext();
      begin();
    },
    stop() {
      wantOn = false;
      paused = false;
      finish();
      onState?.('idle');
    },
    setLang(next) {
      if (next === lang) return;
      lang = next;
      if (wantOn) { finish(); begin(); }
    },
    pause() {
      if (!wantOn) return;
      paused = true;
      onState?.('paused');
    },
    resume() {
      if (!wantOn || !paused) return;
      paused = false;
      onState?.(started ? 'listening' : 'starting');
    },
  };
}

/* ---------- one listener, either engine ---------- */

/**
 * @param {{ onInterim, onFinal, onState, onEngine?, pick? }} handlers
 * @param {{ stream?: boolean }} opts stream: the server can stream speech (it has a key)
 */
export function createListener(handlers, { stream = false } = {}) {
  const { onState, onEngine } = handlers;
  const canStream = stream && streamSupported;
  let blockedUntil = 0;
  let lang = 'en-IN';
  let engine = null;
  let current = null;

  const browser = speechSupported ? createBrowserListener(handlers) : null;
  const streamer = canStream ? createStreamListener({ ...handlers, onFail: fallBack }) : null;

  function use(name) {
    engine = name;
    current = name === 'stream' ? streamer : browser;
    current?.setLang(lang);
    onEngine?.(name);
  }

  function fallBack(reason) {
    trace('fall back to browser engine', reason, 'has browser', Boolean(browser));
    blockedUntil = Date.now() + STREAM_PAUSE_MS;
    if (browser) {
      use('browser');
      browser.start();
    } else {
      onState?.('error', reason);
    }
  }

  const supported = Boolean(browser || streamer);
  if (!supported) onState?.('unsupported');

  return {
    supported,
    get engine() { return engine; },
    get on() { return Boolean(current?.on); },
    start() {
      if (!supported) return;
      use(streamer && Date.now() >= blockedUntil ? 'stream' : (browser ? 'browser' : 'stream'));
      current.start();
    },
    stop() { current?.stop(); },
    toggle() { if (this.on) this.stop(); else this.start(); },
    setLang(next) {
      lang = next;
      current?.setLang(next);
    },
    pause() { current?.pause(); },
    resume() { current?.resume(); },
  };
}

/* ---------- speech out ---------- */

let voices = [];
function loadVoices() {
  try { voices = speechSynthesis.getVoices(); } catch { voices = []; }
}
if (globalThis.speechSynthesis) {
  loadVoices();
  speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}

export const canSpeak = Boolean(globalThis.speechSynthesis && globalThis.SpeechSynthesisUtterance);

function pickVoice(langCode) {
  if (!voices.length) loadVoices();
  const base = langCode.split('-')[0];
  return voices.find((v) => v.lang === langCode)
    || voices.find((v) => v.lang?.replace('_', '-') === langCode)
    || voices.find((v) => v.lang?.startsWith(base) && /IN/i.test(v.lang))
    || voices.find((v) => v.lang?.startsWith(base))
    || null;
}

// Speaks text; resolves when finished (or at once when speech out is missing).
export function speak(text, langCode) {
  return new Promise((resolve) => {
    if (!canSpeak || !text) return resolve(false);
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = langCode;
      const v = pickVoice(langCode);
      if (v) u.voice = v;
      u.rate = 0.95;
      u.onend = () => resolve(true);
      u.onerror = () => resolve(false);
      speechSynthesis.speak(u);
    } catch {
      resolve(false);
    }
  });
}
