import { FIELDS, GARMENTS } from '../core/garments.js';
import { COMMAND_WORDS } from '../core/parse.js';
import { HttpError } from './validate.js';

export const MAX_AUDIO = 2 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 15_000;
const DEFAULT_BASE_URL = 'https://api.elevenlabs.io';
const DEFAULT_MODEL = 'scribe_v3';
// The second listen keeps number words as spoken ("साढ़े चालीस"), which the live stream turns into wrong digits.
const DEFAULT_VERIFY_MODEL = 'scribe_v2';
const VERIFY_TIMEOUT_MS = 2500;
const OPENAI_TRANSCRIBE_URL = 'https://api.openai.com/v1/audio/transcriptions';
const OPENAI_TRANSCRIBE_MODEL = 'gpt-4o-transcribe';
const VERIFY_HINT = {
  hi: 'दर्ज़ी के नाप: सीना, कमर, कंधा, लंबाई, आस्तीन। साढ़े चालीस, सवा बयालीस, पौने अठारह, डेढ़, ढाई।',
  en: 'Tailor measurements: chest, waist, shoulder, length, sleeve. Forty and a half, thirty two and a quarter.',
};
const DEFAULT_DAILY_LIMIT = 20000;

const AUDIO_TYPES = new Map([
  ['audio/webm', 'webm'], ['audio/mp4', 'mp4'], ['audio/ogg', 'ogg'], ['audio/wav', 'wav'],
]);

// Most-said first, because the key term list is capped and more garments push the tail off:
// "half", "inch" and the tens are in almost every size; the small numbers come later.
const ENGLISH_NUMBERS = [
  'half', 'inch', 'twenty', 'thirty', 'forty', 'fifty', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen',
  'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'one', 'two', 'three', 'four', 'five', 'six',
  'seven', 'eight', 'nine', 'zero',
];

// The API takes at most 50 characters and 5 words per key term and none of these characters.
const BAD_CHARS = /[<>{}[\]\\]/;
const usable = (term) => term.length <= 50 && term.split(/\s+/).length <= 5 && !BAD_CHARS.test(term);

// Hindi words said in almost every order, put right after the names so the cap never cuts
// them: the fractions (saadhe 17 is 17.5), the commonest other names of fields, and money.
const HINDI_FIRST = ['साढ़े', 'सवा', 'पौने', 'डेढ़', 'ढाई', 'आधा', 'इंच', 'तीरा', 'आस्तीन', 'सीना', 'बांह', 'एडवांस', 'जमा'];

/** Keywords that start a statement, besides the field and garment names. */
const KEYWORDS = { en: ['customer', 'delivery', 'note', 'whatsapp'], hi: ['customer', 'delivery', 'note', 'whatsapp', 'ग्राहक', 'डिलीवरी', 'नोट'] };

/**
 * Measurement vocabulary used to bias the recogniser, most important first,
 * because the list is capped at 100 terms (longer lists are billed at a
 * higher minimum): every field's and garment's own name, then the command
 * words, then the number words a tailor says, then the other spoken forms
 * from the parser's own tables.
 * @param {'en'|'hi'} lang
 * @returns {string[]}
 */
export function keyterms(lang) {
  const words = [];
  const add = (list) => { for (const w of list) if (usable(w)) words.push(w); };
  const latin = (w) => /^[\x20-\x7e]+$/.test(w);
  const devanagari = (w) => /[ऀ-ॿ]/.test(w);
  const pick = lang === 'hi' ? (w) => latin(w) || devanagari(w) : latin;
  for (const x of [...Object.values(FIELDS), ...Object.values(GARMENTS)]) {
    add(lang === 'hi' ? [x.label.en.toLowerCase(), x.label.hi] : [x.label.en.toLowerCase()]);
  }
  if (lang === 'hi') add(HINDI_FIRST);
  for (const list of Object.values(COMMAND_WORDS)) {
    add(lang === 'hi' ? [...list.filter(latin).slice(0, 1), ...list.filter(devanagari).slice(0, 1)] : list.filter(latin).slice(0, 3));
  }
  add(KEYWORDS[lang === 'hi' ? 'hi' : 'en']);
  add(ENGLISH_NUMBERS);
  for (const f of Object.values(FIELDS)) add(f.synonyms.filter(pick));
  for (const g of Object.values(GARMENTS)) add(g.synonyms.filter(pick));
  return [...new Set(words)].slice(0, 100);
}

/** Per-app limiter state: requests per client in a sliding window, plus a daily total. */
export function createTranscribeState() {
  return { day: '', count: 0 };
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
  if (!takeDailySlot(state, config.transcribeDailyLimit ?? DEFAULT_DAILY_LIMIT, now)) {
    req.resume();
    return [503, { error: 'daily limit reached', engine: 'browser' }];
  }

  const audio = await readAudio(req);
  if (!audio.length) throw new HttpError(400, 'Empty audio');

  // verify=1: a second listen to one finished sentence, on the model that keeps number words.
  const verify = url.searchParams.get('verify') === '1';
  const fetchFn = config.transcribeFetch || fetch;
  const form = new FormData();
  form.append('model_id', verify ? (config.elevenLabsVerifyModel || DEFAULT_VERIFY_MODEL) : (config.elevenLabsModel || DEFAULT_MODEL));
  form.append('language_code', lang);
  form.append('tag_audio_events', 'false');
  form.append('timestamps_granularity', 'none');
  for (const term of keyterms(lang)) form.append('keyterms', term);
  form.append('file', new Blob([audio], { type }), `speech.${ext}`);

  let failure;
  try {
    const upstream = await fetchFn(`${config.elevenLabsBaseUrl || DEFAULT_BASE_URL}/v1/speech-to-text`, {
      method: 'POST',
      headers: { 'xi-api-key': config.elevenLabsKey },
      body: form,
      signal: AbortSignal.timeout(verify ? VERIFY_TIMEOUT_MS : UPSTREAM_TIMEOUT_MS),
    });
    if (!upstream.ok) {
      await upstream.arrayBuffer().catch(() => {});
      failure = new HttpError(502, `Speech service error (${upstream.status})`);
    } else {
      const data = await upstream.json().catch(() => null);
      if (!data) failure = new HttpError(502, 'Speech service sent an unreadable reply');
      else if (typeof data.text !== 'string') failure = new HttpError(502, 'Speech service sent no text');
      else return [200, { text: data.text.trim(), engine: 'elevenlabs' }];
    }
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    failure = new HttpError(502, timedOut ? 'Speech service timed out' : 'Speech service unreachable');
  }

  // The second listener, when a key for it is set.
  if (verify && config.openaiKey) {
    try {
      const alt = new FormData();
      alt.append('model', config.openaiTranscribeModel || OPENAI_TRANSCRIBE_MODEL);
      alt.append('language', lang);
      alt.append('prompt', VERIFY_HINT[lang]);
      alt.append('file', new Blob([audio], { type }), `speech.${ext}`);
      const res = await fetchFn(config.openaiTranscribeUrl || OPENAI_TRANSCRIBE_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${config.openaiKey}` },
        body: alt,
        signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
      });
      const data = res.ok ? await res.json().catch(() => null) : null;
      if (typeof data?.text === 'string') return [200, { text: data.text.trim(), engine: 'openai' }];
      if (!res.ok) await res.arrayBuffer().catch(() => {});
    } catch { /* the first failure is the one reported */ }
  }
  throw failure;
}

// ---------------------------------------------------------------------------
// Streaming speech: a single-use token so the page can open the realtime
// socket itself while the API key stays on the server.
// ---------------------------------------------------------------------------

const DEFAULT_REALTIME_MODEL = 'scribe_v2_realtime';
/** The service's tokens expire 15 minutes after they are made and work once. */
const TOKEN_LIFETIME_S = 15 * 60;
/** Longest session one token opens; the page asks for a new token after that. */
export const SESSION_MAX_S = 10 * 60;
/** Realtime sessions accept at most 1000 characters of key terms in all. */
const REALTIME_KEYTERM_CHARS = 1000;
export const REALTIME_SAMPLE_RATE = 16_000;

/**
 * Key terms for a realtime session: every field's and garment's own name
 * first (so none is cut off by the cap), then the upload list, kept within
 * the realtime limits of 100 terms and 1000 characters.
 * @param {'en'|'hi'} lang
 * @returns {string[]}
 */
export function realtimeKeyterms(lang) {
  const names = [...Object.values(FIELDS), ...Object.values(GARMENTS)]
    .flatMap((x) => (lang === 'hi' ? [x.label.en.toLowerCase(), x.label.hi] : [x.label.en.toLowerCase()]))
    .filter(usable);
  const out = [];
  let total = 0;
  for (const term of new Set([...names, ...keyterms(lang)])) {
    if (out.length >= 100 || total + term.length > REALTIME_KEYTERM_CHARS) break;
    out.push(term);
    total += term.length;
  }
  return out;
}

/** The socket address with every setting except the token, which the page adds. */
export function realtimeUrl(config, lang) {
  const base = (config.elevenLabsBaseUrl || DEFAULT_BASE_URL).replace(/^http/, 'ws').replace(/\/+$/, '');
  const q = new URLSearchParams({
    model_id: config.elevenLabsRealtimeModel || DEFAULT_REALTIME_MODEL,
    audio_format: `pcm_${REALTIME_SAMPLE_RATE}`,
    language_code: lang,
    commit_strategy: 'vad',
    vad_silence_threshold_secs: '0.8',
  });
  for (const term of realtimeKeyterms(lang)) q.append('keyterms', term);
  return `${base}/v1/speech-to-text/realtime?${q}`;
}

/**
 * POST /api/speech-token?lang=en|hi: `{ token, expiresIn, model, url, sampleRate }`.
 * Counts against the same daily limit as /api/transcribe.
 * Returns [status, payload].
 */
export async function handleSpeechToken(req, url, config, state) {
  req.resume();
  if (!config.elevenLabsKey) return [503, { error: 'key not set', engine: 'browser' }];
  const lang = url.searchParams.get('lang') === 'hi' ? 'hi' : 'en';
  const now = Date.now();
  if (!takeDailySlot(state, config.transcribeDailyLimit ?? DEFAULT_DAILY_LIMIT, now)) {
    return [503, { error: 'daily limit reached', engine: 'browser' }];
  }

  const base = config.elevenLabsBaseUrl || DEFAULT_BASE_URL;
  let upstream;
  try {
    upstream = await fetch(`${base}/v1/single-use-token/realtime_scribe?max_session_duration_seconds=${SESSION_MAX_S}`, {
      method: 'POST',
      headers: { 'xi-api-key': config.elevenLabsKey },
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
  const data = await upstream.json().catch(() => null);
  if (typeof data?.token !== 'string' || !data.token) throw new HttpError(502, 'Speech service sent no token');
  return [200, {
    token: data.token,
    expiresIn: TOKEN_LIFETIME_S,
    model: config.elevenLabsRealtimeModel || DEFAULT_REALTIME_MODEL,
    url: realtimeUrl(config, lang),
    sampleRate: REALTIME_SAMPLE_RATE,
    maxSession: SESSION_MAX_S,
  }];
}
