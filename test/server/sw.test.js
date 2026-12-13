// The offline shell (public/sw.js), run in a small stand-in for a browser's worker:
// network first, the kept copy only when the network fails, never /api/, old caches dropped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://shop.example';

function worker({ online = () => true, body = (p) => `fresh ${p}`, door = () => 'shop' } = {}) {
  const handlers = {};
  const stores = new Map();
  const cacheOf = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return { put: async (k, v) => { m.set(typeof k === 'string' ? k : new URL(k.url).pathname, v); }, match: async (k) => m.get(k), delete: async (k) => m.delete(k) };
  };
  const caches = {
    open: async (n) => cacheOf(n),
    keys: async () => [...stores.keys()],
    delete: async (n) => stores.delete(n),
    match: async (k, { cacheName }) => stores.get(cacheName)?.get(k),
  };
  const fetched = [];
  const fetch = async (req) => {
    const url = new URL(typeof req === 'string' ? req : req.url, ORIGIN);
    fetched.push(url.pathname);
    if (!online()) throw new TypeError('Failed to fetch');
    const d = door(url.pathname);
    return { ok: true, type: 'basic', text: body(url.pathname), headers: { get: (k) => (k.toLowerCase() === 'x-tapetalk-door' ? d : null) }, clone() { return { ...this }; } };
  };
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (t, f) => { handlers[t] = f; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  class Request {
    constructor(u, init = {}) { this.url = new URL(u, ORIGIN).href; this.method = init.method ?? 'GET'; this.mode = init.mode ?? 'cors'; this.headers = new Map(Object.entries(init.headers ?? {})); }
  }
  vm.runInNewContext(SRC, { self, caches, fetch, Request, URL, Promise });
  async function run(type, extra = {}) {
    const waits = [];
    let responded = null;
    const ev = { ...extra, waitUntil: (p) => waits.push(p), respondWith: (p) => { responded = p; } };
    handlers[type](ev);
    const res = responded ? await responded : undefined;
    await Promise.all(waits);
    return { res, responded: Boolean(responded) };
  }
  const get = (path, init = {}) => run('fetch', { request: new Request(path, init) });
  return { run, get, stores, fetched, caches };
}

test('install keeps the shell; online loads always come from the network', async () => {
  let n = 0;
  const w = worker({ body: (p) => `v${n} ${p}` });
  await w.run('install');
  const kept = w.stores.get([...w.stores.keys()][0]);
  assert.ok(kept.has('/') && kept.has('/app.js') && kept.has('/core/parse.js'));
  n = 1;
  const page = await w.get('/', { mode: 'navigate' });
  assert.equal(page.res.text, 'v1 /');
  n = 2; // a new deploy
  assert.equal((await w.get('/app.js')).res.text, 'v2 /app.js', 'the next load gets the new file, not the kept one');
});

test('offline: the last copy opens the app', async () => {
  let up = true;
  const w = worker({ online: () => up });
  await w.run('install');
  await w.get('/', { mode: 'navigate' });
  up = false;
  assert.equal((await w.get('/?from=home', { mode: 'navigate' })).res.text, 'fresh /');
  assert.equal((await w.get('/styles.css')).res.text, 'fresh /styles.css');
  await assert.rejects(w.get('/not-kept.js'), /Failed to fetch/);
});

test('api, customer pages, other sites, non-GET and ranged requests are left alone', async () => {
  const w = worker();
  for (const [path, init] of [
    ['/api/shop/cards', {}], ['/api/config', {}], ['/r/abc', { mode: 'navigate' }], ['/c/receipt.js', {}],
    ['/me', { mode: 'navigate' }], ['/me/orders', { mode: 'navigate' }], ['/customer/app.js', {}], ['/customer.webmanifest', {}],
    ['/img/me-icon-180.png', {}],
    ['https://other.example/x.js', {}], ['/app.js', { method: 'POST' }], ['/clips/en.m4a', { headers: { range: 'bytes=0-' } }],
    ['/demo', { mode: 'navigate' }], ['/sw.js', {}],
  ]) {
    assert.equal((await w.get(path, init)).responded, false, path);
  }
  for (const s of w.stores.values()) for (const k of s.keys()) assert.ok(!k.startsWith('/api/'), k);
});

test('a new version drops the old caches when it takes over', async () => {
  const w = worker();
  await (await w.caches.open('tapetalk-shell-0')).put('/', {});
  await w.run('install');
  await w.run('activate');
  assert.deepEqual([...w.stores.keys()].length, 1);
  assert.ok(!w.stores.has('tapetalk-shell-0'));
});

test('"/" answered as the customer door is handed over, never kept, and drops a kept tailor shell', async () => {
  let d = 'shop';
  let up = true;
  const w = worker({ door: () => d, online: () => up });
  await w.run('install');
  const kept = w.stores.get([...w.stores.keys()][0]);
  assert.ok(kept.has('/'), 'the tailor shell is kept on a shop host');
  d = 'customer'; // the same worker on a host where "/" is now the customer app
  const page = await w.get('/', { mode: 'navigate' });
  assert.equal(page.res.text, 'fresh /');
  assert.ok(!kept.has('/'), 'the tailor shell can no longer stand in for the customer page');
  up = false;
  await assert.rejects(w.get('/', { mode: 'navigate' }), /Failed to fetch/, 'offline: nothing wrong is shown');
});

test('customer host: the tailor app at /shop opens offline; "/" (the customer app) is never kept', async () => {
  let up = true;
  const w = worker({ online: () => up, door: (p) => (p === '/' ? 'customer' : p === '/shop' ? 'shop' : null) });
  await w.run('install');
  const kept = w.stores.get([...w.stores.keys()][0]);
  assert.ok(!kept.has('/'), 'the customer page is not kept at install');
  assert.ok(kept.has('/shop') && kept.has('/app.js'));
  await w.get('/shop', { mode: 'navigate' });
  await w.get('/', { mode: 'navigate' });
  assert.ok(!kept.has('/'));
  up = false;
  assert.equal((await w.get('/shop/?x=1', { mode: 'navigate' })).res.text, 'fresh /shop');
  await assert.rejects(w.get('/', { mode: 'navigate' }), /Failed to fetch/, 'no half-loaded customer page offline');
  assert.equal((await w.get('/me', { mode: 'navigate' })).responded, false);
});

test('a new version name, so phones drop the old shell', () => {
  assert.match(SRC, /const VERSION = 'tapetalk-shell-9';/);
});
