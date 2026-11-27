import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { seed } from './seed.js';

const SCHEMA = `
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
`;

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
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(SCHEMA);

  const q = {
    upsertCustomer: db.prepare(
      `INSERT INTO customers (phone, name) VALUES (?, ?)
       ON CONFLICT(phone) DO UPDATE SET name = CASE WHEN excluded.name <> '' THEN excluded.name ELSE customers.name END`),
    customer: db.prepare('SELECT phone, name FROM customers WHERE phone = ?'),
    insertOrder: db.prepare(
      `INSERT INTO orders (phone, garment, unit, measurements, delivery_date, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`),
    updateOrder: db.prepare(
      `UPDATE orders SET phone = ?, garment = ?, unit = ?, measurements = ?, delivery_date = ?, notes = ?
       WHERE id = ?`),
    orderJoined: db.prepare(
      `SELECT o.*, c.name AS name FROM orders o JOIN customers c ON c.phone = o.phone WHERE o.id = ?`),
    ordersOf: db.prepare(
      `SELECT o.*, c.name AS name FROM orders o JOIN customers c ON c.phone = o.phone
       WHERE o.phone = ? ORDER BY o.id DESC`),
    lastOf: db.prepare(
      `SELECT o.*, c.name AS name FROM orders o JOIN customers c ON c.phone = o.phone
       WHERE o.phone = ? AND o.garment = ? ORDER BY o.id DESC LIMIT 1`),
    recent: db.prepare(
      `SELECT o.*, c.name AS name FROM orders o JOIN customers c ON c.phone = o.phone
       ORDER BY o.id DESC LIMIT ?`),
    count: db.prepare('SELECT COUNT(*) AS n FROM customers'),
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
    close: () => db.close(),
  };

  if (store.isEmpty()) seed(store);
  return store;
}
