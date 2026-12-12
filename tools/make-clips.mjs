#!/usr/bin/env node
/**
 * Makes the read-back clips: one audio sprite per language plus a JSON index.
 *
 *   ELEVENLABS_API_KEY=... node tools/make-clips.mjs            # ElevenLabs voice (preferred)
 *   node tools/make-clips.mjs --source say                     # macOS system voices, no key needed
 *   node tools/make-clips.mjs --lang hi --only n.41,f.chest     # a few clips, for a listen
 *
 * Output, per language: public/clips/<lang>.m4a (AAC, mono, 24 kHz) and
 * public/clips/<lang>.json { clips: { name: { start, len, text } } }, in seconds.
 * The clip list comes from src/core/speakplan.js (clipCatalog), so the app and
 * the sprite always agree on names. Needs ffmpeg on the PATH.
 *
 * Each clip is made once and cached (outside the repo) by voice, model, seed
 * and text, so a second run only fetches what changed. The key is read from
 * the environment and never written anywhere.
 */

import { mkdir, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipCatalog } from '../src/core/speakplan.js';

const run = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'clips');

// One voice and one seed for both languages: Monika Sogam ("Calm and Natural", a Hindi voice that
// also speaks clear Indian English), on the multilingual model. Chosen after a speech-to-text round
// trip of "chest, forty one, seventeen and a half" and "छाती, इकतालीस, साढ़े सत्रह, पौने पंद्रह".
const VOICE = { id: '1qEiC6qsybMkmnNdVMbK', name: 'Monika Sogam (ElevenLabs)' };
const MODEL = 'eleven_multilingual_v2';
const SEED = 7;
const SETTINGS = { stability: 0.6, similarity_boost: 0.8, style: 0, speed: 1.08 };
const SAY_VOICES = { en: 'Rishi', hi: 'Lekha' };

const RATE = 24000;
const GAP = 0.15; // silence between clips in the sprite, so a slightly early or late slice stays silent
const LEAD = 0.1;

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return acc;
}, []));
const SOURCE = args.source === 'say' ? 'say' : 'elevenlabs';
const LANGS = String(args.lang || 'en,hi').split(',');
const ONLY = args.only ? new Set(String(args.only).split(',')) : null;
const CACHE = args.cache || join(tmpdir(), 'tapetalk-clip-cache');
const CONCURRENCY = Number(args.concurrency || 4);

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** The words sent to the voice: a clip that is a whole thought ends with a stop. */
function spoken(name, text, lang) {
  let t = text;
  if (lang === 'en' && /^[a-z]/.test(t) && !name.startsWith('fr.')) t = t[0].toUpperCase() + t.slice(1);
  if (!/[.।?!]$/.test(t) && (name.startsWith('n.') || name.startsWith('f.') || name.startsWith('g.'))) t += lang === 'hi' ? '।' : '.';
  return t;
}

async function elevenlabs(text, lang, file) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error('ELEVENLABS_API_KEY is not set (or use --source say)');
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE.id}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, model_id: MODEL, seed: SEED, voice_settings: SETTINGS, language_code: lang }),
    });
    if (res.ok) {
      await writeFile(file, Buffer.from(await res.arrayBuffer()));
      return;
    }
    const body = (await res.text()).slice(0, 300);
    if ((res.status === 429 || res.status >= 500) && attempt < 4) { await sleep(3000 * (attempt + 1)); continue; }
    throw new Error(`text to speech ${res.status}: ${body}`);
  }
}

async function systemVoice(text, lang, file) {
  await run('say', ['-v', SAY_VOICES[lang], '-o', file, text]);
}

/** The clip's raw recording, from the cache or the voice. */
async function recording(name, text, lang) {
  const words = spoken(name, text, lang);
  const id = SOURCE === 'say' ? `say|${SAY_VOICES[lang]}` : `${VOICE.id}|${MODEL}|${SEED}|${JSON.stringify(SETTINGS)}`;
  const hash = createHash('sha256').update(`${id}|${lang}|${words}`).digest('hex').slice(0, 20);
  const file = join(CACHE, `${hash}.${SOURCE === 'say' ? 'aiff' : 'mp3'}`);
  if (!existsSync(file) || (await stat(file)).size < 200) {
    if (SOURCE === 'say') await systemVoice(words, lang, file);
    else await elevenlabs(words, lang, file);
  }
  return file;
}

async function decode(file) {
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength));
}

/** Cut the silence at both ends, even out the loudness, soften the edges so joins do not click. */
function tidy(samples) {
  const win = Math.round(RATE * 0.01);
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  if (peak === 0) return samples.slice(0, win);
  const thr = Math.max(peak * 0.02, 0.002);
  const loud = (i) => {
    let sum = 0;
    for (let j = i; j < Math.min(i + win, samples.length); j++) sum += samples[j] * samples[j];
    return Math.sqrt(sum / win) > thr;
  };
  let a = 0;
  while (a < samples.length && !loud(a)) a += win;
  let b = samples.length - win;
  while (b > a && !loud(b)) b -= win;
  const start = Math.max(0, a - Math.round(RATE * 0.02));
  const end = Math.min(samples.length, b + win + Math.round(RATE * 0.04));
  const out = samples.slice(start, end);

  let sum = 0;
  let n = 0;
  for (const s of out) if (Math.abs(s) > thr) { sum += s * s; n += 1; }
  const rms = Math.sqrt(sum / Math.max(1, n));
  let gain = 0.12 / Math.max(rms, 1e-4);
  let p = 0;
  for (const s of out) p = Math.max(p, Math.abs(s));
  gain = Math.min(gain, 0.92 / Math.max(p, 1e-4));
  const fade = Math.round(RATE * 0.006);
  for (let i = 0; i < out.length; i++) {
    let g = gain;
    if (i < fade) g *= i / fade;
    if (i > out.length - fade) g *= (out.length - i) / fade;
    out[i] *= g;
  }
  return out;
}

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
      done += 1;
      if (done % 25 === 0 || done === items.length) process.stdout.write(`  ${done}/${items.length}\r`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  process.stdout.write('\n');
  return out;
}

async function makeLanguage(lang) {
  const catalog = clipCatalog(lang);
  const names = Object.keys(catalog).filter((n) => !ONLY || ONLY.has(n));
  console.log(`${lang}: ${names.length} clips from ${SOURCE === 'say' ? `macOS voice ${SAY_VOICES[lang]}` : VOICE.name}`);
  const pieces = await pool(names, SOURCE === 'say' ? 2 : CONCURRENCY, async (name) => tidy(await decode(await recording(name, catalog[name], lang))));

  const gap = Math.round(RATE * GAP);
  let pos = Math.round(RATE * LEAD);
  const clips = {};
  names.forEach((name, i) => {
    clips[name] = { start: +(pos / RATE).toFixed(4), len: +(pieces[i].length / RATE).toFixed(4), text: catalog[name] };
    pos += pieces[i].length + gap;
  });
  const all = new Float32Array(pos);
  names.forEach((name, i) => all.set(pieces[i], Math.round(clips[name].start * RATE)));

  await mkdir(OUT, { recursive: true });
  const tmp = join(CACHE, `sprite-${lang}.wav`);
  await writeFile(tmp, wav(all));
  const sprite = join(OUT, `${lang}.m4a`);
  await run('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', sprite]);
  await rm(tmp, { force: true });

  // Read the sprite back: its decoded length should match what was written (AAC priming is in the edit list).
  const back = await decode(sprite);
  const total = +(all.length / RATE).toFixed(4);
  const index = {
    lang,
    source: SOURCE === 'say' ? `macOS say, ${SAY_VOICES[lang]}` : `${VOICE.name}, ${MODEL}, seed ${SEED}`,
    sampleRate: RATE,
    total,
    file: `${lang}.m4a`,
    clips,
  };
  await writeFile(join(OUT, `${lang}.json`), `${JSON.stringify(index)}\n`);
  const size = (await stat(sprite)).size;
  console.log(`${lang}: ${total}s, ${(size / 1024).toFixed(0)} KB; decodes to ${(back.length / RATE).toFixed(3)}s`);
}

await mkdir(CACHE, { recursive: true });
for (const lang of LANGS) await makeLanguage(lang);
