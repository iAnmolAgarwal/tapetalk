// One-time sign-in codes (POST /api/auth/code, /api/auth/verify) and the codeToken
// that shop create and sign-in now need.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, client, freshPhone } from './helpers.js';
import { createCodeSender } from '../../src/server/code-sender.js';
import { loadConfig } from '../../src/server/index.js';

let clock = Date.parse('2026-12-13T08:00:00Z');
let env;
before(async () => { env = await startApp({ now: () => clock }); });
after(() => env.close());

const ask = (c, phone) => c.post('/api/auth/code', { phone });
const check = (c, phone, code) => c.post('/api/auth/verify', { phone, code });
const wrongOf = (code) => (code === '000000' ? '111111' : '000000');

async function tokenFor(c, phone) {
  const res = await check(c, phone, (await ask(c, phone)).body.code);
  assert.equal(res.status, 200);
  return res.body.token;
}

test('with no provider the code comes back, and says which provider', async () => {
  const res = await ask(client(env.base), freshPhone());
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'expiresIn', 'provider', 'resendIn', 'sent']);
  assert.equal(res.body.sent, true);
  assert.equal(res.body.provider, 'none');
  assert.equal(res.body.expiresIn, 300);
  assert.equal(res.body.resendIn, 30);
  assert.match(res.body.code, /^\d{6}$/);
  assert.equal((await client(env.base).get('/api/config')).body.codeProvider, 'none');
});

test('a demo number (00...) works, a bad number is 400', async () => {
  const c = client(env.base);
  assert.equal((await ask(c, '0012345678')).status, 200);
  assert.equal((await ask(c, '12345')).status, 400);
  assert.equal((await c.post('/api/auth/code', {})).status, 400);
});

test('a real provider never puts the code in the answer, and is the only one told it', async () => {
  const sent = [];
  const fake = { name: 'fake', showsCode: false, async send(phone, code) { sent.push({ phone, code }); } };
  const other = await startApp({ codeSender: fake });
  try {
    const c = client(other.base);
    const phone = freshPhone();
    const res = await ask(c, phone);
    assert.equal(res.status, 200);
    assert.equal(res.body.provider, 'fake');
    assert.equal('code' in res.body, false);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].phone, phone);
    assert.equal((await check(c, phone, sent[0].code)).status, 200);
    assert.equal((await c.get('/api/config')).body.codeProvider, 'fake');
  } finally {
    await other.close();
  }
});

test('no database table holds the code (it is kept in memory as a keyed hash only)', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  const { code } = (await ask(c, phone)).body;
  const db = env.app.store.db;
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
  for (const t of tables) assert.ok(!JSON.stringify(db.prepare(`SELECT * FROM "${t}"`).all()).includes(code + '"'), t);
  assert.equal((await check(c, phone, code)).status, 200);
});

test('right code: a token for 10 minutes, the code is used up', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  const { code } = (await ask(c, phone)).body;
  const ok = await check(c, phone, code);
  assert.equal(ok.status, 200);
  assert.match(ok.body.token, /^[A-Za-z0-9_-]{40,}$/);
  assert.equal(ok.body.expiresIn, 600);
  assert.equal(ok.body.hasShop, false);
  const again = await check(c, phone, code);
  assert.equal(again.status, 410);
  assert.equal(again.body.error, 'This code has expired. Ask for a new one.');
});

test('hasShop is true once the number has a shop', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  assert.equal((await c.post('/api/shops', { name: 'Has Shop', phone, pin: '123456', codeToken: await tokenFor(c, phone) })).status, 201);
  const res = await check(c, phone, (await ask(c, phone)).body.code);
  assert.equal(res.body.hasShop, true);
});

test('wrong code: 401 with attempts left; the 5th wrong burns the code', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  const { code } = (await ask(c, phone)).body;
  for (let left = 4; left >= 1; left--) {
    const res = await check(c, phone, wrongOf(code));
    assert.equal(res.status, 401);
    assert.equal(res.body.error, "That code didn't match.");
    assert.equal(res.body.attemptsLeft, left);
  }
  const fifth = await check(c, phone, wrongOf(code));
  assert.equal(fifth.status, 429);
  assert.equal(fifth.body.error, 'Too many wrong codes. Ask for a new one.');
  assert.equal((await check(c, phone, code)).status, 429, 'the right code no longer works');
  // A new code works again.
  assert.equal((await check(c, phone, (await ask(c, phone)).body.code)).status, 200);
});

test('a new request replaces the old code', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  const first = (await ask(c, phone)).body.code;
  const second = (await ask(c, phone)).body.code;
  if (first !== second) assert.equal((await check(c, phone, first)).status, 401);
  assert.equal((await check(c, phone, second)).status, 200);
});

test('no code asked: 410; a code expires after 5 minutes', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  assert.equal((await check(c, phone, '123456')).status, 410);
  const { code } = (await ask(c, phone)).body;
  clock += 5 * 60 * 1000;
  const late = await check(c, phone, code);
  assert.equal(late.status, 410);
  assert.equal(late.body.error, 'This code has expired. Ask for a new one.');
});

test('at most 5 code requests per phone in 15 minutes (429 with Retry-After)', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  for (let i = 0; i < 5; i++) assert.equal((await ask(c, phone)).status, 200, `request ${i + 1}`);
  const sixth = await ask(c, phone);
  assert.equal(sixth.status, 429);
  assert.ok(Number(sixth.headers.get('retry-after')) > 0);
  assert.equal((await ask(c, freshPhone())).status, 200, 'other numbers unaffected');
  clock += 15 * 60 * 1000;
  assert.equal((await ask(c, phone)).status, 200, 'free again after 15 minutes');
});

test('the per-address bucket limits code requests across numbers', async () => {
  const small = await startApp({ limits: { authCode: [2, 60 * 60 * 1000] } });
  try {
    const c = client(small.base);
    assert.equal((await ask(c, freshPhone())).status, 200);
    assert.equal((await ask(c, freshPhone())).status, 200);
    const third = await ask(c, freshPhone());
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers.get('retry-after')) > 0);
  } finally {
    await small.close();
  }
});

test('create and sign-in refuse without a token (403), and no PIN try is counted', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  for (const codeToken of [undefined, null, '', 'made-up-token']) {
    const res = await c.post('/api/shops', { name: 'No Token', phone, pin: '123456', codeToken });
    assert.equal(res.status, 403);
    assert.deepEqual(res.body, { error: 'Verify your phone number first', code: 'verify_phone' });
  }
  assert.equal((await c.post('/api/shops', { name: 'No Token', phone, pin: '123456', codeToken: await tokenFor(c, phone) })).status, 201);

  const other = client(env.base);
  for (let i = 0; i < 8; i++) {
    const res = await other.post('/api/shops/login', { phone, pin: '999999', codeToken: null });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'verify_phone');
  }
  // Eight refused calls and still not locked: the first real wrong PIN has 4 tries left.
  const token = await tokenFor(other, phone);
  const wrong = await other.post('/api/shops/login', { phone, pin: '999999', codeToken: token });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.triesLeft, 4);
  assert.equal((await other.post('/api/shops/login', { phone, pin: '123456', codeToken: token })).status, 200);
});

test('bad input is still 400 before the token check', async () => {
  const c = client(env.base);
  assert.equal((await c.post('/api/shops', { name: 'A', phone: '123', pin: '123456', codeToken: null })).status, 400);
  assert.equal((await c.post('/api/shops/login', { phone: freshPhone(), pin: '12', codeToken: null })).status, 400);
});

test("a token is bound to its phone: another phone's token is refused", async () => {
  const c = client(env.base);
  const mine = freshPhone();
  const theirs = freshPhone();
  const theirToken = await tokenFor(c, theirs);
  const res = await c.post('/api/shops', { name: 'Thief', phone: mine, pin: '123456', codeToken: theirToken });
  assert.equal(res.status, 403);
  assert.equal((await c.post('/api/shops', { name: 'Owner', phone: theirs, pin: '123456', codeToken: theirToken })).status, 201);
});

test('the token is used up by a successful create or sign-in, kept across wrong PINs, and expires', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  const token = await tokenFor(c, phone);
  assert.equal((await c.post('/api/shops', { name: 'Once', phone, pin: '123456', codeToken: token })).status, 201);
  assert.equal((await c.post('/api/shops/login', { phone, pin: '123456', codeToken: token })).status, 403, 'used up by create');

  const t2 = await tokenFor(c, phone);
  assert.equal((await c.post('/api/shops/login', { phone, pin: '000000', codeToken: t2 })).status, 401);
  assert.equal((await c.post('/api/shops/login', { phone, pin: '123456', codeToken: t2 })).status, 200, 'still valid after a wrong PIN');
  assert.equal((await c.post('/api/shops/login', { phone, pin: '123456', codeToken: t2 })).status, 403, 'used up by sign-in');

  const t3 = await tokenFor(c, phone);
  clock += 10 * 60 * 1000;
  assert.equal((await c.post('/api/shops/login', { phone, pin: '123456', codeToken: t3 })).status, 403, 'expired after 10 minutes');
});

test('wrong PIN says how many tries are left, the same for a number with no shop', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  assert.equal((await c.post('/api/shops', { name: 'Tries', phone, pin: '123456', codeToken: await tokenFor(c, phone) })).status, 201);
  const token = await tokenFor(c, phone);
  const nobody = freshPhone();
  const ghost = await tokenFor(c, nobody);
  for (const left of [4, 3, 2, 1]) {
    const real = await c.post('/api/shops/login', { phone, pin: '000000', codeToken: token });
    const none = await c.post('/api/shops/login', { phone: nobody, pin: '000000', codeToken: ghost });
    assert.equal(real.status, 401);
    assert.deepEqual(real.body, { error: 'Phone number or PIN is wrong', triesLeft: left });
    assert.deepEqual(none.body, real.body, 'no hint whether the number has a shop');
  }
  assert.equal((await c.post('/api/shops/login', { phone, pin: '000000', codeToken: token })).status, 429);
});

test('the demo shop still needs no code', async () => {
  const res = await client(env.base).post('/api/demo/shop');
  assert.equal(res.status, 201);
  assert.match(res.body.phone, /^00\d{8}$/);
  // Its 00 number can sign in elsewhere with a code like any other.
  const c = client(env.base);
  const token = await tokenFor(c, res.body.phone);
  assert.equal((await c.post('/api/shops/login', { phone: res.body.phone, pin: res.body.pin, codeToken: token })).status, 200);
});

test('a stub provider with no keys answers 503 "Could not send the code"', async () => {
  for (const codeProvider of ['whatsapp', 'sms']) {
    const stub = await startApp({ codeProvider });
    try {
      const c = client(stub.base);
      const res = await ask(c, freshPhone());
      assert.equal(res.status, 503);
      assert.deepEqual(res.body, { error: 'Could not send the code' });
      assert.equal((await c.get('/api/config')).body.codeProvider, codeProvider);
    } finally {
      await stub.close();
    }
  }
});

test('CODE_PROVIDER picks the sender; default none; unknown names are refused', () => {
  assert.equal(loadConfig({}).codeProvider, 'none');
  assert.equal(loadConfig({ CODE_PROVIDER: 'WhatsApp' }).codeProvider, 'whatsapp');
  assert.equal(createCodeSender({}).name, 'none');
  assert.equal(createCodeSender({}).showsCode, true);
  assert.equal(createCodeSender({ codeProvider: 'sms' }).showsCode, false);
  assert.throws(() => createCodeSender({ codeProvider: 'pigeon' }), /CODE_PROVIDER/);
});
