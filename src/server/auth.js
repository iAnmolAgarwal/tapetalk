// Shop sign-in: PIN hashing, lockout, sessions, the tt_shop cookie and per-address limits.
//
// - PIN: exactly 6 digits, hashed with scrypt, a per-shop random salt and a server
//   secret (the "pepper", derived from the vault key, so a copied database alone
//   cannot be used to guess PINs offline).
// - Lockout: 5 wrong PINs lock that phone number for 15 minutes.
// - Per network address: a slower sliding-window limit on sign-in failures, shop
//   creation and demo shops. Kept in memory only.
// - Sessions: a random 32-byte token in the cookie; only its SHA-256 is stored.
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './validate.js';

const scrypt = promisify(scryptCb);
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const COOKIE = 'tt_shop';
export const SESSION_DAYS = 90;
export const MAX_TRIES = 5;
export const LOCK_MINUTES = 15;
const DAY = 24 * 60 * 60 * 1000;

// Per-address limits: [max events, window in ms]. Override with config.limits in tests.
export const DEFAULT_LIMITS = {
  loginFail: [30, 60 * 60 * 1000], // wrong PINs from one address, any numbers, per hour
  createShop: [20, 60 * 60 * 1000],
  demoShop: [60, 60 * 60 * 1000], // judges in one hall may share an address
  authCode: [60, 60 * 60 * 1000], // sign-in code requests from one address, any numbers
};

export const isPin = (pin) => typeof pin === 'string' && /^\d{6}$/.test(pin);

export async function hashPin(pin, saltHex, pepper) {
  const salt = Buffer.concat([Buffer.from(saltHex, 'hex'), pepper]);
  return (await scrypt(pin, salt, 32, SCRYPT)).toString('hex');
}

export async function verifyPin(pin, saltHex, hashHex, pepper) {
  const got = Buffer.from(await hashPin(pin, saltHex, pepper), 'hex');
  const want = Buffer.from(hashHex, 'hex');
  return got.length === want.length && timingSafeEqual(got, want);
}

export const newSalt = () => randomBytes(16).toString('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const tokenHash = (token) => createHash('sha256').update(String(token)).digest('hex');

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k && !(k in out)) out[k] = part.slice(i + 1).trim();
  }
  return out;
}

// Secure only when the request reached us over HTTPS: directly, through a proxy that
// says so (X-Forwarded-Proto), or on the configured public https address (Tailscale Funnel).
export function isHttps(req, publicUrl = '') {
  if (req.socket?.encrypted) return true;
  const proto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (publicUrl.startsWith('https://')) {
    try {
      return new URL(publicUrl).host === String(req.headers.host ?? '').toLowerCase();
    } catch {
      return false;
    }
  }
  return false;
}

export function sessionCookie(token, req, publicUrl) {
  const secure = isHttps(req, publicUrl) ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/; Max-Age=${SESSION_DAYS * 24 * 60 * 60}; HttpOnly; SameSite=Lax${secure}`;
}

export function clearCookie(req, publicUrl) {
  const secure = isHttps(req, publicUrl) ? '; Secure' : '';
  return `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`;
}

// The caller's address. Behind a local tunnel (the request comes from loopback) use the
// address the tunnel reports: Cloudflare's header, or the last X-Forwarded-For hop,
// which is the one the tunnel itself appended.
export function clientAddress(req) {
  const remote = req.socket?.remoteAddress ?? '';
  const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  if (loopback) {
    const cf = req.headers['cf-connecting-ip'];
    if (cf) return String(cf).trim();
    const xff = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (xff.length) return xff[xff.length - 1];
  }
  return remote;
}

/** In-memory sliding-window counters per (bucket, address). */
export function createLimiter(limits = {}, now = Date.now) {
  const conf = { ...DEFAULT_LIMITS, ...limits };
  const hits = new Map();
  const recent = (key, windowMs) => {
    const t = now();
    const list = (hits.get(key) ?? []).filter((at) => t - at < windowMs);
    hits.set(key, list);
    return list;
  };
  return {
    /** Throws 429 if the address is over the limit for this bucket. */
    check(bucket, address) {
      const [max, windowMs] = conf[bucket];
      const list = recent(`${bucket}|${address}`, windowMs);
      if (list.length >= max) {
        const retryAfter = Math.ceil((windowMs - (now() - list[0])) / 1000);
        throw Object.assign(new HttpError(429, 'Too many tries from this network. Try again later'), { retryAfter });
      }
    },
    hit(bucket, address) {
      recent(`${bucket}|${address}`, conf[bucket][1]).push(now());
    },
    /** Drop empty entries now and then so memory stays small. */
    sweep() {
      const t = now();
      for (const [key, list] of hits) {
        const windowMs = conf[key.split('|')[0]]?.[1] ?? DAY;
        if (!list.some((at) => t - at < windowMs)) hits.delete(key);
      }
    },
  };
}

/** Session store on the sessions table. `now` returns a millisecond clock. */
export function createSessions(db, now = Date.now) {
  const q = {
    insert: db.prepare('INSERT INTO sessions (token_hash, shop_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)'),
    find: db.prepare(
      `SELECT s.token_hash, s.last_seen_at, sh.* FROM sessions s JOIN shops sh ON sh.id = s.shop_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND (sh.expires_at IS NULL OR sh.expires_at > ?)`),
    touch: db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?'),
    remove: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    purge: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
  };
  const iso = (ms) => new Date(ms).toISOString();

  return {
    /** Makes a session for a shop; returns the raw token for the cookie. */
    create(shopId) {
      const token = newToken();
      const t = now();
      q.insert.run(tokenHash(token), shopId, iso(t), iso(t + SESSION_DAYS * DAY), iso(t));
      return token;
    },
    /** The signed-in shop row for this request, or null. */
    shopFor(req) {
      const token = parseCookies(req.headers.cookie)[COOKIE];
      if (!token || token.length > 100) return null;
      const t = now();
      const row = q.find.get(tokenHash(token), iso(t), iso(t));
      if (!row) return null;
      if (t - Date.parse(row.last_seen_at) > 60 * 60 * 1000) q.touch.run(iso(t), row.token_hash);
      return row;
    },
    end(req) {
      const token = parseCookies(req.headers.cookie)[COOKIE];
      if (token) q.remove.run(tokenHash(token));
    },
    purgeExpired: () => q.purge.run(iso(now())),
  };
}
