// A Round 2 database (customers + orders, no kv) upgrades: the old customers table
// becomes legacy_customers, the legacy routes still read it, and the plan's customer
// table exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb, SCHEMA_VERSION } from '../../src/server/db.js';

test('a Round 2 database upgrades and keeps its orders', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tapetalk-mig-'));
  try {
    const old = new DatabaseSync(join(dir, 'tapetalk.db'));
    old.exec(`
      CREATE TABLE customers (phone TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '');
      CREATE TABLE orders (id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL REFERENCES customers(phone),
        garment TEXT NOT NULL, unit TEXT NOT NULL, measurements TEXT NOT NULL, delivery_date TEXT, notes TEXT NOT NULL,
        created_at TEXT NOT NULL);
      INSERT INTO customers VALUES ('9000011111', 'Old Customer');
      INSERT INTO orders (phone, garment, unit, measurements, delivery_date, notes, created_at)
        VALUES ('9000011111', 'shirt', 'in', '{"chest":40}', NULL, '[]', '2026-11-01T00:00:00Z');
    `);
    old.close();

    const store = openDb(dir);
    const db = store.db;
    assert.equal(db.prepare("SELECT value FROM kv WHERE key = 'schema_version'").get().value, String(SCHEMA_VERSION));
    assert.equal(store.getCustomer('9000011111').name, 'Old Customer');
    assert.equal(store.getCustomer('9000011111').orders[0].measurements.chest, 40);
    const saved = store.createOrder({ customer: { phone: '9000022222', name: 'New' }, garment: 'pant', unit: 'in', measurements: { waist: 30 }, deliveryDate: null, notes: [] });
    assert.equal(saved.customer.name, 'New');
    const cols = db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name);
    assert.deepEqual(cols, ['id', 'phone_idx', 'phone_enc', 'profile_consent_at', 'deleted_at', 'created_at']);
    const fk = db.prepare('PRAGMA foreign_key_list(orders)').all();
    assert.equal(fk[0].table, 'legacy_customers');
    store.close();

    // Opening again runs nothing twice.
    openDb(dir).close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a non-number schema_version stops the start instead of skipping migrations', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tapetalk-mig-'));
  try {
    const db = new DatabaseSync(join(dir, 'tapetalk.db'));
    db.exec("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO kv VALUES ('schema_version', 'abc')");
    db.close();
    assert.throws(() => openDb(dir), /Bad schema_version/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
