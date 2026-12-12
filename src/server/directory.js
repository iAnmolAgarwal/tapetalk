// "Find a tailor": the public list of tailors near a customer, and one tailor's page.
//
// Public, read only. A listed shop is any shop with a name and an area (the area text the
// tailor typed in My shop, listings.area_name); a demo shop past its 48 hours is left out.
// Scores come from the customer ratings through one injected function, shopScores(shopId)
// (the rating tables are not read here). Garments come from the shop's own cards through
// cards.pull (the vault decrypts them; only the garment names leave this module).
// Orders with you are counted by the HMAC of the customer's phone (cards.customer_idx).
//
// No payload carries a customer's name, phone, size or note; the only phone is the shop's.
import { AREAS, areaByKey, findArea, distanceM, nearestArea, DEFAULT_AREA_KEY, NEAR_M } from '../core/areas.js';
import { itemsOf } from './receipt.js';
import { CARD_GARMENTS } from './cards.js';
import { normalizePhone } from './validate.js';
import { shopScores } from './community.js';

// Stitches are listed in this order (the prototype's), any other card garment after them.
const GARMENT_ORDER = ['shirt', 'pant', 'kurta', 'blouse', 'salwar', 'kameez', 'churidar', 'lehenga', 'petticoat', 'sherwani', 'coat', 'waistcoat'];

/** Awning colours, chosen steadily from the shop id. */
export const AWNINGS = ['periwinkle', 'sunflower', 'pink', 'orange'];

export function awningFor(id) {
  let h = 5381;
  for (const ch of String(id)) h = (Math.imul(h, 33) + ch.charCodeAt(0)) >>> 0;
  return AWNINGS[h % AWNINGS.length];
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pct = (v) => (num(v) === null ? null : Math.max(0, Math.min(100, Math.round(v))));
const one = (v) => (num(v) === null ? null : Math.round(v * 10) / 10);

/** The list rating: the average of fit and service, one decimal; null with no ratings. */
export function listRating({ fit, service, ratings }) {
  if (!ratings) return null;
  const parts = [num(fit), num(service)].filter((v) => v !== null);
  if (!parts.length) return null;
  // In tenths first, so 4.55 rounds to 4.6 as the prototype does.
  const tenths = parts.map((v) => Math.round(v * 10));
  return Math.round(tenths.reduce((a, b) => a + b, 0) / tenths.length) / 10;
}

/** Reads { lat, lng, area, all } from a URLSearchParams or a plain object. */
export function readQuery(q = {}) {
  const get = (k) => (typeof q.get === 'function' ? q.get(k) : q[k]);
  const f = (k) => {
    const v = get(k);
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const all = get('all');
  return { lat: f('lat'), lng: f('lng'), area: get('area') ?? null, all: all === true || all === 1 || all === '1' || all === 'true' };
}

/**
 * deps:
 *   shopScores(shopId) -> { fit, service, onTimePct, ratings }   (the lead's function, already bound to the app)
 *   cards   - createCards(): pull(shopId, 0) -> { cards: [{ card }] }
 *   shops   - createShops(): byId(id), view(shopRow).phone
 *   vault   - createVault(): hmac(text)
 *   now()   - clock in ms (a demo shop past expires_at is not listed)
 */
export function createDirectory(db, { shopScores, cards, shops, vault, now = Date.now } = {}) {
  if (typeof shopScores !== 'function') throw new Error('createDirectory needs shopScores(shopId)');
  const q = {
    listed: db.prepare(
      `SELECT s.id, s.name, s.kind, s.expires_at, s.created_at, l.area_name
       FROM shops s JOIN listings l ON l.shop_id = s.id
       WHERE s.kind <> 'demo' AND trim(s.name) <> '' AND l.area_name IS NOT NULL AND trim(l.area_name) <> ''`),
    one: db.prepare(
      `SELECT s.id, s.name, s.kind, s.expires_at, s.created_at, l.area_name
       FROM shops s LEFT JOIN listings l ON l.shop_id = s.id WHERE s.id = ?`),
    withYou: db.prepare('SELECT COUNT(*) AS n FROM cards WHERE shop_id = ? AND customer_idx = ? AND deleted_at IS NULL'),
  };

  const current = (row) => Boolean(row && row.name?.trim()) && !(row.expires_at && Date.parse(row.expires_at) <= now());
  const live = (row) => current(row) && Boolean(row.area_name?.trim());

  // Where the customer is: the exact position when it is inside Bengaluru, else the centre
  // of the chosen area, else the default area.
  function origin({ lat, lng, area }) {
    const near = lat !== null && lng !== null ? nearestArea(lat, lng) : null;
    if (near) return { at: { lat, lng }, area: near, exact: true };
    const chosen = areaByKey(area) ?? findArea(area) ?? areaByKey(DEFAULT_AREA_KEY);
    return { at: chosen, area: chosen, exact: false };
  }

  function scoresOf(id) {
    const s = shopScores(id) ?? {};
    const ratings = Number.isInteger(s.ratings) && s.ratings > 0 ? s.ratings : 0;
    return {
      ratings,
      // The shop's own shown rating (community.shopScores: every fit and service value
      // averaged, then rounded once), so My shop and Find a tailor show the same number.
      rating: ratings && num(s.rating) !== null ? one(s.rating) : null,
      fit: ratings ? one(s.fit) : null,
      service: ratings ? one(s.service) : null,
      onTimePct: pct(s.onTimePct),
    };
  }

  // where: origin(). sameArea: measured from the customer's area centre to the same area's
  // centre, so the screen says "In your area" rather than a made-up distance.
  function base(row, where) {
    const at = where.at;
    const area = findArea(row.area_name ?? '');
    const year = Number(String(row.created_at ?? '').slice(0, 4));
    return {
      id: row.id,
      name: row.name.trim(),
      area: (row.area_name ?? '').trim(),
      areaKey: area?.key ?? null,
      distanceM: area ? Math.round(distanceM(at, area)) : null,
      sameArea: Boolean(area && !where.exact && area.key === where.area.key),
      since: Number.isInteger(year) && year > 2000 ? year : null,
      awning: awningFor(row.id),
    };
  }

  const byDistance = (a, b) => (a.distanceM === null) - (b.distanceM === null)
    || (a.distanceM ?? 0) - (b.distanceM ?? 0)
    || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
    || (a.id < b.id ? -1 : 1);

  return {
    /**
     * Shops nearest first; shops whose area matches no table entry come last with
     * distanceM null. Without all: measured shops within 10 km, then the unmeasured ones,
     * or nothing when no measured shop is within 10 km. near says whether the limit applied.
     */
    listShops(query = {}) {
      const { lat, lng, area, all } = readQuery(query);
      const where = origin({ lat, lng, area });
      let list = q.listed.all().filter(live).map((row) => base(row, where))
        .filter((s) => all || s.distanceM === null || s.distanceM <= NEAR_M);
      // A shop whose area is not in the table is "somewhere in Bengaluru": it follows the
      // nearby shops, but alone it does not count as near (the empty state shows instead).
      if (!all && !list.some((s) => s.distanceM !== null)) list = [];
      list = list.sort(byDistance)
        .map((s) => {
          const sc = scoresOf(s.id);
          return { ...s, rating: sc.rating ?? listRating(sc), onTimePct: sc.ratings ? sc.onTimePct : null, ratings: sc.ratings };
        });
      return { area: { key: where.area.key, name: where.area.name, hi: where.area.hi }, near: !all, shops: list };
    },

    /**
     * One tailor's public page, or null for an unknown id (or a demo shop past its time).
     * A shop not in the list yet (no area typed) still has a page, with area ''.
     */
    shopPage(shopId, query = {}) {
      if (typeof shopId !== 'string' || !shopId || shopId.length > 80) return null;
      const row = q.one.get(shopId);
      if (!current(row)) return null;
      const { lat, lng, area } = readQuery(query);
      // Only a plain object from the route carries the signed-in phone; never the address.
      const phone = typeof query.get === 'function' ? null : query.phone;
      const where = origin({ lat, lng, area });
      const s = base(row, where);
      const sc = scoresOf(s.id);

      const seen = new Set();
      for (const { card } of cards?.pull(shopId, 0).cards ?? []) {
        if (card?.sample) continue;
        for (const item of itemsOf(card)) if (CARD_GARMENTS.includes(item.garment)) seen.add(item.garment);
      }
      const garments = [...GARMENT_ORDER, ...CARD_GARMENTS].filter((g, i, all) => seen.has(g) && all.indexOf(g) === i);

      let shopPhone = null;
      try {
        const full = shops?.byId(shopId);
        shopPhone = full ? shops.view(full).phone ?? null : null;
      } catch { shopPhone = null; }

      const me = normalizePhone(phone ?? '');
      const ordersWithYou = me && vault ? q.withYou.get(shopId, vault.hmac(`phone:${me}`)).n : 0;

      return {
        ...s,
        rating: sc.rating ?? listRating(sc),
        fit: sc.fit,
        service: sc.service,
        onTimePct: sc.ratings ? sc.onTimePct : null,
        ratings: sc.ratings,
        garments,
        phone: shopPhone,
        ordersWithYou,
      };
    },
  };
}

// ---- wrappers for src/server/routes.js: app is the server's app object (app.db, app.cards,
// app.shops, app.vault); q is a plain object { lat, lng, area, all, phone }. ----

const cache = new WeakMap();
function directoryOf(app, scores) {
  let d = cache.get(app);
  if (!d || d.scores !== scores) {
    const db = app.db ?? app.store?.db;
    d = {
      scores,
      dir: createDirectory(db, { shopScores: (id) => scores(app.db ? app : { ...app, db }, id), cards: app.cards, shops: app.shops, vault: app.vault }),
    };
    cache.set(app, d);
  }
  return d.dir;
}

/** GET /api/tailors?lat=&lng=&area=&all=1 (no sign-in). q: { lat, lng, area, all }. */
export function listShops(app, q = {}, scores = shopScores) {
  return directoryOf(app, scores).listShops(q);
}

/**
 * GET /api/tailors/:id?lat=&lng=&area= (no sign-in). q: { lat, lng, area, phone } where phone is
 * the signed-in customer's (from the session, never from the address), or null. Null when unknown.
 */
export function shopPage(app, id, q = {}, scores = shopScores) {
  const plain = q && typeof q.get === 'function' ? readQuery(q) : { ...q };
  return directoryOf(app, scores).shopPage(String(id ?? ''), plain);
}

export { AREAS };
