#!/usr/bin/env node
// The data for the live demo: one real account and five sample shops.
//   DATA_DIR=<dir> node tools/seed-finale.js --wipe
//
// --wipe deletes everything people made in that data folder (shops, PINs, sessions, orders,
// messages, receipt links, ratings, the Find a tailor listings, customers and their
// sessions, sizes pins, cloth photos), then writes:
// - Sharma Tailors, Koramangala: the owner's shop on his own phone number, with 15 orders
//   for 8 customers in every state (due today, tomorrow and later, one late, ready with a
//   balance, delivered and paid, delivered with a balance), receipts sent, and ratings.
// - The same phone as a customer ("Anmol") with orders at three of the sample shops.
// - The five sample shops of tools/seed-demo.js, with orders and ratings, so Find a
//   tailor has shops around Bengaluru.
// Every other name and number is made up; those phone numbers start with 555, which no
// Indian mobile number does. Dates are counted from today (India time).
//
// Everything is written through the app's own modules (shops, cards, messages, community,
// customer sign-in, sizes), with their clocks set to when each step happened, so the rows
// are the ones the app itself would have written. Without --wipe it refuses a data folder
// that already holds anything. Running it twice gives the same result.
import { resolve, join } from 'node:path';
import { existsSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/server/db.js';
import { seed as seedLegacy } from '../src/server/seed.js';
import { createVault } from '../src/server/vault.js';
import { createCommunity } from '../src/server/community.js';
import { createCards } from '../src/server/cards.js';
import { createShops } from '../src/server/shops.js';
import { createLinks } from '../src/server/links.js';
import { createMessages } from '../src/server/messages.js';
import { createCustomerSessions } from '../src/server/customer-auth.js';
import { createCustomerSizes } from '../src/server/customer-sizes.js';
import { istDate } from '../src/server/rank.js';

const DAY = 86400000;
const IST = 5.5 * 60 * 60 * 1000;

export const OWNER = {
  phone: '8791768081',
  pin: '123456',
  shop: 'Sharma Tailors',
  area: 'koramangala',
  areaName: 'Koramangala',
  upi: 'sharmatailors@okaxis',
  customerName: 'Anmol',
};
export const SAMPLE_PIN = '246810';

// The five sample shops of tools/seed-demo.js (same names, areas, phones and UPI IDs).
export const SAMPLE_SHOPS = [
  { name: 'Meher Tailors', area: 'indiranagar', areaName: 'Indiranagar', phone: '5550000101', upi: 'mehertailors@okaxis', since: 400 },
  { name: 'Noor Stitch House', area: 'koramangala', areaName: 'Koramangala', phone: '5550000102', upi: 'noorstitch@okhdfc', since: 400 },
  { name: 'Sri Lakshmi Ladies Tailor', area: 'jayanagar', areaName: 'Jayanagar', phone: '5550000103', upi: null, since: 400 },
  { name: 'Royal Gents Tailoring', area: 'malleshwaram', areaName: 'Malleshwaram', phone: '5550000104', upi: 'royalgents@oksbi', since: 90 },
  { name: 'Kavya Boutique', area: 'hsr-layout', areaName: 'HSR Layout', phone: '5550000105', upi: null, since: 90 },
];

// Sizes in inches, by person and garment.
const SIZES = {
  anmol: {
    shirt: { chest: 40, waist: 36.5, shoulder: 18, sleeve: 24.5, length: 29.5, neck: 15.75, cuff: 9.5 },
    shirt2: { chest: 40.5, waist: 36.5, shoulder: 18, sleeve: 24.75, length: 29.5, neck: 15.75, cuff: 9.5 },
    pant: { waist: 34, hip: 40.5, length: 40, thigh: 24, knee: 17.5, bottom: 15, inseam: 30.5, rise: 11 },
    pant2: { waist: 34.5, hip: 40.5, length: 40.25, thigh: 24, knee: 17.5, bottom: 14.5, inseam: 30.5, rise: 11 },
    kurta: { chest: 41, waist: 38, shoulder: 18, sleeve: 25, length: 40, neck: 16, hip: 41.5 },
    kurta2: { chest: 41.5, waist: 38, shoulder: 18.25, sleeve: 25, length: 41, neck: 16, hip: 42 },
  },
  rajesh: {
    shirt: { chest: 42, waist: 38.5, shoulder: 18.5, sleeve: 25, length: 30, neck: 16, cuff: 10 },
    pant: { waist: 36, hip: 42, length: 40.5, thigh: 25, knee: 18.5, bottom: 15.5, inseam: 30.5, rise: 11.5 },
    pant2: { waist: 36.5, hip: 42.5, length: 40.5, thigh: 25.5, knee: 18.5, bottom: 15.5, inseam: 30.5, rise: 11.75 },
  },
  priya: {
    blouse: { bust: 35, underbust: 30.5, waist: 29, shoulder: 14.5, armhole: 16, sleeve: 11, bicep: 11.5, length: 15, frontNeckDepth: 7, backNeckDepth: 9.5 },
    blouse2: { bust: 35.5, underbust: 30.5, waist: 29.5, shoulder: 14.5, armhole: 16, sleeve: 11.5, bicep: 11.75, length: 15, frontNeckDepth: 7.5, backNeckDepth: 10 },
  },
  imran: {
    sherwani: { chest: 40, waist: 35, hip: 41, shoulder: 18, sleeve: 25.25, length: 42, neck: 15.5, armhole: 19 },
    kurta: { chest: 41, waist: 37, shoulder: 18, sleeve: 25, length: 41, neck: 15.5, hip: 42 },
  },
  sunita: {
    blouse: { bust: 37.5, underbust: 32, waist: 32, shoulder: 15, armhole: 17, sleeve: 12, bicep: 13, length: 15.5, frontNeckDepth: 6.5, backNeckDepth: 8 },
    kameez: { chest: 38, waist: 34, hip: 42, shoulder: 15, sleeve: 16.5, length: 41, armhole: 17, frontNeckDepth: 6.5, backNeckDepth: 5.5 },
    salwar: { waist: 34, hip: 43, length: 38.5, thigh: 25.5, knee: 17.5, bottom: 15 },
  },
  vikas: {
    kurta: { chest: 39, waist: 34.5, shoulder: 17.5, sleeve: 24.5, length: 40, neck: 15, hip: 39.5 },
    kurta2: { chest: 39.5, waist: 35, shoulder: 17.5, sleeve: 24.5, length: 40.5, neck: 15.25, hip: 40 },
    waistcoat: { chest: 39.5, waist: 35, hip: 40, shoulder: 17.5, length: 26, neck: 15.25 },
  },
  kavitha: {
    kameez: { chest: 36, waist: 31, hip: 39, shoulder: 14.75, sleeve: 16, length: 40, armhole: 16.5, frontNeckDepth: 7, backNeckDepth: 6 },
    salwar: { waist: 31, hip: 40, length: 39, thigh: 23, knee: 16, bottom: 14 },
    blouse: { bust: 36, underbust: 31, waist: 30.5, shoulder: 14.75, armhole: 16.5, sleeve: 10.5, bicep: 12, length: 14.5, frontNeckDepth: 7.5, backNeckDepth: 10 },
  },
  aditya: {
    shirt: { chest: 38, waist: 33, shoulder: 17, sleeve: 24, length: 28.5, neck: 15, cuff: 9.5 },
    pant: { waist: 32, hip: 38, length: 41, thigh: 22.5, knee: 17, bottom: 14.5, inseam: 31.5, rise: 10.75 },
  },
  fatima: {
    kameez: { chest: 38, waist: 33.5, hip: 41, shoulder: 15, sleeve: 17, length: 42, armhole: 17, frontNeckDepth: 7.5, backNeckDepth: 5.5 },
    salwar: { waist: 34, hip: 42, length: 38.5, thigh: 25, knee: 17, bottom: 15 },
  },
  // Customers of the sample shops.
  men: {
    shirt: { chest: 40, waist: 36, shoulder: 18, sleeve: 24.5, length: 29, neck: 15.5, cuff: 9.5 },
    pant: { waist: 34, hip: 40, length: 40, thigh: 24, knee: 18, bottom: 15, inseam: 30, rise: 11 },
    kurta: { chest: 42, waist: 40, shoulder: 18.5, sleeve: 25, length: 40, neck: 16, hip: 42 },
    sherwani: { chest: 41, waist: 37, hip: 42, shoulder: 18, sleeve: 25, length: 42, neck: 16 },
  },
  women: {
    blouse: { bust: 34, underbust: 29.5, waist: 28, shoulder: 14, armhole: 15.5, sleeve: 10, bicep: 11, length: 15, frontNeckDepth: 7, backNeckDepth: 9 },
    salwar: { waist: 30, hip: 38, length: 39, thigh: 22.5, knee: 16, bottom: 14 },
    kameez: { chest: 35, waist: 30, hip: 38.5, shoulder: 14.5, sleeve: 16, length: 40, armhole: 16, frontNeckDepth: 7, backNeckDepth: 5.5 },
    kurta: { chest: 36, waist: 32, shoulder: 14.5, sleeve: 16.5, length: 38, neck: 14, hip: 39 },
  },
};

// One order: who, what [garment, price, size key, qty], when (days from today and India time),
// money, notes and the customer's rating [fit, on time, service].
//   taken [day, 'hh:mm'], promised day, ready / delivered [day, 'hh:mm'] or null.
//   collected: paid at the counter on delivery (default: the whole balance).
// Messages: every order's receipt went out; an order still waiting for pickup also has its
// "ready" message. Which message the tailor opened on WhatsApp is known only to that phone,
// so older orders carry no "ready" or "thank you" message (a new phone would offer to send
// them all again).
const o = (phone, name, sizes, items, taken, promised, ready, delivered, advance, extra = {}) =>
  ({ phone, name, sizes, items, taken, promised, ready, delivered, advance, ...extra });

const ANMOL = [OWNER.phone, OWNER.customerName, 'anmol'];

const OWNER_ORDERS = [
  o('5550030001', 'Rajesh Verma', 'rajesh', [['shirt', 650], ['pant', 750]], [-62, '11:20'], -55, [-56, '17:00'], [-55, '18:30'], 500,
    { rating: [5, true, 5], notes: ['pant double pleat'] }),
  o('5550030002', 'Priya Nair', 'priya', [['blouse', 950]], [-47, '16:05'], -40, [-41, '12:10'], [-40, '19:00'], 500,
    { rating: [4, true, 5], notes: ['boat neck', 'back hooks'] }),
  o('5550030005', 'Vikas Reddy', 'vikas', [['kurta', 1100]], [-33, '10:30'], -27, [-26, '13:00'], [-25, '18:00'], 600,
    { rating: [4, false, 4] }),
  o('5550030006', 'Kavitha Rao', 'kavitha', [['kameez', 900], ['salwar', 600]], [-21, '12:00'], -14, [-15, '16:00'], [-14, '11:15'], 700,
    { rating: [5, true, 5] }),
  o('5550030003', 'Imran Sheikh', 'imran', [['sherwani', 6500]], [-16, '11:00'], -6, [-6, '15:00'], [-5, '17:10'], 3000,
    { collected: 2500, notes: ['mandarin collar', 'gold buttons, lining from shop'] }),
  o('5550030001', 'Rajesh Verma', 'rajesh', [['shirt', 650, 'shirt', 2]], [-11, '18:00'], -5, [-5, '10:00'], [-4, '19:30'], 600,
    { rating: [5, true, 4], notes: ['one white, one light blue'] }),
  o('5550030002', 'Priya Nair', 'priya', [['blouse', 1200, 'blouse2']], [-9, '17:30'], -3, [-3, '12:00'], [-2, '18:00'], 500,
    { notes: ['mirror work on sleeves', 'padded'] }),
  o('5550030004', 'Sunita Hegde', 'sunita', [['blouse', 900]], [-8, '11:45'], -1, null, null, 400,
    { notes: ['high neck', 'lining from shop'] }),
  o('5550030008', 'Fatima Begum', 'fatima', [['kameez', 900], ['salwar', 600]], [-8, '15:00'], 0, [0, '10:00'], null, 500),
  o('5550030007', 'Aditya Kulkarni', 'aditya', [['shirt', 650], ['pant', 750]], [-6, '12:30'], 1, [-1, '18:00'], null, 400,
    { notes: ['slim fit'], readyMessage: false }),
  o('5550030005', 'Vikas Reddy', 'vikas', [['kurta', 1100, 'kurta2'], ['waistcoat', 1400]], [-5, '18:15'], 0, null, null, 1000,
    { notes: ['Chinese collar', 'waistcoat in the same cloth'] }),
  o('5550030001', 'Rajesh Verma', 'rajesh', [['pant', 750, 'pant2']], [-4, '19:00'], 0, null, null, 300,
    { notes: ['double pleat', 'wide belt loops'] }),
  o('5550030003', 'Imran Sheikh', 'imran', [['kurta', 1100, 'kurta', 2]], [-3, '13:00'], 1, null, null, 1000,
    { notes: ['one white, one cream'] }),
  o('5550030006', 'Kavitha Rao', 'kavitha', [['blouse', 950, 'blouse', 2]], [-2, '16:30'], 4, null, null, 800,
    { notes: ['princess cut', 'matching piping'] }),
  o('5550030004', 'Sunita Hegde', 'sunita', [['kameez', 900], ['salwar', 600]], [-1, '12:00'], 5, null, null, 500),
];

// A delivered, paid sample order: taken `ago` days back, promised `days` later, ready `late`
// days after the promise (negative: early), delivered the day after ready.
const done = (phone, name, sizes, items, ago, days, late, rating, extra = {}) => {
  const ready = -ago + days + late;
  const total = items.reduce((a, [, p, , q = 1]) => a + p * q, 0);
  return o(phone, name, sizes, items, [-ago, '11:00'], -ago + days, [ready, '16:00'], [ready + 1, '18:00'],
    Math.round(total / 2 / 100) * 100, { rating, ...extra });
};

const SAMPLE_ORDERS = [
  [ // Meher Tailors
    o(...ANMOL, [['kurta', 1000]], [-48, '12:00'], -41, [-42, '17:00'], [-41, '18:30'], 500, { rating: [5, true, 5] }),
    done('5550020001', 'Neha Iyer', 'women', [['kurta', 900]], 40, 6, -1, [5, true, 4]),
    done('5550020002', 'Farhan Ali', 'men', [['shirt', 650]], 33, 5, 0, [4, true, 5]),
    done('5550020003', 'Deepa Nair', 'women', [['blouse', 750]], 25, 7, 2, [4, false, 4]),
    done('5550020004', 'Rohit Menon', 'men', [['shirt', 600, 'shirt', 2]], 18, 6, -2, [5, true, 5]),
    o(...ANMOL, [['shirt', 650], ['pant', 750]], [-7, '11:30'], 1, [-1, '17:30'], null, 400, { notes: ['slim fit shirt', 'pant without pleats'] }),
    o('5550020005', 'Kiran Shetty', 'men', [['kurta', 950]], [-2, '17:00'], 4, null, null, 300),
  ],
  [ // Noor Stitch House
    done('5550020006', 'Ayesha Khan', 'women', [['salwar', 800]], 50, 8, 1, [4, false, 5]),
    done('5550020007', 'Manoj Gowda', 'men', [['shirt', 600]], 30, 5, 0, [5, true, 4]),
    done('5550020008', 'Sana Mirza', 'women', [['blouse', 700]], 21, 6, -1, [4, true, 4]),
    done('5550020017', 'Harish Rao', 'men', [['pant', 700]], 12, 5, 0, [5, true, 5]),
    o(...ANMOL, [['kurta', 1100, 'kurta2']], [-3, '18:00'], 3, null, null, 400, { notes: ['Chinese collar', 'side pockets'] }),
  ],
  [ // Sri Lakshmi Ladies Tailor
    done('5550020009', 'Lata Reddy', 'women', [['blouse', 650]], 45, 7, 0, [5, true, 5]),
    done('5550020010', 'Meena Joshi', 'women', [['salwar', 900]], 28, 7, 3, [4, false, 3]),
    done('5550020011', 'Pooja Bhat', 'women', [['blouse', 700], ['salwar', 850]], 15, 8, -1, [5, true, 5]),
    o('5550020012', 'Divya Kumar', 'women', [['blouse', 700]], [-5, '12:00'], 0, [-1, '16:00'], null, 300),
  ],
  [ // Royal Gents Tailoring
    done('5550020013', 'Vikram Singh', 'men', [['sherwani', 4500]], 60, 14, 4, [4, false, 4]),
    done('5550020014', 'Sameer Patil', 'men', [['shirt', 700], ['pant', 800]], 35, 7, 1, [4, false, 3]),
    done('5550020015', 'Naveen Das', 'men', [['pant', 800]], 20, 6, 0, [4, true, 4]),
    o(...ANMOL, [['shirt', 700, 'shirt2'], ['pant', 800, 'pant2']], [-10, '12:00'], -3, [-3, '13:00'], [-2, '19:00'], 500),
  ],
  [ // Kavya Boutique
    done('5550020018', 'Shruti Hegde', 'women', [['blouse', 850]], 38, 7, 0, [5, true, 5]),
    done('5550020019', 'Nandini Gowda', 'women', [['kameez', 950], ['salwar', 650]], 26, 8, 0, [5, true, 4]),
    done('5550020020', 'Asha Pillai', 'women', [['blouse', 800]], 14, 6, 1, [4, false, 4]),
    o('5550020016', 'Riya Thomas', 'women', [['kurta', 1000]], [-1, '15:00'], 6, null, null, 400),
  ],
];

// Tables that hold what people made. kv (schema version and counters) stays. Child tables
// first, so the foreign keys never stop a delete.
const WIPE_TABLES = [
  'orders', 'sessions', 'messages', 'links', 'public_orders', 'listing_stats', 'order_ratings', 'cards', 'listings',
  'customer_sessions', 'profiles', 'bookings', 'shares', 'access_log', 'wa_windows', 'customer_best_fit', 'customers',
  'legacy_customers', 'shops',
];
const COUNTED = ['shops', 'cards', 'customers', 'customer_sessions', 'sessions'];

function parseArgs(argv) {
  return { wipe: argv.includes('--wipe'), dataDir: resolve(process.env.DATA_DIR || './data') };
}

/** How many rows people made are in the data folder (0 for a new one). */
export function usedRows(db) {
  return COUNTED.reduce((a, t) => a + db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0);
}

/**
 * Wipes (when asked) and seeds dataDir. Returns a summary for printing. Throws when the
 * folder already holds data and wipe is false.
 */
export async function seedFinale({ dataDir, wipe = false, now = Date.now(), log = () => {} }) {
  const store = openDb(dataDir);
  try {
    const db = store.db;
    const photos = join(dataDir, 'photos');
    const used = usedRows(db) + (existsSync(photos) ? 1 : 0);
    if (used && !wipe) {
      throw new Error('This data folder already has shops, orders or customers. '
        + 'Run with --wipe to delete all of it and write the demo data.');
    }
    const wiped = {};
    if (used) {
      for (const t of ['shops', 'cards', 'customers']) wiped[t] = db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const t of WIPE_TABLES) db.prepare(`DELETE FROM ${t}`).run();
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      rmSync(photos, { recursive: true, force: true });
      log(`Deleted first: ${wiped.shops} shops, ${wiped.cards} orders, ${wiped.customers} customers, and their sessions, links and ratings`);
      // The stock sample rows a new data folder starts with (the old open routes' tables).
      seedLegacy(store);
    }

    // Every module runs on this clock, set to the moment each step happened.
    let clock = now;
    const tick = () => clock;
    const vault = createVault({ dataDir, dataKey: process.env.DATA_KEY || '' });
    const community = createCommunity(db, vault);
    const cards = createCards(db, vault, tick, { community });
    const shops = createShops(db, vault, cards, tick);
    const links = createLinks(db, vault, tick);
    const messages = createMessages({ db, vault, cards, shops, links, now: tick });
    const customers = createCustomerSessions(db, vault, tick);
    const origin = (process.env.PUBLIC_URL || 'http://localhost').replace(/\/+$/, '');

    // Days from today, India time; a time of day today never lies in the future.
    const zero = Math.floor((now + IST) / DAY) * DAY - IST;
    const at = ([day, hm]) => {
      const [h, m] = hm.split(':').map(Number);
      return Math.min(zero + day * DAY + (h * 60 + m) * 60000, now - 5 * 60000);
    };
    const ymd = (day) => istDate(new Date(zero + day * DAY + 12 * 3600000).toISOString());
    const iso = (ms) => new Date(ms).toISOString();

    async function makeShop(s, kind) {
      clock = now - s.since * DAY;
      let shop = await shops.create({ name: s.name, phone: s.phone, pin: s.pin, area: s.area, areaName: s.areaName });
      if (kind === 'sample') {
        db.prepare("UPDATE shops SET kind = 'sample' WHERE id = ?").run(shop.id);
        db.prepare("UPDATE listings SET tag = 'sample' WHERE shop_id = ?").run(shop.id);
      }
      shop = shops.byId(shop.id);
      if (s.upi) shop = shops.byId(shops.update(shop, { upiId: s.upi }).id);
      return shop;
    }

    const counts = { taken: 0, late: 0, today: 0, ready: 0, delivered: 0, owing: 0, rated: 0 };
    async function addOrders(shop, list, tally) {
      const sorted = [...list].sort((a, b) => at(a.taken) - at(b.taken));
      for (const [k, spec] of sorted.entries()) {
        const taken = at(spec.taken);
        const sizes = SIZES[spec.sizes];
        const items = spec.items.map(([garment, price, key = garment, qty = 1]) => ({
          garment, qty, unit: 'in', measurements: { ...sizes[key] }, notes: [], price,
        }));
        const total = items.reduce((a, i) => a + i.price * i.qty, 0);
        if (spec.advance > total) throw new Error(`Advance above total on an order of ${shop.name}`);
        const card = {
          id: randomUUID(), serial: k + 1, rev: 1, customer: { phone: spec.phone, name: spec.name },
          items, active: 0, garment: items[0].garment, unit: 'in', measurements: { ...items[0].measurements },
          notes: spec.notes ?? [], advance: spec.advance, promisedDate: ymd(spec.promised), status: 'taken',
          statusAt: iso(taken), transcript: '', edits: [], createdAt: iso(taken), updatedAt: iso(taken),
        };
        const send = (kind, ms) => {
          clock = ms;
          return messages.request(shop, card.id, { kind }, origin);
        };
        clock = taken;
        cards.put(shop.id, card);
        await send('receipt', taken + 3 * 60000);
        let cur = card;
        if (spec.ready) {
          const readyAt = at(spec.ready);
          clock = readyAt;
          cur = { ...cur, rev: cur.rev + 1, status: 'ready', statusAt: iso(readyAt), updatedAt: iso(readyAt) };
          cards.put(shop.id, cur);
          // The "ready" message, as the Ready tap sends it (one order was marked ready without it).
          if (spec.readyMessage !== false && !spec.delivered) await send('ready', readyAt + 60000);
        }
        if (spec.delivered) {
          const deliveredAt = at(spec.delivered);
          const collected = spec.collected ?? total - spec.advance;
          clock = deliveredAt;
          cur = { ...cur, rev: cur.rev + 1, status: 'delivered', statusAt: iso(deliveredAt), updatedAt: iso(deliveredAt),
            ...(collected ? { collected } : {}) };
          cards.put(shop.id, cur);
          if (spec.rating) {
            const ratedAt = Math.min(deliveredAt + DAY / 2, now - 10 * 60000);
            clock = ratedAt;
            const row = db.prepare('SELECT * FROM cards WHERE shop_id = ? AND id = ?').get(shop.id, card.id);
            cards.tx(() => {
              community.rate({
                shopId: shop.id, cardId: card.id, card: cur, promisedDate: row.first_promised_date, readyAt: row.ready_at,
                rating: { fit: spec.rating[0], onTime: spec.rating[1], service: spec.rating[2] },
                counted: true, ratedAt: iso(ratedAt), wasCounted: false,
              });
              cards.touch(shop.id, card.id);
            });
          }
        }
        if (tally) {
          const status = cur.status;
          const owed = total - spec.advance - (cur.collected ?? 0);
          if (status === 'taken') {
            counts.taken += 1;
            if (spec.promised < 0) counts.late += 1;
            if (spec.promised === 0) counts.today += 1;
          } else if (status === 'ready') counts.ready += 1;
          else {
            counts.delivered += 1;
            if (owed > 0) counts.owing += 1;
            if (spec.rating) counts.rated += 1;
          }
        }
      }
    }

    // The owner's shop.
    const owner = await makeShop({ name: OWNER.shop, phone: OWNER.phone, pin: OWNER.pin, area: OWNER.area, areaName: OWNER.areaName,
      upi: OWNER.upi, since: 75 }, 'live');
    await addOrders(owner, OWNER_ORDERS, true);
    log(`  ${OWNER.shop} (${OWNER.areaName}): ${OWNER_ORDERS.length} orders`);

    // The sample shops, with the owner's orders as a customer.
    for (const [i, s] of SAMPLE_SHOPS.entries()) {
      const shop = await makeShop({ ...s, pin: SAMPLE_PIN }, 'sample');
      await addOrders(shop, SAMPLE_ORDERS[i], false);
      log(`  ${s.name} (${s.areaName}): ${SAMPLE_ORDERS[i].length} orders (sample shop)`);
    }

    // The owner as a customer: signed in before, with his best-fitting shirt marked.
    clock = now - 48 * DAY;
    customers.ensure(OWNER.phone);
    clock = now - DAY;
    const sizes = createCustomerSizes(db, { vault, cards, shops, now: tick });
    const shirts = sizes.sizesForPhone(OWNER.phone).garments.find((g) => g.garment === 'shirt')?.sets ?? [];
    const royal = shirts.find((x) => x.shopName === 'Royal Gents Tailoring');
    if (royal) sizes.setBestFit(OWNER.phone, 'shirt', royal.id);

    const mine = db.prepare('SELECT COUNT(*) AS n FROM cards WHERE customer_idx = ?').get(vault.hmac(`phone:${OWNER.phone}`)).n;
    const custCount = new Set(OWNER_ORDERS.map((x) => x.phone)).size;
    return {
      wiped,
      shop: { name: OWNER.shop, orders: OWNER_ORDERS.length, customers: custCount, ...counts },
      customerOrders: mine,
      sampleShops: SAMPLE_SHOPS.length,
      totalShops: db.prepare('SELECT COUNT(*) AS n FROM shops').get().n,
      totalOrders: db.prepare('SELECT COUNT(*) AS n FROM cards').get().n,
    };
  } finally {
    store.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const { wipe, dataDir } = parseArgs(process.argv.slice(2));
  console.log(`Demo data for ${dataDir}`);
  try {
    const r = await seedFinale({ dataDir, wipe, log: (l) => console.log(l) });
    const s = r.shop;
    console.log('');
    console.log(`${s.name}: ${s.orders} orders for ${s.customers} customers`);
    console.log(`  being stitched ${s.taken} (late ${s.late}, due today ${s.today}), ready ${s.ready}, delivered ${s.delivered} (balance still owed on ${s.owing}, rated ${s.rated})`);
    console.log(`Customer ${OWNER.customerName}: ${r.customerOrders} orders at three sample shops`);
    console.log(`In all: ${r.totalShops} shops (${r.sampleShops} sample), ${r.totalOrders} orders`);
    console.log('');
    console.log(`Tailor app: phone ${OWNER.phone.slice(0, 5)} ${OWNER.phone.slice(5)}, then the sign-in code, then PIN ${OWNER.pin}`);
    console.log(`Customer app: phone ${OWNER.phone.slice(0, 5)} ${OWNER.phone.slice(5)}, then the sign-in code (customers have no PIN)`);
    console.log('  With no SMS service set up, the code is shown on the screen.');
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
