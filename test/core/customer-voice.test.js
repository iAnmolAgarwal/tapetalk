// The customer voice mode's reading of speech and its spoken answers (public/customer/voice.js),
// and the reply player's order of fallbacks (public/voice/say.js). The page files import by
// site path ("/core/...", "/speech.js"); a resolve hook maps those onto this repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve as resolvePath, dirname } from 'node:path';

const ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '../..');
const hooks = `
const core = ${JSON.stringify(pathToFileURL(`${ROOT}/src/core/`).href)};
const pub = ${JSON.stringify(pathToFileURL(`${ROOT}/public/`).href)};
export async function resolve(spec, ctx, next) {
  if (spec.startsWith('/core/')) return next(core + spec.slice(6), ctx);
  if (spec.startsWith('/') && !spec.startsWith('//') && ctx.parentURL?.startsWith(pub)) return next(pub + spec.slice(1), ctx);
  return next(spec, ctx);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const V = await import(pathToFileURL(`${ROOT}/public/customer/voice.js`).href);
const W_ = await import(pathToFileURL(`${ROOT}/public/customer/words.js`).href);


const ORDERS = [
  { id: 'a', shop: { id: 's1', name: 'Meher Tailors' }, garments: ['shirt', 'pant'], status: 'ready', promisedDate: '2026-12-15', balance: 800 },
  { id: 'b', shop: { id: 's2', name: 'Noor Stitch House' }, garments: ['kurta'], status: 'taken', promisedDate: '2026-12-18', balance: 700 },
  { id: 'c', shop: { id: 's1', name: 'Meher Tailors' }, garments: ['pant'], status: 'delivered', balance: 0 },
];
const SIZES = { garments: [
  { garment: 'kurta', sets: [{ id: 'k1', shopName: 'Noor', unit: 'in', sizes: [{ field: 'length', value: 40 }, { field: 'chest', value: 42 }] }] },
  { garment: 'shirt', sets: [{ id: 's1', shopName: 'Meher', unit: 'in', sizes: [{ field: 'length', value: 29.5 }, { field: 'sleeve', value: 24.25 }] }] },
] };

test('yes and no, in both languages', () => {
  assert.equal(V.yesNo('haan'), 'yes');
  assert.equal(V.yesNo('हाँ भेजो'), 'yes');
  assert.equal(V.yesNo('yes please'), 'yes');
  assert.equal(V.yesNo('nahi'), 'no');
  assert.equal(V.yesNo('नहीं'), 'no');
  assert.equal(V.yesNo('where is my order'), null);
});

test('stars from words', () => {
  assert.equal(V.starsOf('rating paanch'), 5);
  assert.equal(V.starsOf('give four stars'), 4);
  assert.equal(V.starsOf('पाँच स्टार दो'), 5);
  assert.equal(V.starsOf('3 star'), 3);
  assert.equal(V.starsOf('do star'), 2);
  assert.equal(V.starsOf('rate it'), null);
});

test('plain navigation words', () => {
  assert.deepEqual(V.navWord('orders'), { type: 'navigate', to: '/me/orders' });
  assert.deepEqual(V.navWord('show my sizes'), { type: 'navigate', to: '/me/sizes' });
  assert.deepEqual(V.navWord('naap dikhao'), { type: 'navigate', to: '/me/sizes' });
  assert.deepEqual(V.navWord('नाप दिखाओ'), { type: 'navigate', to: '/me/sizes' });
  assert.deepEqual(V.navWord('go back'), { type: 'back' });
  assert.deepEqual(V.navWord('repeat'), { type: 'repeat' });
  assert.deepEqual(V.navWord('phir se bolo'), { type: 'repeat' });
  assert.deepEqual(V.navWord('see your orders'), { type: 'navigate', to: '/me/orders' });
  assert.deepEqual(V.navWord('home'), { type: 'navigate', to: '/me' });
  assert.equal(V.navWord('where is my order'), null);
  assert.deepEqual(V.navWord('find a tailor near me'), { type: 'find_tailor' });
  assert.deepEqual(V.navWord('paas mein tailor dhundo'), { type: 'find_tailor' });
  assert.equal(V.navWord('call the tailor'), null);
});

test('garments and measurements by name, with Hindi forms', () => {
  assert.equal(V.findGarment('kurte ki lambai'), 'kurta');
  assert.equal(V.findField('kurte ki lambai'), 'length');
  assert.equal(V.findGarment('कुर्ते की लंबाई'), 'kurta');
  assert.equal(V.findField('कुर्ते की लंबाई'), 'length');
  assert.equal(V.findField('what is my shirt length'), 'length');
  assert.equal(V.findGarment('what is my shirt length'), 'shirt');
  assert.equal(V.findField('my waistcoat'), null, 'waist inside waistcoat is not the waist');
});

/* ---------- the language voice mode speaks in (the iPhone bug: Hindi app, English opening) ---------- */

test('the language is always the app language: what is said never switches it', () => {
  let app = 'en';
  const rule = V.createLangRule(() => app);
  assert.equal(rule.now(), 'en');
  assert.equal(rule.heard, undefined, 'there is no rule that reads the language of a line');
  app = 'hi'; // the pill, or a spoken "हिंदी" (set_lang switches the app): read at the moment of speaking
  assert.equal(rule.now(), 'hi');
  assert.equal(V.spokenLang, undefined);
});

test('fitsLang: a line in the other language is never said', () => {
  assert.equal(V.fitsLang('Your order is ready.', 'en'), true);
  assert.equal(V.fitsLang('आपका ऑर्डर तैयार है।', 'en'), false);
  assert.equal(V.fitsLang('Your order is ready.', 'hi'), false);
  assert.equal(V.fitsLang('जी, UPI से 800 रुपये भेज दूँ?', 'hi'), true);
});

// Every line in VOICE[lang] is in that language: Hindi lines in Devanagari, English lines with none.
function everyLine(lang) {
  const W = W_.VOICE[lang];
  const out = [];
  const add = (v, args) => {
    if (Array.isArray(v)) v.forEach((x) => add(x, args));
    else if (typeof v === 'function') out.push(v(...args));
    else if (typeof v === 'string') out.push(v);
  };
  const sample = lang === 'hi' ? ['कुर्ता', 'लंबाई', 'साढ़े चालीस इंच'] : ['kurta', 'Length', 'forty and a half inches'];
  for (const [k, v] of Object.entries(W)) {
    if (k.startsWith('btn') || ['listening', 'thinking', 'speaking', 'inches', 'cms'].includes(k)) continue;
    if (k === 'next') { Object.values(v).forEach((x) => add(x, [])); continue; }
    if (k === 'welcomeIn') { add(v, ['Ramesh', 9]); add(v, ['', 20]); continue; }
    if (k === 'welcomeOut') { add(v, [9, true]); continue; }
    const args = { money: [1200], tailors: [['Meher Tailors', 'Noor Stitch House']], dueMany: [lang === 'hi' ? 'पंद्रह सौ रुपये' : 'fifteen hundred rupees', ['Meher Tailors', 'Noor']],
      dueOne: [lang === 'hi' ? 'आठ सौ रुपये' : 'eight hundred rupees', 'Meher Tailors'], confirmPay: [lang === 'hi' ? 'आठ सौ रुपये' : 'eight hundred rupees', 'Meher Tailors'],
      duePart: [lang === 'hi' ? 'आठ सौ रुपये' : 'eight hundred rupees', 'Meher Tailors'], andDue: [lang === 'hi' ? 'आठ सौ रुपये' : 'eight hundred rupees'],
      rated: [5, 'Meher Tailors'], phoneShort: [4], digitsSoFar: [5],
      whichPay: [[lang === 'hi' ? 'Meher Tailors पर आठ सौ रुपये' : 'eight hundred rupees at Meher Tailors', lang === 'hi' ? 'Noor पर सात सौ रुपये' : 'seven hundred rupees at Noor']],
      whichRate: [['Meher Tailors', 'Noor Stitch House']], whichCall: [['Meher Tailors', 'Noor Stitch House']],
      tailorsIn: [lang === 'hi' ? 'कोरमंगला' : 'Koramangala', ['Noor Stitch House']], noneIn: [lang === 'hi' ? 'कोरमंगला' : 'Koramangala', ['Meher Tailors', 'Kavya Boutique']],
      bestIn: ['Noor Stitch House', 4.3, lang === 'hi' ? 'कोरमंगला' : 'Koramangala'], by: [...sample.slice(0, 2), lang === 'hi' ? 'शुक्रवार, 18 तारीख़' : 'on Friday, the 18th'] }[k] ?? sample;
    add(v, args);
  }
  return out;
}
test('every fixed line and sentence pattern is in its own language', () => {
  const hi = everyLine('hi');
  const en = everyLine('en');
  assert.ok(hi.length > 40 && en.length > 40);
  for (const l of hi) assert.match(l, /[ऀ-ॿ]/, `Hindi line without Hindi: ${l}`);
  for (const l of hi) assert.doesNotMatch(l, /\b(your|the|please|order is|ready|tailor)\b/i, `English words in a Hindi line: ${l}`);
  for (const l of en) assert.doesNotMatch(l, /[ऀ-ॿ]/, `Hindi in an English line: ${l}`);
});

test('answers built from data follow the language asked for', () => {
  for (const [lang, re] of [['hi', /[ऀ-ॿ]/], ['en', /^[^ऀ-ॿ]*$/]]) {
    assert.match(V.ordersSentence(ORDERS, lang, null, 0, '2026-12-13'), re);
    assert.match(V.balanceSentence(ORDERS, lang), re);
    assert.match(V.sizeSentence(SIZES, 'length', 'kurta', lang), re);
    assert.match(V.garmentSizesSentence(SIZES, 'shirt', lang), re);
    for (const l of V.fixedLines(lang)) assert.match(l.text, re);
  }
});

test('the opening lines are full, friendly sentences', () => {
  const W = W_.VOICE;
  assert.equal(W.en.welcomeIn('Ramesh', 9), 'Good morning, Ramesh! Happy to help with your orders, your sizes, or finding a good tailor near you. What would you like?');
  assert.match(W.en.welcomeOut(20, true), /^Good evening, and welcome to tapetalk!.*mobile number\.$/);
  assert.match(W.hi.welcomeIn('रमेश'), /^नमस्ते रमेश जी! मैं /);
  assert.match(W.hi.welcomeOut(9, true), /मोबाइल नंबर बता दीजिए।$/);
  assert.equal(W.en.next.welcome[0], 'Would you like to see your orders, or find a tailor near you?');
  for (const lang of ['en', 'hi']) for (const l of V.fixedLines(lang)) if (l.text !== W[lang].again[0]) assert.ok(l.text.split(' ').length >= 4, `too clipped: ${l.text}`);
  assert.deepEqual([W.en.again, W.hi.again], [['Sorry?'], ['जी?']], 'a miss gets only a short "Sorry?", never the question again');
});

test('a question gets an answer; nonsense counts toward the help line', () => {
  assert.equal(V.isQuestion('which of my orders is late'), true);
  assert.equal(V.isQuestion('kitna dena hai'), true);
  assert.equal(V.isQuestion('मेरा ऑर्डर कहाँ है'), true);
  assert.equal(V.isQuestion('purple monkey dishwasher'), false);
  assert.equal(V.isQuestion('banana telephone'), false);
  assert.equal(V.isQuestion('the moon is made of cheese'), false);
  assert.equal(V.isQuestion('is my kurta ready'), true);
});

test('the state carries totals and ready answers in the reply language', () => {
  const st = V.fullState({ lang: 'hi', orders: ORDERS });
  assert.equal(st.totalDue, 1500);
  assert.deepEqual(st.dueByShop, { 'Meher Tailors': 800, 'Noor Stitch House': 700 });
  assert.match(st.readyAnswers.howMuchToPay, /^कुल पंद्रह सौ रुपये बाकी हैं/);
  assert.match(st.readyAnswers.whereAreMyOrders, /Meher Tailors पर आपका ऑर्डर तैयार है/);
});

test('variants: the first wording first, then the next', () => {
  assert.equal(V.lineOf(['a', 'b'], 0), 'a');
  assert.equal(V.lineOf(['a', 'b'], 1), 'b');
  assert.equal(V.lineOf(['a', 'b'], 2), 'a');
  assert.equal(V.lineOf((x) => `hi ${x}`, 0, 'there'), 'hi there');
});

/* ---------- answers for the ear ---------- */

test('money and days as people say them', () => {
  assert.equal(W_.moneyWords(1200, 'en'), 'one thousand two hundred rupees');
  assert.equal(W_.moneyWords(250, 'en'), 'two hundred and fifty rupees');
  assert.equal(W_.moneyWords(1200, 'hi'), 'बारह सौ रुपये');
  assert.equal(W_.moneyWords(250, 'hi'), 'ढाई सौ रुपये');
  assert.equal(W_.moneyWords(1750, 'hi'), 'सत्रह सौ पचास रुपये');
  assert.equal(W_.moneyWords(15000, 'hi'), 'पंद्रह हज़ार रुपये');
  assert.equal(W_.dayWords('2026-12-18', 'en', '2026-12-13'), 'on Friday, the 18th');
  assert.equal(W_.dayWords('2026-12-14', 'en', '2026-12-13'), 'tomorrow');
  assert.equal(W_.dayWords('2026-12-13', 'hi', '2026-12-13'), 'आज');
  assert.equal(W_.dayWords('2026-12-18', 'hi', '2026-12-13'), 'शुक्रवार, 18 तारीख़');
  assert.equal(W_.dayWords('2026-12-21', 'en', '2026-12-13'), 'on Monday, the 21st');
});

test('sizes for the ear', () => {
  assert.equal(V.spokenSize(40, 'in', 'en'), 'forty inches');
  assert.equal(V.spokenSize(40.5, 'in', 'en'), 'forty and a half inches');
  assert.equal(V.spokenSize(24.25, 'in', 'hi'), 'सवा चौबीस इंच');
  assert.equal(V.spokenSize(40.5, 'in', 'hi'), 'साढ़े चालीस इंच');
  assert.equal(V.spokenSize(101.6, 'cm', 'en'), '101.6 centimetres');
});

test('where is my order: status and day, as speech', () => {
  const en = V.ordersSentence(ORDERS, 'en', null, 0, '2026-12-13');
  assert.equal(en, 'Your shirt and trousers from Meher Tailors are ready. You can collect them any time. Your kurta from Noor Stitch House will be ready on Friday, the 18th.');
  const one = V.ordersSentence([ORDERS[1]], 'en', null, 0, '2026-12-13');
  assert.equal(one, 'Your kurta from Noor Stitch House will be ready on Friday, the 18th. You still have seven hundred rupees to pay.');
  const hi = V.ordersSentence(ORDERS, 'hi', null, 0, '2026-12-13');
  assert.match(hi, /Meher Tailors पर आपका ऑर्डर तैयार है, इसमें शर्ट और .* हैं।/);
  assert.match(hi, /शुक्रवार, 18 तारीख़ तक तैयार हो जाएगा।/);
  assert.match(V.ordersSentence([], 'en'), /don't see any orders/);
  assert.match(V.ordersSentence([ORDERS[2]], 'en'), /All your orders have been delivered/);
});

test('kitna dena hai: the balance, as speech', () => {
  assert.equal(V.balanceSentence(ORDERS, 'en'), 'You have one thousand five hundred rupees left to pay in all: eight hundred rupees at Meher Tailors and seven hundred rupees at Noor Stitch House.');
  assert.equal(V.balanceSentence(ORDERS, 'hi'), 'कुल पंद्रह सौ रुपये बाकी हैं: Meher Tailors पर आठ सौ रुपये और Noor Stitch House पर सात सौ रुपये।');
  assert.equal(V.balanceSentence([ORDERS[0]], 'en'), "You have eight hundred rupees left to pay at Meher Tailors. Just say pay if you'd like to pay now.");
  assert.match(V.balanceSentence([ORDERS[2]], 'en'), /all paid up/);
});

test('a size question reads the saved size, as speech', () => {
  assert.equal(V.sizeSentence(SIZES, 'length', 'kurta', 'en'), 'Your kurta length is forty inches.');
  assert.equal(V.sizeSentence(SIZES, 'length', 'kurta', 'hi'), 'आपके कुर्ते की लंबाई चालीस इंच है।');
  assert.equal(V.sizeSentence(SIZES, 'sleeve', null, 'en'), 'Your shirt sleeve is twenty-four and a quarter inches.');
  assert.match(V.sizeSentence(SIZES, 'neck', 'kurta', 'en'), /don't have a neck saved for your kurta/);
  assert.match(V.sizeSentence(SIZES, 'length', 'blouse', 'en'), /any blouse sizes/);
  assert.match(V.sizeSentence({ garments: [] }, 'length', null, 'en'), /any sizes saved yet/);
});

test('the state sent to the server carries the real data, under 6000 characters', () => {
  const st = V.fullState({ name: 'Arjun', lang: 'hi', signedIn: true, screen: '/me/orders', orders: ORDERS.map((o) => ({ ...o, total: 1500, rated: false })), sizes: SIZES, orderId: 'b',
    tailors: [{ name: 'Meher Tailors', where: 'Indiranagar', figures: '4.6 · 80% on time' }] });
  assert.equal(st.customerName, 'Arjun');
  assert.equal(st.orders.length, 3);
  assert.deepEqual({ shop: st.orders[0].shop, status: st.orders[0].status, balance: st.orders[0].balance, paid: st.orders[0].paid }, { shop: 'Meher Tailors', status: 'ready', balance: 800, paid: 700 });
  assert.equal(st.orders[1].openNow, true);
  assert.deepEqual(st.sizes[0].values, { length: 40, chest: 42 });
  assert.equal(st.tailorsShown[0].name, 'Meher Tailors');
  const many = Array.from({ length: 40 }, (_, i) => ({ ...ORDERS[0], id: String(i), shop: { name: `Shop number ${i} with a rather long name indeed` } }));
  assert.ok(JSON.stringify(V.fullState({ orders: many, sizes: SIZES })).length <= 6000);
});

test('server actions are checked before they are taken', () => {
  const out = V.cleanActions([
    { type: 'navigate', to: '/me/sizes' }, { type: 'navigate', to: 'orders' }, { type: 'navigate', to: 'https://x.example' },
    { type: 'delete_everything' }, null, { type: 'pay' }, { type: 'rate', stars: 5 }, { type: 'read', what: 'balance' },
    { type: 'ask' }, { type: 'find_tailor' }, { type: 'read_size', field: 'length' },
  ]);
  assert.deepEqual(out.map((a) => a.to ?? a.type), ['/me/sizes', '/me/orders', 'pay', 'rate', 'read', 'ask']);
});

test('screen names and steps', () => {
  assert.deepEqual(V.screenOf('/me/sign-in', 'phone'), { screen: '/me/sign-in', step: 1, key: 'phone', asking: 'phone' });
  assert.deepEqual(V.screenOf('/me/sign-in', 'code'), { screen: '/me/sign-in', step: 2, key: 'code', asking: 'code' });
  assert.equal(V.screenOf('/me/order/3f6c1d2e-0000-4000-8000-000000000000', '').key, 'order');
  assert.equal(V.screenOf('/', 'welcome').key, 'welcome');
  assert.equal(V.screenOf('/me/tailors', '').key, 'tailors');
});

/* ---------- say.js ---------- */

// A stand-in <audio>: "plays" for ms after play(), then fires ended.
function fakeAudio(log, ms = 30) {
  return class {
    constructor() { this.dataset = {}; this.paused = true; log.push('new Audio'); }
    setAttribute() {}
    play() {
      this.paused = false;
      log.push(`play ${this.src.startsWith('blob:') ? 'clip' : this.src}`);
      queueMicrotask(() => this.onplaying?.());
      clearTimeout(this.t);
      this.t = setTimeout(() => { this.paused = true; this.onended?.(); }, ms);
      return Promise.resolve();
    }
    pause() { this.paused = true; clearTimeout(this.t); }
  };
}
// A stand-in AudioContext: decode takes 5 ms, a source "plays" for ms then ends.
function fakeContext(log, { ms = 30, state = 'suspended' } = {}) {
  return class {
    constructor() { this.state = state; this.destination = {}; log.push('new AudioContext'); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createBuffer() { return {}; }
    decodeAudioData(bytes, ok) { log.push(`decode ${bytes.byteLength}`); return new Promise((r) => setTimeout(() => { const b = { duration: ms / 1000 }; ok?.(b); r(b); }, 5)); }
    createBufferSource() {
      const src = { connect() {}, start() { if (src.buffer?.duration) { log.push('source start'); src.t = setTimeout(() => src.onended?.(), ms); } }, stop() { clearTimeout(src.t); } };
      return src;
    }
  };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clip = () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'audio/mpeg' } });
let fresh = 0;
const loadSay = () => import(`${pathToFileURL(`${ROOT}/public/voice/say.js`).href}?v=${fresh += 1}`);
// fetchFn answers /api/tts; /api/client-log lines are collected in traces.
async function withFakes(fetchFn, fn, { audioMs = 30, context = false, voices = null } = {}) {
  const log = [];
  const traces = [];
  const saved = { Audio: globalThis.Audio, fetch: globalThis.fetch, AudioContext: globalThis.AudioContext, ss: globalThis.speechSynthesis, SSU: globalThis.SpeechSynthesisUtterance };
  globalThis.Audio = fakeAudio(log, audioMs);
  if (context) globalThis.AudioContext = fakeContext(log, { ms: audioMs });
  if (voices) {
    globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    globalThis.speechSynthesis = { getVoices: () => voices, cancel() {}, speak(u) { log.push(`device ${u.voice?.name} ${u.lang}`); setTimeout(() => { u.onstart?.(); u.onend?.(); }, 10); } };
  }
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('/api/client-log')) { traces.push(JSON.parse(opts.body)); return new Response('{}', { status: 200 }); }
    return fetchFn(url, opts, log);
  };
  try { await fn(log, traces); } finally {
    Object.assign(globalThis, { Audio: saved.Audio, fetch: saved.fetch, AudioContext: saved.AudioContext, speechSynthesis: saved.ss, SpeechSynthesisUtterance: saved.SSU });
    if (!saved.AudioContext) delete globalThis.AudioContext;
  }
}

test('say: plays the server clip, queues, cuts, keeps the speaker tail, never throws', async () => {
  await withFakes(async (url, opts, log) => { log.push(`tts ${JSON.parse(opts.body).text}`); return clip(); }, async (log) => {
    const S = await loadSay();
    S.setTrace(false);
    const changes = [];
    const off = S.onSpeaking((b) => changes.push(b));
    const a = S.say('one', 'en');
    const b = S.say('two', 'en', { queue: true });
    assert.equal(S.speaking(), true);
    await a;
    await b;
    assert.deepEqual(log.filter((l) => l.startsWith('tts')), ['tts one', 'tts two'], 'queued line plays after the first');
    assert.equal(log.filter((l) => l === 'new Audio').length, 1, 'one element for every clip');
    assert.equal(S.speaking(), true, 'still true for the speaker tail');
    await sleep(650);
    assert.equal(S.speaking(), false);
    assert.deepEqual(changes, [true, false], 'no flicker between queued lines');
    log.length = 0;
    const c = S.say('three', 'hi');
    const d = S.say('four', 'hi');
    const e = S.say('five', 'hi', { queue: true });
    S.stop();
    await Promise.all([c, d, e]);
    assert.ok(!log.includes('tts five'), 'stopped before the queued line');
    off();
    await S.say('', 'en');
    await S.say(null, 'xx');
  });
});

test('say: through the one AudioContext unlocked in the tap; a preloaded line starts at once', async () => {
  let calls = 0;
  await withFakes(async () => { calls += 1; await sleep(40); return clip(); }, async (log, traces) => {
    const S = await loadSay();
    S.preload([{ text: 'Would you like to see your orders, or find a tailor near you?', lang: 'en' }, { text: 'नमस्ते!', lang: 'hi' }]);
    await sleep(120);
    assert.equal(calls, 2, 'preloaded before any tap');
    S.unlock(); // the tap
    let startedAt = -1;
    const t0 = Date.now();
    await S.say('Would you like to see your orders, or find a tailor near you?', 'en', { onStart: () => { startedAt = Date.now() - t0; } });
    assert.equal(calls, 2, 'no second fetch');
    assert.ok(startedAt >= 0 && startedAt < 100, `started in ${startedAt} ms`);
    assert.ok(log.includes('source start'), 'played on the AudioContext');
    assert.equal(log.filter((l) => l === 'new AudioContext').length, 1);
    await sleep(20);
    assert.match(traces.at(-1), /^say n=61 lang=en route=memory via=webaudio start=\d+ms$/);
    await S.say('A new line', 'hi');
    await sleep(20);
    assert.match(traces.at(-1), /route=tts via=webaudio/);
  }, { context: true });
});

test('say: a 500 from the server goes to the device voice, a female one', async () => {
  const voices = [{ name: 'Rishi', lang: 'en-IN' }, { name: 'Veena', lang: 'en-IN' }, { name: 'Lekha', lang: 'hi-IN' }];
  await withFakes(async () => new Response('no', { status: 500 }), async (log, traces) => {
    const S = await loadSay();
    await S.say('hello there', 'en');
    await sleep(20);
    assert.ok(log.includes('device Veena en-IN'), log.join(' | '));
    assert.match(traces.at(-1), /route=device .*err=tts500/);
  }, { voices });
});

test('say: the device voice prefers a female voice, and is never used while the server voice works', async () => {
  const S = await loadSay();
  assert.equal(S.pickVoice('en-IN', [{ name: 'Rishi', lang: 'en-IN' }, { name: 'Veena', lang: 'en-IN' }]).name, 'Veena');
  assert.equal(S.pickVoice('hi-IN', [{ name: 'Microsoft Madhur', lang: 'hi-IN' }, { name: 'Microsoft Swara', lang: 'hi-IN' }]).name, 'Microsoft Swara');
  assert.equal(S.pickVoice('en-IN', [{ name: 'Rishi', lang: 'en-IN' }]).name, 'Rishi', 'a male voice only when there is no other');
  assert.equal(S.pickVoice('hi-IN', [{ name: 'Samantha', lang: 'en-US' }]), null);
  const voices = [{ name: 'Veena', lang: 'en-IN' }];
  await withFakes(async () => { await sleep(900); return clip(); }, async (log, traces) => {
    const S2 = await loadSay();
    await S2.say('a slow but working server', 'en');
    await sleep(20);
    assert.ok(!log.some((l) => l.startsWith('device')), 'a clip that starts within 4 s is played');
    assert.match(traces.at(-1), /route=tts via=element start=9\d\dms/);
  }, { voices });
});

test('say: a line not in memory waits up to 4 s, then falls over', async () => {
  await withFakes((url, opts) => new Promise((r) => { const t = setTimeout(() => r(clip()), 6000); opts.signal?.addEventListener('abort', () => clearTimeout(t)); }), async (log, traces) => {
    const S = await loadSay();
    const t0 = Date.now();
    await S.say('slow line', 'en');
    const took = Date.now() - t0;
    assert.ok(took >= 3900 && took < 4600, String(took));
    assert.ok(!log.includes('play clip'), 'the late clip is not played over the next line');
    await sleep(20);
    assert.match(traces.at(-1), /route=none .*err=slow/);
  });
});

test('say: a clip that never ends is cut at 8 s', async () => {
  await withFakes(async () => clip(), async () => {
    const S = await loadSay();
    S.setTrace(false);
    const t0 = Date.now();
    await S.say('very long', 'en');
    const took = Date.now() - t0;
    assert.ok(took >= 7900 && took < 8600, String(took));
  }, { audioMs: 60000 });
});

test('a named shop is matched by its whole name or its own words, never by "tailors"', () => {
  const names = ['Meher Tailors', 'Noor Stitch House'];
  assert.equal(V.shopNamed('give five stars to Meher Tailors', names), 'Meher Tailors');
  assert.equal(V.shopNamed('call noor', names), 'Noor Stitch House');
  assert.equal(V.shopNamed('rate the tailors five', names), null);
  assert.equal(V.shopNamed('pay now', names), null);
});

test('a rating goes only to the shop named; none there is said, not moved to another shop', () => {
  const orders = [
    { id: 'm1', shop: { name: 'Meher Tailors' }, status: 'ready' },
    { id: 'm2', shop: { name: 'Meher Tailors' }, status: 'delivered', rated: true },
    { id: 'n1', shop: { name: 'Noor Stitch House' }, status: 'delivered', rated: false, promisedDate: '2026-12-01', deliveredAt: '2026-12-03T06:00:00Z' },
    { id: 'k1', shop: { name: 'Kavya Boutique' }, status: 'delivered', rated: false },
  ];
  assert.deepEqual(V.rateTarget(orders, { shop: 'Meher Tailors' }), { none: 'allRated', shop: 'Meher Tailors' });
  assert.equal(V.rateTarget(orders, { shop: 'Noor Stitch House' }).order.id, 'n1');
  assert.deepEqual(V.rateTarget(orders, { shop: 'Royal Gents' }), { none: 'noOrders', shop: 'Royal Gents' });
  assert.deepEqual(V.rateTarget(orders.slice(0, 1), { shop: 'Meher' }), { none: 'notDelivered', shop: 'Meher Tailors' });
  assert.deepEqual(V.rateTarget(orders, {}), { ask: ['Noor Stitch House', 'Kavya Boutique'] });
  assert.equal(V.rateTarget(orders, { hereId: 'k1' }).order.id, 'k1');
  // On time follows the dates: delivered two days after the promise is late.
  assert.equal(V.onTimeOf(orders[2]), false);
  assert.equal(V.onTimeOf({ promisedDate: '2026-12-05', deliveredAt: '2026-12-04T20:00:00Z' }), true);
  assert.equal(V.onTimeOf({ promisedDate: null, deliveredAt: '2026-12-04T20:00:00Z' }), null);
});

test('pay: the exact order that opens; two shops owed and none named asks which', () => {
  const orders = [
    { id: 'a', shop: { name: 'Meher Tailors' }, balance: 800 },
    { id: 'b', shop: { name: 'Noor Stitch House' }, balance: 950 },
    { id: 'c', shop: { name: 'Meher Tailors' }, balance: 0 },
  ];
  assert.deepEqual(V.payTarget(orders, {}), { ask: [{ shop: 'Meher Tailors', amount: 800 }, { shop: 'Noor Stitch House', amount: 950 }] });
  assert.equal(V.payTarget(orders, { shop: 'Noor' }).order.id, 'b');
  assert.equal(V.payTarget(orders, { hereId: 'a' }).order.id, 'a');
  assert.deepEqual(V.payTarget(orders, { hereId: 'c' }), { none: true, shop: 'Meher Tailors' });
  assert.equal(V.payTarget(orders.slice(0, 1), {}).order.id, 'a');
});

test('contractions do not hide a question', () => {
  assert.equal(V.isQuestion("what's the weather"), true);
  assert.equal(V.isQuestion('कुर्ते की लंबाई कितनी है'), true);
});
