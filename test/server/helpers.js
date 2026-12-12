// Shared helpers for server tests: a running app on a temp data folder, and a
// client that keeps the tt_shop cookie like a browser would.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/server/index.js';

export async function startApp(config = {}) {
  const dir = config.dataDir ?? mkdtempSync(join(tmpdir(), 'tapetalk-'));
  // Tests make many shops from one address, so the per-address code bucket is wide here.
  const limits = { authCode: [100_000, 60 * 60 * 1000], ...config.limits };
  const app = createApp({ port: 0, dataDir: dir, shopName: 'Test Shop', elevenLabsKey: '', ...config, limits });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const close = async ({ keep = false } = {}) => {
    await new Promise((r) => app.server.close(r));
    if (!keep) rmSync(dir, { recursive: true, force: true });
  };
  return { app, base, dir, close };
}

// Shop create and sign-in need a sign-in code token (POST /api/auth/code, then
// /api/auth/verify). For older tests, a POST to either route whose body has no
// `codeToken` key at all gets one through the real API, cached per base and phone and
// refreshed once when the server says it is missing or used up. Pass codeToken
// explicitly (even null) to send the body exactly as written.
const SIGN_IN_PATHS = new Set(['/api/shops', '/api/shops/login']);
const codeTokens = new Map(); // `${base}|${phone}` -> token

async function codeToken(c, base, phone, fresh) {
  const key = `${base}|${phone}`;
  if (!fresh && codeTokens.has(key)) return codeTokens.get(key);
  codeTokens.delete(key);
  const asked = await c.raw('POST', '/api/auth/code', { phone });
  if (asked.status !== 200 || !asked.body.code) return undefined; // bad phone: let the route answer
  const verified = await c.raw('POST', '/api/auth/verify', { phone, code: asked.body.code });
  if (verified.status !== 200) return undefined;
  codeTokens.set(key, verified.body.token);
  return verified.body.token;
}

export function client(base, headers = {}) {
  let cookie = '';
  const c = {
    get cookie() { return cookie; },
    set cookie(v) { cookie = v; },
    async req(method, path, body) {
      const auto = method === 'POST' && SIGN_IN_PATHS.has(path) && body && typeof body === 'object' && !('codeToken' in body);
      if (!auto) return c.raw(method, path, body);
      const send = async (fresh) => {
        const token = await codeToken(c, base, body.phone, fresh);
        return c.raw(method, path, token === undefined ? body : { ...body, codeToken: token });
      };
      let res = await send(false);
      if (res.status === 403 && res.body?.code === 'verify_phone') res = await send(true);
      if (res.status < 300) codeTokens.delete(`${base}|${body.phone}`); // used up
      return res;
    },
    async raw(method, path, body) {
      const res = await fetch(base + path, {
        method,
        headers: {
          ...headers,
          ...(cookie ? { Cookie: cookie } : {}),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const set = res.headers.get('set-cookie');
      if (set) {
        const [pair] = set.split(';');
        cookie = pair.endsWith('=') ? '' : pair;
      }
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, body: json, headers: res.headers, setCookie: set };
    },
    get: (p) => c.req('GET', p),
    post: (p, b) => c.req('POST', p, b),
    put: (p, b) => c.req('PUT', p, b),
    del: (p) => c.req('DELETE', p),
  };
  return c;
}

let phoneCounter = 0;
export const freshPhone = () => `98${String(Date.now() % 1e6).padStart(6, '0')}${String(phoneCounter++ % 100).padStart(2, '0')}`;

export async function newShop(base, extra = {}) {
  const c = client(base);
  const phone = extra.phone ?? freshPhone();
  const pin = extra.pin ?? '123456';
  const res = await c.post('/api/shops', { name: extra.name ?? 'Test Tailors', phone, pin, area: 'jayanagar' });
  if (res.status !== 201) throw new Error(`shop create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { c, shop: res.body.shop, phone, pin };
}

export function makeCard(extra = {}) {
  return {
    id: randomUUID(),
    serial: 1,
    rev: 1,
    customer: { phone: '9988776655', name: 'Priya Secretname' },
    items: [{ garment: 'blouse', qty: 1, unit: 'in', measurements: { bust: 34.5, waist: 28 }, notes: ['deep back'], price: 800 }],
    active: 0,
    garment: 'blouse',
    unit: 'in',
    measurements: { bust: 34.5, waist: 28 },
    notes: ['deep back'],
    advance: 300,
    promisedDate: '2026-12-20',
    status: 'taken',
    transcript: 'bust 34 and a half waist 28',
    ...extra,
  };
}

/** Asks for a message and returns { res, token } with the manual link's token. */
export async function requestMessage(c, cardId, kind = 'receipt') {
  const res = await c.post(`/api/shop/cards/${cardId}/messages`, { kind });
  const token = res.body?.link ? res.body.link.split('/r/')[1] : null;
  return { res, token };
}

/** Every key anywhere in a JSON value. */
export function keysOf(value, out = new Set()) {
  if (Array.isArray(value)) value.forEach((v) => keysOf(v, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      keysOf(v, out);
    }
  }
  return out;
}

/** Every row of every table, for "nothing changed" checks. */
export function snapshot(db) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => r.name);
  const out = {};
  for (const t of tables) out[t] = db.prepare(`SELECT * FROM "${t}" ORDER BY rowid`).all();
  return JSON.stringify(out);
}
