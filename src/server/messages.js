// POST /api/shop/cards/:id/messages: the receipt, Ready and Collected messages.
//
// One messages row per card and kind; asking again is safe and reuses the same link.
//
// Two paths:
// - bot (slice 5): config.bot is a sender with { enabled, send(...) }. It makes its own
//   bot-channel link with links.botToken(), sends, and answers { state: 'sent' } or
//   { state: 'waiting_hi' }. The bot link stays on the server.
// - manual (now, and whenever the bot cannot send): a manual-channel link and a
//   ready-made wa.me link for the tailor to tap.
//
// shopReply() is the only thing a shop route returns. It copies a fixed set of fields
// and includes link fields only for the manual state, so a bot token cannot leak through
// it even if a sender result carries one.
import { randomUUID } from 'node:crypto';
import { HttpError } from './validate.js';
import { messageText } from './receipt.js';

export const KINDS = ['receipt', 'ready', 'delivered'];
const MAX_IMAGE = 3 * 1024 * 1024; // characters of a data URL; checked, not stored yet

/**
 * The public address customers open: PUBLIC_URL, or else the request's own host.
 * Behind a proxy that ends https (X-Forwarded-Proto) the link is https. When the request
 * came in on the shop door "<name>-shop.<domain>" and "<name>.<domain>" is a customer
 * host, the link points at the customer door, so a receipt opens in the customer app.
 */
export function originOf(req, config) {
  if (config.publicUrl) return config.publicUrl.replace(/\/+$/, '');
  let host = String(req.headers.host ?? 'localhost').replace(/[^A-Za-z0-9.:\-[\]]/g, '');
  const forwarded = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase();
  const proto = req.socket?.encrypted || forwarded === 'https' ? 'https' : 'http';
  const twin = host.toLowerCase().replace(/^([a-z0-9-]+)-shop\./, '$1.');
  if (twin !== host.toLowerCase() && (config.customerHosts ?? []).includes(twin)) host = twin;
  return `${proto}://${host}`;
}

/** The only shape a shop route may return for a message. */
export function shopReply(result) {
  const out = { state: result.state, kind: result.kind };
  if (result.state === 'manual') Object.assign(out, { text: result.text, link: result.link, waLink: result.waLink });
  return out;
}

export function createMessages({ db, vault, cards, shops, links, now = Date.now, bot = null }) {
  const q = {
    get: db.prepare('SELECT * FROM messages WHERE shop_id = ? AND card_id = ? AND kind = ?'),
    insert: db.prepare(
      `INSERT INTO messages (id, shop_id, card_id, kind, state, to_idx, image_enc, provider_ref, created_at, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL)`),
    update: db.prepare('UPDATE messages SET state = ?, to_idx = ? WHERE id = ?'),
    paid: db.prepare('SELECT paid_amount FROM cards WHERE shop_id = ? AND id = ?'),
  };
  const iso = () => new Date(now()).toISOString();

  // A new message or a changed state moves the card's server_seq, so other phones of the
  // shop see it on their next pull. Asking again for the same state changes nothing.
  function record(shopId, cardId, kind, state, toIdx) {
    const row = q.get.get(shopId, cardId, kind);
    if (row && row.state === state && row.to_idx === toIdx) return;
    cards.tx(() => {
      if (row) q.update.run(state, toIdx, row.id);
      else q.insert.run(randomUUID(), shopId, cardId, kind, state, toIdx, iso());
      cards.touch(shopId, cardId);
    });
  }

  return {
    /** body: { kind, image?, lang? ('en' | 'hi') }. Returns the internal result; pass it through shopReply(). */
    async request(shop, cardId, body, origin) {
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Body must be a JSON object');
      const { kind, image } = body;
      const lang = body.lang === 'hi' ? 'hi' : 'en';
      if (!KINDS.includes(kind)) throw new HttpError(400, `kind must be one of: ${KINDS.join(', ')}`);
      if (image !== undefined && image !== null && (typeof image !== 'string' || image.length > MAX_IMAGE || !image.startsWith('data:image/'))) {
        throw new HttpError(400, 'image must be a data:image URL');
      }
      const got = cards.get(shop.id, cardId);
      if (!got) throw new HttpError(404, 'Card not found');
      const card = got.card;
      const phone = card.customer?.phone;
      if (!phone) throw new HttpError(400, 'This card has no customer phone number');
      const toIdx = vault.hmac(`phone:${phone}`);

      if (bot?.enabled) {
        // Slice 5: the sender makes the bot link itself and answers sent / waiting_hi.
        const sent = await bot.send({ shop, cardId, card, kind, image, toIdx });
        if (sent && sent.state !== 'manual') {
          record(shop.id, cardId, kind, sent.state, toIdx);
          return { state: sent.state, kind };
        }
      }

      const listing = shops.view(shop).listing;
      const link = `${origin}/r/${links.manualToken(shop.id, cardId)}`;
      const text = messageText(kind, {
        shop: { name: shop.name, area: listing?.areaName ?? null },
        card,
        link,
        at: now(),
        reportedPaid: q.paid.get(shop.id, cardId)?.paid_amount ?? null,
        lang,
      });
      record(shop.id, cardId, kind, 'manual', toIdx);
      return { state: 'manual', kind, text, link, waLink: `https://wa.me/91${phone}?text=${encodeURIComponent(text)}` };
    },
  };
}
