import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localIntent, digitsOf, fitsLang, checkAction, createActions, CONFIRM } from '../../public/voice/actions.js';
import { readPhoneWords } from '../../src/core/phonewords.js';
import { GARMENTS } from '../../src/core/garments.js';

test('plain navigation words are caught with no network', () => {
  assert.deepEqual(localIntent('orders'), { type: 'navigate', to: 'orders' });
  assert.deepEqual(localIntent('Ghar'), { type: 'navigate', to: 'home' });
  assert.deepEqual(localIntent("let's take a measurement"), { type: 'start_measure' });
  assert.deepEqual(localIntent('naap lena hai'), { type: 'start_measure' });
  assert.deepEqual(localIntent('नाप लेना है'), { type: 'start_measure' });
  assert.deepEqual(localIntent('peeche'), { type: 'back' });
  assert.deepEqual(localIntent('हाँ'), { type: 'yes' });
  assert.deepEqual(localIntent('haan ji'), { type: 'yes' });
  assert.deepEqual(localIntent('No.'), { type: 'no' });
  assert.deepEqual(localIntent('नहीं'), { type: 'no' });
  assert.equal(localIntent('chest 40'), null);
  assert.equal(localIntent('Sharma Tailors'), null);
  // On Measure, "naap" is left to the parser.
  assert.equal(localIntent('naap lena hai', 'measure'), null);
});

test('digits of a code, a PIN and a phone number are read on the phone', () => {
  assert.equal(digitsOf('nine eight seven six five four three two one zero', readPhoneWords, 10), '9876543210');
  assert.equal(digitsOf('नौ आठ सात छह पांच चार तीन दो एक शून्य', readPhoneWords, 10), '9876543210');
  assert.equal(digitsOf('one two three four five six', readPhoneWords, 6), '123456');
  assert.equal(digitsOf('123 456', readPhoneWords, 6), '123456');
  assert.equal(digitsOf('one two three', readPhoneWords, 6), '');
  assert.equal(digitsOf('apple', readPhoneWords, 10), '');
});

test('fitsLang: a line to speak must be in the app language', () => {
  assert.equal(fitsLang('Okay, what is the length?', 'en'), true);
  assert.equal(fitsLang('ठीक है, लंबाई बताइए।', 'en'), false);
  assert.equal(fitsLang('ठीक है, लंबाई बताइए।', 'hi'), true);
  assert.equal(fitsLang('जी, Sharma Tailors को WhatsApp पर भेज दूँ?', 'hi'), true, 'Latin names inside Hindi are fine');
  assert.equal(fitsLang('Sure, here are your orders.', 'hi'), false);
  assert.equal(fitsLang('', 'hi'), true);
});

test('actions are checked again on the phone', () => {
  const ctx = { screen: 'measure', garments: GARMENTS };
  assert.deepEqual(checkAction({ type: 'add_measurement', field: 'length', value: 40 }, ctx), { type: 'add_measurement', field: 'length', value: 40 });
  assert.equal(checkAction({ type: 'add_measurement', field: 'tail', value: 40 }, ctx), null);
  assert.equal(checkAction({ type: 'add_measurement', field: 'length', value: 4000 }, ctx), null);
  assert.equal(checkAction({ type: 'add_measurement', field: 'length', value: '40' }, ctx), null);
  assert.equal(checkAction({ type: 'set_price', value: 900 }, ctx), null); // not on Measure
  assert.equal(checkAction({ type: 'delete_everything' }, ctx), null);
  assert.deepEqual(checkAction({ type: 'navigate', to: 'orders' }, ctx), { type: 'navigate', to: 'orders' });
  assert.equal(checkAction({ type: 'navigate', to: 'http://x' }, ctx), null);
  // A PIN is never taken from the server.
  assert.equal(checkAction({ type: 'set_field', field: 'pin', value: '123456' }, { screen: 'c' }), null);
  assert.deepEqual(checkAction({ type: 'set_field', field: 'phone', value: '98765 43210' }, { screen: 'c' }), { type: 'set_field', field: 'phone', value: '9876543210' });
  assert.equal(checkAction({ type: 'set_field', field: 'phone', value: '12345' }, { screen: 'c' }), null);
  assert.deepEqual(checkAction({ type: 'set_date', date: '2026-12-20' }, { screen: 'wrap' }), { type: 'set_date', date: '2026-12-20' });
  assert.equal(checkAction({ type: 'set_date', date: 'tomorrow' }, { screen: 'wrap' }), null);
  assert.deepEqual(checkAction({ type: 'set_advance', amount: 500 }, { screen: 'wrap' }), { type: 'set_advance', value: 500 });
});

test('each action calls the function its button calls; sending waits for a yes', async () => {
  const calls = [];
  const rec = (name) => (...args) => { calls.push([name, ...args]); };
  const api = {
    goTab: rec('goTab'), startMeasure: rec('startMeasure'), setLang: rec('setLang'), readBack: rec('readBack'), back: rec('back'),
    fill: rec('fill'), pickCustomer: rec('pickCustomer'), openOrderFor: rec('openOrderFor'), apply: rec('apply'), activeIndex: () => 0,
    finishGarment: rec('finishGarment'), openWrap: rec('openWrap'), wrapSave: rec('wrapSave'), sendReceipt: rec('sendReceipt'),
    setStatus: rec('setStatus'), editCard: rec('editCard'), setReadBack: rec('setReadBack'), signOut: rec('signOut'),
  };
  const acts = createActions(api);
  assert.deepEqual(await acts.run({ type: 'add_measurement', field: 'chest', value: 40 }), { ok: true, kind: 'size' });
  await acts.run({ type: 'navigate', to: 'orders' });
  await acts.run({ type: 'set_field', field: 'name', value: 'Sharma Tailors' });
  await acts.run({ type: 'set_price', value: 1200 });
  await acts.run({ type: 'finish_garment' });
  assert.deepEqual(calls, [
    ['apply', [{ type: 'set', field: 'chest', value: 40 }]],
    ['goTab', 'orders'],
    ['fill', 'name', 'Sharma Tailors'],
    ['apply', [{ type: 'price', index: 0, amount: 1200 }]],
    ['finishGarment'],
  ]);
  for (const t of ['send_receipt', 'sign_out', 'set_status']) assert.ok(acts.needsConfirm({ type: t }) && CONFIRM.has(t));
  assert.ok(!acts.needsConfirm({ type: 'add_measurement' }));
  assert.deepEqual(await acts.run({ type: 'nope' }), { ok: false });
});

test('filler and stray words are dropped, unless they answer what is open', async () => {
  const { isJunk } = await import('../../public/voice/actions.js');
  for (const t of ['Hello.', 'hi', 'हम्म', 'okay', 'OK', 'thank you', 'अच्छा', 'uh', '...', 'a']) assert.ok(isJunk(t), t);
  assert.ok(!isJunk('ok', { pending: true }));
  assert.ok(!isJunk('नहीं', { pending: true }));
  assert.ok(!isJunk('40', { expects: 'number' }));
  for (const t of ['chest 40', 'Ramesh', 'create my shop', 'naap lena hai', 'नहीं, सीना इकतालीस']) assert.ok(!isJunk(t), t);
});

test('the app own words heard back are dropped; a real answer is not', async () => {
  const { echoOf } = await import('../../public/voice/actions.js');
  const said = ['Nice. Which area is Sharma Tailors in?', 'सीना चालीस। कमर?', "That's 1,200 rupees. Shall I send the receipt to Ramesh on WhatsApp?"];
  assert.ok(echoOf('which area is Sharma tailors in', said));
  assert.ok(echoOf('सीना चालीस', said));
  assert.ok(echoOf('shall I send the receipt to Ramesh on WhatsApp', said));
  assert.ok(!echoOf('waist thirty six', said));
  assert.ok(!echoOf('Karol Bagh Delhi', said));
  assert.ok(!echoOf('नहीं', said));
  assert.ok(!echoOf('हाँ भेज दो', said));
});

test('an answer that repeats one option of the question is kept; names in Devanagari are words', async () => {
  const { echoOf } = await import('../../public/voice/actions.js');
  assert.ok(!echoOf('नई दुकान बनानी है', ['tapetalk में आपका स्वागत है! नई दुकान बनानी है, या साइन इन करना है?']));
  assert.ok(!echoOf('सुनील', ['जी, किसका नाप लेना है? नाम या फ़ोन नंबर बताइए।']));
  assert.ok(echoOf('नया नाप लूँ या आपके ऑर्डर दिखाऊँ', ['नमस्ते Sharma जी। नया नाप लूँ, या आपके ऑर्डर दिखाऊँ?']));
});

test('no automatic language flip: the voice module has no rule that reads the language of a line', async () => {
  const mod = await import('../../public/voice/actions.js');
  assert.equal(mod.turnLang, undefined);
  assert.equal(mod.spokenLang, undefined);
  assert.equal(mod.replyLang, undefined);
});

test('collect_balance: allowed only on the order screen, held for a yes, runs the app function', async () => {
  assert.deepEqual(checkAction({ type: 'collect_balance' }, { screen: 'order' }), { type: 'collect_balance' });
  assert.equal(checkAction({ type: 'collect_balance' }, { screen: 'home' }), null);
  assert.ok(CONFIRM.has('collect_balance'));
  let called = 0;
  const acts = createActions({ collectBalance: () => { called += 1; return 'ok'; }, sendReceipt: () => 'no-phone' });
  assert.deepEqual(await acts.run({ type: 'collect_balance' }), { ok: true, kind: 'collect_balance', result: 'ok' });
  assert.equal(called, 1);
  assert.deepEqual(await acts.run({ type: 'send_receipt' }), { ok: false, kind: 'send_receipt', result: 'no-phone' }, 'a send with no number is not ok');
});

test('the fixed Hindi lines speak as a woman (no masculine first person)', async () => {
  const { WORDS } = await import('../../public/tailor/words.js');
  const { readFileSync } = await import('node:fs');
  const C = readFileSync(new URL('../../public/customer/words.js', import.meta.url), 'utf8');
  const lines = [];
  const walk = (x) => {
    if (typeof x === 'string') lines.push(x);
    else if (Array.isArray(x)) x.forEach(walk);
    else if (typeof x === 'function') { try { walk(x({ shop: 'शर्मा', customer: 'रमेश', garment: 'कुर्ता', total: '1,200' }, 'रमेश')); } catch { /* needs other args */ } }
    else if (x && typeof x === 'object') Object.values(x).forEach(walk);
  };
  walk(WORDS.hi);
  walk(C);
  const male = /(सकता|करता|रहा|देता|लेता|भेजता|दिखाता) हूँ|ूँगा|ऊँगा/;
  assert.deepEqual(lines.filter((l) => male.test(l)), []);
  assert.ok(!/"डन"/.test(WORDS.hi.v.doneAgain), 'Hindi "done again" does not force the English word');
});

test('a bare yes or no after any question the app asked is an answer, never junk (NEW-01)', async () => {
  const { isJunk } = await import('../../public/voice/actions.js');
  for (const t of ['no', 'No.', 'yes', 'हाँ', 'हां', 'जी', 'नहीं', 'haan', 'nahi', 'ji']) {
    assert.ok(!isJunk(t, { asked: true }), `asked: ${t}`);
    assert.ok(!isJunk(t, { pending: true }), `pending: ${t}`);
  }
  // The shop-ready step and the who-phone step take a name or nothing: still a yes/no answer.
  assert.ok(!isJunk('no', { asked: true, expects: 'name' }));
  assert.ok(!isJunk('no', { asked: true, expects: 'number' }));
  // Noise with no question open stays noise; "okay"/"hmm" stay noise even after a question.
  for (const t of ['hello', 'hmm', 'okay', 'no', 'हाँ', 'जी']) assert.ok(isJunk(t), `idle: ${t}`);
  for (const t of ['hello', 'hmm', 'okay']) assert.ok(isJunk(t, { asked: true }), `asked noise: ${t}`);
});

test('short number words are never junk while a number is expected (NEW-02)', async () => {
  const { isJunk } = await import('../../public/voice/actions.js');
  const nums = await import('../../src/core/numbers.js');
  // The same reader the app hands in (public/app.js bareNumber / bareAmount).
  const read = (fn) => (text) => {
    const toks = nums.tokenize(String(text || '').replace(/[.,!?।]+$/g, ''));
    const r = toks.length ? nums[fn](toks, 0) : null;
    return r && r.next === toks.length && r.value > 0 ? r.value : null;
  };
  const number = (t) => read('parseNumber')(t) != null || read('parseAmount')(t) != null;
  for (const t of ['नौ', 'दस', 'एक', 'दो', 'छह', 'छः', 'सौ', 'दो सौ', 'nau', 'das', 'do', 'ek', 'chhe', '9', '10']) {
    assert.ok(!isJunk(t, { expects: 'number', number }), t);
  }
  // Without a number expected, a stray "do" or "नौ" is still let go; noise stays noise with one expected.
  assert.ok(isJunk('do'));
  for (const t of ['hmm', 'hello', 'uh']) assert.ok(isJunk(t, { expects: 'number', number }), t);
});

test('add_item takes the garment as words, as the server sends it (NEW-06)', () => {
  const ctx = { screen: 'wrap', garments: GARMENTS };
  const pant = Object.keys(GARMENTS).find((id) => /trouser|pant/.test(id));
  assert.ok(pant, 'a trousers garment exists');
  assert.deepEqual(checkAction({ type: 'add_item', text: 'trousers' }, ctx), { type: 'add_item', garment: pant });
  assert.deepEqual(checkAction({ type: 'add_item', garment: pant }, ctx), { type: 'add_item', garment: pant });
  assert.deepEqual(checkAction({ type: 'add_item', text: 'x' }, { ...ctx, garmentIn: () => pant }), { type: 'add_item', garment: pant });
  assert.equal(checkAction({ type: 'add_item', text: 'a spaceship' }, ctx), null);
  assert.equal(checkAction({ type: 'add_item', text: 'trousers' }, { ...ctx, screen: 'home' }), null);
});

test('add_item adds to the same order through api.addItem (NEW-06)', async () => {
  const calls = [];
  const acts = createActions({ addItem: (g) => calls.push(['addItem', g]), apply: (a) => calls.push(['apply', a]) });
  await acts.run({ type: 'add_item', garment: 'pant' });
  assert.deepEqual(calls, [['addItem', 'pant']]);
});

test('the balance the voice agent is told is what is still owed, collected money taken off (NEW-07)', async () => {
  const { dueOf, moneyOf } = await import('../../src/core/order.js');
  const fs = await import('node:fs');
  const paid = { garment: 'shirt', items: [{ garment: 'shirt', qty: 1, price: 6500, measurements: {} }], advance: 3000, collected: 3500, status: 'delivered' };
  assert.equal(moneyOf(paid).balance, 3500);
  assert.equal(dueOf(paid), 0);
  // voiceState() reports balance through dueOf, never total minus advance.
  const src = fs.readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8');
  const vs = src.slice(src.indexOf('function voiceState('), src.indexOf('function voiceState(') + 600);
  assert.match(vs, /balance: core\.dueOf\(r\)/);
  assert.doesNotMatch(vs, /balance: m\.balance/);
});

// The owner's repro: tailor app in English, "what are we stitching today?" answered "कुर्ता" (or
// "kurta pajama", "saadhe chaalis", "चालीस"), and from then on the guided sizes came in Hindi. The
// driver used to keep the language of the last line ("spoken") and speak every later prompt in it.
test('voice drivers speak only the app language: no per-line language is kept', async () => {
  const { readFileSync } = await import('node:fs');
  const tailor = readFileSync(new URL('../../public/voice/driver.js', import.meta.url), 'utf8');
  assert.match(tailor, /const curLang = \(\) => \(api\.lang\(\) === 'hi' \? 'hi' : 'en'\);/);
  assert.doesNotMatch(tailor, /\bspoken\s*=/);
  assert.doesNotMatch(tailor, /turnLang|spokenLang/);
  // A server reply's own lang is not trusted: the line is said in the app's language, or dropped.
  assert.match(tailor, /fitsLang\(data\.say, sayLang\)/);
  assert.doesNotMatch(tailor, /sayLang = data\.lang/);
  const customer = readFileSync(new URL('../../public/customer/voice.js', import.meta.url), 'utf8');
  assert.doesNotMatch(customer, /rule\.(heard|set|reset)\(/);
  assert.doesNotMatch(customer, /res\.lang \|\|/);
});

test('garment and size answers in the other language fit no reply of their own language', () => {
  // English app: whatever was said, a Hindi line is never spoken; Hindi app: never an English one.
  for (const said of ['कुर्ता', 'kurta pajama', 'saadhe chaalis', 'चालीस']) assert.equal(fitsLang('Chest?', 'en'), true, said);
  assert.equal(fitsLang('सीना?', 'en'), false);
  assert.equal(fitsLang('Chest?', 'hi'), false);
  assert.equal(fitsLang('सीना?', 'hi'), true);
});
