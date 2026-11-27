import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, loadConfig } from '../../src/server/index.js';
import { keyterms } from '../../src/server/transcribe.js';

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

/** A local stand-in for the speech service: records each request and answers with `reply`. */
async function stub(reply) {
  const seen = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const form = await new Response(raw, { headers: { 'content-type': req.headers['content-type'] } }).formData();
    seen.push({ method: req.method, url: req.url, key: req.headers['xi-api-key'], form });
    const [status, body] = reply(seen.length);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  closers.push(() => new Promise((r) => server.close(r)));
  return { seen, url: `http://127.0.0.1:${server.address().port}` };
}

const send = (base, body, { type = 'audio/webm', lang = 'en', headers = {} } = {}) =>
  fetch(`${base}/api/transcribe?lang=${lang}`, { method: 'POST', headers: { 'Content-Type': type, ...headers }, body });

after(async () => {
  for (const close of closers) await close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

test('no key: 503 and the browser engine', async () => {
  const base = await start({});
  const res = await send(base, Buffer.from('abc'));
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'key not set', engine: 'browser' });
});

test('config reflects the key', async () => {
  const on = await start({ elevenLabsKey: 'k' });
  assert.deepEqual(await (await fetch(on + '/api/config')).json(),
    { shopName: 'Test Shop', speech: 'elevenlabs', optionalKeys: { ELEVENLABS_API_KEY: true } });
  const off = await start({});
  assert.deepEqual(await (await fetch(off + '/api/config')).json(),
    { shopName: 'Test Shop', speech: 'browser', optionalKeys: { ELEVENLABS_API_KEY: false } });
});

test('loadConfig reads the key, base url and daily limit', () => {
  const c = loadConfig({ ELEVENLABS_API_KEY: 'k', ELEVENLABS_BASE_URL: 'http://x', TRANSCRIBE_DAILY_LIMIT: '5' });
  assert.equal(c.elevenLabsKey, 'k');
  assert.equal(c.elevenLabsBaseUrl, 'http://x');
  assert.equal(c.transcribeDailyLimit, 5);
  assert.equal(loadConfig({}).transcribeDailyLimit, 2000);
});

test('oversized audio: 413, even though the JSON cap is smaller', async () => {
  const base = await start({ elevenLabsKey: 'k' });
  const res = await send(base, Buffer.alloc(2 * 1024 * 1024 + 10));
  assert.equal(res.status, 413);
});

test('audio between 100 KB and 2 MB is accepted and forwarded with the expected fields', async () => {
  const up = await stub(() => [200, { text: ' chest forty ', language_code: 'en' }]);
  const base = await start({ elevenLabsKey: 'secret-key', elevenLabsBaseUrl: up.url });
  const res = await send(base, Buffer.alloc(300 * 1024, 1), { lang: 'hi', type: 'audio/webm;codecs=opus' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { text: 'chest forty', engine: 'elevenlabs' });

  const [req] = up.seen;
  assert.equal(req.method, 'POST');
  assert.equal(req.url, '/v1/speech-to-text');
  assert.equal(req.key, 'secret-key');
  assert.equal(req.form.get('model_id'), 'scribe_v3');
  assert.equal(req.form.get('language_code'), 'hi');
  const file = req.form.get('file');
  assert.equal(file.size, 300 * 1024);
  assert.equal(file.type, 'audio/webm');
  const terms = req.form.getAll('keyterms');
  assert.ok(terms.length > 20 && terms.length <= 100);
  for (const word of ['chest', 'waist', 'sleeve', 'shoulder', 'forty']) assert.ok(terms.includes(word), word);
  assert.ok(terms.includes('छाती'), 'Hindi field word in hi mode');
});

test('every field and garment name and the command words are in the key terms, in both languages', async () => {
  const { FIELDS, GARMENTS } = await import('../../src/core/garments.js');
  for (const lang of ['en', 'hi']) {
    const terms = keyterms(lang);
    assert.ok(terms.length <= 100);
    for (const x of [...Object.values(FIELDS), ...Object.values(GARMENTS)]) {
      assert.ok(terms.includes(x.label.en.toLowerCase()), `${lang}: ${x.id}`);
      if (lang === 'hi') assert.ok(terms.includes(x.label.hi), `hi: ${x.label.hi}`);
    }
    assert.ok(terms.includes('inseam'), lang);
    for (const w of ['save', 'send', 'new customer', 'same as last time', 'undo', 'read back', 'delivery', 'note']) assert.ok(terms.includes(w), `${lang}: ${w}`);
    for (const w of ['forty', 'half', 'inch']) assert.ok(terms.includes(w), `${lang}: ${w}`);
  }
});

test('english mode sends no Devanagari key terms', () => {
  assert.ok(keyterms('en').every((t) => /^[\x20-\x7e]+$/.test(t)));
  assert.ok(keyterms('hi').some((t) => /[ऀ-ॿ]/.test(t)));
});

test('unsupported audio type: 415', async () => {
  const base = await start({ elevenLabsKey: 'k' });
  assert.equal((await send(base, Buffer.from('abc'), { type: 'text/plain' })).status, 415);
});

test('only POST is allowed', async () => {
  const base = await start({ elevenLabsKey: 'k' });
  assert.equal((await fetch(base + '/api/transcribe')).status, 405);
});

test('upstream failure: 502 with a short message and no key', async () => {
  const up = await stub(() => [401, { detail: 'bad key secret-key' }]);
  const base = await start({ elevenLabsKey: 'secret-key', elevenLabsBaseUrl: up.url });
  const res = await send(base, Buffer.from('abc'));
  assert.equal(res.status, 502);
  const text = await res.text();
  assert.ok(!text.includes('secret-key'));
  assert.match(JSON.parse(text).error, /Speech service/);
});

test('unreachable upstream: 502', async () => {
  const base = await start({ elevenLabsKey: 'secret-key', elevenLabsBaseUrl: 'http://127.0.0.1:1' });
  const res = await send(base, Buffer.from('abc'));
  assert.equal(res.status, 502);
  assert.ok(!(await res.text()).includes('secret-key'));
});

test('rate limit: the 31st request in the window is 429, per client address', async () => {
  const up = await stub(() => [200, { text: 'ok' }]);
  const base = await start({ elevenLabsKey: 'k', elevenLabsBaseUrl: up.url, transcribeDailyLimit: 1000 });
  const h = { 'X-Forwarded-For': '203.0.113.7, 10.0.0.1' };
  for (let n = 0; n < 30; n += 1) assert.equal((await send(base, Buffer.from('abc'), { headers: h })).status, 200);
  assert.equal((await send(base, Buffer.from('abc'), { headers: h })).status, 429);
  assert.equal((await send(base, Buffer.from('abc'), { headers: { 'X-Forwarded-For': '203.0.113.8' } })).status, 200);
});

test('daily cap: after the limit the route answers 503 with the browser engine', async () => {
  const up = await stub(() => [200, { text: 'ok' }]);
  const base = await start({ elevenLabsKey: 'k', elevenLabsBaseUrl: up.url, transcribeDailyLimit: 2 });
  assert.equal((await send(base, Buffer.from('abc'), { headers: { 'X-Forwarded-For': '1.1.1.1' } })).status, 200);
  assert.equal((await send(base, Buffer.from('abc'), { headers: { 'X-Forwarded-For': '2.2.2.2' } })).status, 200);
  const res = await send(base, Buffer.from('abc'), { headers: { 'X-Forwarded-For': '3.3.3.3' } });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).engine, 'browser');
});
