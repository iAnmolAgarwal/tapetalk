// What a customer may read and do about one order, reached two ways:
// - a receipt link /r/<token> (no sign-in; the token is the only key), and
// - a signed-in customer's own order (/api/me/orders/:id; the card's customer phone must be
//   the signed-in phone).
// Both give the same answer for the customer order page.
//
// GETs are read only. Rating and the paid mark are POSTs.
// MANUAL_LINKS decides what a hand-sent (manual) link may do:
//   full: rate (counted) and keep sizes. The default with no WhatsApp keys.
//   view: show the order and take payment. A rating is stored but not counted.
// Bot links (slice 5) can always rate. A signed-in customer counts like a manual link, or
// always when a real code service (SMS / WhatsApp) proved the number.
import { HttpError } from './validate.js';
import { itemsOf, moneyOf } from './receipt.js';
import { dueOf } from '../core/order.js';

export const RATE_DAYS = 14; // after delivered
export const EDIT_DAYS = 7; // after the first rating
const DAY = 24 * 60 * 60 * 1000;
const isStar = (v) => Number.isInteger(v) && v >= 1 && v <= 5;

/** The customer's first name for the greeting ("Hi Ramesh"), without "(sample)". Empty when unknown. */
export function firstNameOf(card) {
  const name = String(card?.customer?.name ?? '').replace(/\(sample\)/i, '').trim();
  return name.split(/\s+/)[0] ?? '';
}

/**
 * A rating body to { fit, onTime, service }, or throws 400. Takes the three-part rating
 * { fit: 1-5, onTime: true|false, service: 1-5 }, and the older shape
 * { fit: { garment: 1-5 }, onTime, experience } (fit = the garments' mean, rounded).
 */
export function parseRating(body, garments) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Body must be a JSON object');
  let { fit } = body;
  const service = body.service ?? body.experience;
  if (fit && typeof fit === 'object' && !Array.isArray(fit)) {
    if (garments.some((g) => !isStar(fit[g]))) throw new HttpError(400, `fit needs 1 to 5 stars for: ${garments.join(', ')}`);
    fit = Math.round(garments.reduce((a, g) => a + fit[g], 0) / garments.length);
  }
  if (!isStar(fit)) throw new HttpError(400, 'fit must be 1 to 5 stars');
  if (typeof body.onTime !== 'boolean') throw new HttpError(400, 'onTime must be true or false');
  if (!isStar(service)) throw new HttpError(400, 'service must be 1 to 5 stars');
  return { fit, onTime: body.onTime, service };
}

export function createCustomerLinks({ db, links, cards, shops, community, config, now = Date.now }) {
  const demoMode = config.manualLinks === 'full' && !config.whatsappEnabled;
  const realCodes = String(config.codeProvider ?? 'none').trim().toLowerCase() !== 'none';
  const counts = (c) => c.channel === 'bot' || config.manualLinks === 'full' || (c.channel === 'me' && realCodes);
  const iso = (ms) => new Date(ms).toISOString();
  const ownQ = db.prepare('SELECT * FROM cards WHERE id = ? AND customer_idx = ? AND deleted_at IS NULL');

  function ctxOf(channel, shopId, cardId) {
    const got = cards.forLink(shopId, cardId);
    const shop = shops.byId(shopId);
    if (!got || !shop) throw new HttpError(404, 'This order is no longer available');
    return { channel, shopId, cardId, shop, ...got };
  }

  /** A receipt link's order. 404 unknown, 410 expired. */
  function open(token) {
    const found = links.resolve(token);
    if (!found) throw new HttpError(404, 'This link is not valid');
    if (found.gone) throw new HttpError(410, 'This link has expired');
    return ctxOf(found.link.channel, found.link.shop_id, found.link.card_id);
  }

  /** The signed-in customer's own order (any shop). 404 when it is not theirs. */
  function own(phone, rawId) {
    const id = String(rawId ?? '').toLowerCase();
    const row = /^[0-9a-f-]{36}$/.test(id) ? ownQ.get(id, cards.phoneKey(phone)) : null;
    if (!row) throw new HttpError(404, 'Order not found');
    const c = ctxOf('me', row.shop_id, row.id);
    if (c.card.sample) throw new HttpError(404, 'Order not found');
    return c;
  }

  function ratingOf(c) {
    const r = community.ratingOf(c.shopId, c.cardId);
    if (!r) return null;
    return { ...r, editableUntil: iso(Date.parse(r.ratedAt) + EDIT_DAYS * DAY) };
  }

  function rateWindow(row) {
    if (row.status !== 'delivered' || !row.delivered_at) return { open: false, until: null };
    const until = Date.parse(row.delivered_at) + RATE_DAYS * DAY;
    return { open: now() < until, until: iso(until) };
  }

  const balanceOf = (card, row) => dueOf({ ...card, paid: row.paid_amount === null ? null : { amount: row.paid_amount } });

  function view(c) {
    const { shop, row, card } = c;
    const v = shops.view(shop);
    const money = moneyOf(card, row.paid_amount);
    const canRate = counts(c);
    return {
      shop: { id: shop.id, displayName: shop.name, area: v.listing?.areaName ?? null, upiId: shop.upi_id ?? null, phone: v.phone },
      customer: { firstName: firstNameOf(card) },
      order: {
        id: row.id,
        number: Number.isInteger(card.serial) ? card.serial : null,
        takenAt: card.createdAt ?? null,
        items: itemsOf(card).map((i) => ({
          garment: i.garment,
          qty: Number.isInteger(i.qty) ? i.qty : 1,
          unit: i.unit === 'cm' ? 'cm' : 'in',
          measurements: i.measurements ?? {},
          notes: Array.isArray(i.notes) ? i.notes : [],
          price: typeof i.price === 'number' ? i.price : null,
        })),
        // The date the shop promises now; the first promised date is kept for the on-time figure only.
        promisedDate: card.promisedDate ?? null,
        status: row.status,
        readyAt: row.ready_at,
        deliveredAt: row.delivered_at,
        total: money.total,
        advance: money.advance,
        paid: money.paid,
        balance: balanceOf(card, row),
        paidReport: row.paid_amount === null ? null : { amount: row.paid_amount, reportedAt: row.paid_reported_at },
      },
      rating: ratingOf(c),
      rateWindow: rateWindow(row),
      channel: c.channel,
      can: { rate: canRate, pay: true, keepSizes: canRate },
      demoMode,
      version: row.server_seq,
    };
  }

  function rate(c, body) {
    const { row, card } = c;
    const garments = [...new Set(itemsOf(card).map((i) => i.garment))];
    const rating = parseRating(body, garments);
    if (row.status !== 'delivered') throw new HttpError(409, 'Rating opens once the order is delivered');
    if (!rateWindow(row).open) throw new HttpError(409, 'Rating closed 14 days after delivery');
    const counted = counts(c);
    const t = now();
    return cards.tx(() => {
      let rows = community.rowsOfOrder(c.shopId, c.cardId, card);
      if (rows.some((r) => !r)) {
        // Delivered before this server kept public rows: write them now.
        community.delivered({ shopId: c.shopId, cardId: c.cardId, card, promisedDate: row.first_promised_date,
          readyAt: row.ready_at, deliveredAt: row.delivered_at });
        rows = community.rowsOfOrder(c.shopId, c.cardId, card);
      }
      if (rows.some((r) => !r)) throw new HttpError(409, 'This sample order cannot be rated');
      const prev = community.ratingOf(c.shopId, c.cardId);
      let ratedAt = iso(t);
      if (prev) {
        if (prev.counted && !counted) throw new HttpError(403, 'This order already has a rating');
        // A counted rating replacing an uncounted one starts fresh; otherwise it is an edit.
        if (prev.counted === counted) {
          if (t > Date.parse(prev.ratedAt) + EDIT_DAYS * DAY) throw new HttpError(409, 'This rating can no longer be changed');
          ratedAt = prev.ratedAt;
        }
      }
      community.rate({
        shopId: c.shopId, cardId: c.cardId, card, promisedDate: row.first_promised_date, readyAt: row.ready_at,
        rating, counted, ratedAt, wasCounted: Boolean(prev?.counted),
      });
      cards.touch(c.shopId, c.cardId); // the shop's next pull brings the rating
      return { ok: true, counted, edited: Boolean(prev), rating: ratingOf(c) };
    });
  }

  /**
   * Records what the customer says; nothing is verified. Each report is for the balance
   * at that moment; paid_amount keeps the sum of all reports, so the shop's dueOf() and
   * this page agree. If the bill later goes up, the customer can report again for the
   * difference only. With nothing left to pay, a repeat tap adds nothing (already: true).
   */
  function paid(c) {
    const { row, card } = c;
    const before = row.paid_amount;
    const balance = balanceOf(card, row);
    if (!balance) {
      if (before !== null) return { ok: true, already: true, added: 0, paid: { amount: before, reportedAt: row.paid_reported_at } };
      throw new HttpError(409, 'Nothing left to pay on this order');
    }
    const r = cards.reportPaid(c.shopId, c.cardId, Math.round(((before ?? 0) + balance) * 100) / 100);
    return { ok: true, already: false, added: balance, paid: { amount: r.amount, reportedAt: r.reportedAt } };
  }

  /** The signed-in customer's orders in every shop, for the Orders list. */
  function listForPhone(phone) {
    const out = [];
    for (const { row, card } of cards.forPhone(phone)) {
      const shop = shops.byId(row.shop_id);
      if (!shop || (shop.expires_at && Date.parse(shop.expires_at) <= now())) continue;
      const v = shops.view(shop);
      out.push({
        id: row.id,
        shop: { id: shop.id, name: shop.name, area: v.listing?.areaName ?? null },
        garments: [...new Set(itemsOf(card).map((i) => i.garment))],
        status: row.status,
        promisedDate: card.promisedDate ?? null,
        statusAt: card.statusAt ?? null,
        readyAt: row.ready_at,
        deliveredAt: row.delivered_at,
        createdAt: card.createdAt ?? null,
        updatedAt: row.updated_at,
        total: moneyOf(card, row.paid_amount).total,
        balance: balanceOf(card, row),
        rated: Boolean(community.ratingOf(shop.id, row.id)),
      });
    }
    return { orders: out };
  }

  return {
    open,
    own,
    listForPhone,
    /** GET /api/r/:token */
    view: (token) => view(open(token)),
    /** GET /api/r/:token/state */
    state(token) {
      const { row } = open(token);
      return { status: row.status, version: row.server_seq };
    },
    /** POST /api/r/:token/rating */
    rate: (token, body) => rate(open(token), body),
    /** POST /api/r/:token/paid */
    paid: (token) => paid(open(token)),
    /** The same four for a signed-in customer's own order. */
    viewOwn: (phone, id) => view(own(phone, id)),
    stateOwn(phone, id) {
      const { row } = own(phone, id);
      return { status: row.status, version: row.server_seq };
    },
    rateOwn: (phone, id, body) => rate(own(phone, id), body),
    paidOwn: (phone, id) => paid(own(phone, id)),
  };
}
