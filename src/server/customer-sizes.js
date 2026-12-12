// The customer's "My sizes": every measurement any shop took for one phone number,
// grouped by garment, and the one set per garment the customer marks "Best fit".
//
// A measurement set is one garment (item) with at least one size on one card (order)
// whose customer phone is this phone, in any shop. Sets are never merged or compared:
// each keeps its shop and date.
//
// - Cards are found by the keyed hash the card store keeps (cards.customer_idx =
//   vault.hmac('phone:' + phone)) and read through cards.forLink(), the same accessor
//   the customer link pages use. The decrypted phone is checked again.
// - Deleted cards and the demo shops' sample cards (card.sample === true) are left out.
// - Set id: "<shopId>:<cardId>:<item index>", stable while the card keeps its items.
// - Best fit is kept per (phone hash, garment); no phone number is stored in the clear.
//   A pin whose set has gone (card deleted, item removed) is ignored.
//
// The lead wires either style:
//   const sizes = createCustomerSizes(db, { vault, cards, shops });
//   sizes.sizesForPhone(phone); sizes.setBestFit(phone, garment, setIdOrNull);
// or the thin wrappers sizesForPhone(app, phone) / setBestFit(app, phone, garment, setId),
// which take app.db (or a third argument db) and app.vault / app.cards / app.shops.
import { HttpError, normalizePhone } from './validate.js';
import { CARD_GARMENTS } from './cards.js';
import { itemsOf } from './receipt.js';
import { GARMENTS, cardRows } from '../core/garments.js';

/** The table for "Best fit" pins, and an index for finding a phone's cards. Safe to run twice. */
export const MIGRATION_SQL = `
  CREATE TABLE IF NOT EXISTS customer_best_fit (
    phone_idx TEXT NOT NULL,
    garment TEXT NOT NULL,
    set_id TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (phone_idx, garment)
  );
  CREATE INDEX IF NOT EXISTS cards_customer ON cards (customer_idx);
`;

/** The app's usual garment order: the tailor app's garments, then the card-only ones. */
export const GARMENT_ORDER = [...new Set([...Object.keys(GARMENTS), ...CARD_GARMENTS])];

const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = (iso) => {
  const t = Date.parse(iso ?? '');
  return Number.isNaN(t) ? null : IST_DAY.format(new Date(t));
};
const isSize = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

// Sizes in the garment's standard order, then any other size the tailor added, as saved.
function sizesOf(garment, measurements) {
  const m = measurements && typeof measurements === 'object' ? measurements : {};
  const order = [...new Set([...cardRows(garment), ...Object.keys(m)])];
  return order.filter((f) => isSize(m[f])).map((f) => ({ field: f, value: m[f] }));
}

function phoneOrThrow(raw) {
  const phone = normalizePhone(raw);
  if (!phone) throw new HttpError(400, 'Phone must be 10 digits');
  return phone;
}

export function createCustomerSizes(db, { vault, cards, shops, includeSamples = false, now = Date.now } = {}) {
  if (!db || !vault || !cards || !shops) throw new Error('createCustomerSizes needs db, vault, cards and shops');
  const findCards = db.prepare('SELECT shop_id, id FROM cards WHERE customer_idx = ? AND deleted_at IS NULL');
  // Prepared on first use, so building this before the migration has run does not fail.
  let pins = null;
  const pinQ = () => {
    pins ??= {
      all: db.prepare('SELECT garment, set_id FROM customer_best_fit WHERE phone_idx = ?'),
      put: db.prepare(
        `INSERT INTO customer_best_fit (phone_idx, garment, set_id, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(phone_idx, garment) DO UPDATE SET set_id = excluded.set_id, updated_at = excluded.updated_at`),
      drop: db.prepare('DELETE FROM customer_best_fit WHERE phone_idx = ? AND garment = ?'),
    };
    return pins;
  };
  const idxOf = (phone) => vault.hmac(`phone:${phone}`);

  // Every set of this phone, unsorted: { garment, set } with set.at for ordering.
  function setsOf(phone) {
    const out = [];
    const shopCache = new Map();
    for (const { shop_id: shopId, id } of findCards.all(idxOf(phone))) {
      const got = cards.forLink(shopId, id);
      if (!got) continue;
      const { row, card } = got;
      if (card?.customer?.phone !== phone) continue;
      if (card.sample === true && !includeSamples) continue;
      if (!shopCache.has(shopId)) shopCache.set(shopId, shops.byId(shopId) ?? null);
      const shop = shopCache.get(shopId);
      if (!shop) continue;
      const at = card.createdAt ?? card.updatedAt ?? row.updated_at;
      itemsOf(card).forEach((item, i) => {
        if (!item || typeof item.garment !== 'string') return;
        const sizes = sizesOf(item.garment, item.measurements);
        if (!sizes.length) return;
        out.push({
          garment: item.garment,
          at: String(at ?? ''),
          set: {
            id: `${shopId}:${id}:${i}`,
            shopId,
            shopName: shop.name,
            date: dayOf(at),
            unit: item.unit === 'cm' ? 'cm' : 'in',
            sizes,
          },
        });
      });
    }
    return out;
  }

  function sizesForPhone(rawPhone) {
    const phone = phoneOrThrow(rawPhone);
    const all = setsOf(phone);
    let pinRows = [];
    try {
      pinRows = pinQ().all.all(idxOf(phone));
    } catch (err) {
      // Before MIGRATION_SQL has run there are simply no pins; anything else is a real error.
      if (!/no such table/i.test(String(err?.message))) throw err;
    }
    const pinned = new Map(pinRows.map((r) => [r.garment, r.set_id]));
    const byGarment = new Map();
    for (const s of all) {
      if (!byGarment.has(s.garment)) byGarment.set(s.garment, []);
      byGarment.get(s.garment).push(s);
    }
    const rank = (g) => {
      const i = GARMENT_ORDER.indexOf(g);
      return i === -1 ? GARMENT_ORDER.length : i;
    };
    const garments = [...byGarment.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((garment) => {
      const pin = pinned.get(garment);
      const sets = byGarment.get(garment)
        .map((s) => ({ ...s, best: s.set.id === pin }))
        // Best fit first, then newest first; the id keeps the order fixed on equal dates.
        .sort((a, b) => (b.best - a.best) || b.at.localeCompare(a.at) || a.set.id.localeCompare(b.set.id))
        .map((s) => ({ ...s.set, bestFit: s.best }));
      return { garment, sets };
    });
    return { garments };
  }

  /** Pins one set per garment, or clears the pin with setId null. Returns the new sizesForPhone(). */
  function setBestFit(rawPhone, garment, setId) {
    const phone = phoneOrThrow(rawPhone);
    if (typeof garment !== 'string' || !GARMENT_ORDER.includes(garment)) throw new HttpError(400, 'Unknown garment');
    const idx = idxOf(phone);
    if (setId === null || setId === undefined || setId === '') {
      pinQ().drop.run(idx, garment);
      return sizesForPhone(phone);
    }
    if (typeof setId !== 'string' || setId.length > 120) throw new HttpError(400, 'setId must be text or null');
    const mine = setsOf(phone).some((s) => s.garment === garment && s.set.id === setId);
    if (!mine) throw new HttpError(404, 'No such measurement set for this garment');
    pinQ().put.run(idx, garment, setId, new Date(now()).toISOString());
    return sizesForPhone(phone);
  }

  return { sizesForPhone, setBestFit };
}

// One instance per database for the thin wrappers.
const instances = new WeakMap();
function fromApp(app, db) {
  const handle = db ?? app?.db ?? app?.store?.db;
  if (!handle) throw new Error('customer-sizes: pass app.db (or the db as the last argument)');
  let inst = instances.get(handle);
  if (!inst) {
    inst = createCustomerSizes(handle, { vault: app.vault, cards: app.cards, shops: app.shops, now: app.now });
    instances.set(handle, inst);
  }
  return inst;
}

/** { garments: [{ garment, sets: [{ id, shopId, shopName, date, unit, sizes: [{ field, value }], bestFit }] }] } */
export const sizesForPhone = (app, phone, db) => fromApp(app, db).sizesForPhone(phone);

/** Pins (or with null clears) the Best fit set of a garment. Returns the same shape as sizesForPhone. */
export const setBestFit = (app, phone, garment, setIdOrNull, db) => fromApp(app, db).setBestFit(phone, garment, setIdOrNull);
