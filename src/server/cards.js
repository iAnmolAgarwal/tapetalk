// Card backups for one shop at a time.
//
// The phone is the home of the cards; the server keeps an encrypted copy so a new
// phone can restore them. Rules:
// - Every function takes shopId from the session; a card of another shop is "not found".
// - A save is applied only when its rev is newer than the stored one, so repeating a
//   save is harmless and an older copy never overwrites a newer one.
// - The whole card JSON is stored AES-256-GCM encrypted, bound to "shopId:cardId".
//   Only status, promised date, ready time and an HMAC of the customer's phone are
//   kept in the clear for later server-side features.
// - Every change takes the next number from kv.card_seq; a pull asks for "since" a number.
import { HttpError, normalizePhone, GARMENTS, isCalendarDate } from './validate.js';
import { moneyOf } from './receipt.js';

// Round 2 garments plus the ones the plan adds below the cut line, so the tailor app
// can grow without a server change.
export const CARD_GARMENTS = [...GARMENTS, 'churidar', 'petticoat', 'lehenga', 'sherwani', 'coat', 'waistcoat'];
export const STATUSES = ['taken', 'ready', 'delivered'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const bad = (message) => new HttpError(400, message);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isDate = (v) => isCalendarDate(v);
const isMoney = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10_000_000;

export function cardId(raw) {
  let id;
  try {
    id = decodeURIComponent(raw);
  } catch {
    return null;
  }
  return UUID.test(id) ? id.toLowerCase() : null;
}

function checkMeasurements(m, where) {
  if (m === undefined || m === null) return;
  if (!isObj(m)) throw bad(`${where}measurements must be an object`);
  for (const [field, value] of Object.entries(m)) {
    if (!/^[A-Za-z]{1,30}$/.test(field)) throw bad(`Invalid measurement name: ${field}`);
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1000) {
      throw bad(`Measurement "${field}" must be a positive number`);
    }
  }
}

function checkNotes(notes, where) {
  if (notes === undefined || notes === null) return;
  if (!Array.isArray(notes) || notes.length > 50 || notes.some((n) => typeof n !== 'string' || n.length > 500)) {
    throw bad(`${where}notes must be a list of short texts`);
  }
}

/**
 * Checks a card from the phone. Known fields are validated; the card is otherwise kept
 * as sent (the phone owns its shape). Returns the card with id set and phone normalised.
 */
export function parseCard(id, body) {
  if (!isObj(body)) throw bad('Body must be a JSON object');
  if (body.id !== undefined && cardId(String(body.id)) !== id) throw bad('Card id in the body does not match the address');
  if (!Number.isInteger(body.rev) || body.rev < 1 || body.rev > 1e9) throw bad('rev must be a whole number from 1');

  const card = { ...body, id };

  const status = card.status ?? 'taken';
  if (!STATUSES.includes(status)) throw bad(`status must be one of: ${STATUSES.join(', ')}`);
  card.status = status;

  if (card.customer !== undefined && card.customer !== null) {
    if (!isObj(card.customer)) throw bad('customer must be an object');
    const { phone, name } = card.customer;
    let normal = null;
    if (phone !== undefined && phone !== null && phone !== '') {
      normal = normalizePhone(phone);
      if (!normal) throw bad('customer.phone must be a 10-digit number');
    }
    if (name !== undefined && name !== null && (typeof name !== 'string' || name.length > 100)) {
      throw bad('customer.name must be text up to 100 characters');
    }
    card.customer = { ...card.customer, phone: normal };
  }

  if (card.items !== undefined) {
    if (!Array.isArray(card.items) || card.items.length > 20) throw bad('items must be a list of up to 20 garments');
    card.items.forEach((item, i) => {
      const where = `items[${i}].`;
      if (!isObj(item)) throw bad(`${where} must be an object`);
      if (!CARD_GARMENTS.includes(item.garment)) throw bad(`${where}garment must be one of: ${CARD_GARMENTS.join(', ')}`);
      if (item.unit !== undefined && item.unit !== 'in' && item.unit !== 'cm') throw bad(`${where}unit must be "in" or "cm"`);
      if (item.qty !== undefined && !(Number.isInteger(item.qty) && item.qty >= 1 && item.qty <= 100)) {
        throw bad(`${where}qty must be a whole number from 1 to 100`);
      }
      if (item.price !== undefined && item.price !== null && !isMoney(item.price)) throw bad(`${where}price must be an amount`);
      checkMeasurements(item.measurements, where);
      checkNotes(item.notes, where);
    });
  }

  if (card.garment !== undefined && card.garment !== null && !CARD_GARMENTS.includes(card.garment)) {
    throw bad(`garment must be one of: ${CARD_GARMENTS.join(', ')}`);
  }
  if (card.unit !== undefined && card.unit !== null && card.unit !== 'in' && card.unit !== 'cm') throw bad('unit must be "in" or "cm"');
  checkMeasurements(card.measurements, '');
  checkNotes(card.notes, '');
  if (card.advance !== undefined && card.advance !== null && !isMoney(card.advance)) throw bad('advance must be an amount');
  if (card.promisedDate !== undefined && card.promisedDate !== null && !isDate(card.promisedDate)) {
    throw bad('promisedDate must be YYYY-MM-DD or null');
  }
  if (card.serial !== undefined && card.serial !== null && !(Number.isInteger(card.serial) && card.serial >= 0)) {
    throw bad('serial must be a whole number');
  }
  if (card.transcript !== undefined && card.transcript !== null && typeof card.transcript !== 'string') {
    throw bad('transcript must be text');
  }
  // Cloth photos: the card keeps only their ids; the pictures go to photos.js.
  if (card.photos !== undefined && card.photos !== null) {
    if (!Array.isArray(card.photos) || card.photos.length > 3
      || card.photos.some((p) => !isObj(p) || typeof p.id !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(p.id))) {
      throw bad('photos must be a list of up to 3 photo ids');
    }
    card.photos = card.photos.map((p) => ({ id: p.id }));
  }
  if (card.collected !== undefined && card.collected !== null && !isMoney(card.collected)) throw bad('collected must be an amount');
  return card;
}

/**
 * community: the public side (community.js). On the first 'ready' the server clock is
 * recorded; on the first 'delivered' the public rows and stats are written in the same
 * transaction. LATER SLICE (5): queue the WhatsApp Ready / Collected message here.
 */
export function createCards(db, vault, now = Date.now, { community = null } = {}) {
  const q = {
    get: db.prepare('SELECT * FROM cards WHERE shop_id = ? AND id = ?'),
    nextSeq: db.prepare(
      "UPDATE kv SET value = CAST(value AS INTEGER) + 1 WHERE key = 'card_seq' RETURNING CAST(value AS INTEGER) AS seq"),
    upsert: db.prepare(
      `INSERT INTO cards (shop_id, id, rev, status, promised_date, first_promised_date, ready_at, delivered_at, customer_idx,
         body_enc, server_seq, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
       ON CONFLICT(shop_id, id) DO UPDATE SET rev = excluded.rev, status = excluded.status,
         promised_date = excluded.promised_date, first_promised_date = excluded.first_promised_date,
         ready_at = excluded.ready_at, delivered_at = excluded.delivered_at, customer_idx = excluded.customer_idx,
         body_enc = excluded.body_enc, server_seq = excluded.server_seq, updated_at = excluded.updated_at`),
    since: db.prepare('SELECT * FROM cards WHERE shop_id = ? AND server_seq > ? ORDER BY server_seq'),
    tombstone: db.prepare(
      `UPDATE cards SET deleted_at = ?, rev = ?, body_enc = '', customer_idx = NULL, ready_at = NULL, delivered_at = NULL,
         paid_amount = NULL, paid_reported_at = NULL, promised_date = NULL, first_promised_date = NULL, server_seq = ?, updated_at = ?
       WHERE shop_id = ? AND id = ? AND deleted_at IS NULL`),
    paid: db.prepare(
      'UPDATE cards SET paid_amount = ?, paid_reported_at = ?, server_seq = ?, updated_at = ? WHERE shop_id = ? AND id = ? AND deleted_at IS NULL'),
    dropLinks: db.prepare('DELETE FROM links WHERE shop_id = ? AND card_id = ?'),
    dropMessages: db.prepare('DELETE FROM messages WHERE shop_id = ? AND card_id = ?'),
    byCustomer: db.prepare('SELECT * FROM cards WHERE customer_idx = ? AND deleted_at IS NULL'),
    countLive: db.prepare('SELECT COUNT(*) AS n FROM cards WHERE shop_id = ? AND deleted_at IS NULL'),
    touch: db.prepare('UPDATE cards SET server_seq = ?, updated_at = ? WHERE shop_id = ? AND id = ? AND deleted_at IS NULL'),
    hasReceipt: db.prepare("SELECT 1 FROM messages WHERE shop_id = ? AND card_id = ? AND kind = 'receipt' LIMIT 1"),
    messagesOf: db.prepare(
      'SELECT kind, state, created_at, sent_at FROM messages WHERE shop_id = ? AND card_id = ? ORDER BY created_at, kind'),
  };
  const aad = (shopId, id) => `${shopId}:${id}`;
  const iso = () => new Date(now()).toISOString();

  function tx(fn) {
    if (db.isTransaction) return fn();
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // The customer's rating of the order (order_ratings), or null. stars is the order's shown
  // score, the average of fit and service; experience repeats service for older phones.
  function ratingOf(shopId, id) {
    const r = community?.ratingOf(shopId, id);
    if (!r) return null;
    return {
      stars: Math.round(((r.fit + r.service) / 2) * 10) / 10,
      fit: r.fit,
      onTime: r.onTime,
      service: r.service,
      experience: r.service,
      ratedAt: r.ratedAt,
      counted: r.counted,
    };
  }

  // What the server holds about the card's messages: kind, state and when. No link,
  // text or number is kept in that table, so none is returned.
  const messagesOf = (shopId, id) => q.messagesOf.all(shopId, id)
    .map((m) => ({ kind: m.kind, state: m.state, at: m.sent_at ?? m.created_at }));

  const view = (shopId, row) => {
    const card = JSON.parse(vault.decrypt(row.body_enc, aad(shopId, row.id)));
    return {
      id: row.id,
      rev: row.rev,
      serverSeq: row.server_seq,
      status: row.status,
      readyAt: row.ready_at,
      paid: row.paid_amount === null ? null : { amount: row.paid_amount, reportedAt: row.paid_reported_at },
      rating: ratingOf(shopId, row.id),
      messages: messagesOf(shopId, row.id),
      updatedAt: row.updated_at,
      card,
    };
  };

  // A raised card.collected is capped at what is still owed after the advance and the
  // customer's reported payment (never below what was collected before). Returns the
  // capped amount (null for none), or undefined when the card's own figure stands.
  function counterCap(shopId, old, card) {
    if (!old || old.paid_amount === null || typeof card.collected !== 'number') return undefined;
    const before = JSON.parse(vault.decrypt(old.body_enc, aad(shopId, old.id))).collected;
    const prev = typeof before === 'number' ? before : 0;
    if (card.collected <= prev) return undefined;
    const { total } = moneyOf(card);
    if (total === null) return undefined;
    const owed = Math.round((total - (card.advance ?? 0) - old.paid_amount) * 100) / 100;
    const cap = Math.max(prev, owed);
    if (card.collected <= cap) return undefined;
    return cap > 0 ? cap : null;
  }

  return {
    /** Saves a parsed card if its rev is newer. Returns { applied, id, rev, serverSeq, readyAt }. */
    put(shopId, card) {
      return tx(() => {
        const old = q.get.get(shopId, card.id);
        // A deleted card stays deleted: no copy, older or newer, brings it back.
        if (old && (old.deleted_at || card.rev <= old.rev)) {
          return { applied: false, id: old.id, rev: old.rev, serverSeq: old.server_seq, readyAt: old.ready_at, deleted: Boolean(old.deleted_at) };
        }
        // Money taken at the counter never pays again what the customer already reported paying
        // by link: a phone that had not pulled that report yet may ask for the full balance.
        const collected = counterCap(shopId, old, card);
        if (collected !== undefined) card.collected = collected;
        const t = iso();
        // First time a card is ready (or goes straight to delivered): the server's clock, not the phone's.
        // Undo: back to taken clears the ready time, back from delivered clears the delivered
        // time (and the public rows below), so the customer page and the shop's figures agree.
        const keptReady = card.status === 'taken' ? null : old?.ready_at;
        const keptDelivered = card.status === 'delivered' ? old?.delivered_at : null;
        const readyAt = keptReady ?? (card.status === 'ready' || card.status === 'delivered' ? t : null);
        const deliveredAt = keptDelivered ?? (card.status === 'delivered' ? t : null);
        // The first promised date (for the on-time rating) freezes once the receipt has
        // gone to the customer, or once the order moves on from taken (this save included).
        // Before that, wrap-up drafts may change the date freely and it follows the card.
        const frozen = Boolean(old) && (old.status !== 'taken' || card.status !== 'taken'
          || Boolean(q.hasReceipt.get(shopId, card.id)));
        const firstPromised = frozen ? (old.first_promised_date ?? card.promisedDate ?? null) : (card.promisedDate ?? null);
        const phone = card.customer?.phone;
        const { seq } = q.nextSeq.get();
        q.upsert.run(shopId, card.id, card.rev, card.status, card.promisedDate ?? null, firstPromised, readyAt, deliveredAt,
          phone ? vault.hmac(`phone:${phone}`) : null, vault.encrypt(JSON.stringify(card), aad(shopId, card.id)), seq, t);
        if (community && card.status === 'delivered' && !keptDelivered) {
          community.delivered({ shopId, cardId: card.id, card, promisedDate: firstPromised, readyAt, deliveredAt });
        }
        if (community && card.status !== 'delivered' && old?.delivered_at) community.undelivered({ shopId, cardId: card.id });
        // LATER SLICE (5): queue the Ready / Collected message when old?.status !== card.status.
        return { applied: true, id: card.id, rev: card.rev, serverSeq: seq, readyAt, ...(collected !== undefined ? { collected } : {}) };
      });
    },
    get(shopId, id) {
      const row = q.get.get(shopId, id);
      return row && !row.deleted_at ? view(shopId, row) : null;
    },
    /** Cards changed after `since`, deleted ids, and the number to ask from next time. */
    pull(shopId, since = 0) {
      const rows = q.since.all(shopId, since);
      const cards = [];
      const deleted = [];
      for (const row of rows) (row.deleted_at ? deleted.push(row.id) : cards.push(view(shopId, row)));
      return { cards, deleted, seq: rows.length ? rows[rows.length - 1].server_seq : since };
    },
    /**
     * Deletes a card and its links. With `rev`, a card changed since (stored rev higher)
     * is kept. Returns null if this shop has no such card, else
     * { applied, id, rev, serverSeq }. The tombstone takes the next rev.
     */
    remove(shopId, id, rev = null) {
      return tx(() => {
        const row = q.get.get(shopId, id);
        if (!row || row.deleted_at) return null;
        if (rev !== null && row.rev > rev) return { applied: false, id, rev: row.rev, serverSeq: row.server_seq };
        const t = iso();
        const { seq } = q.nextSeq.get();
        q.tombstone.run(t, row.rev + 1, seq, t, shopId, id);
        q.dropLinks.run(shopId, id);
        q.dropMessages.run(shopId, id);
        if (community && row.delivered_at) community.undelivered({ shopId, cardId: id });
        return { applied: true, id, rev: row.rev + 1, serverSeq: seq };
      });
    },
    /** The stored row and card for a customer link (no shop session involved). */
    forLink(shopId, id) {
      const row = q.get.get(shopId, id);
      if (!row || row.deleted_at) return null;
      return { row, card: JSON.parse(vault.decrypt(row.body_enc, aad(shopId, row.id))) };
    },
    /** The customer's "I've paid". Moves server_seq so the shop's next pull brings it. */
    reportPaid(shopId, id, amount) {
      return tx(() => {
        const t = iso();
        const { seq } = q.nextSeq.get();
        q.paid.run(amount, t, seq, t, shopId, id);
        return { amount, reportedAt: t, serverSeq: seq };
      });
    },
    /**
     * Something the server keeps beside the card changed (a rating, a message): move
     * server_seq so the shop's next pull brings the card again. Returns the new seq.
     */
    touch(shopId, id) {
      return tx(() => {
        const { seq } = q.nextSeq.get();
        q.touch.run(seq, iso(), shopId, id);
        return seq;
      });
    },
    /** The lookup key of a customer phone on cards.customer_idx. */
    phoneKey: (phone) => vault.hmac(`phone:${phone}`),
    /** Every live card of every shop: { shopId, cardId, card, row }. For one-off upkeep jobs. */
    *all() {
      for (const row of db.prepare('SELECT * FROM cards WHERE deleted_at IS NULL').iterate()) {
        let card;
        try { card = JSON.parse(vault.decrypt(row.body_enc, aad(row.shop_id, row.id))); } catch { continue; }
        yield { shopId: row.shop_id, cardId: row.id, card, row };
      }
    },
    /** The live, non-sample cards whose customer phone is this one, in any shop: [{ row, card }]. */
    forPhone(phone) {
      const out = [];
      for (const row of q.byCustomer.all(vault.hmac(`phone:${phone}`))) {
        let card;
        try { card = JSON.parse(vault.decrypt(row.body_enc, aad(row.shop_id, row.id))); } catch { continue; }
        if (card.sample) continue;
        out.push({ row, card });
      }
      return out;
    },
    tx,
    count: (shopId) => q.countLive.get(shopId).n,
  };
}
