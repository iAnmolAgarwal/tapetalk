import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, client, newShop } from './helpers.js';
import { loadConfig } from '../../src/server/index.js';

test('LEGACY_OPEN_ROUTES: unset hides the open routes but keeps speech open; on and off as before', () => {
  assert.equal(loadConfig({}).legacyOpenRoutes, false);
  assert.equal(loadConfig({}).openSpeech, true);
  for (const v of ['off', '0', 'false', 'no', 'OFF']) {
    assert.equal(loadConfig({ LEGACY_OPEN_ROUTES: v }).legacyOpenRoutes, false);
    assert.equal(loadConfig({ LEGACY_OPEN_ROUTES: v }).openSpeech, false);
  }
  assert.equal(loadConfig({ LEGACY_OPEN_ROUTES: 'on' }).legacyOpenRoutes, true);
  assert.equal(loadConfig({ LEGACY_OPEN_ROUTES: 'on' }).openSpeech, true);
  assert.equal(loadConfig({}).demoPage, false);
  assert.equal(loadConfig({ DEMO_PAGE: '1' }).demoPage, true);
});

test('default run: old open routes and the card page are gone; speech needs no sign-in', async () => {
  const env = await startApp();
  try {
    const c = client(env.base);
    for (const p of ['/api/customers/9876543210', '/api/orders?limit=1', '/card/1', '/demo']) {
      assert.equal((await c.get(p)).status, 404, p);
    }
    assert.equal((await c.post('/api/speech-token')).status, 503, 'no key: browser engine, no sign-in needed');
  } finally {
    await env.close();
  }
});

test('switch on: old open routes and the card page answer as before', async () => {
  const env = await startApp({ legacyOpenRoutes: true });
  try {
    const c = client(env.base);
    assert.equal((await c.get('/api/customers/9876543210')).status, 200);
    assert.equal((await c.get('/api/orders?limit=1')).status, 200);
    assert.equal((await c.get('/card/1')).status, 200);
    assert.equal((await c.post('/api/speech-token')).status, 503, 'no key: browser engine, no sign-in needed');
  } finally {
    await env.close();
  }
});

test('switch off: old routes are gone and speech needs a shop session', async () => {
  const env = await startApp({ legacyOpenRoutes: false });
  try {
    const c = client(env.base);
    for (const p of ['/api/customers/9876543210', '/api/orders', '/api/orders/1', '/api/customers/9876543210/last?garment=shirt', '/card/1']) {
      assert.equal((await c.get(p)).status, 404, p);
    }
    assert.equal((await c.post('/api/orders', {})).status, 404);
    assert.equal((await c.post('/api/speech-token')).status, 401);
    assert.equal((await c.post('/api/transcribe')).status, 401);
    const { c: signed } = await newShop(env.base);
    assert.equal((await signed.post('/api/speech-token')).status, 503, 'signed in: reaches the speech handler');
    assert.equal((await c.get('/api/health')).status, 200);
  } finally {
    await env.close();
  }
});

test('/demo page (DEMO_PAGE=1) is served with no-referrer and noindex', async () => {
  const env = await startApp({ demoPage: true });
  try {
    const res = await fetch(env.base + '/demo');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('x-robots-tag'), 'noindex');
    assert.match(await res.text(), /Try a demo shop/);
    assert.equal((await fetch(env.base + '/demo.js')).status, 200);
    assert.equal((await fetch(env.base + '/tailor/auth.js')).status, 200);
  } finally {
    await env.close();
  }
});

test('phone trace: the config says when the server keeps it, and the log route answers only then', async () => {
  assert.equal(loadConfig({}).clientLog, false);
  assert.equal(loadConfig({ CLIENT_LOG: '1' }).clientLog, true);
  const off = await startApp();
  const on = await startApp({ clientLog: true });
  try {
    assert.equal((await client(off.base).get('/api/config')).body.clientLog, false);
    assert.equal((await client(off.base).post('/api/client-log', 'x')).status, 404);
    assert.equal((await client(on.base).get('/api/config')).body.clientLog, true);
    const orig = console.log; console.log = () => {};
    try { assert.equal((await client(on.base).post('/api/client-log', 'x')).status, 200); } finally { console.log = orig; }
  } finally {
    await off.close();
    await on.close();
  }
});
