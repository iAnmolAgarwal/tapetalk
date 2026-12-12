// The phone-side helpers in public/tailor/auth.js, run under Node's WebCrypto and fetch.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  makePinCheck, checkPin, needsPin, LOCK_AFTER_MS, createShop, signIn, signOut, currentShop, startDemoShop, AuthError,
  requestCode, verifyCode,
} from '../../public/tailor/auth.js';
import { startApp, freshPhone } from './helpers.js';

test('PIN check: right PIN passes, wrong fails, salt differs each time', async () => {
  const a = await makePinCheck('482915', 1000);
  const b = await makePinCheck('482915', 1000);
  assert.notEqual(a.salt, b.salt);
  assert.equal(await checkPin('482915', a), true);
  assert.equal(await checkPin('482916', a), false);
  assert.equal(await checkPin('', a), false);
  assert.equal(await checkPin('482915', null), false);
  await assert.rejects(() => makePinCheck('12345'), AuthError);
});

test('lock is asked again after 10 minutes in the background', () => {
  assert.equal(LOCK_AFTER_MS, 600000);
  assert.equal(needsPin(null, 1e9), false);
  assert.equal(needsPin(1000, 1000 + LOCK_AFTER_MS - 1), false);
  assert.equal(needsPin(1000, 1000 + LOCK_AFTER_MS), true);
});

// Node's fetch has no cookie jar or base URL, so give it both for the server calls.
let env;
let jar = '';
const realFetch = globalThis.fetch;
before(async () => {
  env = await startApp();
  globalThis.fetch = async (path, opts = {}) => {
    const res = await realFetch(env.base + path, { ...opts, headers: { ...opts.headers, ...(jar ? { Cookie: jar } : {}) } });
    const set = res.headers.get('set-cookie');
    if (set) jar = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    return res;
  };
});
after(async () => {
  globalThis.fetch = realFetch;
  await env.close();
});

async function tokenFor(phone) {
  const asked = await requestCode(phone);
  assert.equal(asked.provider, 'none');
  assert.match(asked.code, /^\d{6}$/);
  return (await verifyCode(phone, asked.code)).token;
}

test('create, current shop, sign out, sign in, demo', async () => {
  const phone = freshPhone();
  await assert.rejects(() => createShop({ name: 'Module Tailors', phone, pin: '246810' }),
    (e) => e instanceof AuthError && e.status === 403 && e.code === 'verify_phone');
  const asked = await requestCode(phone);
  await assert.rejects(() => verifyCode(phone, asked.code === '000000' ? '111111' : '000000'),
    (e) => e instanceof AuthError && e.status === 401 && e.attemptsLeft === 4);
  const first = await verifyCode(phone, asked.code);
  assert.equal(first.hasShop, false);
  const made = await createShop({ name: 'Module Tailors', phone, pin: '246810', codeToken: first.token });
  assert.equal(made.shop.name, 'Module Tailors');
  assert.equal(await checkPin('246810', made.pinCheck), true);
  assert.equal((await currentShop()).id, made.shop.id);
  await signOut();
  assert.equal(await currentShop(), null);
  const codeToken = await tokenFor(phone);
  await assert.rejects(() => signIn({ phone, pin: '000000', codeToken }),
    (e) => e instanceof AuthError && e.status === 401 && e.triesLeft === 4);
  const back = await signIn({ phone, pin: '246810', codeToken });
  assert.equal(back.shop.id, made.shop.id);
  const demo = await startDemoShop();
  assert.equal(demo.shop.kind, 'demo');
  assert.equal(await checkPin(demo.pin, demo.pinCheck), true);
});
