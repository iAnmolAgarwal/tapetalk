import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './helpers.js';
import { TTS_VOICE, TTS_MODEL } from '../../src/server/tts.js';

const post = (base, body, raw) => fetch(base + '/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: raw ?? JSON.stringify(body) });

function fakeEleven({ status = 200 } = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    if (status !== 200) return { ok: false, status, body: null };
    async function* body() { yield new Uint8Array([0xff, 0xf3, 1]); yield new Uint8Array([2, 3]); }
    return { ok: true, status: 200, body: body() };
  };
  return { fetch, calls };
}

test('/api/tts with no key is a 503 JSON answer', async () => {
  const env = await startApp({});
  try {
    const r = await post(env.base, { text: 'hello', lang: 'en' });
    assert.equal(r.status, 503);
    assert.equal((await r.json()).engine, 'browser');
  } finally { await env.close(); }
});

test('/api/tts streams audio, caps the text, caches repeated lines', async () => {
  const f = fakeEleven();
  const env = await startApp({ elevenLabsKey: 'test-k', ttsFetch: f.fetch });
  try {
    const r = await post(env.base, { text: 'लंबाई चालीस। ' + 'x'.repeat(400), lang: 'hi' });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'audio/mpeg');
    assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [0xff, 0xf3, 1, 2, 3]);
    assert.equal(f.calls.length, 1);
    assert.ok(f.calls[0].body.text.length <= 200);
    assert.equal(f.calls[0].body.model_id, TTS_MODEL);
    assert.equal(f.calls[0].body.language_code, 'hi');
    assert.ok(f.calls[0].url.includes(`/v1/text-to-speech/${TTS_VOICE}/stream`));
    assert.ok(!f.calls[0].url.includes('test-k'));
    assert.equal(f.calls[0].headers['xi-api-key'], 'test-k');
    const again = await post(env.base, { text: 'लंबाई चालीस। ' + 'x'.repeat(400), lang: 'hi' });
    assert.equal(again.headers.get('x-tts-cache'), 'hit');
    assert.equal((await again.arrayBuffer()).byteLength, 5);
    assert.equal(f.calls.length, 1);
    assert.equal((await post(env.base, { text: '  ' })).status, 400);
  } finally { await env.close(); }
});

test('/api/tts: TTS_VOICE_ID overrides the voice; an upstream error is a 502', async () => {
  const f = fakeEleven({ status: 401 });
  const env = await startApp({ elevenLabsKey: 'test-k', ttsFetch: f.fetch, ttsVoiceId: 'VOICE2' });
  try {
    const r = await post(env.base, { text: 'Next?', lang: 'en' });
    assert.equal(r.status, 502);
    assert.ok(f.calls[0].url.includes('/VOICE2/'));
  } finally { await env.close(); }
});

test('/api/tts has a per-network limit', async () => {
  const f = fakeEleven();
  const env = await startApp({ elevenLabsKey: 'test-k', ttsFetch: f.fetch, voiceLimits: { tts: [1, 60_000] } });
  try {
    assert.equal((await post(env.base, { text: 'one' })).status, 200);
    assert.equal((await post(env.base, { text: 'two' })).status, 429);
  } finally { await env.close(); }
});

test('/api/tts keeps clips on disk: a restart still answers from the folder', async () => {
  const { mkdtempSync, readdirSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'tapetalk-tts-'));
  const f = fakeEleven();
  const first = await startApp({ dataDir: dir, elevenLabsKey: 'test-k', ttsFetch: f.fetch });
  try {
    assert.equal((await post(first.base, { text: 'आगे बताइए।', lang: 'hi' })).status, 200);
    assert.equal(readdirSync(join(dir, 'tts-cache')).filter((n) => n.endsWith('.mp3')).length, 1);
  } finally { await first.close({ keep: true }); }
  const second = await startApp({ dataDir: dir, elevenLabsKey: 'test-k', ttsFetch: f.fetch });
  try {
    const r = await post(second.base, { text: 'आगे बताइए।', lang: 'hi' });
    assert.equal(r.headers.get('x-tts-cache'), 'hit');
    assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [0xff, 0xf3, 1, 2, 3]);
    assert.equal(f.calls.length, 1, 'no second request to ElevenLabs');
    // Another voice is another clip.
  } finally { await second.close({ keep: true }); }
  const third = await startApp({ dataDir: dir, elevenLabsKey: 'test-k', ttsFetch: f.fetch, ttsVoiceId: 'OTHER' });
  try {
    assert.equal((await post(third.base, { text: 'आगे बताइए।', lang: 'hi' })).headers.get('x-tts-cache'), 'miss');
  } finally { await third.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('the disk cache drops the oldest clips past its cap', async () => {
  const { mkdtempSync, readdirSync, rmSync, writeFileSync, utimesSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createTts } = await import('../../src/server/tts.js');
  const dir = mkdtempSync(join(tmpdir(), 'tapetalk-ttsc-'));
  for (let i = 0; i < 5; i++) {
    const p = join(dir, `clip${i}.mp3`);
    writeFileSync(p, 'x');
    utimesSync(p, new Date(1000 * (i + 1)), new Date(1000 * (i + 1)));
  }
  createTts({ key: 'k', cacheDir: dir, diskFiles: 3 });
  assert.deepEqual(readdirSync(dir).sort(), ['clip2.mp3', 'clip3.mp3', 'clip4.mp3']);
  rmSync(dir, { recursive: true, force: true });
});
