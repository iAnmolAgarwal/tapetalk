import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { seed } from './seed.js';

// Schema changes, applied in order. kv.schema_version records how many have run.
// Never edit a migration that has shipped; add a new one.
//
// Migration 1 kept the Round 2 tables (customers, orders) because the legacy open
// routes still use them (see LEGACY_OPEN_ROUTES in index.js). Migration 2 renames the
// Round 2 `customers` to `legacy_customers` (SQLite rewrites the foreign key in
// `orders`), so the plan's customer-side `customers` table can exist now. The legacy
// tables are dropped with the switch, later.
const MIGRATIONS = [
  `
  CREATE TABLE IF NOT EXISTS customers (
    phone TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL REFERENCES customers(phone),
    garment TEXT NOT NULL,
    unit TEXT NOT NULL,
    measurements TEXT NOT NULL,
    delivery_date TEXT,
    notes TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS orders_phone ON orders (phone, id DESC);

  -- Private to one shop. Every query takes shop_id from the session.
  CREATE TABLE shops (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    owner_phone_idx TEXT NOT NULL UNIQUE,
    owner_phone_enc TEXT NOT NULL,
    pin_salt TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    failed_tries INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('live', 'demo', 'sample')),
    expires_at TEXT,
    upi_id TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX shops_expiry ON shops (kind, expires_at);

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  );
  CREATE INDEX sessions_shop ON sessions (shop_id);

  -- deleted_at marks a tombstone so a pull on another phone learns of the delete.
  CREATE TABLE cards (
    shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    rev INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'taken',
    promised_date TEXT,
    ready_at TEXT,
    customer_idx TEXT,
    body_enc TEXT NOT NULL,
    paid_amount REAL,
    paid_reported_at TEXT,
    server_seq INTEGER NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    PRIMARY KEY (shop_id, id)
  );
  CREATE INDEX cards_seq ON cards (shop_id, server_seq);

  CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL,
    card_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    state TEXT NOT NULL,
    to_idx TEXT,
    image_enc TEXT,
    provider_ref TEXT,
    created_at TEXT NOT NULL,
    sent_at TEXT,
    UNIQUE (shop_id, card_id, kind)
  );

  -- Public: the community. No column here may hold a name, a phone number or a measurement.
  CREATE TABLE listings (
    shop_id TEXT PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
    slug TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    area_id TEXT,
    area_name TEXT,
    lat REAL,
    lng REAL,
    is_home INTEGER NOT NULL DEFAULT 0,
    address TEXT,
    garments TEXT NOT NULL DEFAULT '[]',
    starts_at TEXT NOT NULL DEFAULT '{}',
    listed INTEGER NOT NULL DEFAULT 0,
    tag TEXT NOT NULL
  );
  CREATE TABLE public_orders (
    id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL,
    order_key TEXT NOT NULL UNIQUE,
    garment TEXT NOT NULL,
    price REAL,
    promised_date TEXT,
    ready_date TEXT,
    on_time INTEGER,
    delivered_month TEXT,
    fit INTEGER,
    customer_on_time INTEGER,
    experience INTEGER,
    stars REAL,
    rated_at TEXT,
    counted INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE listing_stats (
    shop_id TEXT NOT NULL,
    garment TEXT NOT NULL DEFAULT '',
    delivered INTEGER NOT NULL DEFAULT 0,
    on_time INTEGER NOT NULL DEFAULT 0,
    late INTEGER NOT NULL DEFAULT 0,
    rating_count INTEGER NOT NULL DEFAULT 0,
    stars_sum REAL NOT NULL DEFAULT 0,
    fit_sum REAL NOT NULL DEFAULT 0,
    experience_sum REAL NOT NULL DEFAULT 0,
    price_p25 REAL,
    price_p75 REAL,
    priced_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT,
    PRIMARY KEY (shop_id, garment)
  );

  -- Private to one customer (the customers table itself comes later; see above).
  CREATE TABLE links (
    token_hash TEXT PRIMARY KEY,
    token_enc TEXT,
    shop_id TEXT NOT NULL,
    card_id TEXT NOT NULL,
    customer_id TEXT,
    channel TEXT NOT NULL CHECK (channel IN ('bot', 'manual')),
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT
  );
  CREATE INDEX links_card ON links (shop_id, card_id);
  CREATE TABLE customer_sessions (
    token_hash TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE profiles (
    customer_id TEXT NOT NULL,
    garment TEXT NOT NULL,
    unit TEXT NOT NULL,
    body_enc TEXT NOT NULL,
    measured_by_shop_id TEXT,
    measured_at TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (customer_id, garment)
  );
  CREATE TABLE bookings (
    id TEXT PRIMARY KEY,
    key_hash TEXT NOT NULL UNIQUE,
    shop_id TEXT NOT NULL,
    customer_id TEXT,
    name_enc TEXT,
    phone_enc TEXT,
    garment TEXT NOT NULL,
    wanted_day TEXT,
    note TEXT,
    state TEXT NOT NULL,
    created_at TEXT NOT NULL,
    decided_at TEXT
  );
  CREATE TABLE shares (
    id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL,
    shop_id TEXT NOT NULL,
    garment TEXT NOT NULL,
    booking_id TEXT,
    granted_at TEXT NOT NULL,
    expires_at TEXT,
    revoked_at TEXT
  );
  CREATE TABLE access_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    customer_id TEXT,
    garment TEXT
  );
  CREATE TABLE wa_windows (
    phone_idx TEXT PRIMARY KEY,
    last_inbound_at TEXT NOT NULL
  );
  INSERT OR IGNORE INTO kv (key, value) VALUES ('community_version', '0'), ('card_seq', '0');
  `,
  `
  ALTER TABLE customers RENAME TO legacy_customers;

  -- Private to one customer. A row exists only once a customer acts on their own link.
  CREATE TABLE customers (
    id TEXT PRIMARY KEY,
    phone_idx TEXT NOT NULL UNIQUE,
    phone_enc TEXT NOT NULL,
    profile_consent_at TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL
  );

  -- Server clock at the first Delivered (the 14-day rating window starts here), and the
  -- first promised date given (the on-time rule uses it, so moving the date later does
  -- not turn a late order into an on-time one).
  ALTER TABLE cards ADD COLUMN delivered_at TEXT;
  ALTER TABLE cards ADD COLUMN first_promised_date TEXT;
  UPDATE cards SET first_promised_date = promised_date;

  CREATE INDEX public_orders_shop ON public_orders (shop_id, garment);
  CREATE INDEX links_expiry ON links (expires_at);
  `,
  `
  -- One rating per order, in three parts (the customer order page): fit and service 1 to 5
  -- stars, on_time the customer's Yes (1) / No (0), NULL when not asked (older ratings).
  -- Older ratings are copied in once at start (community.backfillRatings).
  CREATE TABLE IF NOT EXISTS order_ratings (
    shop_id TEXT NOT NULL,
    card_id TEXT NOT NULL,
    fit INTEGER NOT NULL,
    on_time INTEGER,
    service INTEGER NOT NULL,
    rated_at TEXT NOT NULL,
    counted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (shop_id, card_id)
  );
  -- A customer's orders in every shop are found by the HMAC of their phone number.
  CREATE INDEX IF NOT EXISTS cards_customer ON cards (customer_idx);
  `,
  `
  -- My sizes: the customer's one "Best fit" measurement set per garment, kept per phone
  -- (the same HMAC the cards use) so it follows them to any device (customer-sizes.js).
  CREATE TABLE IF NOT EXISTS customer_best_fit (
    phone_idx TEXT NOT NULL,
    garment TEXT NOT NULL,
    set_id TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (phone_idx, garment)
  );
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const read = () => {
    const row = db.prepare("SELECT value FROM kv WHERE key = 'schema_version'").get();
    const version = row ? Number(row.value) : 0;
    if (!Number.isInteger(version) || version < 0) throw new Error(`Bad schema_version in the database: ${row?.value}`);
    if (version > MIGRATIONS.length) {
      throw new Error(`Database schema ${version} is newer than this code (${MIGRATIONS.length})`);
    }
    return version;
  };
  // The version is read again inside each write transaction, so two processes starting
  // together never run the same migration twice.
  while (read() < MIGRATIONS.length) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const version = read();
      if (version < MIGRATIONS.length) {
        db.exec(MIGRATIONS[version]);
        db.prepare("INSERT INTO kv (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
          .run(String(version + 1));
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

function toOrder(row, name) {
  return {
    id: row.id,
    customer: { phone: row.phone, name },
    garment: row.garment,
    unit: row.unit,
    measurements: JSON.parse(row.measurements),
    deliveryDate: row.delivery_date,
    notes: JSON.parse(row.notes),
    createdAt: row.created_at,
  };
}

export function openDb(dataDir) {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'tapetalk.db'));
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);

  const q = {
    upsertCustomer: db.prepare(
      `INSERT INTO legacy_customers (phone, name) VALUES (?, ?)
       ON CONFLICT(phone) DO UPDATE SET name = CASE WHEN excluded.name <> '' THEN excluded.name ELSE legacy_customers.name END`),
    customer: db.prepare('SELECT phone, name FROM legacy_customers WHERE phone = ?'),
    insertOrder: db.prepare(
      `INSERT INTO orders (phone, garment, unit, measurements, delivery_date, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`),
    updateOrder: db.prepare(
      `UPDATE orders SET phone = ?, garment = ?, unit = ?, measurements = ?, delivery_date = ?, notes = ?
       WHERE id = ?`),
    orderJoined: db.prepare(
      `SELECT o.*, c.name AS name FROM orders o JOIN legacy_customers c ON c.phone = o.phone WHERE o.id = ?`),
    ordersOf: db.prepare(
      `SELECT o.*, c.name AS name FROM orders o JOIN legacy_customers c ON c.phone = o.phone
       WHERE o.phone = ? ORDER BY o.id DESC`),
    lastOf: db.prepare(
      `SELECT o.*, c.name AS name FROM orders o JOIN legacy_customers c ON c.phone = o.phone
       WHERE o.phone = ? AND o.garment = ? ORDER BY o.id DESC LIMIT 1`),
    recent: db.prepare(
      `SELECT o.*, c.name AS name FROM orders o JOIN legacy_customers c ON c.phone = o.phone
       ORDER BY o.id DESC LIMIT ?`),
    count: db.prepare('SELECT COUNT(*) AS n FROM legacy_customers'),
  };

  const store = {
    createOrder({ customer, garment, unit, measurements, deliveryDate, notes }, createdAt = new Date().toISOString()) {
      q.upsertCustomer.run(customer.phone, customer.name);
      const { lastInsertRowid } = q.insertOrder.run(
        customer.phone, garment, unit, JSON.stringify(measurements),
        deliveryDate ?? null, JSON.stringify(notes), createdAt);
      return store.getOrder(Number(lastInsertRowid));
    },
    // Saving an already saved card again keeps its number and creation time.
    updateOrder(id, { customer, garment, unit, measurements, deliveryDate, notes }) {
      q.upsertCustomer.run(customer.phone, customer.name);
      q.updateOrder.run(
        customer.phone, garment, unit, JSON.stringify(measurements),
        deliveryDate ?? null, JSON.stringify(notes), id);
      return store.getOrder(id);
    },
    getOrder(id) {
      const row = q.orderJoined.get(id);
      return row ? toOrder(row, row.name) : null;
    },
    getCustomer(phone) {
      const c = q.customer.get(phone);
      if (!c) return null;
      return { phone: c.phone, name: c.name, orders: q.ordersOf.all(phone).map((r) => toOrder(r, c.name)) };
    },
    lastOrder(phone, garment) {
      const row = q.lastOf.get(phone, garment);
      return row ? toOrder(row, row.name) : null;
    },
    recentOrders(limit) {
      return q.recent.all(limit).map((r) => toOrder(r, r.name));
    },
    isEmpty: () => q.count.get().n === 0,
    /** The raw database, for the shop, card and session modules. */
    db,
    close: () => { if (db.isOpen) db.close(); },
  };

  if (store.isEmpty()) seed(store);
  return store;
}
