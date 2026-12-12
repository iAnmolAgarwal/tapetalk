#!/usr/bin/env node
/**
 * Hears the sprites back: sends each language's sprite to ElevenLabs speech to
 * text once, places every recognised word in the clip it falls in, and prints
 * the clips whose words did not come back as expected. A listening aid, not a
 * test: the owner still listens to the Hindi numbers once.
 *
 *   ELEVENLABS_API_KEY=... node tools/check-clips.mjs [--lang hi]
 */

import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenize, parseNumber } from '../src/core/numbers.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const LANGS = args.includes('--lang') ? [args[args.indexOf('--lang') + 1]] : ['en', 'hi'];

/** A comparable form: numbers as values, other words lower-case, punctuation gone. */
function norm(text) {
  const toks = tokenize(String(text).replace(/[.,।?!]/g, ' '));
  const out = [];
  for (let i = 0; i < toks.length;) {
    const n = parseNumber(toks, i);
    if (n && n.next > i) { out.push(String(n.value)); i = n.next; continue; }
    out.push(toks[i].key ?? toks[i].text ?? String(toks[i]));
    i += 1;
  }
  return out.join(' ');
}

for (const lang of LANGS) {
  const index = JSON.parse(await readFile(join(ROOT, 'public', 'clips', `${lang}.json`), 'utf8'));
  const audio = await readFile(join(ROOT, 'public', 'clips', index.file));
  const fd = new FormData();
  fd.append('model_id', 'scribe_v1');
  fd.append('language_code', lang);
  fd.append('timestamps_granularity', 'word');
  fd.append('file', new Blob([audio]), index.file);
  const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY }, body: fd });
  if (!res.ok) throw new Error(`speech to text ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const { text = '' } = await res.json();
  // Line up what was heard with what was written (longest common run of words); timestamps on a
  // long file drift, the order does not.
  const clips = Object.entries(index.clips);
  const want = clips.flatMap(([name, c]) => (name.startsWith('n.') ? name.slice(2) : norm(c.text)).split(' ').filter(Boolean).map((w) => ({ w, name })));
  const got = norm(text.replace(/(\d),(\d)/g, '$1$2')).split(' ').filter(Boolean);
  const L = Array.from({ length: want.length + 1 }, () => new Uint16Array(got.length + 1));
  for (let i = want.length - 1; i >= 0; i--) {
    for (let j = got.length - 1; j >= 0; j--) {
      L[i][j] = want[i].w === got[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
  }
  const missed = new Map();
  for (let i = 0, j = 0; i < want.length;) {
    if (j < got.length && want[i].w === got[j]) { i += 1; j += 1; }
    else if (j < got.length && L[i][j + 1] >= L[i + 1][j]) j += 1;
    else { missed.set(want[i].name, [...(missed.get(want[i].name) ?? []), want[i].w]); i += 1; }
  }
  let bad = 0;
  for (const [name, words] of missed) {
    bad += 1;
    console.log(`${lang} ${name.padEnd(22)} wanted "${index.clips[name].text}"  missing: ${words.join(' ')}`);
  }
  console.log(`${lang}: ${clips.length - bad} of ${clips.length} clips heard as written`);
}
