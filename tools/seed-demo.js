#!/usr/bin/env node
// Sample data for showing the customer app on an empty server:
//   node tools/seed-demo.js            (uses DATA_DIR, default ./data)
//   node tools/seed-demo.js --force    (also when the data folder already has other shops)
//
// Makes five invented Bengaluru tailor shops (kind "sample", so they are easy to find and
// remove), each with orders, sizes and customer ratings, and one sample customer phone that
// has orders with two of them. Every name and number here is made up; the phone numbers
// start with 555, which no Indian mobile number does.
//
// Never runs by itself (not part of `npm start`). Safe to run twice: a sample shop that
// exists already is left as it is. Refuses to run when the data folder holds any shop
// that is not one of these samples, unless --force is given.
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/server/db.js';
import { createVault } from '../src/server/vault.js';
import { createCommunity } from '../src/server/community.js';
import { createCards } from '../src/server/cards.js';
import { createShops } from '../src/server/shops.js';
import { istDate } from '../src/server/rank.js';

const DAY = 86400000;
const PIN = '246810';
export const SAMPLE_CUSTOMER = '5550012345';

// name, area id, area name, phone, UPI ID, garments
export const SAMPLE_SHOPS = [
  { name: 'Meher Tailors', area: 'indiranagar', areaName: 'Indiranagar', phone: '5550000101', upi: 'mehertailors@okaxis' },
  { name: 'Noor Stitch House', area: 'koramangala', areaName: 'Koramangala', phone: '5550000102', upi: 'noorstitch@okhdfc' },
  { name: 'Sri Lakshmi Ladies Tailor', area: 'jayanagar', areaName: 'Jayanagar', phone: '5550000103', upi: null },
  { name: 'Royal Gents Tailoring', area: 'malleshwaram', areaName: 'Malleshwaram', phone: '5550000104', upi: 'royalgents@oksbi' },
  { name: 'Kavya Boutique', area: 'hsr-layout', areaName: 'HSR Layout', phone: '5550000105', upi: null },
];

const SIZES = {
  shirt: { chest: 40, waist: 36, shoulder: 18, sleeve: 24.5, length: 29, neck: 15.5 },
  shirt2: { chest: 41, waist: 36, shoulder: 18.5, sleeve: 24.5, length: 29.5, neck: 15.5 },
  pant: { waist: 34, hip: 40, length: 40, thigh: 24, knee: 18, bottom: 15 },
  kurta: { chest: 42, waist: 40, shoulder: 18.5, sleeve: 25, length: 40, neck: 16 },
  blouse: { bust: 34, waist: 28, shoulder: 14, sleeve: 10, length: 15 },
  salwar: { waist: 30, hip: 38, length: 39, bottom: 14 },
  sherwani: { chest: 41, waist: 37, shoulder: 18, sleeve: 25, length: 42, neck: 16 },
};

// Orders per shop index: [customer phone, customer name, items [garment, price], status,
//   days ago taken, days to promised (from taken), days late (ready after promised; negative = early),
//   advance, rating [fit, onTime, service] or null]
const ORDERS = {
  0: [
    [SAMPLE_CUSTOMER, 'Arjun Rao', [['shirt', 600], ['pant', 700]], 'ready', 6, 8, -1, 500, null],
    [SAMPLE_CUSTOMER, 'Arjun Rao', [['pant', 700]], 'delivered', 70, 7, 0, 700, [5, true, 5]],
    ['5550020001', 'Neha Iyer', [['kurta', 900]], 'delivered', 40, 6, -1, 900, [5, true, 4]],
    ['5550020002', 'Farhan Ali', [['shirt', 650]], 'delivered', 33, 5, 0, 650, [4, true, 5]],
    ['5550020003', 'Deepa Nair', [['blouse', 750]], 'delivered', 25, 7, 2, 750, [4, false, 4]],
    ['5550020004', 'Rohit Menon', [['shirt', 600], ['shirt', 600]], 'delivered', 18, 6, -2, 1200, [5, true, 5]],
    ['5550020005', 'Kiran Shetty', [['kurta', 950]], 'taken', 2, 6, 0, 300, null],
  ],
  1: [
    [SAMPLE_CUSTOMER, 'Arjun Rao', [['kurta', 1100]], 'taken', 3, 9, 0, 400, null],
    [SAMPLE_CUSTOMER, 'Arjun Rao', [['shirt2', 650]], 'delivered', 4, 2, 0, 400, null],
    ['5550020006', 'Ayesha Khan', [['salwar', 800]], 'delivered', 50, 8, 1, 800, [4, false, 5]],
    ['5550020007', 'Manoj Gowda', [['shirt', 600]], 'delivered', 30, 5, 0, 600, [5, true, 4]],
    ['5550020008', 'Sana Mirza', [['blouse', 700]], 'delivered', 21, 6, -1, 700, [4, true, 4]],
  ],
  2: [
    ['5550020009', 'Lata Reddy', [['blouse', 650]], 'delivered', 45, 7, 0, 650, [5, true, 5]],
    ['5550020010', 'Meena Joshi', [['salwar', 900]], 'delivered', 28, 7, 3, 900, [4, false, 3]],
    ['5550020011', 'Pooja Bhat', [['blouse', 700], ['salwar', 850]], 'delivered', 15, 8, -1, 1550, [5, true, 5]],
    ['5550020012', 'Divya Kumar', [['blouse', 700]], 'ready', 5, 5, 0, 300, null],
  ],
  3: [
    ['5550020013', 'Vikram Singh', [['sherwani', 4500]], 'delivered', 60, 14, 4, 4500, [4, false, 4]],
    ['5550020014', 'Sameer Patil', [['shirt', 700], ['pant', 800]], 'delivered', 35, 7, 1, 1500, [4, false, 3]],
    ['5550020015', 'Naveen Das', [['pant', 800]], 'delivered', 20, 6, 0, 800, [4, true, 4]],
  ],
  4: [
    ['5550020016', 'Riya Thomas', [['kurta', 1000]], 'taken', 1, 7, 0, 400, null],
  ],
};

function parseArgs(argv) {
  return { force: argv.includes('--force'), dataDir: resolve(process.env.DATA_DIR || './data') };
}

/**
 * Seeds the sample data into dataDir. Returns { created: [shop names], skipped: [shop names],
 * customer, pin }. Throws when other shops exist and force is false.
 */
export async function seedDemo({ dataDir, force = false, now = Date.now(), log = () => {} }) {
  const store = openDb(dataDir);
  try {
    const db = store.db;
    const vault = createVault({ dataDir, dataKey: process.env.DATA_KEY || '' });
    const community = createCommunity(db, vault);
    const cards = createCards(db, vault, () => now, { community });
    const shops = createShops(db, vault, cards, () => now);
    const idx = (p) => vault.hmac(`phone:${p}`);
    const sampleIdx = new Set(SAMPLE_SHOPS.map((s) => idx(s.phone)));
    const others = db.prepare("SELECT owner_phone_idx FROM shops WHERE kind <> 'demo'").all().filter((r) => !sampleIdx.has(r.owner_phone_idx));
    if (others.length && !force) {
      throw new Error(`This data folder already has ${others.length} other shop${others.length === 1 ? '' : 's'}. `
        + 'Run with --force to add the sample shops anyway.');
    }
    const created = [];
    const skipped = [];
    const iso = (ms) => new Date(ms).toISOString();
    const ymd = (ms) => istDate(iso(ms));
    for (const [i, s] of SAMPLE_SHOPS.entries()) {
      if (db.prepare('SELECT 1 FROM shops WHERE owner_phone_idx = ?').get(idx(s.phone))) { skipped.push(s.name); continue; }
      let shop = await shops.create({ name: s.name, phone: s.phone, pin: PIN, area: s.area, areaName: s.areaName });
      db.prepare("UPDATE shops SET kind = 'sample', created_at = ? WHERE id = ?").run(iso(now - (i < 3 ? 400 : 90) * DAY), shop.id);
      db.prepare("UPDATE listings SET tag = 'sample' WHERE shop_id = ?").run(shop.id);
      shop = shops.byId(shop.id);
      if (s.upi) shop = shops.byId(shops.update(shop, { upiId: s.upi }).id);
      let serial = 0;
      for (const [phone, name, items, status, ago, promisedIn, late, advance, rating] of ORDERS[i] ?? []) {
        serial += 1;
        const taken = now - ago * DAY;
        const promised = taken + promisedIn * DAY;
        const readyAt = status === 'taken' ? null : promised + late * DAY;
        const deliveredAt = status === 'delivered' ? Math.min(now - DAY / 2, readyAt + DAY) : null;
        const its = items.map(([g, price]) => {
          const garment = g.replace(/\d$/, '');
          return { garment, qty: 1, unit: 'in', measurements: { ...SIZES[g] }, notes: [], price };
        });
        const statusAt = iso(deliveredAt ?? readyAt ?? taken);
        const card = {
          id: randomUUID(), serial, rev: 1, customer: { phone, name },
          items: its, active: 0, garment: its[0].garment, unit: 'in', measurements: its[0].measurements, notes: [],
          advance, promisedDate: ymd(promised), status: 'taken', statusAt: iso(taken),
          transcript: '', edits: [], createdAt: iso(taken), updatedAt: iso(taken),
        };
        cards.put(shop.id, card);
        if (status !== 'taken') cards.put(shop.id, { ...card, rev: 2, status, statusAt, updatedAt: statusAt });
        // The server clock stamps Ready and Delivered when they happen; the samples happened
        // in the past, so their dates are set here, and the public rows follow.
        if (readyAt) {
          db.prepare('UPDATE cards SET ready_at = ?, delivered_at = ? WHERE shop_id = ? AND id = ?')
            .run(iso(readyAt), deliveredAt ? iso(deliveredAt) : null, shop.id, card.id);
        }
        if (status === 'delivered') {
          its.forEach((_, k) => {
            db.prepare('UPDATE public_orders SET ready_date = ?, on_time = ?, delivered_month = ? WHERE order_key = ?')
              .run(ymd(readyAt), ymd(readyAt) <= ymd(promised) ? 1 : 0, ymd(deliveredAt).slice(0, 7), community.orderKey(shop.id, card.id, k));
          });
          if (rating) {
            community.rate({ shopId: shop.id, cardId: card.id, card, promisedDate: ymd(promised), readyAt: iso(readyAt),
              rating: { fit: rating[0], onTime: rating[1], service: rating[2] }, counted: true,
              ratedAt: iso(deliveredAt + DAY / 4), wasCounted: false });
          }
          community.rewriteStats(shop.id, iso(now));
        }
      }
      created.push(s.name);
      log(`  ${s.name} (${s.areaName}): ${serial} order${serial === 1 ? "" : "s"}`);
    }
    return { created, skipped, customer: SAMPLE_CUSTOMER, pin: PIN };
  } finally {
    store.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const { force, dataDir } = parseArgs(process.argv.slice(2));
  console.log(`Sample data for ${dataDir}`);
  try {
    const r = await seedDemo({ dataDir, force, log: (l) => console.log(l) });
    if (r.created.length) console.log(`Made ${r.created.length} sample shop${r.created.length === 1 ? '' : 's'}: ${r.created.join(', ')}`);
    if (r.skipped.length) console.log(`Already there, left as they were: ${r.skipped.join(', ')}`);
    console.log('');
    console.log(`Sample customer phone: ${r.customer.slice(0, 5)} ${r.customer.slice(5)} (orders with Meher Tailors and Noor Stitch House)`);
    console.log('  Sign in at /me with this number; with no SMS service the code is shown on the screen.');
    console.log(`Sample shop sign-in: phone ${SAMPLE_SHOPS.map((s) => s.phone).join(', ')}, PIN ${r.pin} (code shown on screen too)`);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
