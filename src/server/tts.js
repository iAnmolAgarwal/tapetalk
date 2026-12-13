// Spoken replies: POST /api/tts { text, lang } streams ElevenLabs speech (mp3) through this
// server, so the key never reaches the phone. Lines the app says again and again are kept
// in a small memory cache and in a folder on disk (DATA_DIR/tts-cache), so fixed lines
// survive a restart and are answered without a new request.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, statSync, unlinkSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { clientAddress } from './auth.js';

export const TTS_MODEL = 'eleven_flash_v2_5';
// "Laura", the owner's pick; TTS_VOICE_ID overrides it.
export const TTS_VOICE = '3b8fXc91YHS1i2DYAlBQ';
export const MAX_TTS_TEXT = 200;
const CACHE_LINES = 100;
const CACHE_BYTES = 256 * 1024; // a longer clip is streamed but not kept
const UPSTREAM_MS = 8000;
export const DISK_FILES = 2000; // the folder keeps about this many clips, oldest dropped first
const PRUNE_EVERY = 50;
const BASE = 'https://api.elevenlabs.io';

function sendJson(res, status, payload) {
  const data = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(data), 'Cache-Control': 'no-store' });
  res.end(data);
}

/**
 * createTts({ key, voiceId, model, baseUrl, fetch, limiter, gate, cacheDir, diskFiles })
 * cacheDir: folder for clips on disk (none: memory only).
 * Returns { on, handle(req, res, body) }. handle writes the whole answer itself:
 * 200 audio/mpeg, 400 for no text, 401 when gate refuses, 429 over the limit, 503 with no
 * key, 502 when ElevenLabs fails before any audio.
 */
export function createTts({ key = '', voiceId = '', model = TTS_MODEL, baseUrl = '', fetch: fetchFn = globalThis.fetch, limiter = null, gate = null, cacheDir = '', diskFiles = DISK_FILES } = {}) {
  const voice = voiceId || TTS_VOICE;
  const base = (baseUrl || BASE).replace(/\/+$/, '');
  const cache = new Map(); // hash of voice+model+lang+text -> Buffer, oldest first
  let dir = '';
  if (cacheDir && key) {
    try {
      mkdirSync(cacheDir, { recursive: true });
      dir = cacheDir;
    } catch (err) {
      console.error(`tts cache folder not usable: ${err.message}`);
    }
  }
  let writes = 0;

  const fileOf = (k) => join(dir, `${k}.mp3`);
  const fromDisk = (k) => {
    if (!dir) return null;
    try {
      const buf = readFileSync(fileOf(k));
      const t = new Date();
      utimesSync(fileOf(k), t, t); // recently used clips are kept longest
      return buf;
    } catch {
      return null;
    }
  };
  // Drop the oldest clips once the folder holds more than diskFiles.
  const prune = () => {
    try {
      const files = readdirSync(dir).filter((f) => f.endsWith('.mp3'));
      if (files.length <= diskFiles) return;
      const aged = files.map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs })).sort((a, b) => a.t - b.t);
      for (const { f } of aged.slice(0, files.length - diskFiles)) unlinkSync(join(dir, f));
    } catch (err) {
      console.error(`tts cache prune failed: ${err.message}`);
    }
  };
  const toDisk = (k, buf) => {
    if (!dir) return;
    try {
      const tmp = `${fileOf(k)}.${process.pid}.tmp`;
      writeFileSync(tmp, buf);
      renameSync(tmp, fileOf(k));
      if (++writes % PRUNE_EVERY === 0) prune();
    } catch (err) {
      console.error(`tts cache write failed: ${err.message}`);
    }
  };
  if (dir) prune();

  const remember = (k, buf) => {
    cache.delete(k);
    cache.set(k, buf);
    while (cache.size > CACHE_LINES) cache.delete(cache.keys().next().value);
  };

  async function handle(req, res, body) {
    if (!key) return sendJson(res, 503, { error: 'Speech output is not set up', engine: 'browser' });
    try {
      gate?.(req);
    } catch (err) {
      return sendJson(res, err.status ?? 401, { error: err.message || 'Sign in first' });
    }
    const raw = body && typeof body === 'object' ? body.text : '';
    const text = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TTS_TEXT);
    if (!text) return sendJson(res, 400, { error: 'text is required' });
    const lang = body.lang === 'hi' || /[ऀ-ॿ]/.test(text) ? 'hi' : 'en';
    const k = createHash('sha256').update(`${voice}|${model}|${lang}|${text}`).digest('hex').slice(0, 40);

    const hit = cache.get(k) ?? fromDisk(k);
    if (hit) {
      remember(k, hit);
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': hit.length, 'Cache-Control': 'no-store', 'X-Tts-Cache': 'hit' });
      return res.end(hit);
    }

    const address = req ? clientAddress(req) : '';
    try {
      limiter?.check('tts', address);
      limiter?.hit('tts', address);
    } catch (err) {
      return sendJson(res, 429, { error: err.message });
    }

    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), UPSTREAM_MS);
    let up;
    try {
      up = await fetchFn(`${base}/v1/text-to-speech/${encodeURIComponent(voice)}/stream?output_format=mp3_22050_32&optimize_streaming_latency=3`, {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: model, language_code: lang }),
        signal: ctl.signal,
      });
    } catch {
      clearTimeout(timer);
      return sendJson(res, 502, { error: 'Speech output failed', engine: 'browser' });
    }
    if (!up.ok || !up.body) {
      clearTimeout(timer);
      return sendJson(res, 502, { error: `Speech output failed (${up.status})`, engine: 'browser' });
    }

    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-Tts-Cache': 'miss' });
    const parts = [];
    let size = 0;
    req?.on?.('close', () => { if (!res.writableEnded) ctl.abort(); });
    try {
      for await (const chunk of up.body) {
        const buf = Buffer.from(chunk);
        size += buf.length;
        if (size <= CACHE_BYTES) parts.push(buf);
        res.write(buf);
      }
      res.end();
      if (size > 0 && size <= CACHE_BYTES) {
        const buf = Buffer.concat(parts);
        remember(k, buf);
        toDisk(k, buf);
      }
    } catch {
      res.destroy();
    } finally {
      clearTimeout(timer);
    }
  }

  return { on: Boolean(key), voice, handle, cache, prune: () => dir && prune() };
}
