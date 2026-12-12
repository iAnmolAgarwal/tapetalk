// The public side of an order: one public_orders row per garment, written on the first
// Delivered, updated by a rating, and the listing_stats rows rewritten from them.
//
// Only a fixed list of columns is ever written to public_orders: garment, price, dates,
// on-time, month, and the rating numbers. Never a name, phone number or measurement.
// Every change bumps kv.community_version so /near can reload. Callers run these inside
// the same transaction as the card change.
import { randomUUID } from 'node:crypto';
import { itemsOf } from './receipt.js';
import { istDate, onTime, shopStats, orderStars } from './rank.js';

export const PUBLIC_ORDER_COLUMNS = [
  'id', 'shop_id', 'order_key', 'garment', 'price', 'promised_date', 'ready_date', 'on_time', 'delivered_month',
  'fit', 'customer_on_time', 'experience', 'stars', 'rated_at', 'counted',
];

export function createCommunity(db, vault) {
  const q = {
    insertOrder: db.prepare(
      `INSERT OR IGNORE INTO public_orders (id, shop_id, order_key, garment, price, promised_date, ready_date, on_time, delivered_month, counted)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`),
    byKey: db.prepare('SELECT * FROM public_orders WHERE order_key = ?'),
    rate: db.prepare(
      `UPDATE public_orders SET fit = ?, customer_on_time = ?, experience = ?, stars = ?, rated_at = ?, counted = ?, on_time = ?
       WHERE order_key = ?`),
    dropOrder: db.prepare('DELETE FROM public_orders WHERE order_key = ?'),
    rowsOf: db.prepare('SELECT garment, price, on_time, counted, stars, fit, experience FROM public_orders WHERE shop_id = ?'),
    dropStats: db.prepare('DELETE FROM listing_stats WHERE shop_id = ?'),
    insertStat: db.prepare(
      `INSERT INTO listing_stats (shop_id, garment, delivered, on_time, late, rating_count, stars_sum, fit_sum, experience_sum,
         price_p25, price_p75, priced_count, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    bump: db.prepare(
      "UPDATE kv SET value = CAST(value AS INTEGER) + 1 WHERE key = 'community_version' RETURNING CAST(value AS INTEGER) AS v"),
    version: db.prepare("SELECT CAST(value AS INTEGER) AS v FROM kv WHERE key = 'community_version'"),
    rating: db.prepare('SELECT * FROM order_ratings WHERE shop_id = ? AND card_id = ?'),
    putRating: db.prepare(
      `INSERT INTO order_ratings (shop_id, card_id, fit, on_time, service, rated_at, counted) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(shop_id, card_id) DO UPDATE SET fit = excluded.fit, on_time = excluded.on_time, service = excluded.service,
         rated_at = excluded.rated_at, counted = excluded.counted`),
  };

  const orderKey = (shopId, cardId, i) => vault.hmac(`order:${shopId}:${cardId}:${i}`);

  function rewriteStats(shopId, at) {
    q.dropStats.run(shopId);
    for (const s of shopStats(q.rowsOf.all(shopId))) {
      q.insertStat.run(shopId, s.garment, s.delivered, s.onTime, s.late, s.ratingCount, s.starsSum, s.fitSum, s.experienceSum,
        s.priceP25, s.priceP75, s.pricedCount, at);
    }
  }

  /** The public rows of one order, in item order (missing ones are null). */
  function rowsOfOrder(shopId, cardId, card) {
    return itemsOf(card).map((item, i) => q.byKey.get(orderKey(shopId, cardId, i)) ?? null);
  }

  return {
    orderKey,
    rowsOfOrder,
    rewriteStats,
    version: () => q.version.get()?.v ?? 0,

    /**
     * First Delivered: one row per garment, stats, version. Sample cards stay out.
     * Returns the number of rows written.
     */
    delivered({ shopId, cardId, card, promisedDate, readyAt, deliveredAt }) {
      if (card.sample) return 0;
      let written = 0;
      itemsOf(card).forEach((item, i) => {
        const price = typeof item.price === 'number' ? item.price : null;
        const ot = onTime({ promisedDate, readyAt });
        written += Number(q.insertOrder.run(randomUUID(), shopId, orderKey(shopId, cardId, i), item.garment, price,
          promisedDate ?? null, istDate(readyAt), ot === null ? null : Number(ot), istDate(deliveredAt)?.slice(0, 7) ?? null).changes);
      });
      if (written) {
        rewriteStats(shopId, deliveredAt);
        q.bump.get();
      }
      return written;
    },

    /**
     * Stores the order's one rating: the three parts in order_ratings (one row per order),
     * and the same numbers on every garment row of public_orders. The on-time figure stays
     * the one worked out from real dates; the customer's Yes/No is kept beside it.
     * Counted ratings change the stats and the version; uncounted ones leave the listing alone.
     * rating: { fit: 1-5, onTime: true|false, service: 1-5 }.
     */
    rate({ shopId, cardId, card, promisedDate, readyAt, rating, counted, ratedAt, wasCounted }) {
      const s = orderStars(rating.fit, rating.service);
      const ot = onTime({ promisedDate, readyAt });
      itemsOf(card).forEach((item, i) => {
        q.rate.run(rating.fit, rating.onTime ? 1 : 0, rating.service, s, ratedAt, counted ? 1 : 0, ot === null ? null : Number(ot),
          orderKey(shopId, cardId, i));
      });
      q.putRating.run(shopId, cardId, rating.fit, rating.onTime === null || rating.onTime === undefined ? null : Number(rating.onTime),
        rating.service, ratedAt, counted ? 1 : 0);
      if (counted || wasCounted) {
        rewriteStats(shopId, ratedAt);
        q.bump.get();
      }
    },

    /**
     * An order that is no longer delivered (Undo delivered) or is deleted: its public rows go,
     * and the stats and version follow. The rating stays in order_ratings (it counts again if
     * the order is delivered again). Returns the number of rows removed.
     */
    undelivered({ shopId, cardId }) {
      let gone = 0;
      for (let i = 0; i < 20; i++) gone += Number(q.dropOrder.run(orderKey(shopId, cardId, i)).changes);
      if (gone) {
        rewriteStats(shopId, new Date().toISOString());
        q.bump.get();
      }
      return gone;
    },

    /** The order's rating row, or null: { fit, onTime (true/false/null), service, ratedAt, counted }. */
    ratingOf(shopId, cardId) {
      const r = q.rating.get(shopId, cardId);
      if (!r) return null;
      return { fit: r.fit, onTime: r.on_time === null ? null : r.on_time === 1, service: r.service, ratedAt: r.rated_at, counted: r.counted === 1 };
    },

    /**
     * Once, for data from before order_ratings existed: every rated order's public rows
     * become one order_ratings row. fit = the garments' fit (mean, rounded), service = the
     * old "experience", on_time = the customer's old answer. A row with only an overall
     * score gets fit = service = that score and on_time = NULL.
     * cardsOf() yields { shopId, cardId, card } for every live card.
     */
    backfillRatings(cardsOf) {
      let n = 0;
      for (const { shopId, cardId, card } of cardsOf()) {
        if (q.rating.get(shopId, cardId)) continue;
        const rated = rowsOfOrder(shopId, cardId, card).filter((r) => r?.rated_at);
        if (!rated.length) continue;
        const fits = rated.map((r) => r.fit).filter((v) => Number.isInteger(v));
        const score = Math.min(5, Math.max(1, Math.round(rated[0].stars ?? 3)));
        const fit = fits.length ? Math.round(fits.reduce((a, b) => a + b, 0) / fits.length) : score;
        const service = Number.isInteger(rated[0].experience) ? rated[0].experience : score;
        const ot = fits.length && rated[0].customer_on_time !== null ? rated[0].customer_on_time : null;
        q.putRating.run(shopId, cardId, fit, ot, service, rated[0].rated_at, rated[0].counted);
        n += 1;
      }
      return n;
    },
  };
}

/**
 * A shop's scores for every screen that shows them (tailor's My shop, the directory, the
 * tailor's public page), one definition and one rounding for all:
 * - rating: the average of every fit and service value, one decimal
 * - ratings: the number of rated orders; fit and service averages, one decimal
 * - onTimePct: the share of delivered orders (one per order, not per garment) that were on
 *   time: ready by the first promised date, and the customer did not answer No to "On time"
 *   (a counted rating's answer; a Yes never makes a late order on time)
 * Counted ratings only, and only orders that are delivered now (an undone Delivered or a
 * deleted order drops out). app: the server's app object (needs app.db; app.vault for the
 * per-order on-time share, else the garment rows of listing_stats are used).
 */
export function shopScores(app, shopId) {
  const db = app.db ?? app.store?.db;
  const vault = app.vault ?? null;
  const r = db.prepare(
    `SELECT COUNT(*) AS n, SUM(o.fit) AS fit, SUM(o.service) AS service FROM order_ratings o
     JOIN cards c ON c.shop_id = o.shop_id AND c.id = o.card_id
     WHERE o.shop_id = ? AND o.counted = 1 AND c.status = 'delivered' AND c.deleted_at IS NULL`).get(shopId);
  const n = r?.n ?? 0;
  const one = (v) => Math.round(v * 10) / 10;
  let onTime = 0;
  let late = 0;
  let delivered = 0;
  if (vault) {
    const pub = db.prepare('SELECT on_time FROM public_orders WHERE order_key = ?');
    const orders = db.prepare(
      `SELECT c.id, o.on_time AS said, o.counted FROM cards c
       LEFT JOIN order_ratings o ON o.shop_id = c.shop_id AND o.card_id = c.id
       WHERE c.shop_id = ? AND c.status = 'delivered' AND c.deleted_at IS NULL`).all(shopId);
    for (const o of orders) {
      // The first garment's public row stands for the order; none: a sample or not public yet.
      const p = pub.get(vault.hmac(`order:${shopId}:${o.id}:0`));
      if (!p) continue;
      delivered += 1;
      if (p.on_time === null) continue;
      if (p.on_time === 1 && !(o.counted === 1 && o.said === 0)) onTime += 1;
      else late += 1;
    }
  } else {
    const s = db.prepare("SELECT on_time, late, delivered FROM listing_stats WHERE shop_id = ? AND garment = ''").get(shopId);
    if (s) ({ on_time: onTime, late, delivered } = s);
  }
  const known = onTime + late;
  return {
    fit: n ? one(r.fit / n) : null,
    service: n ? one(r.service / n) : null,
    rating: n ? one((r.fit + r.service) / (2 * n)) : null,
    ratings: n,
    onTimePct: known ? Math.round((onTime / known) * 100) : null,
    delivered,
  };
}
