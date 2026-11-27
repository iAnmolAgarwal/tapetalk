// Speech in (continuous recognition) and speech out (reading the card back).

const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

export const speechSupported = Boolean(Recognition);

// States: idle, listening, paused, denied, nomic, unsupported, error
export function createListener({ onInterim, onFinal, onState }) {
  let rec = null;
  let wantOn = false;
  let paused = false;
  let lang = 'en-IN';
  let restarts = [];
  let restartTimer = null;
  let lastState = 'idle';

  const setState = (state, detail = '') => { lastState = state; onState?.(state, detail); };

  if (!Recognition) {
    setState('unsupported');
    return { supported: false, start() {}, stop() {}, toggle() {}, setLang() {}, pause() {}, resume() {}, get on() { return false; } };
  }

  function build() {
    const r = new Recognition();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;

    r.onstart = () => setState('listening');
    r.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) {
          const clean = text.trim();
          if (clean) onFinal?.(clean);
        } else {
          interim += text;
        }
      }
      onInterim?.(interim.trim());
    };
    r.onerror = (event) => {
      const code = event.error;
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
    supported: true,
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
    toggle() { if (wantOn) this.stop(); else this.start(); },
    setLang(next) {
      lang = next;
      if (wantOn && rec) {
        // Restart with the new language; onend will begin a fresh session.
        try { rec.abort(); } catch { /* ignore */ }
      }
    },
    // Used while the card is read aloud, so the mic does not hear the speaker.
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
