// Customer links: /r/<token>, one order each, 90 days.
//
// Two channels (plan 3.2):
// - 'manual': made for a receipt the tailor sends by hand (wa.me). Returned to the shop's
//   app, because the tailor must paste it. What it may do depends on MANUAL_LINKS.
// - 'bot': made at send time by the WhatsApp bot (slice 5). NEVER returned by a shop
//   route; only the bot sender may call botToken().
//
// Only the SHA-256 of a token is the key. token_enc keeps an encrypted copy, bound to
// the channel, shop and card, so a repeated request reuses the same link.
import { newToken, tokenHash } from './auth.js';

export const LINK_DAYS = 90;
export const CHANNELS = ['manual', 'bot'];
const DAY = 24 * 60 * 60 * 1000;
export const TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;

export function createLinks(db, vault, now = Date.now) {
  const q = {
    insert: db.prepare(
      `INSERT INTO links (token_hash, token_enc, shop_id, card_id, customer_id, channel, created_at, expires_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?)`),
    live: db.prepare(
      `SELECT * FROM links WHERE shop_id = ? AND card_id = ? AND channel = ? AND revoked_at IS NULL AND expires_at > ?
       ORDER BY created_at DESC LIMIT 1`),
    byHash: db.prepare('SELECT * FROM links WHERE token_hash = ?'),
  };
  const iso = (ms) => new Date(ms).toISOString();
  const aad = (channel, shopId, cardId) => `link:${channel}:${shopId}:${cardId}`;

  /** The live token of this channel for the card, made if there is none. */
  function tokenFor(shopId, cardId, channel) {
    if (!CHANNELS.includes(channel)) throw new Error(`Unknown link channel ${channel}`);
    const t = now();
    const row = q.live.get(shopId, cardId, channel, iso(t));
    if (row?.token_enc) {
      try {
        return vault.decrypt(row.token_enc, aad(channel, shopId, cardId));
      } catch { /* unreadable copy: make a new link below */ }
    }
    const token = newToken();
    q.insert.run(tokenHash(token), vault.encrypt(token, aad(channel, shopId, cardId)), shopId, cardId, channel, iso(t), iso(t + LINK_DAYS * DAY));
    return token;
  }

  return {
    /** For the hand-sent receipt. Safe to return to the shop. */
    manualToken: (shopId, cardId) => tokenFor(shopId, cardId, 'manual'),
    /** For the bot only (slice 5). Must never reach a shop route's response. */
    botToken: (shopId, cardId) => tokenFor(shopId, cardId, 'bot'),
    /**
     * The link row for a token from a URL: { link } when usable, { gone: true } when
     * expired or revoked, null when unknown. Read only.
     */
    resolve(token) {
      if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
      const row = q.byHash.get(tokenHash(token));
      if (!row) return null;
      if (row.revoked_at || Date.parse(row.expires_at) <= now()) return { gone: true };
      return { link: row };
    },
  };
}
