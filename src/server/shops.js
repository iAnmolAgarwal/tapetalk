// Shops: create, sign in (with lockout), read and change "me", and demo shops.
//
// A shop's phone number is stored only encrypted plus an HMAC for lookup. Each shop
// gets a listings row (not listed) so later slices can publish it; demo shops are
// never listed and are removed 48 hours after they are made.
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { HttpError, normalizePhone } from './validate.js';
import { hashPin, verifyPin, isPin, newSalt, MAX_TRIES, LOCK_MINUTES } from './auth.js';
import { CARD_GARMENTS } from './cards.js';
import { shopScores } from './community.js';
import { findArea, areaByKey } from '../core/areas.js';

export const DEMO_HOURS = 48;
const bad = (message) => new HttpError(400, message);
const WRONG = 'Phone number or PIN is wrong';

function cleanName(name, field = 'name') {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 60) throw bad(`${field} must be text up to 60 characters`);
  return name.trim().replace(/\s+/g, ' ');
}

function slugify(name) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'shop';
  return `${base}-${randomBytes(4).toString('hex')}`;
}

// The starting cards of every demo shop (flagged sample: true; the names read as ordinary
// customers). The open order is due two days after the shop is made, so Home has work on it.
function demoCards(nowMs = Date.now()) {
  const shirtR = { chest: 40, waist: 34, shoulder: 17.5, sleeve: 24, length: 29, neck: 15 };
  const pantR = { waist: 34, hip: 40, length: 41, thigh: 24, knee: 17, bottom: 15, inseam: 31 };
  const shirtS = { chest: 36, waist: 31, shoulder: 15, sleeve: 22.5, length: 26, neck: 13.5 };
  const at = (d) => new Date(Date.UTC(2026, 10, d, 9)).toISOString();
  return [
    {
      id: randomUUID(), serial: 1, rev: 1, sample: true,
      customer: { phone: '9876543210', name: 'Ramesh Kumar' },
      items: [
        { garment: 'shirt', qty: 1, unit: 'in', measurements: shirtR, notes: ['full sleeve'], price: null },
        { garment: 'pant', qty: 1, unit: 'in', measurements: pantR, notes: ['double pleat'], price: null },
      ],
      active: 0, garment: 'shirt', unit: 'in', measurements: shirtR, notes: ['full sleeve'],
      advance: null, promisedDate: '2026-11-20', status: 'delivered', statusAt: at(20),
      transcript: '', edits: [], createdAt: at(10), updatedAt: at(20),
    },
    {
      id: randomUUID(), serial: 2, rev: 1, sample: true,
      customer: { phone: '9123456780', name: 'Sunita Rao' },
      items: [{ garment: 'shirt', qty: 1, unit: 'in', measurements: shirtS, notes: [], price: null }],
      active: 0, garment: 'shirt', unit: 'in', measurements: shirtS, notes: [],
      advance: null, promisedDate: new Date(nowMs + 2 * 86400000).toISOString().slice(0, 10), status: 'taken', statusAt: at(12),
      transcript: '', edits: [], createdAt: at(12), updatedAt: at(12),
    },
  ];
}

export function createShops(db, vault, cards, now = Date.now) {
  const pepper = vault.secret('pin');
  const q = {
    byPhone: db.prepare('SELECT * FROM shops WHERE owner_phone_idx = ?'),
    byId: db.prepare('SELECT * FROM shops WHERE id = ?'),
    insert: db.prepare(
      `INSERT INTO shops (id, name, owner_phone_idx, owner_phone_enc, pin_salt, pin_hash, kind, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    insertListing: db.prepare(
      'INSERT INTO listings (shop_id, slug, display_name, area_id, area_name, tag, listed) VALUES (?, ?, ?, ?, ?, ?, 0)'),
    listing: db.prepare('SELECT * FROM listings WHERE shop_id = ?'),
    fail: db.prepare('UPDATE shops SET failed_tries = ?, locked_until = ? WHERE id = ?'),
    reset: db.prepare('UPDATE shops SET failed_tries = 0, locked_until = NULL WHERE id = ?'),
    setShop: db.prepare('UPDATE shops SET name = ?, upi_id = ? WHERE id = ?'),
    setListing: db.prepare(
      `UPDATE listings SET display_name = ?, area_id = ?, area_name = ?, is_home = ?, address = ?, garments = ?,
       starts_at = ?, listed = ? WHERE shop_id = ?`),
    expired: db.prepare("SELECT id FROM shops WHERE kind = 'demo' AND expires_at <= ?"),
    drop: db.prepare('DELETE FROM shops WHERE id = ?'),
    dropListing: db.prepare('DELETE FROM listings WHERE shop_id = ?'),
    dropCards: db.prepare('DELETE FROM cards WHERE shop_id = ?'),
    dropOther: ['links', 'messages', 'public_orders', 'listing_stats', 'order_ratings', 'sessions', 'bookings', 'shares']
      .map((t) => db.prepare(`DELETE FROM ${t} WHERE shop_id = ?`)),
  };
  const iso = (ms = now()) => new Date(ms).toISOString();
  const phoneIdx = (phone) => vault.hmac(`phone:${phone}`);

  // Numbers that match no shop are counted in memory, so a lock does not reveal
  // whether a number has a shop.
  const ghostTries = new Map();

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

  // The shop's own figures for My shop: the shown rating (average of every fit and service
  // value), how many orders were rated, the share of delivered orders ready on time (from real
  // dates; null while nothing is known), and the fit and service averages.
  function statsOf(shopId) {
    const s = shopScores({ db, vault }, shopId);
    return { rating: s.rating, ratings: s.ratings, onTimePct: s.onTimePct, delivered: s.delivered, fit: s.fit, service: s.service };
  }

  function view(shop) {
    const l = q.listing.get(shop.id);
    return {
      id: shop.id,
      name: shop.name,
      kind: shop.kind,
      phone: vault.decrypt(shop.owner_phone_enc, `shop-phone:${shop.id}`),
      upiId: shop.upi_id ?? null,
      expiresAt: shop.expires_at,
      createdAt: shop.created_at,
      stats: statsOf(shop.id),
      listing: l && {
        slug: l.slug,
        areaId: l.area_id,
        areaName: l.area_name,
        isHome: Boolean(l.is_home),
        address: l.address,
        garments: JSON.parse(l.garments),
        startsAt: JSON.parse(l.starts_at),
        listed: Boolean(l.listed),
      },
    };
  }

  async function insertShop({ name, phone, pin, kind, areaId = null, areaName = null }) {
    const id = randomUUID();
    const salt = newSalt();
    const hash = await hashPin(pin, salt, pepper);
    const expiresAt = kind === 'demo' ? iso(now() + DEMO_HOURS * 60 * 60 * 1000) : null;
    tx(() => {
      if (q.byPhone.get(phoneIdx(phone))) throw new HttpError(409, 'A shop with this phone number already exists');
      q.insert.run(id, name, phoneIdx(phone), vault.encrypt(phone, `shop-phone:${id}`), salt, hash, kind, expiresAt, iso());
      q.insertListing.run(id, slugify(name), name, areaId, areaName, kind);
    });
    return q.byId.get(id);
  }

  function lockMessage(untilIso) {
    const minutes = Math.max(1, Math.ceil((Date.parse(untilIso) - now()) / 60000));
    return Object.assign(new HttpError(429, `Too many wrong PINs. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}`),
      { retryAfter: minutes * 60 });
  }

  return {
    view,
    byId: (id) => q.byId.get(id),

    /** Whether a live (not expired) shop uses this phone. Only asked after a code check. */
    exists(phone) {
      const shop = q.byPhone.get(phoneIdx(phone));
      return Boolean(shop && !(shop.expires_at && Date.parse(shop.expires_at) <= now()));
    },

    // gate(phone), if given, runs after the input is checked and before anything is
    // written or any PIN work is done (the routes use it to require a sign-in code token).
    async create(body, gate = null) {
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Body must be a JSON object');
      const name = cleanName(body.name);
      const phone = normalizePhone(body.phone);
      if (!phone) throw bad('phone must be a 10-digit number');
      if (!isPin(body.pin)) throw bad('pin must be 6 digits');
      const { areaId, areaName } = parseArea(body.area ?? body.areaId, body.areaName);
      gate?.(phone);
      return insertShop({ name, phone, pin: body.pin, kind: 'live', areaId, areaName });
    },

    /**
     * Checks phone + PIN. Returns the shop, or throws 401 (wrong, with triesLeft) / 429
     * (locked). gate(phone) as in create: runs before a try can be counted.
     */
    async login(body, gate = null) {
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Body must be a JSON object');
      const phone = normalizePhone(body.phone);
      if (!phone) throw bad('phone must be a 10-digit number');
      if (!isPin(body.pin)) throw bad('pin must be 6 digits');
      gate?.(phone);
      const idx = phoneIdx(phone);
      const shop = q.byPhone.get(idx);
      const t = now();

      if (!shop || (shop.expires_at && Date.parse(shop.expires_at) <= t)) {
        const g = ghostTries.get(idx) ?? { tries: 0, until: 0 };
        if (g.until > t) throw lockMessage(iso(g.until));
        await hashPin(body.pin, newSalt(), pepper); // same work as a real check
        g.tries += 1;
        ghostTries.set(idx, g);
        if (g.tries >= MAX_TRIES) {
          Object.assign(g, { tries: 0, until: t + LOCK_MINUTES * 60000 });
          throw lockMessage(iso(g.until));
        }
        throw new HttpError(401, WRONG, { triesLeft: MAX_TRIES - g.tries });
      }
      if (shop.locked_until && Date.parse(shop.locked_until) > t) throw lockMessage(shop.locked_until);

      if (!(await verifyPin(body.pin, shop.pin_salt, shop.pin_hash, pepper))) {
        const tries = (shop.locked_until ? 0 : shop.failed_tries) + 1;
        if (tries >= MAX_TRIES) {
          const until = iso(t + LOCK_MINUTES * 60000);
          q.fail.run(0, until, shop.id);
          throw lockMessage(until);
        }
        q.fail.run(tries, null, shop.id);
        throw new HttpError(401, WRONG, { triesLeft: MAX_TRIES - tries });
      }
      q.reset.run(shop.id);
      return q.byId.get(shop.id);
    },

    update(shop, body) {
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Body must be a JSON object');
      const cur = view(shop);
      const name = body.name === undefined ? cur.name : cleanName(body.name);
      let upiId = cur.upiId;
      if (body.upiId !== undefined) {
        if (body.upiId !== null && !(typeof body.upiId === 'string' && /^[\w.\-]{2,64}@[A-Za-z][\w.\-]{1,32}$/.test(body.upiId.trim()))) {
          throw bad('upiId must look like name@bank');
        }
        upiId = body.upiId === null ? null : body.upiId.trim();
      }
      const l = cur.listing;
      const area = body.area !== undefined || body.areaId !== undefined || body.areaName !== undefined
        ? parseArea(body.area !== undefined ? body.area : body.areaId !== undefined ? body.areaId : l.areaId,
          // An area cleared without a new name clears the name too.
          body.areaName !== undefined ? body.areaName : (body.area === null || body.areaId === null ? null : l.areaName))
        : { areaId: l.areaId, areaName: l.areaName };
      const isHome = body.isHome === undefined ? l.isHome : Boolean(body.isHome);
      let address = l.address;
      if (body.address !== undefined) {
        if (body.address !== null && (typeof body.address !== 'string' || body.address.length > 200)) throw bad('address must be text up to 200 characters');
        address = body.address === null ? null : body.address.trim();
      }
      let garments = l.garments;
      if (body.garments !== undefined) {
        if (!Array.isArray(body.garments) || body.garments.some((g) => !CARD_GARMENTS.includes(g))) {
          throw bad(`garments must be a list from: ${CARD_GARMENTS.join(', ')}`);
        }
        garments = [...new Set(body.garments)];
      }
      let startsAt = l.startsAt;
      if (body.startsAt !== undefined) {
        const s = body.startsAt;
        if (!s || typeof s !== 'object' || Array.isArray(s) || Object.entries(s).some(([g, p]) =>
          !CARD_GARMENTS.includes(g) || typeof p !== 'number' || !Number.isFinite(p) || p < 0 || p > 1_000_000)) {
          throw bad('startsAt must map garments to prices');
        }
        startsAt = s;
      }
      // Demo shops are never listed publicly.
      const listed = shop.kind === 'demo' ? false : body.listed === undefined ? l.listed : Boolean(body.listed);
      tx(() => {
        q.setShop.run(name, upiId, shop.id);
        q.setListing.run(name, area.areaId, area.areaName, isHome ? 1 : 0, address, JSON.stringify(garments),
          JSON.stringify(startsAt), listed ? 1 : 0, shop.id);
      });
      return view(q.byId.get(shop.id));
    },

    /** A fresh demo shop with the two sample customers. Returns { shop, phone, pin }. */
    async createDemo() {
      const pin = String(randomInt(0, 1_000_000)).padStart(6, '0');
      // Sign-in numbers for demo shops start with 00, which no Indian mobile number does.
      let phone;
      do phone = `00${String(randomInt(0, 100_000_000)).padStart(8, '0')}`; while (q.byPhone.get(phoneIdx(phone)));
      const shop = await insertShop({ name: `Demo shop ${phone.slice(-4)}`, phone, pin, kind: 'demo' });
      tx(() => { for (const card of demoCards(now())) cards.put(shop.id, card); });
      return { shop, phone, pin };
    },

    /** Removes demo shops past their 48 hours, with everything they own. */
    removeExpired() {
      const gone = q.expired.all(iso()).map((r) => r.id);
      for (const id of gone) {
        tx(() => {
          for (const stmt of q.dropOther) stmt.run(id);
          q.dropCards.run(id);
          q.dropListing.run(id);
          q.drop.run(id);
        });
      }
      const t = now();
      for (const [k, g] of ghostTries) if (g.until <= t) ghostTries.delete(k);
      return gone.length;
    },
  };
}

function parseArea(areaId, areaName) {
  if (areaName !== undefined && areaName !== null && (typeof areaName !== 'string' || areaName.length > 60)) {
    throw bad('areaName must be text up to 60 characters');
  }
  const given = areaId === undefined || areaId === null || areaId === '' ? null : areaId;
  if (given !== null && (typeof given !== 'string' || !/^[a-z0-9-]{1,40}$/.test(given))) throw bad('area must be an area id like "jayanagar"');
  const name = typeof areaName === 'string' && areaName.trim() ? areaName.trim() : null;
  if (given === null && name === null) return { areaId: null, areaName: null };
  // The typed name is kept as typed (Hindi included); when it is one of the known Bengaluru
  // areas, by its English or Hindi name, the area id is that area's.
  const known = (name && findArea(name)) || areaByKey(given);
  return { areaId: known?.key ?? given, areaName: name };
}
