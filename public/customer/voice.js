// Voice mode for the customer app: one tap on the wave button (bottom centre on every screen),
// then the app is driven by voice, with a spoken answer after every input. The shell (app.js)
// makes one driver and keeps it across screens; it never re-asks for the microphone.
//
// The app speaks first: when voice mode turns on and after every screen change it says what the
// screen expects ("Tell me your phone number."), in the app's language, then in the language
// last spoken. While it speaks, the microphone is ignored (no barge-in by voice); a tap on the
// wave stops it and listens. A tap while listening turns voice mode off.
//
// Each finished utterance is handled here only when it is:
//   - a yes or no for a question asked before (paying and calling need a spoken yes);
//   - the digits of the phone number or the code on the sign-in steps (core/phonewords.js);
//   - a plain navigation word ("orders", "naap", "home", "back").
// Everything else goes to the server (POST /api/agent): one call at a time, 4 s at most, with a
// turn number; a reply for an older turn, or one that arrives after the screen changed, is
// dropped. ?brain=off makes no server calls. Actions are applied through the same buttons and
// links a tap uses. Answers about orders, sizes and money are built here from the loaded data,
// so they always match what the screen shows.
//
// With the agent switched off (server config, or ?agent=0) the shell never loads this file.
import { createListener } from '/speech.js';
import { say, stop as stopSaying, speaking, unlock, preload, setTrace } from '/voice/say.js';
import { readPhoneWords } from '/core/phonewords.js';
import { junkKind, echoOf } from '/voice/noise.js';
import { GARMENTS, FIELDS, OTHER_GARMENTS, fieldLabelFor } from '/core/garments.js';
import { numberToWords } from '/core/numbers.js';
import { findArea, areaName } from '/core/areas.js';
import { waveD } from '/tailor/ui.js';
import { VOICE, dayWords, gName } from './words.js';

const AGENT_MS = 4800;
const STATE_MAX = 6000;
const HISTORY_MAX = 10;
const DATA_FRESH_MS = 15000;
const MISSES_BEFORE_HELP = 3;

/* ---------- reading what was said (no page needed; tested in test/core/customer-voice.test.js) ---------- */

const DEVA = /[ऀ-ॿ]/;
export function norm(text) {
  return String(text ?? '').toLowerCase()
    .replace(/[.,!?;:।॥"“”‘’()[\]{}]/g, ' ')
    .replace(/(\w)'(\w)/g, '$1$2')
    .replace(/[-'_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const has = (n, word) => ` ${n} `.includes(` ${word} `);
const hasAny = (n, words) => words.some((w) => has(n, w));

/**
 * Does a line to speak fit the language? English: no Devanagari. Hindi: some Devanagari (names,
 * numbers and words like WhatsApp or UPI stay in Latin letters). An empty line fits.
 */
export function fitsLang(text, lang) {
  const s = String(text ?? '').trim();
  if (!s) return true;
  return lang === 'hi' ? DEVA.test(s) : !DEVA.test(s);
}

/**
 * The language voice mode speaks in: always the app's language, read fresh at the moment of
 * speaking. Only the pill or a spoken "Hindi" / "speak English" (set_lang, which switches the
 * app) changes it; the language a line happens to be said in never does.
 * @param {() => string} appLang
 */
export function createLangRule(appLang) {
  return { now() { return appLang() === 'hi' ? 'hi' : 'en'; } };
}

// "is", "can"... make a question only at the start ("is my kurta ready"), not inside a sentence.
const QUESTION_START = new Set(['is', 'are', 'do', 'does', 'did', 'can', 'could', 'will', 'should', 'have', 'has']);
const QUESTION_WORDS = ['what', 'which', 'how', 'when', 'where', 'who', 'why',
  'kya', 'kitna', 'kitne', 'kitni', 'kab', 'kaun', 'kahan', 'kaha', 'kaise', 'kyun', 'konsa', 'kaunsa',
  'क्या', 'कितना', 'कितने', 'कितनी', 'कब', 'कौन', 'कहाँ', 'कहां', 'कैसे', 'क्यों', 'कौनसा', 'कौन-सा'];
/** A question, by its words or its mark: a reply to it is an answer, not a miss. */
export function isQuestion(text) {
  const raw = String(text ?? '');
  // "what's" is "what is": split contractions before reading the words.
  const n = norm(raw.replace(/['’]/g, ' '));
  return /[?？]/.test(raw) || hasAny(n, QUESTION_WORDS) || QUESTION_START.has(n.split(' ')[0]);
}

/** One line from a key of VOICE: a string, a function, or a list of variants (the n-th is used). */
export function lineOf(value, n = 0, ...args) {
  const v = Array.isArray(value) ? value[n % value.length] : value;
  return typeof v === 'function' ? v(...args) : String(v ?? '');
}


const YES = ['yes', 'yeah', 'yep', 'yup', 'haan', 'han', 'haa', 'ha', 'ji', 'ok', 'okay', 'sure', 'theek', 'thik', 'correct',
  'हाँ', 'हां', 'हा', 'जी', 'ठीक', 'ओके', 'बिल्कुल'];
const NO = ['no', 'nope', 'nah', 'nahi', 'nahin', 'nhi', 'mat', 'cancel', 'stop', 'rehne', 'नहीं', 'नही', 'ना', 'मत', 'रहने', 'कैंसल'];
/** 'yes', 'no' or null. */
export function yesNo(text) {
  const n = norm(text);
  if (!n || n.split(' ').length > 6) return null;
  if (hasAny(n, NO)) return 'no';
  if (hasAny(n, YES)) return 'yes';
  return null;
}

const STAR_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, ek: 1, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, paach: 5, pach: 5,
  'एक': 1, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5,
};
/** Stars 1 to 5 from "five stars", "rating paanch", "4 star do"; null when none. */
export function starsOf(text) {
  const toks = norm(text).split(' ');
  const weak = new Set(['do', 'दो']); // "do" alone is two; beside another number it means "give"
  let found = null;
  for (const t of toks) if (STAR_WORDS[t] && !weak.has(t)) found = STAR_WORDS[t];
  if (found) return found;
  return toks.some((t) => weak.has(t)) ? 2 : null;
}

// Spoken forms the shared tables do not list (Hindi bends "kurta" to "kurte").
const GARMENT_EXTRA = { kurta: ['kurte', 'kurtey', 'कुर्ते', 'कुरते'], shirt: ['shirts'], pant: ['pants'] };
const GARMENT_IDS = [...Object.keys(GARMENTS), ...Object.keys(OTHER_GARMENTS)];
function garmentWords(id) {
  const g = GARMENTS[id];
  const label = g?.label ?? OTHER_GARMENTS[id]?.label ?? {};
  return [id, ...(g?.synonyms ?? []), label.en, label.hi, ...(GARMENT_EXTRA[id] ?? [])].filter(Boolean).map(norm);
}
/** The garment named in the text ("kurte ki lambai" -> kurta), or null. */
export function findGarment(text) {
  const n = norm(text);
  let best = null;
  for (const id of GARMENT_IDS) {
    for (const w of garmentWords(id)) if (w && has(n, w) && (!best || w.length > best.len)) best = { id, len: w.length };
  }
  return best?.id ?? null;
}
/** The measurement named in the text ("lambai" -> length, "sleeve mohri" -> cuff), or null. */
export function findField(text) {
  const n = norm(text);
  let best = null;
  for (const [id, f] of Object.entries(FIELDS)) {
    for (const s of [id, f.label?.en, f.label?.hi, ...(f.synonyms ?? [])]) {
      const w = norm(s);
      if (w && has(n, w) && (!best || w.length > best.len)) best = { id, len: w.length };
    }
  }
  return best?.id ?? null;
}

const FILLER = new Set(['my', 'mere', 'mera', 'meri', 'show', 'open', 'go', 'to', 'the', 'me', 'please', 'dikhao', 'dikhaao', 'dikha',
  'kholo', 'chalo', 'jao', 'page', 'screen', 'par', 'pe', 'take', 'all', 'list', 'saare', 'sab',
  'find', 'a', 'near', 'nearby', 'dhundo', 'dhoondo', 'dhundho', 'paas', 'mein', 'koi', 'ek',
  'see', 'your', 'you', 'i', 'want', 'like', 'would', 'say', 'that', 'it', 'bolo', 'boliye', 'se', 'karo', 'kijiye',
  'मेरे', 'मेरा', 'मेरी', 'दिखाओ', 'दिखाइए', 'खोलो', 'चलो', 'पर', 'पे', 'जाओ', 'सारे', 'सब', 'ढूंढो', 'ढूँढो', 'पास', 'में', 'कोई']);
const NAV = [
  { words: ['orders', 'order', 'ऑर्डर', 'आर्डर', 'ऑर्डर्स', 'ऑडर'], act: { type: 'navigate', to: '/me/orders' } },
  { words: ['sizes', 'size', 'naap', 'nap', 'maap', 'measurements', 'नाप', 'माप', 'साइज़', 'साइज'], act: { type: 'navigate', to: '/me/sizes' } },
  { words: ['home', 'ghar', 'start', 'होम', 'घर'], act: { type: 'navigate', to: '/me' } },
  { words: ['back', 'peeche', 'piche', 'wapas', 'vapas', 'पीछे', 'वापस'], act: { type: 'back' } },
  { words: ['tailors', 'tailor', 'darzi', 'टेलर', 'दर्जी', 'दर्ज़ी'], act: { type: 'find_tailor' } },
  { words: ['repeat', 'again', 'phir', 'dobara', 'फिर', 'दोबारा'], act: { type: 'repeat' } },
  { words: ['hindi', 'हिंदी', 'हिन्दी'], act: { type: 'set_lang', lang: 'hi' } },
  { words: ['english', 'इंग्लिश', 'अंग्रेज़ी', 'अंग्रेजी'], act: { type: 'set_lang', lang: 'en' } },
];
/** Plain navigation said on its own ("orders", "show my sizes", "naap dikhao", "back"), or null. */
export function navWord(text) {
  const left = norm(text).split(' ').filter((w) => w && !FILLER.has(w));
  if (left.length !== 1) return null;
  for (const row of NAV) if (row.words.includes(left[0])) return { ...row.act };
  return null;
}

// A line that starts (English) or ends (Hindi) with one of these is a command, never the app's
// own voice heard back.
const COMMAND_FIRST = new Set(['call', 'pay', 'rate', 'ring', 'phone', 'open', 'show', 'find', 'give', 'कॉल', 'फ़ोन', 'फोन']);
const COMMAND_LAST = new Set(['karo', 'kardo', 'bhejo', 'lagao', 'kholo', 'dikhao', 'do', 'करो', 'कर', 'दो', 'भेजो', 'लगाओ', 'खोलो', 'दिखाओ']);

const CALL_WORDS = /(^| )(call|ring|phone|dial)( |$)|कॉल|फ़ोन|फोन/;

/* ---------- which shop and which order (pure; tested) ---------- */

// Words many shop names share: on their own they do not pick a shop.
const SHOP_COMMON = new Set(['tailor', 'tailors', 'tailoring', 'house', 'stitch', 'shop', 'boutique', 'the', 'sri', 'shri', 'ladies',
  'gents', 'and', 'of', 'dress', 'designer', 'designers', 'collection', 'fashion', 'fashions', 'centre', 'center', 'store']);
/**
 * The shop named in what was said, out of the names given ("five stars to Meher" -> "Meher
 * Tailors"), or null. The whole name wins; else the distinctive words of one name.
 */
export function shopNamed(text, names) {
  const n = norm(text);
  if (!n) return null;
  let best = null;
  for (const name of [...new Set((names ?? []).filter(Boolean))]) {
    const nn = norm(name);
    let score = 0;
    if (nn && has(n, nn)) score = 100 + nn.length;
    else score = nn.split(' ').filter((w) => w.length > 2 && !SHOP_COMMON.has(w) && has(n, w)).length;
    if (score && (!best || score > best.score)) best = { name, score };
  }
  return best?.name ?? null;
}

/** The order's shop name, matched exactly or by shopNamed against the given name. */
const sameShop = (o, shop) => Boolean(shop) && (o.shop?.name === shop || shopNamed(shop, [o.shop?.name]) === o.shop?.name);

/** India's calendar day (YYYY-MM-DD) of a server time, or ''. */
const istDay = (iso) => { const t = Date.parse(iso ?? ''); return Number.isNaN(t) ? '' : new Date(t + 5.5 * 3600 * 1000).toISOString().slice(0, 10); };
/** Whether a delivered order came by its promised day: true, false, or null when not known. */
export function onTimeOf(order) {
  const due = /^\d{4}-\d{2}-\d{2}$/.test(String(order?.promisedDate ?? '')) ? order.promisedDate : '';
  const got = istDay(order?.deliveredAt);
  if (!due || !got) return null;
  return got <= due;
}

/**
 * The order a spoken rating goes to. Only the shop named (or, with none named, the order on
 * screen); never another shop's order.
 * -> { order } | { none: 'noOrders'|'notDelivered'|'allRated', shop } | { ask: [shop names] }
 */
export function rateTarget(orders, { shop = null, hereId = null } = {}) {
  let list = Array.isArray(orders) ? orders : [];
  if (shop) list = list.filter((o) => sameShop(o, shop));
  else if (hereId && list.some((o) => o.id === hereId)) list = list.filter((o) => o.id === hereId);
  const name = shop ? (list[0]?.shop?.name ?? shop) : null;
  if (!list.length) return { none: 'noOrders', shop: name };
  const delivered = list.filter((o) => o.status === 'delivered');
  if (!delivered.length) return { none: 'notDelivered', shop: name ?? list[0]?.shop?.name ?? null };
  const open = delivered.filter((o) => !o.rated);
  if (!open.length) return { none: 'allRated', shop: name };
  const shops = [...new Set(open.map((o) => o.shop?.name ?? ''))];
  if (shops.length > 1) return { ask: shops };
  return { order: open[0] };
}

/**
 * The order a spoken "pay" opens in UPI: the shop named, else the order on screen, else the one
 * shop that is owed. Two shops owed and none named: ask which.
 * -> { order } | { none: true, shop } | { ask: [{ shop, amount }] }
 */
export function payTarget(orders, { shop = null, hereId = null } = {}) {
  const all = Array.isArray(orders) ? orders : [];
  if (!shop && hereId && all.some((o) => o.id === hereId)) {
    const here = all.find((o) => o.id === hereId);
    return here.balance > 0 ? { order: here } : { none: true, shop: here.shop?.name ?? null };
  }
  let list = all.filter((o) => o.balance > 0);
  if (shop) list = list.filter((o) => sameShop(o, shop));
  if (!list.length) return { none: true, shop: shop ? (all.find((o) => sameShop(o, shop))?.shop?.name ?? shop) : null };
  const byShop = new Map();
  for (const o of list) byShop.set(o.shop?.name ?? '', (byShop.get(o.shop?.name ?? '') ?? 0) + o.balance);
  if (byShop.size > 1) return { ask: [...byShop].map(([s, amount]) => ({ shop: s, amount })) };
  return { order: list[0] };
}

/* ---------- answers built from the loaded data ---------- */

const listOf = (xs, lang) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${lang === 'hi' ? 'और' : 'and'} ${xs[xs.length - 1]}`);
// Garment names inside an English sentence are lower case ("your kurta").
const gn = (g, lang) => (lang === 'hi' ? gName(g, 'hi') : gName(g, 'en').toLowerCase());
const garmentsText = (gs, lang) => listOf([...new Set(gs ?? [])].map((g) => gn(g, lang)), lang);
const money = (n, lang) => VOICE[lang].money(n);

/** A size for the ear: 40.5 -> "forty and a half inches" / "साढ़े चालीस इंच". */
export function spokenSize(v, unit, lang) {
  const W = VOICE[lang];
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  if (unit === 'cm') return `${Math.round(v * 10) / 10} ${W.cms}`;
  return `${numberToWords(v, lang)} ${W.inches}`;
}

/**
 * Where the orders are, as speech. One open order: its state and what is left to pay. More: the
 * first two, ready ones first. n picks the wording variant.
 */
export function ordersSentence(orders, lang, onlyId = null, n = 0, today) {
  const W = VOICE[lang];
  let list = Array.isArray(orders) ? orders : [];
  if (onlyId) list = list.filter((o) => o.id === onlyId);
  if (!list.length) return W.noOrders;
  const open = list.filter((o) => o.status !== 'delivered');
  if (!open.length) return onlyId ? W.delivered : W.allDelivered;
  const rank = (o) => (o.status === 'ready' ? 0 : 1);
  const shown = [...open].sort((a, b) => rank(a) - rank(b)).slice(0, 2);
  return shown.map((o) => {
    const g = garmentsText(o.garments, lang);
    const s = o.shop?.name ?? '';
    let line;
    if (o.status === 'ready') line = lineOf(W.ready, n, g, s);
    else if (o.promisedDate) line = lineOf(W.by, n, g, s, dayWords(o.promisedDate, lang, today));
    else line = W.booked(g, s);
    return shown.length === 1 && o.balance > 0 ? line + W.andDue(money(o.balance, lang)) : line;
  }).join(' ');
}

/** What is left to pay, in all and to whom. */
export function balanceSentence(orders, lang, onlyId = null, n = 0) {
  const W = VOICE[lang];
  let list = (Array.isArray(orders) ? orders : []).filter((o) => o.balance > 0);
  if (onlyId) list = list.filter((o) => o.id === onlyId);
  if (!list.length) return lineOf(W.noDue, n);
  const byShop = new Map();
  for (const o of list) byShop.set(o.shop?.name ?? '', (byShop.get(o.shop?.name ?? '') ?? 0) + o.balance);
  if (byShop.size === 1) { const [[s, amt]] = [...byShop]; return W.dueOne(money(amt, lang), s); }
  const total = money([...byShop.values()].reduce((a, b) => a + b, 0), lang);
  return W.dueMany(total, [...byShop].map(([s, amt]) => W.duePart(money(amt, lang), s)));
}

const latestSet = (G) => G?.sets?.[0] ?? null;
function sizeOf(sizes, garment, field) {
  const gs = sizes?.garments ?? [];
  for (const G of garment ? gs.filter((x) => x.garment === garment) : gs) {
    const s = latestSet(G);
    const row = s?.sizes?.find((r) => r.field === field);
    if (row) return { garment: G.garment, value: row.value, unit: s.unit };
  }
  return null;
}
const fieldName = (g, f, lang) => fieldLabelFor(g, f)?.[lang] || fieldLabelFor(g, f)?.en || f;
/** One size: "Your kurta length is forty and a half inches." */
export function sizeSentence(sizes, field, garment, lang, n = 0) {
  const W = VOICE[lang];
  const gs = sizes?.garments ?? [];
  if (!gs.length) return W.noSizes;
  if (garment && !gs.some((G) => G.garment === garment)) return W.noGarment(gn(garment, lang));
  const hit = sizeOf(sizes, garment, field);
  const g0 = garment || gs[0].garment;
  if (!hit) return W.noSize(gn(g0, lang), fieldName(g0, field, lang));
  return lineOf(W.size, n, gn(hit.garment, lang), fieldName(hit.garment, field, lang), spokenSize(hit.value, hit.unit, lang));
}
/** A garment's main sizes: "Here are your kurta sizes: length forty inches, chest forty two inches." */
export function garmentSizesSentence(sizes, garment, lang) {
  const W = VOICE[lang];
  const G = (sizes?.garments ?? []).find((x) => x.garment === garment);
  if (!G) return W.noGarment(gn(garment, lang));
  const s = latestSet(G);
  const list = (s?.sizes ?? []).slice(0, 4).map((r) => W.sizeItem(fieldName(garment, r.field, lang), spokenSize(r.value, s.unit, lang)));
  return list.length ? W.sizesAre(gn(garment, lang), list.join(', ')) : W.noGarment(gn(garment, lang));
}

/**
 * Everything the server's model should know, as an object of at most STATE_MAX characters of
 * JSON: who the customer is, every order, saved sizes, the tailors on screen, and the screen.
 */
export function fullState({ name = '', lang = 'en', signedIn = false, screen = '', asking = '', onScreen = '', orders, sizes, tailors, orderId } = {}) {
  const st = { lang, signedIn, screen, asking, onScreen };
  if (name) st.customerName = name;
  if (Array.isArray(orders)) {
    // Worked out here so the spoken answer is always right: the totals, and ready answers in the
    // reply language for the two questions people ask most.
    const dueByShop = {};
    for (const o of orders) if (o.balance > 0) dueByShop[o.shop?.name ?? ''] = (dueByShop[o.shop?.name ?? ''] ?? 0) + o.balance;
    st.totalDue = Object.values(dueByShop).reduce((a, b) => a + b, 0);
    st.dueByShop = dueByShop;
    // Shops with a delivered order not yet rated: the only ones a rating can go to.
    st.canRateAt = [...new Set(orders.filter((o) => o.status === 'delivered' && !o.rated).map((o) => o.shop?.name ?? ''))];
    st.readyAnswers = {
      whereAreMyOrders: ordersSentence(orders, lang, orderId),
      howMuchToPay: balanceSentence(orders, lang, orderId),
    };
  }
  if (Array.isArray(orders)) {
    st.orders = orders.slice(0, 12).map((o, i) => ({
      n: i + 1, shop: o.shop?.name ?? '', area: o.shop?.area ?? undefined, garments: o.garments ?? [], status: o.status,
      readyBy: o.promisedDate ?? undefined, total: o.total ?? undefined,
      paid: Number.isFinite(o.total) && Number.isFinite(o.balance) ? o.total - o.balance : undefined,
      balance: o.balance ?? undefined, rated: o.rated ?? undefined, deliveredAt: o.deliveredAt ?? undefined,
      ...(o.id === orderId ? { openNow: true } : {}),
    }));
  }
  if (sizes?.garments) {
    st.sizes = sizes.garments.map((G) => {
      const s = latestSet(G);
      return { garment: G.garment, unit: s?.unit ?? 'in', shop: s?.shopName, date: s?.date,
        values: Object.fromEntries((s?.sizes ?? []).map((r) => [r.field, r.value])) };
    });
  }
  if (Array.isArray(tailors) && tailors.length) st.tailorsShown = tailors.slice(0, 8);
  // Over the limit: fewer orders and sizes until it fits.
  let json = JSON.stringify(st);
  while (json.length > STATE_MAX && (st.orders?.length > 3 || st.sizes?.length > 2 || st.tailorsShown?.length > 3)) {
    if (st.tailorsShown?.length > 3) st.tailorsShown.pop();
    else if (st.orders?.length > 3) st.orders.pop();
    else st.sizes.pop();
    json = JSON.stringify(st);
  }
  if (json.length > STATE_MAX) return { lang, signedIn, screen, asking, note: 'cut' };
  return st;
}

/** The screen name sent to the server, the step on it, and what it is asking for. */
export function screenOf(path, view) {
  if (/^\/me\/sign-in/.test(path)) {
    return view === 'code' ? { screen: '/me/sign-in', step: 2, key: 'code', asking: 'code' } : { screen: '/me/sign-in', step: 1, key: 'phone', asking: 'phone' };
  }
  if (/^\/me\/orders/.test(path)) return { screen: '/me/orders', step: 0, key: 'orders', asking: 'which order, pay, or a rating' };
  if (/^\/me\/order\//.test(path) || /^\/r\//.test(path)) return { screen: '/me/orders', step: 1, key: 'order', asking: 'pay, rate or call about this order' };
  if (/^\/me\/sizes/.test(path)) return { screen: '/me/sizes', step: 0, key: 'sizes', asking: 'which garment or size' };
  if (/^\/me\/tailors/.test(path)) return { screen: '/me/tailors', step: 0, key: 'tailors', asking: 'which tailor, or call' };
  if (/^\/me\/tailor\//.test(path)) return { screen: '/me/tailors', step: 1, key: 'tailor', asking: 'call this tailor' };
  return { screen: '/me', step: 0, key: 'welcome', asking: 'orders, sizes, or find a tailor' };
}

const ROUTES_OK = new Set(['/me', '/me/orders', '/me/sizes', '/me/tailors']);
const NAV_ALIAS = { orders: '/me/orders', sizes: '/me/sizes', home: '/me', welcome: '/me', tailors: '/me/tailors', me: '/me' };
const ACTIONS_OK = new Set(['navigate', 'back', 'set_lang', 'ask', 'read', 'set_field', 'submit_step', 'open_order', 'pay', 'rate',
  'show_garment', 'read_size', 'find_tailor', 'call_tailor', 'repeat']);
const NEEDS_YES = new Set(['pay', 'call_tailor']);

/** Actions as the client will take them: known types only, at most six, routes checked. */
export function cleanActions(list) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || typeof a !== 'object' || !ACTIONS_OK.has(a.type)) continue;
    if (a.type === 'navigate') {
      const to = NAV_ALIAS[a.to] ?? a.to;
      if (!ROUTES_OK.has(to)) continue;
      out.push({ ...a, to });
    } else out.push(a);
    if (out.length >= 6) break;
  }
  return out;
}

/** The fixed lines the screens may speak (first wording of each), for preloading. */
export function fixedLines(lang) {
  const W = VOICE[lang];
  return [...Object.values(W.next), W.again, W.help, W.yesNo, W.cancelled, W.badCode]
    .map((v) => ({ text: lineOf(v, 0), lang }));
}

/* ---------- the driver (needs the page) ---------- */

const MISSED = Symbol('missed');

/**
 * @param {{ go(path:string, o?:object):void, back(f?:string):void, lang:'en'|'hi', setLang(l:string):void,
 *   signedIn:boolean, vhost:Element, screen:Element, nav:Element }} shell
 * @param {object} cfg the server's /api/config answer
 * @param {{ brain?: boolean }} [opts] brain: false makes no server calls (?brain=off)
 */
export function createVoice(shell, cfg = {}, { brain = true } = {}) {
  // The language is read fresh for every line (see createLangRule).
  const rule = createLangRule(() => shell.lang);
  const W = (l = rule.now()) => VOICE[l === 'hi' ? 'hi' : 'en'];
  // Variants: each key counts its own turns, so the first wording (the preloaded one) comes first.
  const counts = new Map();
  const turnOf = (key, l) => { const k = `${l}|${key}`; const n = counts.get(k) ?? 0; counts.set(k, n + 1); return n; };
  const pick = (key, l = rule.now(), ...args) => lineOf(W(l)[key], turnOf(key, l), ...args);
  const ask = (screenKey, l = rule.now()) => {
    // A tailor's page asks by name, and a plain "yes" then calls: "Shall I call Meher Tailors?"
    if (screenKey === 'tailor' && on) {
      const name = tailorNameHere();
      if (name) { pending = { actions: [{ type: 'call_tailor', shop: name }], until: Date.now() + 30000 }; return W(l).callAsk(name); }
    }
    return lineOf(W(l).next[screenKey], turnOf(`next.${screenKey}`, l));
  };
  const $ = (s) => shell.vhost.querySelector(s);
  setTrace(Boolean(cfg.clientLog));

  /* ---------- the wave button, its bar, and the strip ---------- */
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'vwave';
  btn.innerHTML = `<span class="vw-ring" aria-hidden="true"></span>
    <svg viewBox="0 2 112 56" aria-hidden="true"><defs><linearGradient id="vwg" gradientUnits="userSpaceOnUse" x1="12" y1="0" x2="100" y2="0"><stop offset="0" stop-color="#747FFF"/><stop offset=".5" stop-color="#F26FA3"/><stop offset="1" stop-color="#FF5A0A"/></linearGradient></defs>
    <path class="vw-path" d="${waveD(0.55, { n: 60 })}" fill="none" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const path = btn.querySelector('.vw-path');
  const bar = document.createElement('div');
  bar.className = 'vbar';
  const strip = document.createElement('div');
  strip.className = 'vstrip';
  strip.hidden = true;
  strip.setAttribute('aria-live', 'polite');
  strip.innerHTML = '<span class="vs-said"></span><span class="vs-heard"></span>';
  shell.screen.append(bar, strip);

  let on = false;
  let mode = 'off';
  let listener = null;
  let turnNo = 0; // every utterance and every prompt takes a new turn; older work sees the change
  let handling = 0;
  let inflight = null;
  let pending = null; // { actions, until } waiting for a spoken yes
  let selfLang = false; // the language is being switched by a spoken command
  let choosing = null; //{ type: 'pay'|'rate'|'call_tailor', stars?, names, until } waiting for a shop's name
  let expectStars = false;
  let lastKey = '';
  let greeted = false;
  let history = []; // the conversation so far: { who: 'user' | 'app', text }, oldest first
  let phoneBuf = '';
  let codeBuf = '';
  let bufKey = '';
  let misses = 0;
  let helped = false;
  let micNoted = false;
  let watch = 0;
  let anim = 0;
  const data = { orders: null, sizes: null, name: '', at: 0, loading: null };

  // The wave: still when off, a soft sway while listening, a big one while speaking.
  function animate() {
    cancelAnimationFrame(anim);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const amp = { off: 0.55, listening: 0.5, thinking: 0.22, speaking: 0.95 }[mode] ?? 0.55;
    if (reduce || mode === 'off' || mode === 'thinking') { path.setAttribute('d', waveD(amp, { n: 60 })); return; }
    const t0 = performance.now();
    const tick = (t) => {
      const k = (t - t0) / 1000;
      const a = mode === 'speaking' ? amp * (0.75 + 0.25 * Math.sin(k * 9)) : amp * (0.85 + 0.15 * Math.sin(k * 2.2));
      path.setAttribute('d', waveD(a, { n: 60, ph: k * (mode === 'speaking' ? 7 : 2.5) }));
      anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  }
  function setMode(m) {
    const changed = m !== mode;
    mode = m;
    btn.dataset.state = m;
    btn.setAttribute('aria-pressed', String(on));
    const w = W();
    btn.setAttribute('aria-label', !on ? w.btnOff : m === 'speaking' ? w.btnSpeaking : `${w.btnOn}. ${w[m] ?? ''}`);
    btn.title = !on ? w.btnOff : (w[m] ?? w.btnOn);
    if (changed) animate();
  }
  setMode('off');
  animate();

  function showStrip({ said, heard } = {}) {
    if (said !== undefined) strip.querySelector('.vs-said').textContent = said;
    if (heard !== undefined) strip.querySelector('.vs-heard').textContent = heard ? `“${heard}”` : '';
    strip.hidden = !on;
  }

  /** Puts the button in the middle of the tab bar when there is one, else in its own bar. */
  function place() {
    const nav = shell.nav;
    // Any sheet over the screen: the size sheet, the Orders filters, the Find a tailor area list.
    const tlSheet = shell.screen.querySelector('.tl-sheet.tl-on');
    const sheetOpen = Boolean(shell.screen.querySelector('.sz-layer.sz-open, .v-orders.open, .v-order.open') || tlSheet) || shell.screen.classList.contains('sheet-open');
    const navShown = Boolean(nav && !nav.hidden);
    const navOn = navShown && !sheetOpen;
    shell.screen.classList.toggle('vsheet', Boolean(sheetOpen && (navShown || tlSheet)));
    const main = !navOn && !sheetOpen ? dockTarget() : null;
    if (navOn) {
      let mid = nav.querySelector('.nmid');
      if (!mid) {
        mid = document.createElement('span');
        mid.className = 'nmid';
        nav.insertBefore(mid, nav.children[1] ?? null);
      }
      nav.classList.add('has-v');
      if (btn.parentNode !== mid) mid.append(btn);
    } else if (btn.parentNode !== bar) bar.append(btn);
    shell.screen.classList.toggle('has-vbar', !navOn && !main && !(navShown && sheetOpen));
    shell.screen.classList.toggle('voice-on', on);
    if (main) dockOn(main); else undock();
  }
  // Docked (approved A2a): where the screen's main action is one wide, solid button at the bottom, the
  // wave sits on that button's top edge instead of in its own bar, centred. A label whose letters would
  // run into it keeps the wave in its bar. The look is in customer.css (.vdock).
  // One geometry on every docked screen (both apps): a 72px wave, 16px of it sunk into the button,
  // the label centred as always, and the button's bottom FLOOR px above the screen's bottom (the
  // height the welcome screen's button has, with its link row under it). A screen whose button sits
  // lower gets that much more room under it, so the button and the wave never jump between screens.
  const DOCK = { d: 72, sink: 16, floor: 67 };
  let docked = null;
  let lifted = null; // the element given extra room under the button, and its own padding
  function dockTarget() {
    const host = $('.view.cur') || $('.v-order') || shell.screen;
    const limit = (host.closest('.vhost') || shell.screen).getBoundingClientRect().bottom - 200;
    const w = shell.screen.getBoundingClientRect().width;
    const wide = [...host.querySelectorAll('.btn')].filter((b) => {
      if (!b.getClientRects().length || b.matches('.ghost, .link') || b.closest('[role="dialog"], [hidden]')) return false;
      const r = b.getBoundingClientRect();
      return r.width >= w * 0.7 && r.height >= 48 && r.bottom > limit;
    });
    if (!wide.length) return null;
    const top = wide.reduce((m, b) => (b.getBoundingClientRect().top < m.getBoundingClientRect().top ? b : m));
    // A label whose letters would run into the wave: keep the wave in its own bar.
    return labelHit(top) ? null : top;
  }
  function labelHit(b) {
    let textTop = Infinity;
    const range = document.createRange();
    range.selectNodeContents(b);
    for (const rr of range.getClientRects()) if (rr.height) textTop = Math.min(textTop, rr.top);
    return Number.isFinite(textTop) && textTop < b.getBoundingClientRect().top + DOCK.sink - 3; // a line's box starts a few px above its letters
  }
  function lift(main) {
    const box = shell.screen.getBoundingClientRect();
    const host = main.parentElement;
    if (lifted && lifted.el !== host) unlift();
    if (!lifted) lifted = { el: host, pad: host.style.paddingBottom, base: parseFloat(getComputedStyle(host).paddingBottom) || 0, add: 0 };
    const gap = box.bottom - main.getBoundingClientRect().bottom - lifted.add;
    const add = Math.max(0, Math.round(DOCK.floor - gap));
    if (add !== lifted.add) { lifted.add = add; host.style.paddingBottom = add ? `${lifted.base + add}px` : lifted.pad; }
  }
  function unlift() {
    if (lifted) { lifted.el.style.paddingBottom = lifted.pad; lifted = null; }
  }
  function dockOn(main) {
    if (docked && docked !== main) undock();
    docked = main;
    main.classList.add('vdocked');
    shell.screen.classList.add('vdock');
    lift(main);
    const box = shell.screen.getBoundingClientRect();
    const r = main.getBoundingClientRect();
    const { d } = DOCK;
    const up = d - DOCK.sink;
    shell.screen.style.setProperty('--vd', `${d}px`);
    shell.screen.style.setProperty('--vd-up', `${up}px`);
    bar.style.left = `${r.left - box.left + r.width / 2 - d / 2}px`;
    bar.style.top = `${r.top - box.top - up}px`;
    strip.style.bottom = `${box.bottom - (r.top - up) + 10}px`;
  }
  function undock() {
    shell.screen.classList.remove('vdock');
    bar.style.left = ''; bar.style.top = ''; strip.style.bottom = '';
    unlift();
    if (docked) { docked.classList.remove('vdocked'); docked = null; }
  }
  addEventListener('resize', () => place());
  // The main button can arrive with an entrance animation: follow it once it has settled.
  for (const ev of ['animationend', 'transitionend']) shell.screen.addEventListener(ev, (e) => { if (docked || e.target.closest?.('.view, .v-order')) requestAnimationFrame(() => place()); });

  /* ---------- where we are ---------- */
  const view = () => $('.view.cur')?.dataset.view ?? '';
  const where = () => screenOf(location.pathname, view());
  const placeKey = () => `${location.pathname}#${view()}`;
  const orderIdHere = () => /^\/me\/order\/([0-9a-fA-F-]{36})/.exec(location.pathname)?.[1] ?? null;

  function waitFor(fn, ms = 3000) {
    return new Promise((resolve) => {
      const t0 = Date.now();
      const tick = () => {
        let v = null;
        try { v = fn(); } catch { v = null; }
        if (v) return resolve(v);
        if (Date.now() - t0 >= ms) return resolve(null);
        setTimeout(tick, 80);
      };
      tick();
    });
  }
  // Moves to a screen and waits until the new screen is mounted (not just the address changed).
  async function goTo(to) {
    if (location.pathname === to) return true;
    const old = shell.vhost.firstElementChild;
    shell.go(to);
    return waitFor(() => shell.vhost.firstElementChild !== old
      && (location.pathname.startsWith(to) || location.pathname.startsWith('/me/sign-in')), 3000);
  }

  /* ---------- loaded data ---------- */
  async function getJSON(url) {
    try {
      const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }
  function refresh(force = false) {
    if (!shell.signedIn) { data.orders = null; data.sizes = null; return Promise.resolve(); }
    if (!force && data.loading) return data.loading;
    if (!force && Date.now() - data.at < DATA_FRESH_MS) return Promise.resolve();
    data.loading = (async () => {
      const [o, s] = await Promise.all([getJSON('/api/me/orders'), getJSON('/api/me/sizes')]);
      if (o && Array.isArray(o.orders)) data.orders = o.orders;
      if (s && Array.isArray(s.garments)) data.sizes = { garments: s.garments };
      // The first name, for the greeting, from the newest order's page.
      if (!data.name && data.orders?.[0]?.id) {
        const d = await getJSON(`/api/me/orders/${encodeURIComponent(data.orders[0].id)}`);
        data.name = String(d?.customer?.firstName ?? '').trim();
      }
      data.at = Date.now();
      data.loading = null;
    })();
    return data.loading;
  }

  /* ---------- listening and speaking ---------- */
  function startListening() {
    if (listener) return;
    try {
      listener = createListener({
        onInterim: (text) => interim(text),
        onFinal: (text) => heard(text),
        onState: (s) => {
          if (['denied', 'nomic', 'unsupported', 'error'].includes(s) && on && !micNoted) {
            micNoted = true;
            noteMicOff();
          }
        },
      }, { stream: cfg.speech === 'elevenlabs' });
      listener.setLang(shell.lang === 'hi' ? 'hi-IN' : 'en-IN');
      if (listener.supported) listener.start();
      else { micNoted = true; noteMicOff(); }
    } catch {
      listener = null;
      noteMicOff();
    }
  }
  // "The microphone isn't available" goes on the strip, but not over a line still being said
  // (the welcome): then it waits until that line ends.
  let micOffWaiting = false;
  function noteMicOff() {
    if (speaking() || mode === 'thinking') { micOffWaiting = true; return; }
    showStrip({ said: W().micOff });
  }
  function stopListening() {
    try { listener?.stop(); } catch { /* already stopped */ }
    listener = null;
  }

  // No barge-in by voice: while the app speaks (and for its speaker tail) the mic is ignored,
  // and so is a final whose first words arrived while it spoke. Then, before any network call:
  // fillers and stray words (unless they answer a waiting yes/no or a number step), and words
  // that mostly repeat one of the app's last four lines (its own voice heard back).
  let recentSaid = [];
  let spokeOver = false; // a partial arrived while the app was speaking
  let askedAt = 0; // when the app last said a line that asks something (a yes may follow)
  const ASKS = /[?？]\s*$|\b(would you like|do you want|shall i)\b|चाहें तो|चाहेंगे|करूँ\b|हाँ या ना/i;
  let userSpoke = false; // the person has said something real since voice mode started
  function interim(text) {
    if (on && speaking() && String(text ?? '').trim()) spokeOver = true;
  }
  /** 'ok', 'junk', 'echo', 'over' or 'greeting'. */
  function classify(text) {
    const w = where();
    const expectDigits = w.key === 'phone' || w.key === 'code' || (w.key === 'welcome' && !shell.signedIn);
    // A yes/no is a real answer when a confirmation waits, or the app's last line asked something.
    const asked = Boolean(pending) || (Date.now() - askedAt < 30000);
    // A plain command ("हिंदी", "orders") is never noise, however short.
    if (navWord(text)) return 'ok';
    const kind = junkKind(text, { pending: asked, expectDigits, first: !userSpoke });
    if (kind) return kind;
    if (asked && yesNo(text)) return 'ok';
    if (expectDigits && readPhoneWords(text).digits.length) return 'ok';
    // A question with a question word the app did not say is the person asking ("कुर्ते की
    // लंबाई कितनी है?" after "ask me, like your kurta length"), not the app heard back.
    // Nor is a command ("call the first one" after "say call, and I'll ring the first one"), or a
    // shop's name said back to "which one?": the app's tail heard back is the end of its line,
    // not a command or an answer.
    if (echoOf(text, recentSaid)) {
      const n = norm(text.replace(/['’]/g, ' '));
      const said = norm(recentSaid.join(' ').replace(/['’]/g, ' '));
      if (QUESTION_WORDS.some((q) => has(n, q) && !has(said, q))) return 'ok';
      const ws = n.split(' ');
      if (COMMAND_FIRST.has(ws[0]) || COMMAND_LAST.has(ws[ws.length - 1])) return 'ok';
      if (asked && shopNamed(text, choosing?.names ?? knownShops())) return 'ok';
      return 'echo';
    }
    return 'ok';
  }
  function heard(text) {
    if (!on) return;
    const over = spokeOver;
    spokeOver = false;
    if (speaking() || over) return;
    const t = String(text ?? '').trim();
    if (!t) return;
    const kind = classify(t);
    if (kind === 'greeting') { greetBack(); return; }
    if (kind === 'ok') handle(t);
  }
  // A "hello" as the very first thing said is greeted back, once.
  function greetBack() {
    userSpoke = true;
    const l = rule.now();
    lastKey = where().key;
    speakOut(`${W(l).greetBack} ${ask(lastKey, l)}`, l);
  }

  // Shows "thinking" until the sound really starts, then "speaking".
  async function speakOut(text, lang) {
    if (!on || !text) return;
    remember('app', text);
    showStrip({ said: text });
    setMode('thinking');
    recentSaid = [...recentSaid, text].slice(-4);
    askedAt = ASKS.test(text) ? Date.now() : 0;
    await say(text, lang, { onStart: () => { if (on) setMode('speaking'); } });
    if (on && !handling) setMode('listening');
    if (on && micOffWaiting && !speaking()) { micOffWaiting = false; showStrip({ said: W().micOff }); }
  }

  // Speaks what the screen expects, once per screen (or step); the first time with a greeting.
  function promptText(l = rule.now(), key = where().key) {
    if (!greeted) return welcomeLine(l, key);
    return ask(key, l);
  }
  // The welcome, once per voice-mode start: by name when known, what the assistant can do, then
  // the question. A signed-out visitor is welcomed and asked for their number.
  function welcomeLine(l, key) {
    const w = W(l);
    const hour = new Date().getHours();
    if (shell.signedIn) return w.welcomeIn(data.name, hour);
    if (key === 'code') return `${w.welcomeOut(hour, false)} ${lineOf(w.next.code, 0)}`;
    if (key === 'tailors' || key === 'tailor') return `${w.welcomeOut(hour, false)} ${lineOf(w.next[key], 0)}`;
    return w.welcomeOut(hour, true);
  }
  function prompt() {
    const key = where().key;
    lastKey = key;
    const l = rule.now();
    const text = promptText(l, key);
    greeted = true;
    return speakOut(text, l);
  }
  // Before any tap: the opening line (greeting and question) and this screen's question, in the
  // language voice mode would speak now, so the first line after the tap plays from memory.
  function preloadOpening() {
    const l = rule.now();
    const key = where().key;
    const q = lineOf(W(l).next[key], counts.get(`${l}|next.${key}`) ?? 0);
    preload([{ text: greeted ? q : welcomeLine(l, key), lang: l }, { text: q, lang: l }]);
  }

  /* ---------- the server ---------- */
  const remember = (who, text) => {
    const t = String(text ?? '').trim();
    if (t) history = [...history, { who, text: t.slice(0, 300) }].slice(-HISTORY_MAX);
  };
  // What the screen shows now, in a few words, and the tailors listed on it.
  function onScreen() {
    const v = view();
    // The heading of the step on show (the sign-in screen keeps the Welcome heading, hidden).
    const h1 = ($('.view.cur h1') ?? $('h1'))?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const sheet = document.querySelector('.sz-layer.sz-open .sz-head h2')?.textContent?.trim();
    return [h1 && `title: ${h1}`, v && `step: ${v}`, sheet && `sheet open: ${sheet} sizes`].filter(Boolean).join('; ').slice(0, 300);
  }
  function tailorsShown() {
    return [...shell.vhost.querySelectorAll('.tl-card')].slice(0, 8).map((c) => ({
      name: c.querySelector('.tl-tn')?.textContent?.trim() ?? '',
      where: c.querySelector('.tl-gl')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      figures: c.querySelector('.tl-figs')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    }));
  }
  async function askAgent(text, myTurn) {
    if (!brain) return null;
    inflight?.abort();
    const ctl = new AbortController();
    inflight = ctl;
    const timer = setTimeout(() => ctl.abort(), AGENT_MS);
    const w = where();
    try {
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          app: 'customer', screen: w.screen, step: w.step, turn: myTurn,
          state: fullState({
            name: data.name, lang: rule.now(), signedIn: shell.signedIn, screen: location.pathname, asking: w.asking,
            onScreen: onScreen(), orders: data.orders, sizes: data.sizes, tailors: tailorsShown(), orderId: orderIdHere(),
          }),
          asking: w.asking,
          history: history.slice(-HISTORY_MAX),
          transcript: text, lang: rule.now(),
        }),
        signal: ctl.signal,
      });
      if (!res.ok) return null;
      const j = await res.json();
      if (!j || typeof j !== 'object') return null;
      if (j.turn !== undefined && j.turn !== myTurn) return { stale: true };
      if (j.ignore === true) return { ignore: true };
      return {
        say: typeof j.say === 'string' ? j.say.trim().slice(0, 200) : '',
        lang: j.lang === 'hi' || j.lang === 'en' ? j.lang : null,
        actions: cleanActions(j.actions),
        confirm: j.confirm === true,
        source: String(j.source ?? ''),
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      if (inflight === ctl) inflight = null;
    }
  }

  /* ---------- sign-in steps ---------- */
  async function toPhoneStep() {
    if (view() === 'phone') return true;
    if (!location.pathname.startsWith('/me/sign-in')) shell.go('/me/sign-in');
    return waitFor(() => view() === 'phone' && $('#cphone'), 3000);
  }
  async function fillPhone(d) {
    if (!(await toPhoneStep())) return '';
    const input = $('#cphone');
    input.value = d;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    if (d.length !== 10) return W().phoneShort(d.length);
    const cont = $('#cont');
    if (!cont || cont.disabled) return '';
    cont.click();
    await waitFor(() => view() === 'code' || $('#ph.bad'), 5000);
    if (view() === 'code') return W().codeSent;
    return $('#ph')?.textContent || pick('again');
  }
  async function fillCode(d) {
    const first = $('.otp input');
    if (!first || view() !== 'code') return '';
    first.value = d;
    first.dispatchEvent(new Event('input', { bubbles: true }));
    const done = await waitFor(() => !location.pathname.startsWith('/me/sign-in'), 3500);
    if (done) { await refresh(true); return pick('signedIn'); }
    return W().badCode;
  }
  async function submitStep() {
    if (view() === 'phone') {
      const b = $('#cont');
      if (!b || b.disabled) return '';
      b.click();
      await waitFor(() => view() === 'code', 4000);
      return view() === 'code' ? W().codeSent : '';
    }
    if (view() === 'code') {
      $('#ccheck')?.click();
      const ok = await waitFor(() => !location.pathname.startsWith('/me/sign-in'), 3500);
      return ok ? pick('signedIn') : W().badCode;
    }
    return '';
  }

  /* ---------- one action ---------- */
  function pickOrder(a) {
    const list = data.orders ?? [];
    if (a.garment) return list.find((o) => (o.garments ?? []).includes(a.garment)) ?? null;
    const i = Number.isInteger(a.index) ? a.index : 1; // 1-based, as the server sends it
    return list[Math.max(0, i - 1)] ?? null;
  }
  function orderHere() {
    const id = orderIdHere();
    return id ? (data.orders ?? []).find((o) => o.id === id) ?? null : null;
  }
  async function needData() {
    if (!shell.signedIn) { shell.go('/me/orders'); return false; }
    await refresh();
    return true;
  }
  function tailorNameHere() {
    if (location.pathname.startsWith('/me/tailor/')) return $('h1')?.textContent?.trim() || '';
    if (location.pathname.startsWith('/me/tailors')) return $('.tl-card .tl-tn')?.textContent?.trim() || '';
    return orderHere()?.shop?.name || (data.orders ?? [])[0]?.shop?.name || '';
  }
  // The shops the person knows: their orders' shops and the tailors on screen.
  function knownShops() {
    return [...new Set([...(data.orders ?? []).map((o) => o.shop?.name), ...tailorsShown().map((t) => t.name)].filter(Boolean))];
  }
  // The shop named in the action or the words said, as one of the known names (or as said).
  function namedShop(a, text) {
    const names = knownShops();
    return (a.shop && (shopNamed(a.shop, names) ?? a.shop)) || shopNamed(text ?? '', names) || null;
  }
  const choiceLine = (type, parts, lang) => (type === 'pay'
    ? W(lang).whichPay(parts.map((p) => W(lang).duePart(money(p.amount, lang), p.shop)))
    : type === 'rate' ? W(lang).whichRate(parts) : W(lang).whichCall(parts));
  function confirmQuestion(act, lang) {
    if (act.type === 'pay') {
      const o = (data.orders ?? []).find((x) => x.id === act.orderId);
      return o && o.balance > 0 ? W(lang).confirmPay(money(o.balance, lang), o.shop?.name ?? '') : null;
    }
    if (act.type === 'call_tailor') {
      const name = act.shop || tailorNameHere();
      return name ? W(lang).confirmCall(name) : null;
    }
    return W(lang).yesNo;
  }

  // A rating goes to the shop named (or the order on screen), never to another shop. On time
  // follows the dates (delivered by the promised day); with no dates, the stars.
  async function rate(stars, w, shop) {
    if (!(await needData())) return '';
    await refresh(true);
    const tgt = rateTarget(data.orders, { shop, hereId: orderIdHere() });
    if (tgt.ask) { choosing = { type: 'rate', stars, names: tgt.ask, until: Date.now() + 30000 }; return { ask: w.whichRate(tgt.ask) }; }
    if (tgt.none === 'noOrders') return shop ? w.noOrdersAt(tgt.shop) : w.noRate;
    if (tgt.none === 'notDelivered') return tgt.shop ? w.notDeliveredAt(tgt.shop) : w.noRate;
    if (tgt.none === 'allRated') return tgt.shop ? w.ratedAt(tgt.shop) : w.alreadyRated;
    const o = tgt.order;
    await goTo(`/me/order/${o.id}`);
    const found = await waitFor(() => $('[data-act=rate]') || $('.rated'), 3000);
    if (!found) return w.again;
    if (found.matches('.rated')) return w.ratedAt(o.shop?.name ?? '');
    found.click();
    if (!(await waitFor(() => $('[data-rk="fit"]'), 1500))) return w.again;
    $(`[data-rk="fit"][data-rv="${stars}"]`)?.click();
    $(`[data-rk="service"][data-rv="${stars}"]`)?.click();
    const onTime = onTimeOf(o) ?? stars >= 3;
    $(`[data-ot="${onTime ? 'yes' : 'no'}"]`)?.click();
    const send = $('#o-rate [data-act=send]');
    if (!send || send.disabled) return w.again;
    send.click();
    if (!(await waitFor(() => $('.rated'), 3500))) return w.again;
    o.rated = true;
    return w.rated(stars, o.shop?.name ?? '');
  }

  // The tailors list, in the area asked for ("in Koramangala") and, for "best rated", by rating.
  const BEST = /\b(best|top|highest|good|rated|rating|achha|accha|acha|achchha|badhiya|sabse)\b|अच्छ|बढ़िया|सबसे|बेस्ट/i;
  async function findTailors(a, lang, ctx) {
    const w = W(lang);
    const area = findArea(a.area ?? '') || (a.area || a.query ? findArea(ctx.text ?? '') : null);
    const best = BEST.test(`${a.query ?? ''} ${ctx.text ?? ''}`);
    let key = area?.key ?? null;
    if (area) {
      try { sessionStorage.setItem('tt-where', JSON.stringify({ area: area.key, pos: null, how: 'pick' })); } catch { /* private mode */ }
      if (location.pathname === '/me/tailors' && $('.tl-card')) {
        // Already on the list: pick the area the way a tap does.
        $('[data-act=areas]')?.click();
        const opt = await waitFor(() => document.querySelector(`.tl-opt[data-area="${area.key}"]`), 1500);
        opt?.click();
      }
    } else {
      try { key = JSON.parse(sessionStorage.getItem('tt-where') || 'null')?.area ?? null; } catch { key = null; }
    }
    await goTo('/me/tailors');
    await waitFor(() => $('.tl-card .tl-tn'), 5000);
    const shown = [...shell.vhost.querySelectorAll('.tl-card .tl-tn')].slice(0, 3).map((e) => e.textContent.trim()).filter(Boolean);
    if (!area && !best) return shown.length ? w.tailors(shown) : w.noTailors;
    const j = await getJSON(`/api/tailors?area=${encodeURIComponent(key || 'indiranagar')}`);
    const shops = Array.isArray(j?.shops) ? j.shops : [];
    const place = area ? areaName(area, lang) : '';
    const inArea = area ? shops.filter((s) => s.areaKey === area.key || s.sameArea) : shops;
    if (area && !inArea.length) return shops.length ? w.noneIn(place, shops.slice(0, 2).map((s) => s.name)) : w.noTailors;
    if (best) {
      const top = inArea.filter((s) => s.rating != null).sort((x, y) => y.rating - x.rating || y.ratings - x.ratings)[0];
      if (top) return w.bestIn(top.name, top.rating, place);
    }
    const names = inArea.slice(0, 3).map((s) => s.name);
    return names.length ? (place ? w.tailorsIn(place, names) : w.tailors(names)) : w.noTailors;
  }

  // Returns the line to say for one action ('' for none).
  async function apply(a, lang, ctx) {
    const w = W(lang);
    switch (a.type) {
      case 'navigate': await goTo(a.to); return '';
      case 'back': shell.back('/me'); await waitFor(() => false, 250); return '';
      case 'set_lang': {
        const l = a.lang === 'hi' || a.value === 'hi' ? 'hi' : 'en';
        // Switched by voice: the answer to this turn is the confirmation in the new language,
        // so langChanged must not cut this turn short (it does for a tap on the pill).
        if (l !== shell.lang) { selfLang = true; try { shell.setLang(l); } finally { selfLang = false; } }
        ctx.lang = l;
        return W(l).lang;
      }
      case 'ask': return '';
      case 'repeat': lastKey = where().key; return ask(where().key, lang);
      case 'read': {
        if (!(await needData())) return '';
        // A shop named in the question ("Meher Tailors par kitna baaki hai") scopes the answer to
        // that shop, even on another order's page; else the order on screen, else all.
        const shop = shopNamed(ctx.text ?? '', (data.orders ?? []).map((o) => o.shop?.name));
        if (shop) {
          const mine = (data.orders ?? []).filter((o) => o.shop?.name === shop);
          if (a.what === 'balance') return mine.some((o) => o.balance > 0) ? balanceSentence(mine, lang, null, turnOf('balance', lang)) : W(lang).noDueAt(shop);
          if (a.what !== 'sizes') return ordersSentence(mine, lang, null, turnOf('orders', lang));
        }
        if (a.what === 'balance') return balanceSentence(data.orders, lang, orderIdHere(), turnOf('balance', lang));
        if (a.what === 'sizes') {
          const gs = data.sizes?.garments ?? [];
          return gs.length ? gs.slice(0, 2).map((G) => garmentSizesSentence(data.sizes, G.garment, lang)).join(' ') : w.noSizes;
        }
        return ordersSentence(data.orders, lang, orderIdHere(), turnOf('orders', lang));
      }
      case 'set_field': {
        const d = String(a.value ?? '').replace(/\D/g, '');
        if (a.field === 'phone') { phoneBuf = ''; return d.length ? fillPhone(d.slice(-10)) : ''; }
        if (a.field === 'code') { codeBuf = ''; return d.length >= 6 ? fillCode(d.slice(0, 6)) : ''; }
        return '';
      }
      case 'submit_step': return submitStep();
      case 'open_order': {
        if (!(await needData())) return '';
        const o = pickOrder(a);
        if (!o) return w.noSuchOrder;
        await goTo(`/me/order/${o.id}`);
        return w.openOrder(garmentsText(o.garments, lang), o.shop?.name ?? '');
      }
      case 'show_garment': case 'read_size': {
        if (!(await needData())) return '';
        const g = a.garment && GARMENT_IDS.includes(a.garment) ? a.garment : null;
        const f = a.field && FIELDS[a.field] ? a.field : null;
        const target = g || (f ? sizeOf(data.sizes, null, f)?.garment : null);
        if (!location.pathname.startsWith('/me/sizes')) await goTo('/me/sizes');
        if (target) {
          const row = await waitFor(() => $(`.sz-card[data-g="${target}"] .sz-srow`), 2500);
          row?.click();
        }
        if (a.type === 'read_size' && f) return sizeSentence(data.sizes, f, g, lang, turnOf('size', lang));
        return target ? garmentSizesSentence(data.sizes, target, lang) : '';
      }
      case 'rate': {
        const stars = Math.round(Number(a.stars));
        if (!(stars >= 1 && stars <= 5)) { expectStars = true; return w.rateWhich; }
        return rate(stars, w, namedShop(a, ctx.text));
      }
      case 'find_tailor': return findTailors(a, lang, ctx);
      case 'pay': {
        if (!ctx.confirmed) return '';
        if (!(await needData())) return '';
        const o = (data.orders ?? []).find((x) => x.id === a.orderId);
        if (!o || !(o.balance > 0)) return w.noDue;
        await goTo(`/me/order/${o.id}`);
        const b = await waitFor(() => $('.bot [data-act=pay]'), 3000);
        if (!b) return w.noDue;
        b.click();
        const link = await waitFor(() => { const l = $('a[data-k=openUpi]'); return l && /^upi:/.test(l.getAttribute('href') || '') ? l : null; }, 1500);
        if (!link) return w.noUpi;
        link.click();
        return w.paying;
      }
      case 'call_tailor': {
        if (!ctx.confirmed) return '';
        let tel = null;
        if (a.shop) {
          // The shop named: its card on the tailors list, else one of the person's orders with it.
          const card = [...shell.vhost.querySelectorAll('.tl-card')].find((c) => c.querySelector('.tl-tn')?.textContent?.trim() === a.shop);
          const here = location.pathname.startsWith('/me/tailor/') ? $('h1')?.textContent?.trim() : orderHere()?.shop?.name;
          if (here === a.shop) tel = $('a[href^="tel:"]');
          else if (card) { card.click(); tel = await waitFor(() => $('a[href^="tel:"]'), 3000); }
          else {
            const o = (data.orders ?? []).find((x) => x.shop?.name === a.shop);
            if (o) { await goTo(`/me/order/${o.id}`); tel = await waitFor(() => $('a[href^="tel:"]'), 3000); }
          }
          if (!tel) return w.noPhone;
          tel.click();
          return w.calling;
        }
        tel = $('a[href^="tel:"]');
        if (!tel && location.pathname.startsWith('/me/tailors')) {
          $('.tl-card')?.click();
          tel = await waitFor(() => $('a[href^="tel:"]'), 3000);
        }
        if (!tel && shell.signedIn) {
          await refresh();
          const o = (data.orders ?? [])[0];
          if (o) { await goTo(`/me/order/${o.id}`); tel = await waitFor(() => $('a[href^="tel:"]'), 3000); }
        }
        if (!tel) return w.noPhone;
        tel.click();
        return w.calling;
      }
      default: return '';
    }
  }

  // Lines built here that replace the server's: what happened, and answers read from the data
  // (the server's line for a read is only a lead-in, "let me check").
  const OUTCOMES = new Set(['rate', 'pay', 'call_tailor', 'set_field', 'submit_step', 'find_tailor', 'repeat', 'read', 'read_size', 'show_garment', 'set_lang']);
  // Finished things: after them no screen prompt follows ("Calling them now." is the end).
  const DONE = new Set(['rate', 'pay', 'call_tailor']);
  // Paying and calling: fix which shop (and order) first, from the name said or the screen.
  // Returns the actions with the shop or order filled in, or { ask } / { say } when it cannot.
  function settleTargets(actions, lang, text) {
    const out = [];
    for (const a of actions) {
      if (a.type === 'pay' && !a.orderId) {
        const tgt = payTarget(data.orders, { shop: namedShop(a, text), hereId: orderIdHere() });
        if (tgt.ask) { choosing = { type: 'pay', names: tgt.ask.map((p) => p.shop), until: Date.now() + 30000 }; return { ask: choiceLine('pay', tgt.ask, lang) }; }
        if (tgt.none) return { say: tgt.shop ? W(lang).noDueAt(tgt.shop) : pick('noDue', lang) };
        out.push({ ...a, orderId: tgt.order.id });
      } else if (a.type === 'call_tailor' && !a.shop) {
        const shop = namedShop(a, text);
        out.push(shop ? { ...a, shop } : a);
      } else out.push(a);
    }
    return { actions: out };
  }
  // Runs actions in order. Paying and calling stop for a spoken yes first (unless already given).
  async function applyAll(actions, lang, serverSay, { confirmed = false, serverConfirm = false, serverLang = null, text = '' } = {}) {
    const ctx = { lang, confirmed, text };
    if (!confirmed && (serverConfirm || actions.some((a) => NEEDS_YES.has(a.type)))) {
      if (shell.signedIn) await refresh();
      const fixed = settleTargets(actions, lang, text);
      if (fixed.ask) return { say: fixed.ask, lang };
      if (fixed.say) return { say: fixed.say, lang, done: true };
      const first = fixed.actions.find((a) => NEEDS_YES.has(a.type)) ?? fixed.actions[0];
      const q = first ? confirmQuestion(first, lang) : null;
      if (first && !q) return { say: first.type === 'pay' ? pick('noDue', lang) : W(lang).noPhone, lang, done: true };
      pending = { actions: fixed.actions, until: Date.now() + 30000 };
      // The question names the exact shop and amount that will open: built here, never the
      // server's (which may say a total for two shops).
      if (NEEDS_YES.has(first?.type)) return { say: q, lang };
      if (serverSay) return { say: serverSay, lang: serverLang || lang };
      return { say: q || W(lang).yesNo, lang };
    }
    const lines = [];
    const outcomes = [];
    let done = false;
    for (const a of actions) {
      // eslint-disable-next-line no-await-in-loop
      const s = await apply(a, ctx.lang, ctx);
      if (s && typeof s === 'object' && s.ask) return { say: s.ask, lang: ctx.lang }; // which shop?
      if (s) (OUTCOMES.has(a.type) ? outcomes : lines).push(s);
      if (s && DONE.has(a.type)) done = true;
    }
    // What happened (sent, signed in, already rated, the tailors found) and answers read from
    // the data are only known here, so they are said as built here. Otherwise the server's line
    // is spoken as it is (it has the full data and the conversation); a line built here is the
    // fallback when the server sent none.
    if (outcomes.length) return { say: outcomes.join(' '), lang: ctx.lang, done };
    if (serverSay) return { say: serverSay, lang: serverLang || ctx.lang, done };
    return { say: lines.join(' '), lang: ctx.lang, done };
  }

  /* ---------- one utterance ---------- */
  async function decide(text, lang, myTurn, startedAt) {
    const n = norm(text);
    const w = where();
    if (bufKey !== w.key) { phoneBuf = ''; codeBuf = ''; bufKey = w.key; }

    // A yes or no for the question asked last.
    if (pending && Date.now() < pending.until) {
      const yn = yesNo(n);
      if (yn) {
        const p = pending;
        pending = null;
        if (yn === 'no') return { say: pick('cancelled', lang), lang, done: true };
        return applyAll(p.actions, lang, '', { confirmed: true, text });
      }
    }
    pending = null;
    if (expectStars) {
      expectStars = false;
      const s = starsOf(n);
      if (s) return applyAll([{ type: 'rate', stars: s }], lang, '', { text });
    }
    // The name of a shop, after "which one: Meher Tailors or Noor Stitch House?".
    if (choosing && Date.now() < choosing.until) {
      const c = choosing;
      choosing = null;
      const shop = shopNamed(text, c.names);
      if (shop) {
        const act = c.type === 'rate' ? { type: 'rate', stars: c.stars, shop } : { type: c.type, shop };
        return applyAll([act], lang, '', { text });
      }
    }
    choosing = null;

    // Digits on the sign-in steps, and on the Welcome screen when signed out: a number may come
    // in groups ("55500", then "12345"). Each group is kept, shown in the box, and acknowledged.
    if (w.key === 'phone' || (w.key === 'welcome' && !shell.signedIn)) {
      const alone = readPhoneWords(text).digits;
      if (alone.length && (w.key === 'phone' || alone.length >= 3)) {
        if (alone.length >= 10) { phoneBuf = ''; return { say: await fillPhone(alone.slice(-10)), lang }; }
        const before = readPhoneWords(phoneBuf).digits;
        const now = readPhoneWords(`${phoneBuf} ${text}`);
        if (now.digits.length > before.length) {
          phoneBuf = `${phoneBuf} ${text}`;
          bufKey = 'phone'; // the box is on the phone step now; keep the digits across the move
          if (now.digits.length >= 10) { phoneBuf = ''; return { say: await fillPhone(now.digits.slice(0, 10)), lang }; }
          await fillPhone(now.digits);
          lastKey = 'phone'; // the phone step's own question would repeat what was just asked
          return { say: W(lang).digitsSoFar(now.digits.length), lang, quiet: true };
        }
      }
    }
    if (w.key === 'code') {
      const alone = readPhoneWords(text).digits;
      if (alone.length) {
        const all = `${codeBuf}${alone}`;
        if (all.length >= 6) { codeBuf = ''; return { say: await fillCode(all.slice(0, 6)), lang }; }
        codeBuf = all;
        return { say: W(lang).digitsSoFar(all.length), lang, quiet: true };
      }
    }

    // Plain navigation words.
    const nav = navWord(text);
    if (nav) return applyAll([nav], nav.type === 'set_lang' ? nav.lang : lang, '', { text });

    // "Call Meher Tailors" / "Meher ko phone karo": a known shop and a call word is a call, from
    // any screen, with the same yes/no as everywhere.
    if (CALL_WORDS.test(n)) {
      const shop = shopNamed(text, knownShops());
      if (shop) return applyAll([{ type: 'call_tailor', shop }], lang, '', { text });
    }

    // Everything else: the server.
    if (shell.signedIn) await Promise.race([refresh(), new Promise((r) => setTimeout(r, 600))]);
    const res = await askAgent(text, myTurn);
    if (myTurn !== turnNo || placeKey() !== startedAt || res?.stale) return { dropped: true };
    // The server judged it was not meant for the app: nothing at all this turn.
    if (res?.ignore) return { ignored: true };
    if (!res) return { say: pick('again', lang), lang, [MISSED]: true, short: true };
    const l = lang; // every line follows the app's language
    // The server's line is said only in the app's language (or the new one a set_lang switches to).
    const sayLang = res.actions.find((a) => a.type === 'set_lang')?.lang ?? l;
    if (!fitsLang(res.say, sayLang)) res.say = '';
    // A size question names the garment and size; fill in what the server's action left out.
    for (const act of res.actions) {
      if ((act.type === 'read_size' || act.type === 'show_garment') && !act.garment) { const g = findGarment(text); if (g) act.garment = g; }
      if (act.type === 'read_size' && !act.field) { const f = findField(text); if (f) act.field = f; }
    }
    if (res.actions.length) return applyAll(res.actions, l, res.say, { serverConfirm: res.confirm, serverLang: sayLang, text });
    // No action: the server's line, and the step stays. A line the model wrote is a real reply
    // (an answer, a question back, or a kind "that's not something I can do"): it is spoken and
    // never counts as a miss. Only a fallback (timeout, bad reply) or no line at all is a miss.
    const missed = !res.say || res.source !== 'llm';
    return { say: res.say || pick('again', l), lang: l, ...(missed ? { [MISSED]: true } : {}) };
  }

  async function handle(text) {
    const myTurn = ++turnNo;
    handling += 1;
    stopSaying();
    remember('user', text);
    userSpoke = true;
    const lang = rule.now();
    const startedAt = placeKey();
    showStrip({ heard: text, said: '' });
    setMode('thinking');
    let out = null;
    try {
      out = await decide(text, lang, myTurn, startedAt);
    } catch (err) {
      console.error(err);
      out = { say: pick('again', lang), lang, [MISSED]: true };
    } finally {
      handling -= 1;
    }
    if (out?.ignored) {
      history = history.slice(0, -1); // not part of the conversation
      if (on && !handling && !speaking()) { showStrip({ said: '' }); setMode('listening'); }
      return { ignored: true };
    }
    if (!on || myTurn !== turnNo || out?.dropped) {
      if (on && !handling && !speaking()) setMode('listening');
      return { dropped: true };
    }
    let l = out.lang || lang;
    let speech = out.say || '';
    // Misses never make the app repeat itself: the first one gets its reply (or a short "Sorry?"),
    // the next ones are quiet, and the third gets the one help line.
    if (out[MISSED]) {
      misses += 1;
      if (misses >= MISSES_BEFORE_HELP && !helped) { l = lang; speech = W(l).help; helped = true; } else if (misses > 1) speech = '';
    } else if (!out.quiet) {
      misses = 0;
      helped = false;
    }
    // A new screen (or step) says what it expects, after the answer.
    const key = where().key;
    // Not after a finished call, payment or rating: that line is the end of the turn.
    if (out.done) lastKey = key;
    // (Not when the answer already asks the person something: one question per turn.)
    if (!out[MISSED] && key !== lastKey && !pending && !expectStars && /[?？]\s*$/.test(speech)) lastKey = key;
    if (!out[MISSED] && key !== lastKey && !pending && !expectStars) {
      // The question is asked in voice mode's language (the answer before it may be the server's).
      const q = ask(key, lang);
      speech = l === lang ? `${speech} ${q}`.trim() : speech;
      if (l !== lang) { await speakOut(speech, l); speech = q; l = lang; }
      lastKey = key;
    }
    if (speech) await speakOut(speech, l);
    else { showStrip({ said: '' }); if (on && !handling) setMode('listening'); }
    return { said: speech };
  }

  /* ---------- on and off ---------- */
  // Runs inside the tap: unlock() and the microphone start before anything waits.
  async function enable(fromTap) {
    if (on) return;
    if (fromTap) unlock();
    on = true;
    misses = 0;
    helped = false;
    greeted = false;
    history = [];
    recentSaid = [];
    userSpoke = false;
    spokeOver = false;
    place();
    setMode('thinking');
    showStrip({ said: '', heard: '' });
    startListening();
    preload(fixedLines(rule.now()));
    // The welcome uses the name; it is normally loaded already (at page load), else wait a moment.
    if (shell.signedIn && !data.name) await Promise.race([refresh(), new Promise((r) => setTimeout(r, 700))]);
    else refresh();
    if (!on) return;
    // After every screen or step change the app says what the new one expects.
    clearInterval(watch);
    watch = setInterval(() => {
      if (!on || handling || speaking()) return;
      if (where().key !== lastKey) { turnNo += 1; pending = null; prompt(); }
    }, 300);
    await prompt();
  }
  function disable() {
    on = false;
    turnNo += 1;
    history = [];
    pending = null;
    choosing = null;
    expectStars = false;
    clearInterval(watch);
    inflight?.abort();
    stopSaying();
    stopListening();
    setMode('off');
    place();
    strip.hidden = true;
  }
  btn.addEventListener('click', () => {
    misses = 0;
    helped = false;
    if (!on) enable(true);
    else if (speaking() || mode === 'speaking') { stopSaying(); setMode('listening'); }
    else disable();
  });

  /** Feeds a transcript without a microphone; resolves when its answer has been spoken. */
  globalThis.__voiceInject = async (text) => {
    if (!on) { await enable(false); }
    const t = String(text ?? '').trim();
    const kind = classify(t);
    if (kind === 'greeting') { greetBack(); return { greeted: true }; }
    if (kind !== 'ok') return { ignored: kind };
    return handle(t);
  };

  // A sheet over a screen with the tab bar (the size sheet, the filters) would hide the wave:
  // while one is open the wave moves to its own bar above the sheet.
  let placing = 0;
  new MutationObserver(() => {
    if (placing) return;
    placing = requestAnimationFrame(() => { placing = 0; place(); });
  }).observe(shell.screen, { subtree: true, attributes: true, attributeFilter: ['class'] });

  place();
  // Before any tap: the opening line in the current language, so it plays from memory.
  preloadOpening();
  if (shell.signedIn) refresh().then(preloadOpening);
  return {
    button: btn,
    get on() { return on; },
    get mode() { return mode; },
    /** After every screen change. */
    routed() {
      place();
      preloadOpening();
      if (on) refresh();
    },
    /**
     * After the language pill: voice mode switches at once. What is being said stops, and this
     * screen's question is asked again in the new language.
     */
    langChanged(l) {
      strip.querySelector('.vs-heard').textContent = ''; // what was heard before the switch is stale
      try { listener?.setLang(l === 'hi' ? 'hi-IN' : 'en-IN'); } catch { /* fine */ }
      setMode(mode);
      preloadOpening();
      if (!on) return;
      preload(fixedLines(rule.now()));
      if (selfLang) return; // a spoken "हिंदी": that turn says the confirmation itself
      stopSaying();
      turnNo += 1;
      pending = null;
      if (!handling) prompt();
    },
  };
}
