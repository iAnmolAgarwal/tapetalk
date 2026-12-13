// Voice mode: what a spoken line asks for, and the app function that does it.
//
// No DOM here, so it runs under node --test. The driver (voice/driver.js) hands in `api`, the
// same functions the buttons already call (public/app.js builds it).
//
// localIntent(text, screen)  -> a plain navigation or yes/no word caught with no network, or null
// digitsOf(text, read, n)    -> the digits of a spoken code, PIN or phone number ('' when not n long)
// fitsLang(text, lang)       -> false when a line to speak is in the other language
// isJunk(text, opts)         -> true for filler or a stray word that is not an answer to anything
// echoOf(text, lines)        -> true when the line is mostly the app's own recent words, heard back
// checkAction(a, ctx)        -> the action, cleaned, or null when it is not allowed here
// createActions(api)         -> { run(action), needsConfirm(action) }
// brainOf(search, stored)    -> 'model' | 'fast' | 'off': how lines are understood
// nextField(fields, sizes, skipped) -> the next size to ask in a garment's order, or null
// changedSizes(before, after) -> the size fields a turn filled or changed, in the garment's order
// guideWord(text)            -> 'skip' | 'repeat' | 'bill' | 'nextGarment' | 'readOn' | 'readOff' | null

export const CONFIRM = new Set(['send_receipt', 'sign_out', 'set_status', 'collect_balance']);

const TAB_OF = { home: 'home', orders: 'orders', customers: 'customers', shop: 'shop' };
const ANY = new Set(['navigate', 'start_measure', 'set_lang', 'repeat', 'ask']);
const BY_SCREEN = {
  w: ['set_field'],
  c: ['set_field', 'back'],
  s: ['set_field', 'submit_step'],
  p: ['set_field'],
  home: ['open_order'],
  who: ['set_field', 'pick_customer'],
  measure: ['set_garment', 'add_measurement', 'correct', 'remove', 'add_note', 'finish_garment', 'to_wrap'],
  wrap: ['set_price', 'set_advance', 'set_date', 'add_item', 'save', 'send_receipt'],
  orders: ['open_order', 'set_status', 'send_receipt', 'edit_card'],
  order: ['open_order', 'set_status', 'send_receipt', 'edit_card', 'collect_balance'],
  customers: ['open_order', 'set_status', 'send_receipt', 'edit_card'],
  customer: ['open_order', 'set_status', 'send_receipt', 'edit_card'],
  shop: ['set_field', 'read_back', 'sign_out'],
};
const FIELDS_BY_SCREEN = {
  c: new Set(['name', 'area', 'phone', 'code']), // never 'pin': a PIN is never taken from the server
  s: new Set(['phone', 'code']),
  p: new Set(),
  w: new Set(),
  who: new Set(['who', 'phone', 'name']),
  shop: new Set(['name', 'areaName', 'upiId']),
};
const STATUSES = new Set(['pending', 'ready', 'delivered']);

const clean = (s) => String(s ?? '').toLowerCase().replace(/[.,!?।"'’]+/g, ' ').replace(/\s+/g, ' ').trim();

// Plain words that need no server: tabs, back, yes and no.
const LOCAL = [
  { re: /^(yes|yeah|yep|haan|han|haa|ha|ji|haan ji|ji haan|ok|okay|theek hai|thik hai|sure|send it|bhejo|हाँ|हां|हा|जी|हाँ जी|हां जी|ठीक है|भेजो|भेज दो)$/, intent: { type: 'yes' } },
  { re: /^(no|nope|nahi|nahin|na|mat|mat bhejo|nahi bhejo|नहीं|नही|ना|मत|मत भेजो|नहीं भेजो)$/, intent: { type: 'no' } },
  { re: /^(go )?(back|peeche|piche|wapas)( jao| chalo)?$|^(पीछे|वापस)( जाओ| चलो)?$/, intent: { type: 'back' } },
  { re: /^(go )?(home|ghar)( jao| chalo| page)?$|^(होम|घर)( जाओ| चलो)?$/, intent: { type: 'navigate', to: 'home' } },
  { re: /^(show |open |go to )?(the |my )?orders?( dikhao| kholo| list)?$|^(ऑर्डर|आर्डर)( दिखाओ| खोलो)?$/, intent: { type: 'navigate', to: 'orders' } },
  { re: /^(show |open )?(the |my )?customers?( dikhao| kholo| list)?$|^(ग्राहक|कस्टमर)( दिखाओ| खोलो)?$/, intent: { type: 'navigate', to: 'customers' } },
  { re: /^(show |open )?(the |my )?(shop|dukaan|dukan)( settings| dikhao| kholo)?$/, intent: { type: 'navigate', to: 'shop' } },
  {
    re: /^(let'?s |lets |let s |i want to |want to )?(take|start|new)( a| the)? measurements?( now)?$|^measure( now)?$|^measurement$|\bnaap\b|\bnaap lena\b|^naap$|नाप/,
    intent: { type: 'start_measure' },
  },
];

/** A plain navigation or yes/no word, caught without the network; null when it is anything else. */
export function localIntent(text, screen = '') {
  const t = clean(text).replace(/\s+(please|now|ji|plz)$/, '');
  if (!t) return null;
  for (const { re, intent } of LOCAL) {
    if (!re.test(t)) continue;
    // On Measure a size line can hold "naap"; there the parser goes first and this is only a fallback.
    if (intent.type === 'start_measure' && screen === 'measure') return null;
    return { ...intent };
  }
  return null;
}

/** The digits of a spoken code or PIN (`n` long), or a phone number (n = 10). '' when not exactly n. */
export function digitsOf(text, read, n) {
  const raw = String(text ?? '');
  let d = '';
  if (n === 10) d = read(raw).digits;
  else {
    // Codes and PINs: every digit in order, words or figures ("one two 3 4", "एक दो तीन").
    d = read(raw.replace(/(\d)/g, ' $1 ')).digits;
    if (d.length < n) d = raw.replace(/\D/g, '');
  }
  return d.length === n ? d : '';
}

/**
 * Does a spoken line fit the app's language? English: no Devanagari. Hindi: some Devanagari
 * (names, numbers and words like WhatsApp stay in Latin letters). An empty line fits. The reply
 * language is always the app's; what was said never changes it.
 */
export function fitsLang(text, lang) {
  const s = String(text ?? '').trim();
  if (!s) return true;
  const deva = /[ऀ-ॿ]/.test(s);
  return lang === 'hi' ? deva : !deva;
}

// A garment id from an id or words ("trousers", "pant", "कुर्ता"): ctx.garmentIn (the app's own
// reader) first, then the ids and their English and Hindi labels.
function garmentOf(v, garments, garmentIn) {
  if (typeof v !== 'string' || !v.trim()) return null;
  if (garments[v]) return v;
  try { const g = garmentIn?.(v); if (g && garments[g]) return g; } catch { /* not a garment */ }
  const t = ` ${clean(v)} `;
  for (const [id, g] of Object.entries(garments)) {
    const names = [id, ...(g.synonyms || []), g.label?.en, g.label?.hi].filter(Boolean).map((w) => clean(w));
    if (names.some((w) => t.includes(` ${w} `))) return id;
  }
  return null;
}

const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const str = (v, max = 100) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/**
 * The action again, checked on this side: allowed on this screen, fields and numbers in range.
 * ctx: { screen, garments: { id: { fields: [] } } }. Returns a cleaned copy or null.
 */
export function checkAction(a, ctx = {}) {
  if (!a || typeof a !== 'object' || typeof a.type !== 'string') return null;
  const screen = ctx.screen || '';
  const allowed = ANY.has(a.type) || (BY_SCREEN[screen] || []).includes(a.type);
  if (!allowed) return null;
  const garments = ctx.garments || {};
  const fieldOk = (f) => typeof f === 'string' && Object.values(garments).some((g) => (g.fields || []).includes(f));
  switch (a.type) {
    case 'navigate': return TAB_OF[a.to] || a.to === 'measure' ? { type: 'navigate', to: a.to } : null;
    case 'start_measure': {
      const out = { type: 'start_measure' };
      if (str(a.name)) out.name = str(a.name);
      if (typeof a.phone === 'string' && /^\d{10}$/.test(a.phone.replace(/\D/g, ''))) out.phone = a.phone.replace(/\D/g, '');
      if (typeof a.garment === 'string' && garments[a.garment]) out.garment = a.garment;
      return out;
    }
    case 'set_lang': return a.lang === 'hi' || a.lang === 'en' ? { type: 'set_lang', lang: a.lang } : null;
    case 'repeat': case 'ask': case 'back': case 'submit_step': case 'finish_garment': case 'to_wrap':
    case 'save': case 'send_receipt': case 'sign_out': case 'edit_card': case 'collect_balance':
      return { type: a.type };
    case 'set_field': {
      const fields = FIELDS_BY_SCREEN[screen];
      if (!fields?.has(a.field)) return null;
      let value = str(String(a.value ?? ''), 100);
      if (!value) return null;
      if (a.field === 'phone') { value = value.replace(/\D/g, '').slice(-10); if (value.length !== 10) return null; }
      if (a.field === 'code') { value = value.replace(/\D/g, ''); if (value.length !== 6) return null; }
      return { type: 'set_field', field: a.field, value };
    }
    case 'pick_customer': return Number.isInteger(a.index) && a.index >= 0 && a.index < 10 ? { type: 'pick_customer', index: a.index } : null;
    case 'open_order': {
      const q = str(a.name) || (typeof a.phone === 'string' ? a.phone.replace(/\D/g, '') : '');
      return q ? { type: 'open_order', query: q } : null;
    }
    case 'set_garment': return typeof a.garment === 'string' && garments[a.garment] ? { type: 'set_garment', garment: a.garment } : null;
    case 'add_measurement': case 'correct':
      return fieldOk(a.field) && finite(a.value, 0.25, a.unit === 'cm' ? 400 : 160) ? { type: a.type, field: a.field, value: a.value } : null;
    case 'remove': return fieldOk(a.field) ? { type: 'remove', field: a.field } : null;
    case 'add_note': return str(a.text, 200) ? { type: 'add_note', text: str(a.text, 200) } : null;
    case 'set_price': case 'set_advance': {
      const v = a.value ?? a.amount;
      return finite(v, 0, 1_000_000) ? { type: a.type, value: Math.round(v) } : null;
    }
    case 'set_date':
      if (typeof a.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.date)) return { type: 'set_date', date: a.date };
      return str(a.text, 60) ? { type: 'set_date', text: str(a.text, 60) } : null; // words the page's own date reader takes
    case 'add_item': {
      // The server sends the garment as words (add_item{text}); an id is taken too.
      const g = garmentOf(a.garment, garments, ctx.garmentIn) || garmentOf(a.text, garments, ctx.garmentIn);
      return g ? { type: 'add_item', garment: g } : null;
    }
    case 'set_status': return STATUSES.has(a.status) ? { type: 'set_status', status: a.status } : null;
    case 'read_back': return typeof a.on === 'boolean' ? { type: 'read_back', on: a.on } : null;
    default: return null;
  }
}

/**
 * One map from action type to the function the matching button already calls.
 * api: see public/app.js voiceApi. run() resolves { ok, kind } where kind says what changed
 * ('size' when Measure's own read-back will speak it).
 */
export function createActions(api) {
  const map = {
    navigate: (a) => (a.to === 'measure' ? api.startMeasure({}) : api.goTab(a.to)),
    start_measure: (a) => api.startMeasure(a),
    set_lang: (a) => api.setLang(a.lang),
    repeat: () => api.readBack(),
    ask: () => {},
    back: () => api.back(),
    set_field: (a) => api.fill(a.field, a.value),
    submit_step: () => api.fill('next', ''),
    pick_customer: (a) => api.pickCustomer(a.index),
    open_order: (a) => api.openOrderFor(a.query),
    set_garment: (a) => api.apply([{ type: 'garment', garment: a.garment, add: true }]),
    add_measurement: (a) => api.apply([{ type: 'set', field: a.field, value: a.value }]),
    correct: (a) => api.apply([{ type: 'set', field: a.field, value: a.value }]),
    remove: (a) => api.apply([{ type: 'set', field: a.field, value: null }]),
    add_note: (a) => api.apply([{ type: 'note', text: a.text }]),
    finish_garment: () => api.finishGarment(),
    to_wrap: () => api.openWrap(),
    set_price: (a) => api.apply([{ type: 'price', index: (api.unpricedIndex ?? api.activeIndex)(), amount: a.value || null }]),
    set_advance: (a) => api.apply([{ type: 'advance', amount: a.value }]),
    set_date: (a) => (a.date ? api.apply([{ type: 'delivery', date: a.date }]) : api.wrapHear?.(a.text)),
    // Another garment on the same order: added, then measured (api.addItem goes back to Measure).
    add_item: (a) => (api.addItem ? api.addItem(a.garment) : api.apply([{ type: 'garment', garment: a.garment, add: true }])),
    save: () => api.wrapSave(),
    send_receipt: () => api.sendReceipt(),
    set_status: (a) => api.setStatus(a.status),
    edit_card: () => api.editCard(),
    collect_balance: () => api.collectBalance(),
    read_back: (a) => api.setReadBack(a.on),
    sign_out: () => api.signOut(),
  };
  const SIZE = new Set(['add_measurement', 'correct']);
  return {
    needsConfirm: (a) => CONFIRM.has(a?.type),
    has: (type) => Boolean(map[type]),
    async run(a) {
      const fn = map[a?.type];
      if (!fn) return { ok: false };
      const result = await fn(a);
      const out = { ok: result !== 'no-phone' && result !== 'nothing', kind: SIZE.has(a.type) ? 'size' : a.type };
      if (typeof result === 'string') out.result = result; // 'no-phone' | 'nothing' | 'ok'
      return out;
    },
  };
}

export const BRAINS = ['model', 'fast', 'off'];
/** The brain mode: ?brain= wins, then the stored choice, then 'model'. */
export function brainOf(search = '', stored = '') {
  const q = new URLSearchParams(search).get('brain');
  if (BRAINS.includes(q)) return q;
  return BRAINS.includes(stored) ? stored : 'model';
}

/** The next size to ask, in the garment's own order: not filled and not skipped. */
export function nextField(fields = [], sizes = {}, skipped = new Set()) {
  return fields.find((f) => typeof sizes?.[f] !== 'number' && !skipped.has(f)) ?? null;
}

/** Size fields filled or changed by a turn, in the order given. */
export function changedSizes(before = {}, after = {}, order = []) {
  const keys = [...new Set([...order, ...Object.keys(after || {})])];
  return keys.filter((k) => typeof after?.[k] === 'number' && after[k] !== before?.[k]);
}

// Words that steer guided measuring; caught on the phone in every mode.
const GUIDE = [
  ['skip', /^(skip( it| this| this one)?|next one|leave it|chhodo|chodo|chhod do|aage badho|छोड़ो|छोड़ दो|छोडो|आगे बढ़ो)$/],
  ['repeat', /^(repeat|say (it |that )?again|again|phir se( bolo| boliye)?|fir se( bolo| boliye)?|dobara( bolo)?|फिर से( बोलो| बोलिए)?|दोबारा( बोलो| बोलिए)?)$/],
  ['bill', /^(make the bill|make a bill|make bill|bill|bill banao|bill bana do|bill banaiye|बिल|बिल बनाओ|बिल बना दो|बिल बनाइए)$/],
  ['nextGarment', /^(next garment|another garment|agla kapda|agla kapada|dusra kapda|अगला कपड़ा|दूसरा कपड़ा)$/],
  ['readOff', /^(read ?back off|turn off read ?back|stop reading back|naap dohrana band( karo)?|नाप दोहराना बंद( करो)?)$/],
  ['readOn', /^(read ?back on|turn on read ?back|naap dohrana chalu( karo)?|नाप दोहराना चालू( करो)?)$/],
];
export function guideWord(text) {
  const t = clean(text).replace(/\s+(please|ji|karo)$/, '');
  for (const [name, re] of GUIDE) if (re.test(t)) return name;
  return null;
}

// Filler and the words a speech service invents from near-silence.
const FILLER = new Set(['hello', 'hi', 'hey', 'hmm', 'hm', 'hmmm', 'uh', 'um', 'umm', 'ah', 'oh', 'ok', 'okay', 'thank', 'you', 'thanks',
  'bye', 'so', 'yeah', 'huh', 'mm', 'the', 'a', 'and', 'हम्म', 'हम', 'हूँ', 'हाँ', 'अच्छा', 'ओके', 'हेलो', 'हैलो', 'उम्म', 'आह', 'ओह', 'thik', 'accha', 'acha', 'achha']);
const YESNO = /^(yes|yeah|yep|haan|han|ha|ji|haan ji|ok|okay|sure|no|nope|nahi|nahin|na|cancel|हाँ|हां|जी|हाँ जी|ठीक है|नहीं|नही|ना)$/;
// A plain yes or no after a question the app asked (not "okay"/"hmm": those stay filler on an idle page).
const ANSWER = /^(yes|yeah|yep|haan|han|haa|ha|ji|haan ji|ji haan|no|nope|nahi|nahin|na|हाँ|हां|हा|जी|हाँ जी|हां जी|जी हाँ|जी हां|नहीं|नही|ना|जी नहीं)$/;
// Number words the number reader does not take alone ("सौ" = a hundred).
const LONE_NUMBER = /^(सौ|सो|sau|so|हज़ार|हजार|hazaar|hazar)$/;
/**
 * A line to drop without answering: only filler or a stray word or two ("Hello.", "हम्म", "okay",
 * "thank you", one or two letters). Not junk when it answers what is open now:
 * opts.pending (a yes/no is awaited: yes/no words count), opts.asked (the app's last line was a
 * question: a plain yes or no counts), opts.expects 'number' (a size, price, phone or code: any
 * number counts, digits or words, read by opts.number, the app's own number reader) or 'name'
 * (one or two words count as a name).
 */
export function isJunk(text, { pending = false, asked = false, expects = null, number = null } = {}) {
  const t = clean(text);
  if (!t) return true;
  if (pending && YESNO.test(t)) return false;
  if ((pending || asked) && ANSWER.test(t)) return false;
  if (expects === 'number' && (/\d/.test(t) || LONE_NUMBER.test(t))) return false;
  if (expects === 'number' && typeof number === 'function') {
    try { if (number(t)) return false; } catch { /* not a number */ }
  }
  const words = t.split(' ');
  if (words.every((w) => FILLER.has(w))) {
    if (expects === 'name' && !words.every((w) => FILLER.has(w) && w.length <= 5)) return false;
    return true;
  }
  if (t.replace(/\s/g, '').length <= 2 && !/\d/.test(t)) return true;
  return false;
}

const wordsOf = (s) => clean(s).replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
/**
 * The app's own voice heard back: most of the words (60% or more) come from one recent line, or
 * the words are a run inside one, and they are a good share of that line (half of it, or six
 * words or more), so an answer that repeats one option of a question ("new shop") is kept.
 * lines: the last few lines the app said.
 */
export function echoOf(text, lines = []) {
  const w = wordsOf(text);
  if (!w.length) return false;
  for (const line of lines) {
    const l = wordsOf(line);
    if (!l.length) continue;
    const big = w.length >= 6 || w.length / l.length >= 0.5;
    if (!big) continue;
    const joined = ` ${l.join(' ')} `;
    if (w.length >= 2 && joined.includes(` ${w.join(' ')} `)) return true;
    const set = new Set(l);
    const inLine = w.filter((x) => set.has(x)).length;
    if (w.length >= 2 && inLine / w.length >= 0.6) return true;
    if (w.length === 1 && l.length === 1 && w[0] === l[0]) return true;
  }
  return false;
}
