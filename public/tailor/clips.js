// The earphone voice: pre-made clips from one audio sprite per language.
//
// unlock() must run inside a tap ("Start measuring"): it makes the audio context and plays a
// moment of silence, which is what iPhone needs before it lets a page make sound. load(lang)
// fetches and decodes the sprite once. say(names, { key }) queues one sequence of clips; they
// play back to back on the audio clock. One sequence plays at a time; a newer sequence with the
// same key (the same field) replaces one still waiting.

const shared = {
  ctx: null,
  sprites: new Map(), // lang -> Promise<{ buffer, index, shift }>
};

/** Every sequence played, for the echo guard and for checks in a test browser. */
export const played = [];
globalThis.__clipLog = played;

function context() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  if (!shared.ctx || shared.ctx.state === 'closed') shared.ctx = new AC({ latencyHint: 'interactive' });
  return shared.ctx;
}

/** Call from a tap. Safe to call again. */
export function unlock() {
  const ctx = context();
  if (!ctx) return false;
  try {
    const b = ctx.createBuffer(1, 1, ctx.sampleRate);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
  } catch { /* nothing to unlock */ }
  ctx.resume?.().catch(() => {});
  return true;
}

/** After an earphone is pulled out or the phone comes back: wake the audio path. */
export async function revive() {
  const ctx = context();
  if (!ctx) return;
  if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* needs a tap */ } }
}

/** Fetch and decode a language's sprite once. Resolves null when it cannot be had. */
export function load(lang) {
  const l = String(lang).startsWith('hi') ? 'hi' : 'en';
  if (!shared.sprites.has(l)) {
    const p = (async () => {
      const ctx = context();
      if (!ctx) return null;
      const index = await (await fetch(`/clips/${l}.json`)).json();
      const bytes = await (await fetch(`/clips/${index.file}`)).arrayBuffer();
      const buffer = await new Promise((resolve, reject) => {
        // Older Safari only has the callback form.
        const r = ctx.decodeAudioData(bytes, resolve, reject);
        r?.then?.(resolve, reject);
      });
      // A decoder that does not drop the encoder's lead-in makes the file a little longer than
      // written; every clip then starts that much later. Within 0.1 s it is that; beyond, ignore.
      const extra = buffer.duration - index.total;
      const shift = extra > 0.001 && extra < 0.1 ? extra : 0;
      return { buffer, index, shift };
    })().catch((err) => {
      shared.sprites.delete(l);
      console.warn('clips not loaded', err);
      return null;
    });
    shared.sprites.set(l, p);
  }
  return shared.sprites.get(l);
}

/**
 * One player: one sequence at a time.
 * @param {{ lang: () => string, onStart?: (item) => void, onEnd?: (item) => void }} opts
 */
export function createPlayer({ lang, onStart, onEnd } = {}) {
  const queue = [];
  let current = null; // { item, sources, timer }

  function next() {
    if (current || !queue.length) return;
    const item = queue.shift();
    current = { item, sources: [], timer: null };
    start(current);
  }

  async function start(run) {
    const { item } = run;
    const sprite = await load(item.lang);
    if (current !== run) return;
    const ctx = context();
    let total = 0;
    if (sprite && ctx) {
      if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* still locked */ } }
      let t = ctx.currentTime + 0.03;
      const t0 = t;
      for (const name of item.names) {
        const c = sprite.index.clips[name];
        if (!c) continue;
        const src = ctx.createBufferSource();
        src.buffer = sprite.buffer;
        src.connect(ctx.destination);
        src.start(t, c.start + sprite.shift, c.len);
        run.sources.push(src);
        t += c.len;
      }
      total = t - t0;
    }
    const now = performance.now();
    item.start = now;
    item.end = now + total * 1000 + 30;
    played.push({ names: item.names, text: item.text, key: item.key, start: item.start, end: item.end });
    if (played.length > 200) played.splice(0, played.length - 200);
    onStart?.(item);
    run.timer = setTimeout(() => finish(run), Math.max(0, item.end - now));
  }

  function finish(run) {
    if (current !== run) return;
    current = null;
    onEnd?.(run.item);
    next();
  }

  return {
    /**
     * @param {string[]} names clip names (from core/speakplan)
     * @param {{ key?: string, text?: string, lang?: string }} [opts] key: a newer sequence with the
     *   same key replaces a waiting one. text: what it says, for the caption and the echo guard
     */
    say(names, { key = null, text = '', lang: l, ...extra } = {}) {
      if (!names?.length) return;
      const item = { ...extra, names, key, text, lang: l || lang?.() || 'en' };
      const at = key ? queue.findIndex((q) => q.key === key) : -1;
      if (at >= 0) queue[at] = item;
      else queue.push(item);
      next();
    },
    /** Stop at once and forget what was waiting. */
    cancel() {
      queue.length = 0;
      const run = current;
      current = null;
      if (run) {
        clearTimeout(run.timer);
        for (const s of run.sources) { try { s.stop(); } catch { /* already done */ } }
        onEnd?.(run.item);
      }
    },
    get busy() { return Boolean(current) || queue.length > 0; },
  };
}
