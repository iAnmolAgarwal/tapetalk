// Cloth photos: stored encrypted under DATA_DIR, per shop and card, at most three per card.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { startApp, newShop, makeCard, client } from './helpers.js';

const JPEG = `data:image/jpeg;base64,${Buffer.from('not really a jpeg but bytes all the same').toString('base64')}`;

let env;
let A;
let B;
before(async () => {
  env = await startApp();
  A = await newShop(env.base, { name: 'A Tailors' });
  B = await newShop(env.base, { name: 'B Tailors' });
});
after(() => env.close());

test('a photo is stored encrypted and read back by its own shop only', async () => {
  const card = makeCard({ photos: [{ id: 'ph_one1', data: 'dropped by the server' }] });
  const put = await A.c.put(`/api/shop/cards/${card.id}`, card);
  assert.equal(put.status, 200);
  const stored = await A.c.get('/api/shop/cards?since=0');
  const got = stored.body.cards.find((c) => c.id === card.id);
  assert.deepEqual(got.card.photos, [{ id: 'ph_one1' }], 'the card keeps only the photo ids');

  const up = await A.c.put(`/api/shop/cards/${card.id}/photos/ph_one1`, { image: JPEG });
  assert.equal(up.status, 200);
  assert.deepEqual(up.body, { id: 'ph_one1' });
  const back = await A.c.get(`/api/shop/cards/${card.id}/photos/ph_one1`);
  assert.equal(back.status, 200);
  assert.equal(back.body.image, JPEG);

  const dir = join(env.dir, 'photos', A.shop.id, card.id);
  assert.deepEqual(readdirSync(dir), ['ph_one1']);
  const raw = readFileSync(join(dir, 'ph_one1'), 'utf8');
  assert.ok(raw.startsWith('v1.') && !raw.includes('base64'), 'the file is encrypted');

  assert.equal((await B.c.get(`/api/shop/cards/${card.id}/photos/ph_one1`)).status, 404);
  assert.equal((await B.c.put(`/api/shop/cards/${card.id}/photos/ph_two2`, { image: JPEG })).status, 404);
  assert.equal((await client(env.base).get(`/api/shop/cards/${card.id}/photos/ph_one1`)).status, 401);
});

test('bad photos are refused; a card keeps three at most; deleting the card deletes them', async () => {
  const card = makeCard();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const base = `/api/shop/cards/${card.id}/photos`;
  assert.equal((await A.c.put(`${base}/x`, { image: JPEG })).status, 400, 'photo id too short');
  assert.equal((await A.c.put(`${base}/photo_1`, { image: 'data:text/html;base64,PGI+' })).status, 400);
  assert.equal((await A.c.put(`${base}/photo_1`, { image: 'https://example.com/a.jpg' })).status, 400);
  assert.equal((await A.c.put(`/api/shop/cards/${makeCard().id}/photos/photo_1`, { image: JPEG })).status, 404, 'card not backed up');
  for (const id of ['photo_1', 'photo_2', 'photo_3']) assert.equal((await A.c.put(`${base}/${id}`, { image: JPEG })).status, 200);
  assert.equal((await A.c.put(`${base}/photo_4`, { image: JPEG })).status, 409);
  assert.equal((await A.c.put(`${base}/photo_2`, { image: JPEG })).status, 200, 'replacing one is fine');
  assert.equal((await A.c.del(`${base}/photo_2`)).status, 200);
  assert.equal((await A.c.get(`${base}/photo_2`)).status, 404);
  assert.equal((await A.c.put(`${base}/photo_4`, { image: JPEG })).status, 200);

  assert.equal((await A.c.del(`/api/shop/cards/${card.id}`)).status, 200);
  assert.ok(!existsSync(join(env.dir, 'photos', A.shop.id, card.id)));
});

test('a card with a bad photo list or a bad collected amount is refused', async () => {
  const many = makeCard({ photos: [1, 2, 3, 4].map((n) => ({ id: `photo_${n}` })) });
  assert.equal((await A.c.put(`/api/shop/cards/${many.id}`, many)).status, 400);
  const bad = makeCard({ photos: [{ id: '../../etc' }] });
  assert.equal((await A.c.put(`/api/shop/cards/${bad.id}`, bad)).status, 400);
  const neg = makeCard({ collected: -5 });
  assert.equal((await A.c.put(`/api/shop/cards/${neg.id}`, neg)).status, 400);
  const fine = makeCard({ collected: 800 });
  assert.equal((await A.c.put(`/api/shop/cards/${fine.id}`, fine)).status, 200);
});
