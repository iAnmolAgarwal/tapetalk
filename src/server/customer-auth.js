// Customer sign-in: a phone number and a one-time code (the same code machinery as the
// tailor's sign-in, src/server/codes.js), then a session in its own cookie, tt_me.
//
// - A customer is a phone number and nothing else: no PIN, no name, no profile.
//   The customers row keeps the number encrypted plus an HMAC for lookup.
// - The session token is random; only its SHA-256 is stored (customer_sessions).
// - tt_me is separate from the shop's tt_shop: signing in or out on one side never touches
//   the other.
import { randomUUID } from 'node:crypto';
import { newToken, tokenHash, parseCookies, isHttps } from './auth.js';

export const ME_COOKIE = 'tt_me';
export const ME_SESSION_DAYS = 90;
const DAY = 24 * 60 * 60 * 1000;

export function meCookie(token, req, publicUrl) {
  const secure = isHttps(req, publicUrl) ? '; Secure' : '';
  return `${ME_COOKIE}=${token}; Path=/; Max-Age=${ME_SESSION_DAYS * 24 * 60 * 60}; HttpOnly; SameSite=Lax${secure}`;
}

export function clearMeCookie(req, publicUrl) {
  const secure = isHttps(req, publicUrl) ? '; Secure' : '';
  return `${ME_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`;
}

export function createCustomerSessions(db, vault, now = Date.now) {
  const q = {
    byIdx: db.prepare('SELECT * FROM customers WHERE phone_idx = ? AND deleted_at IS NULL'),
    insert: db.prepare('INSERT INTO customers (id, phone_idx, phone_enc, created_at) VALUES (?, ?, ?, ?)'),
    session: db.prepare('INSERT INTO customer_sessions (token_hash, customer_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    find: db.prepare(
      `SELECT c.* FROM customer_sessions s JOIN customers c ON c.id = s.customer_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND c.deleted_at IS NULL`),
    remove: db.prepare('DELETE FROM customer_sessions WHERE token_hash = ?'),
    purge: db.prepare('DELETE FROM customer_sessions WHERE expires_at <= ?'),
  };
  const iso = (ms) => new Date(ms).toISOString();
  const idx = (phone) => vault.hmac(`customer-phone:${phone}`);
  const phoneOf = (row) => vault.decrypt(row.phone_enc, `customer-phone:${row.id}`);

  return {
    /** The customer row for this phone, made on first sign-in. Returns { id, phone }. */
    ensure(phone) {
      let row = q.byIdx.get(idx(phone));
      if (!row) {
        const id = randomUUID();
        try {
          q.insert.run(id, idx(phone), vault.encrypt(phone, `customer-phone:${id}`), iso(now()));
        } catch { /* made at the same moment by another request */ }
        row = q.byIdx.get(idx(phone));
      }
      return { id: row.id, phone };
    },
    /** A new session for the customer; returns the raw token for the cookie. */
    create(customerId) {
      const token = newToken();
      const t = now();
      q.session.run(tokenHash(token), customerId, iso(t), iso(t + ME_SESSION_DAYS * DAY));
      return token;
    },
    /** { id, phone } of the signed-in customer for this request, or null. */
    customerFor(req) {
      const token = parseCookies(req.headers.cookie)[ME_COOKIE];
      if (!token || token.length > 100) return null;
      const row = q.find.get(tokenHash(token), iso(now()));
      if (!row) return null;
      try {
        return { id: row.id, phone: phoneOf(row) };
      } catch {
        return null;
      }
    },
    end(req) {
      const token = parseCookies(req.headers.cookie)[ME_COOKIE];
      if (token) q.remove.run(tokenHash(token));
    },
    purgeExpired: () => q.purge.run(iso(now())),
  };
}
