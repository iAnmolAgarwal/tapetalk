import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createVault, KEY_FILE } from '../../src/server/vault.js';
import { startApp, newShop, makeCard } from './helpers.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'tapetalk-vault-'));

test('round trip, fresh nonce each time, tampering and wrong row refused', () => {
  const dir = tmp();
  try {
    const v = createVault({ dataDir: dir });
    const a = v.encrypt('chest 40', 'shop:card');
    const b = v.encrypt('chest 40', 'shop:card');
    assert.notEqual(a, b, 'fresh nonce per write');
    assert.equal(v.decrypt(a, 'shop:card'), 'chest 40');
    assert.throws(() => v.decrypt(a, 'other:card'), 'bound to its row');
    const raw = Buffer.from(a.split('.')[1], 'base64');
    raw[raw.length - 1] ^= 1;
    assert.throws(() => v.decrypt(`v1.${raw.toString('base64')}`, 'shop:card'));
    assert.equal(v.hmac('phone:9876543210'), v.hmac('phone:9876543210'));
    assert.notEqual(v.hmac('phone:9876543210'), v.hmac('phone:9876543211'));
    assert.equal(Buffer.from(raw.subarray(0, 12)).length, 12);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('with no DATA_KEY a key file is made once in the data folder and reused', () => {
  const dir = tmp();
  try {
    const v1 = createVault({ dataDir: dir });
    assert.equal(v1.source, 'file');
    const file = join(dir, KEY_FILE);
    assert.ok(existsSync(file));
    assert.match(readFileSync(file, 'utf8').trim(), /^[0-9a-f]{64}$/);
    if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600);
    const sealed = v1.encrypt('x');
    const v2 = createVault({ dataDir: dir });
    assert.equal(v2.decrypt(sealed), 'x', 'same key on restart');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('with DATA_KEY no key file is written, and a different key cannot read', () => {
  const dir = tmp();
  try {
    const key = 'ab'.repeat(32);
    const v = createVault({ dataDir: dir, dataKey: key });
    assert.equal(v.source, 'env');
    assert.ok(!existsSync(join(dir, KEY_FILE)));
    const sealed = v.encrypt('secret');
    const other = createVault({ dataDir: dir, dataKey: 'cd'.repeat(32) });
    assert.throws(() => other.decrypt(sealed));
    assert.throws(() => createVault({ dataDir: dir, dataKey: 'short' }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('nothing sensitive is readable in the raw database files', async () => {
  const env = await startApp();
  const shopPhone = '9812345670';
  const { c } = await newShop(env.base, { phone: shopPhone, pin: '482915' });
  const card = makeCard({
    customer: { phone: '9765432108', name: 'Zubeida Uniquename' },
    notes: ['velvet-lining-marker'],
    transcript: 'transcript-marker chest forty one',
  });
  assert.equal((await c.put(`/api/shop/cards/${card.id}`, card)).status, 200);
  await env.close({ keep: true });
  try {
    // WAL mode: check the main file and any -wal / -shm left behind.
    const files = readdirSync(env.dir).filter((f) => f.startsWith('tapetalk.db'));
    assert.ok(files.length >= 1);
    const raw = Buffer.concat(files.map((f) => readFileSync(join(env.dir, f)))).toString('latin1');
    for (const secret of [shopPhone, '9765432108', 'Zubeida', 'Uniquename', 'velvet-lining-marker',
      'transcript-marker', 'deep back', '482915', '"bust"', 'blouse']) {
      assert.ok(!raw.includes(secret), `found "${secret}" in the database file`);
    }
    // The key lives beside the database, never inside it.
    const key = readFileSync(join(env.dir, KEY_FILE), 'utf8').trim();
    assert.ok(!raw.includes(key));
  } finally {
    rmSync(env.dir, { recursive: true, force: true });
  }
});
