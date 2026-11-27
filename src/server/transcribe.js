import { FIELDS, GARMENTS } from '../core/garments.js';
import { HttpError } from './validate.js';

export const MAX_AUDIO = 2 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 15_000;
const DEFAULT_BASE_URL = 'https://api.elevenlabs.io';
const DEFAULT_MODEL = 'scribe_v3';
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX = 30;
const DEFAULT_DAILY_LIMIT = 2000;

const AUDIO_TYPES = new Map([
  ['audio/webm', 'webm'], ['audio/mp4', 'mp4'], ['audio/ogg', 'ogg'], ['audio/wav', 'wav'],
]);

const ENGLISH_NUMBERS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'thirty',
  'forty', 'fifty', 'half', 'inch',
];

// The API takes at most 50 characters and 5 words per key term and none of these characters.
const BAD_CHARS = /[<>{}[\]\\]/;
const usable = (term) => term.length <= 50 && term.split(/\s+/).length <= 5 && !BAD_CHARS.test(term);

/**
 * Measurement vocabulary used to bias the recogniser: field and garment words
 * from the parser's own tables, plus the number words a tailor says. Capped
 * at 100 terms because longer lists are billed at a higher minimum.
 * @param {'en'|'hi'} lang
 * @returns {string[]}
 */
export function keyterms(lang) {
  const words = [];
  const add = (list) => { for (const w of list) if (usable(w)) words.push(w); };
  const latin = (w) => /^[\x20-\x7e]+$/.test(w);
  const devanagari = (w) => /[ऀ-ॿ]/.test(w);
  const pick = lang === 'hi' ? (w) => latin(w) || devanagari(w) : latin;
  add(ENGLISH_NUMBERS);
  for (const f of Object.values(FIELDS)) add(f.synonyms.filter(pick));
  for (const g of Object.values(GARMENTS)) add(g.synonyms.filter(pick));
  return [...new Set(words)].slice(0, 100);
}

/** Per-app limiter state: requests per client in a sliding window, plus a daily total. */
export function createTranscribeState() {
  return { hits: new Map(), day: '', count: 0 };
}

export function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  const first = typeof fwd === 'string' ? fwd.split(',')[0].trim() : '';
  return first || req.socket.remoteAddress || 'unknown';
}

function takeRateSlot(state, ip, now) {
  const recent = (state.hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) {
    state.hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  state.hits.set(ip, recent);
  if (state.hits.size > 5000) {
    for (const [key, times] of state.hits) if (!times.some((t) => now - t < RATE_WINDOW_MS)) state.hits.delete(key);
  }
  return true;
}

function takeDailySlot(state, limit, now) {
  const day = new Date(now).toISOString().slice(0, 10);
  if (state.day !== day) {
    state.day = day;
    state.count = 0;
  }
  if (state.count >= limit) return false;
  state.count += 1;
  return true;
}

function readAudio(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_AUDIO) {
        // Answer first, then drop the connection, so the client sees the 413 and not a reset.
        req.res?.setHeader('Connection', 'close');
        req.res?.once('finish', () => req.destroy());
        req.removeAllListeners('data');
        reject(new HttpError(413, 'Audio too large (limit 2 MB)'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/**
 * POST /api/transcribe: raw audio in, `{ text, engine }` out. Returns [status, payload].
 * @param {import('node:http').IncomingMessage} req
 * @param {URL} url
 * @param {object} config
 * @param {ReturnType<typeof createTranscribeState>} state
 */
export async function handleTranscribe(req, url, config, state) {
  if (!config.elevenLabsKey) {
    req.resume();
    return [503, { error: 'key not set', engine: 'browser' }];
  }
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  const ext = AUDIO_TYPES.get(type);
  if (!ext) throw new HttpError(415, 'Content-Type must be audio/webm, audio/mp4, audio/ogg or audio/wav');
  const lang = url.searchParams.get('lang') === 'hi' ? 'hi' : 'en';

  const now = Date.now();
  if (!takeRateSlot(state, clientIp(req), now)) {
    req.resume();
    throw new HttpError(429, 'Too many requests, try again in a few minutes');
  }
  if (!takeDailySlot(state, config.transcribeDailyLimit ?? DEFAULT_DAILY_LIMIT, now)) {
    req.resume();
    return [503, { error: 'daily limit reached', engine: 'browser' }];
  }

  const audio = await readAudio(req);
  if (!audio.length) throw new HttpError(400, 'Empty audio');

  const form = new FormData();
  form.append('model_id', config.elevenLabsModel || DEFAULT_MODEL);
  form.append('language_code', lang);
  form.append('tag_audio_events', 'false');
  form.append('timestamps_granularity', 'none');
  for (const term of keyterms(lang)) form.append('keyterms', term);
  form.append('file', new Blob([audio], { type }), `speech.${ext}`);

  let upstream;
  try {
    upstream = await fetch(`${config.elevenLabsBaseUrl || DEFAULT_BASE_URL}/v1/speech-to-text`, {
      method: 'POST',
      headers: { 'xi-api-key': config.elevenLabsKey },
      body: form,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new HttpError(502, timedOut ? 'Speech service timed out' : 'Speech service unreachable');
  }
  if (!upstream.ok) {
    await upstream.arrayBuffer().catch(() => {});
    throw new HttpError(502, `Speech service error (${upstream.status})`);
  }
  let data;
  try {
    data = await upstream.json();
  } catch {
    throw new HttpError(502, 'Speech service sent an unreadable reply');
  }
  if (typeof data?.text !== 'string') throw new HttpError(502, 'Speech service sent no text');
  return [200, { text: data.text.trim(), engine: 'elevenlabs' }];
}
