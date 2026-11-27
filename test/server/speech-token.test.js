import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, loadConfig } from '../../src/server/index.js';
import { realtimeKeyterms } from '../../src/server/transcribe.js';

const dirs = [];
const closers = [];

async function start(config) {
  const dir = mkdtempSync(join(tmpdir(), 'tapetalk-'));
  dirs.push(dir);
  const app = createApp({ port: 0, dataDir: dir, shopName: 'Test Shop', elevenLabsKey: '', ...config });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  closers.push(() => new Promise((r) => app.server.close(r)));
  return `http://127.0.0.1:${app.server.address().port}`;
}

/** A local stand-in for the token endpoint: records each request and answers with `reply`. */
async function stub(reply) {
  const seen = [];
  const server = createServer((req, res) => {
    req.resume();
    seen.push({ method: req.method, url: req.url, key: req.headers['xi-api-key'] });
    const [status, body] = reply(seen.length);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  closers.push(() => new Promise((r) => server.close(r)));
  return { seen, url: `http://127.0.0.1:${server.address().port}` };
}

const ask = (base, { lang = 'en', headers = {}, method = 'POST' } = {}) =>
  fetch(`${base}/api/speech-token?lang=${lang}`, { method, headers });

after(async () => {
  for (const close of closers) await close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

test('no key: 503 and the browser engine', async () => {
  const base = await start({});
  const res = await ask(base);
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'key not set', engine: 'browser' });
});

test('with a key: a single-use token and the socket address, never the key', async () => {
  const up = await stub(() => [200, { token: 'sutkn_abc' }]);
  const base = await start({ elevenLabsKey: 'secret-key', elevenLabsBaseUrl: up.url });
  const res = await ask(base);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(!text.includes('secret-key'));
  const body = JSON.parse(text);
  assert.equal(body.token, 'sutkn_abc');
  assert.equal(body.expiresIn, 900);
  assert.equal(body.model, 'scribe_v2_realtime');
  assert.equal(body.sampleRate, 16000);
  assert.equal(body.maxSession, 600);

  const [req] = up.seen;
  assert.equal(req.method, 'POST');
  assert.equal(req.url, '/v1/single-use-token/realtime_scribe?max_session_duration_seconds=600');
  assert.equal(req.key, 'secret-key');

  const ws = new URL(body.url);
  assert.equal(ws.protocol, 'ws:');
  assert.equal(ws.host, new URL(up.url).host);
  assert.equal(ws.pathname, '/v1/speech-to-text/realtime');
  const q = ws.searchParams;
  assert.equal(q.get('model_id'), 'scribe_v2_realtime');
  assert.equal(q.get('audio_format'), 'pcm_16000');
  assert.equal(q.get('language_code'), 'en');
  assert.equal(q.get('commit_strategy'), 'vad');
  assert.ok(q.getAll('keyterms').includes('inseam'));
  assert.equal(q.get('token'), null, 'the page adds the token itself');
});

test('the real service address is wss, and Hindi asks for hi with Devanagari key terms', async () => {
  const up = await stub(() => [200, { token: 't' }]);
  const base = await start({ elevenLabsKey: 'k', elevenLabsBaseUrl: up.url, elevenLabsRealtimeModel: 'scribe_v3_live' });
  const body = await (await ask(base, { lang: 'hi' })).json();
  assert.equal(body.model, 'scribe_v3_live');
  const q = new URL(body.url).searchParams;
  assert.equal(q.get('language_code'), 'hi');
  assert.equal(q.get('model_id'), 'scribe_v3_live');
  assert.ok(q.getAll('keyterms').some((t) => /[ऀ-ॿ]/.test(t)));

  const { realtimeUrl } = await import('../../src/server/transcribe.js');
  assert.match(realtimeUrl({}, 'en'), /^wss:\/\/api\.elevenlabs\.io\/v1\/speech-to-text\/realtime\?/);
});

test('realtime key terms stay within 100 terms and 1000 characters', () => {
  for (const lang of ['en', 'hi']) {
    const terms = realtimeKeyterms(lang);
    assert.ok(terms.length > 20 && terms.length <= 100, lang);
    assert.ok(terms.join('').length <= 1000, lang);
  }
});

test('only POST is allowed', async () => {
  const base = await start({ elevenLabsKey: 'k' });
  assert.equal((await ask(base, { method: 'GET' })).status, 405);
});

test('upstream refusal, missing token or no answer: 502 without the key', async () => {
  const refused = await stub(() => [401, { detail: 'bad key secret-key' }]);
  const empty = await stub(() => [200, { nope: true }]);
  const junk = await stub(() => [200, 'not json']);
  for (const url of [refused.url, empty.url, junk.url, 'http://127.0.0.1:1']) {
    const base = await start({ elevenLabsKey: 'secret-key', elevenLabsBaseUrl: url });
    const res = await ask(base);
    assert.equal(res.status, 502, url);
    const text = await res.text();
    assert.ok(!text.includes('secret-key'));
    assert.match(JSON.parse(text).error, /Speech service/);
  }
});

test('shares the per-visitor limit with /api/transcribe', async () => {
  const up = await stub(() => [200, { token: 't', text: 'ok' }]);
  const base = await start({ elevenLabsKey: 'k', elevenLabsBaseUrl: up.url, transcribeDailyLimit: 1000 });
  const h = { 'X-Forwarded-For': '203.0.113.9' };
  for (let n = 0; n < 30; n += 1) assert.equal((await ask(base, { headers: h })).status, 200);
  assert.equal((await ask(base, { headers: h })).status, 429);
  const upload = await fetch(`${base}/api/transcribe`, { method: 'POST', headers: { 'Content-Type': 'audio/webm', ...h }, body: 'abc' });
  assert.equal(upload.status, 429);
  assert.equal((await ask(base, { headers: { 'X-Forwarded-For': '203.0.113.10' } })).status, 200);
});

test('daily cap: 503 with the browser engine', async () => {
  const up = await stub(() => [200, { token: 't' }]);
  const base = await start({ elevenLabsKey: 'k', elevenLabsBaseUrl: up.url, transcribeDailyLimit: 2 });
  assert.equal((await ask(base, { headers: { 'X-Forwarded-For': '1.1.1.1' } })).status, 200);
  assert.equal((await ask(base, { headers: { 'X-Forwarded-For': '2.2.2.2' } })).status, 200);
  const res = await ask(base, { headers: { 'X-Forwarded-For': '3.3.3.3' } });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'daily limit reached', engine: 'browser' });
});

test('loadConfig reads the realtime model', () => {
  assert.equal(loadConfig({ ELEVENLABS_REALTIME_MODEL: 'scribe_v3_live' }).elevenLabsRealtimeModel, 'scribe_v3_live');
  assert.equal(loadConfig({}).elevenLabsRealtimeModel, '');
});
