// The voice agent: POST /api/agent. One spoken line plus the screen it was said on comes in;
// a short reply to speak and a checked list of app actions go out. The client applies the
// actions only through the app's own functions, and checks them again.
//
// Request: { app, screen, step, state, transcript, lang, parser, history?, turn? }
// Answer (always HTTP 200): { say, lang, actions, confirm, source, provider?, ms, turn?, ignore? }
//   ignore: true when the model judged the line was not meant for the app (say empty, no actions).
//   source: "llm" (provider says which model answered), "fallback" (timeout, bad reply or
//   provider error), "local" (a PIN step: never sent to a model), "off" (agent switched off
//   or no key), "limited" (too many calls from this network), "denied" (sign in first).
import { FIELDS, GARMENTS, fieldRange, resolveField } from '../core/garments.js';
import { normalizePhone, isCalendarDate } from './validate.js';
import { clientAddress } from './auth.js';
import { complete, DEFAULT_MODELS } from './llm.js';

const isOff = (v) => ['0', 'off', 'false', 'no'].includes(String(v ?? '').trim().toLowerCase());
const PROVIDERS = ['anthropic', 'openai', 'gemini'];
const KEY_NAMES = { anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY' };

export const MAX_ACTIONS = 6;
export const MAX_SAY = 190;
export const MODEL_TIMEOUT_MS = 2800;
export const FAILOVER_TIMEOUT_MS = 1500;
// A reply in the wrong language is asked for once more only while the whole turn stays inside this.
const LANG_RETRY_BUDGET_MS = 3400;
const LANG_RETRY_MIN_MS = 900;
const MAX_TRANSCRIPT = 300;
const MAX_STATE = 6000;

// What each step of the entry screens asks for, so the model can tell a fitting answer from a wrong one.
const ASKING = {
  c: { 1: 'shop name', 2: 'shop area or locality (an address, road or landmark)', 3: 'phone number, 10 digits', 4: 'the code from the SMS, digits', 6: 'nothing: shop is ready, say next' },
  s: { 1: 'phone number, 10 digits', 2: 'the code from the SMS, digits' },
  who: { 1: 'customer name or phone number', 2: 'customer name', 3: 'customer phone number' },
  wrap: { price: 'price in rupees', advance: 'advance paid in rupees', date: 'delivery date' },
};
const SCREEN_ASKING = {
  home: 'what to do: measure, orders, customers or shop settings',
  measure: 'measurements for the garment (field and number), a garment, or done',
  wrap: 'price, advance and delivery date, then save or send the receipt',
  '/me/sign-in': 'phone number, then the code from the SMS',
  '/me': 'questions about my orders, sizes or payment; or, if state.signedIn is false, a phone number to sign in',
  '/me/sizes': 'which garment or size to show',
  '/me/orders': 'which order, pay, or a rating',
};

export function askingFor(screen, step, state) {
  if (screen === 'measure' && FIELDS[state?.asking]) return `the ${state.asking} measurement (a bare number is this field)`;
  if (state && typeof state.asking === 'string' && state.asking.length <= 80) return state.asking;
  return ASKING[screen]?.[step] ?? SCREEN_ASKING[screen] ?? null;
}

// Per-network limits, in a limiter of their own: [calls, window ms].
// agentOpen: calls from the screens before sign-in (create shop, sign in, PIN, customer welcome).
export const VOICE_LIMITS = {
  agentOpen: [40, 10 * 60 * 1000],
  agent: [300, 10 * 60 * 1000],
  tts: [300, 10 * 60 * 1000],
};

/**
 * Which model to use, from the environment. Default order: Anthropic, OpenAI, Gemini, by
 * which key is set. AGENT_PROVIDER and AGENT_MODEL override; VOICE_AGENT=off or no key turns
 * the agent off. The second provider with a key (OpenAI first) is tried once on failure.
 */
export function agentSettings(env = process.env) {
  const keys = {};
  for (const p of PROVIDERS) if (env[KEY_NAMES[p]]) keys[p] = env[KEY_NAMES[p]];
  const off = { provider: null, model: '', keys: {}, fallback: null };
  if (isOff(env.VOICE_AGENT)) return off;
  const asked = String(env.AGENT_PROVIDER ?? '').trim().toLowerCase();
  const provider = PROVIDERS.includes(asked) ? (keys[asked] ? asked : null) : PROVIDERS.find((p) => keys[p]) ?? null;
  if (!provider) return off;
  const fallback = ['openai', 'anthropic', 'gemini'].find((p) => p !== provider && keys[p]) ?? null;
  return { provider, model: env.AGENT_MODEL || DEFAULT_MODELS[provider], keys, fallback };
}

// ---- The whitelist: which actions each app and screen may get ----

const TAILOR_TO = ['home', 'measure', 'wrap', 'orders', 'customers', 'shop'];
const CUSTOMER_TO = ['/me', '/me/orders', '/me/sizes', 'tailors'];

/** Action types per app and screen; "any" is added to every screen that is not an entry screen. */
export const WHITELIST = {
  tailor: {
    any: ['navigate', 'start_measure', 'set_lang', 'repeat', 'ask', 'read_back'],
    c: ['set_field', 'back', 'submit_step', 'set_lang', 'ask', 'read_back'],
    s: ['set_field', 'back', 'submit_step', 'set_lang', 'ask', 'read_back'],
    p: ['set_lang', 'ask'],
    home: ['open_order'],
    who: ['set_field', 'pick_customer'],
    measure: ['set_garment', 'add_measurement', 'correct', 'remove', 'add_note', 'finish_garment', 'to_wrap', 'skip_field', 'repeat_question'],
    wrap: ['set_price', 'set_advance', 'set_date', 'add_item', 'save', 'send_receipt'],
    orders: ['open_order', 'set_status', 'send_receipt', 'edit_card'],
    order: ['open_order', 'set_status', 'send_receipt', 'edit_card', 'collect_balance'],
    customers: ['open_order', 'set_status', 'send_receipt', 'edit_card'],
    customer: ['open_order', 'set_status', 'send_receipt', 'edit_card'],
    shop: ['set_field', 'read_back', 'sign_out'],
  },
  customer: {
    any: ['navigate', 'set_lang', 'ask', 'read', 'pay', 'rate', 'find_tailor'],
    '/me/sign-in': ['set_field', 'submit_step', 'set_lang', 'ask'],
    '/me': ['set_field', 'submit_step'],
    '/me/orders': ['open_order', 'pay', 'rate', 'call_tailor'],
    '/me/sizes': ['show_garment', 'read_size'],
    tailors: ['find_tailor', 'call_tailor'],
  },
};

/** Screens that answer without a session (they come before sign-in). They get no "any" actions. */
export const ENTRY_SCREENS = { tailor: ['c', 's', 'p'], customer: ['/me/sign-in'] };
// The customer welcome (/me) is open too, but a signed-in customer also lands there, so it keeps "any".
const OPEN_SCREENS = { tailor: ['c', 's', 'p'], customer: ['/me/sign-in', '/me'] };

/** Form fields set_field may fill on each screen. A PIN is never one of them. */
const SET_FIELDS = {
  c: ['name', 'area', 'phone', 'code'],
  s: ['phone', 'code'],
  who: ['who', 'phone', 'name'],
  shop: ['name', 'areaName', 'upiId'],
  '/me/sign-in': ['phone', 'code'],
  '/me': ['phone', 'code'],
};

// Measure-screen actions whose spoken line the app makes itself.
const QUIET_TYPES = ['add_measurement', 'correct', 'skip_field'];

/** Actions that reach outside the phone: the client asks yes/no first. */
export const CONFIRM_TYPES = ['send_receipt', 'pay', 'sign_out', 'call_tailor', 'delete', 'collect_balance'];
// Status changes that send the customer a WhatsApp message (messages.js KINDS).
const MESSAGE_STATUSES = ['ready', 'delivered'];

export function screenOf(app, screen) {
  const s = String(screen ?? '').trim();
  if (app === 'customer') {
    if (s === 'welcome') return '/me';
    if (s === 'signin') return '/me/sign-in';
    if (s.startsWith('/me/orders') || s === 'orders' || s === 'order') return '/me/orders';
    if (s.startsWith('/me/sizes') || s === 'sizes') return '/me/sizes';
    if (s.startsWith('/me/sign-in')) return '/me/sign-in';
    if (s === 'tailors' || s.startsWith('/me/tailors') || s.startsWith('/tailors')) return 'tailors';
    if (s === '/me' || s === '/me/' || s === '/' || s === '') return '/me';
    return s;
  }
  return s;
}

/** The action types allowed for one app and screen, or [] for an unknown pair. */
export function allowedFor(app, screen) {
  const table = WHITELIST[app];
  if (!table) return [];
  const own = table[screen];
  if (!own) return [];
  if (ENTRY_SCREENS[app].includes(screen)) return [...own];
  return [...new Set([...table.any, ...own])];
}

/** A PIN step: the transcript never goes to a model. */
export function isPinStep(app, screen, step, state) {
  if (app !== 'tailor' && app !== 'customer') return false;
  if (app === 'tailor' && screen === 'p') return true;
  if (/pin/i.test(String(step ?? ''))) return true;
  if (state && typeof state === 'object' && [state.field, state.input, state.step].some((v) => /pin/i.test(String(v ?? '')))) return true;
  if (app === 'tailor' && screen === 'c' && Number(step) === 5) return true;
  if (app === 'tailor' && screen === 's' && Number(step) === 3) return true;
  return false;
}

/**
 * The language of the reply: always the app's language, sent by the client. What was said
 * (Hindi words, Devanagari from the recogniser, Hinglish) never changes it; only a set_lang
 * action does, and the client then switches the whole app.
 */
export function replyLang(_transcript, lang) {
  return lang === 'hi' ? 'hi' : 'en';
}

/**
 * Does a spoken line fit the language? English: no Devanagari at all. Hindi: some Devanagari
 * (names, numbers and words like WhatsApp or UPI may stay in Latin letters). An empty line fits.
 */
export function fitsLang(say, lang) {
  const s = String(say ?? '').trim();
  if (!s) return true;
  const deva = /[ऀ-ॿ]/.test(s);
  return lang === 'hi' ? deva : !deva;
}

const SAY_AGAIN = { hi: 'माफ़ कीजिए, फिर से बोलिए।', en: 'Sorry, please say that again.' };

// ---- Checking the model's actions ----

// Every spoken word for a field, so "sleeves" or "lambai" still finds its field id.
const FIELD_WORDS = new Map();
for (const f of Object.values(FIELDS)) {
  FIELD_WORDS.set(f.id.toLowerCase(), f.id);
  for (const w of f.synonyms) FIELD_WORDS.set(w.toLowerCase(), f.id);
  FIELD_WORDS.set(f.label.en.toLowerCase(), f.id);
}
const GARMENT_WORDS = new Map();
for (const g of Object.values(GARMENTS)) {
  GARMENT_WORDS.set(g.id, g.id);
  for (const w of g.synonyms ?? []) GARMENT_WORDS.set(String(w).toLowerCase(), g.id);
}

const text = (v, max) => {
  if (typeof v !== 'string' && typeof v !== 'number') return undefined;
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s && s.length <= max ? s : undefined;
};
const num = (v) => (typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : NaN);
const inRange = (v, lo, hi) => {
  const n = num(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined;
};
const intIn = (v, lo, hi) => {
  const n = inRange(v, lo, hi);
  return n !== undefined && Number.isInteger(n) ? n : undefined;
};
export const fieldId = (v) => (typeof v === 'string' ? FIELD_WORDS.get(v.trim().toLowerCase()) : undefined);
export const garmentId = (v) => (typeof v === 'string' ? GARMENT_WORDS.get(v.trim().toLowerCase()) : undefined);

// A measurement value must sit near the field's sane range (half the low end to 1.5 times the top).
function measure(a, ctx) {
  // A bare number on a guided Measure step belongs to the field being asked.
  let field = a.field === undefined || a.field === null || a.field === '' ? ctx.askingField : fieldId(a.field);
  if (!field) return null;
  field = resolveField(field, ctx.garment);
  const unit = a.unit === 'cm' || (a.unit === undefined && ctx.unit === 'cm') ? 'cm' : 'in';
  const [lo, hi] = fieldRange(field, unit);
  const value = inRange(a.value, lo * 0.5, hi * 1.5);
  if (value === undefined) return null;
  return { type: a.type, field, value, unit };
}

function setField(a, ctx) {
  const fields = SET_FIELDS[ctx.screen] ?? [];
  if (!fields.includes(a.field)) return null;
  let value;
  if (a.field === 'phone') value = normalizePhone(a.value) ?? undefined;
  else if (a.field === 'code') value = /^\d{4,8}$/.test(String(a.value ?? '').replace(/\s/g, '')) ? String(a.value).replace(/\s/g, '') : undefined;
  else if (a.field === 'upiId') value = /^[\w.-]{2,64}@[\w.-]{2,32}$/.test(String(a.value ?? '').trim()) ? String(a.value).trim() : undefined;
  else if (a.field === 'who') value = text(a.value, 60);
  else value = text(a.value, 60);
  return value === undefined ? null : { type: 'set_field', field: a.field, value };
}

const bare = (a) => ({ type: a.type });
const optional = (out, key, value) => {
  if (value !== undefined) out[key] = value;
  return out;
};

/** One checker per action type: the cleaned action, or null to drop it. */
const CHECK = {
  navigate: (a, ctx) => ((ctx.app === 'customer' ? CUSTOMER_TO : TAILOR_TO).includes(a.to) ? { type: 'navigate', to: a.to } : null),
  start_measure: (a) => {
    const out = { type: 'start_measure' };
    optional(out, 'name', text(a.name, 60));
    optional(out, 'phone', normalizePhone(a.phone) ?? undefined);
    return optional(out, 'garment', garmentId(a.garment));
  },
  set_lang: (a) => (a.lang === 'hi' || a.lang === 'en' ? { type: 'set_lang', lang: a.lang } : null),
  repeat: bare,
  ask: bare,
  back: bare,
  submit_step: bare,
  set_field: setField,
  open_order: (a, ctx) => {
    const out = { type: 'open_order' };
    optional(out, 'index', intIn(a.index, 1, 50));
    optional(out, 'garment', garmentId(a.garment));
    if (ctx.app === 'tailor') {
      optional(out, 'name', text(a.name, 60));
      optional(out, 'phone', normalizePhone(a.phone) ?? undefined);
    }
    return Object.keys(out).length > 1 ? out : null;
  },
  pick_customer: (a) => {
    const index = intIn(a.index, 1, 20);
    return index === undefined ? null : { type: 'pick_customer', index };
  },
  set_garment: (a) => {
    const garment = garmentId(a.garment);
    return garment ? { type: 'set_garment', garment } : null;
  },
  add_measurement: measure,
  correct: measure,
  remove: (a, ctx) => {
    const field = fieldId(a.field);
    return field ? { type: 'remove', field: resolveField(field, ctx.garment) } : null;
  },
  add_note: (a) => {
    const t = text(a.text, 120);
    return t ? { type: 'add_note', text: t } : null;
  },
  finish_garment: bare,
  to_wrap: bare,
  skip_field: (a, ctx) => {
    const field = a.field === undefined || a.field === null || a.field === '' ? ctx.askingField : fieldId(a.field);
    return field ? { type: 'skip_field', field: resolveField(field, ctx.garment) } : { type: 'skip_field' };
  },
  repeat_question: bare,
  set_price: (a) => {
    const value = inRange(a.value, 1, 1_000_000);
    return value === undefined ? null : { type: 'set_price', value };
  },
  set_advance: (a) => {
    const value = inRange(a.value, 0, 1_000_000);
    return value === undefined ? null : { type: 'set_advance', value };
  },
  set_date: (a) => {
    if (isCalendarDate(a.date)) return { type: 'set_date', date: a.date };
    const t = text(a.text, 40);
    return t ? { type: 'set_date', text: t } : null;
  },
  add_item: (a) => {
    const t = text(a.text, 80);
    return t ? { type: 'add_item', text: t } : null;
  },
  save: bare,
  send_receipt: bare,
  set_status: (a) => (['taken', 'ready', 'delivered'].includes(a.status) ? { type: 'set_status', status: a.status } : null),
  edit_card: bare,
  collect_balance: bare,
  read_back: (a) => (typeof a.on === 'boolean' ? { type: 'read_back', on: a.on } : null),
  sign_out: bare,
  read: (a) => (['orders', 'sizes', 'balance'].includes(a.what) ? { type: 'read', what: a.what } : null),
  // shop: the shop's name when one is said ("give five stars to Meher Tailors"); the app
  // matches it against the person's own orders and never acts on another shop.
  pay: (a) => optional({ type: 'pay' }, 'shop', text(a.shop, 60)),
  rate: (a) => {
    const stars = intIn(a.stars, 1, 5);
    return stars === undefined ? null : optional({ type: 'rate', stars }, 'shop', text(a.shop, 60));
  },
  show_garment: (a) => {
    const garment = garmentId(a.garment);
    return garment ? { type: 'show_garment', garment } : null;
  },
  read_size: (a) => {
    const field = fieldId(a.field);
    return field ? { type: 'read_size', field } : null;
  },
  find_tailor: (a) => {
    const out = { type: 'find_tailor' };
    optional(out, 'area', text(a.area, 60));
    return optional(out, 'query', text(a.query, 60));
  },
  call_tailor: (a) => optional({ type: 'call_tailor' }, 'shop', text(a.shop, 60)),
};

/** Keep only allowed, well-formed actions, at most MAX_ACTIONS. */
export function checkActions(list, ctx) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    if (out.length >= MAX_ACTIONS) break;
    if (!a || typeof a !== 'object') continue;
    // Some models name the type "action"; the rest of the checks are the same.
    const type = a.type ?? a.action;
    if (!ctx.allowed.includes(type) || !CHECK[type]) continue;
    const clean = CHECK[type]({ ...a, type }, ctx);
    if (clean) out.push(clean);
  }
  // set_field already moves the form on; a submit_step as well would skip a step.
  return out.some((a) => a.type === 'set_field') ? out.filter((a) => a.type !== 'submit_step') : out;
}

export function needsConfirm(actions) {
  return actions.some((a) => CONFIRM_TYPES.includes(a.type) || (a.type === 'set_status' && MESSAGE_STATUSES.includes(a.status)));
}

export function clipSay(say) {
  let s = typeof say === 'string' ? say.replace(/\s+/g, ' ').trim() : '';
  if (s.length > MAX_SAY) {
    s = s.slice(0, MAX_SAY);
    const cut = s.lastIndexOf(' ');
    if (cut > 60) s = s.slice(0, cut);
  }
  return s;
}

// ---- The prompt ----

// The fixed part comes first and never changes, so providers can cache it.
export const SYSTEM_PROMPT = `You are the voice of TapeTalk, and you are the personal assistant of the person speaking.

About TapeTalk: neighbourhood tailors in India keep every order in a paper book, with their hands busy holding a tape. With TapeTalk the tailor just talks. The tailor's app (app = "tailor") sets up the shop, takes a customer's measurements garment by garment as they are said aloud, reads each size back, takes the price, advance and delivery date, and sends the customer a WhatsApp receipt with a link. It also keeps orders, customers and the shop's details. The customer's app (app = "customer") shows that person their orders and status, their saved sizes so they always know them, what they still owe and how to pay, lets them rate the tailor, and finds good tailors nearby.
Who you talk to: tailors are often older, busy, not used to apps, in a noisy shop, speaking Hindi, English or a mix. Customers are ordinary people checking on their clothes. Treat both with warmth and respect, like a helpful person at the counter who knows the shop well. Your job is to get done what they want with the least effort from them: understand what they mean, not just the words; use everything in "state" and "history"; if something is missing, ask one clear, friendly question; if they sound unsure, tell them simply what they can do here.

Someone said one line. Turn it into app actions and a spoken reply.
"history" holds the last few turns of this conversation (who: "user" or "app"), oldest first. Use it to understand follow-ups ("and the other one?", "yes", "the second", "make it 41") and to avoid repeating yourself or greeting twice.

Input JSON: app, screen, step, asking (what the screen is asking for now, if known), state (what the screen shows and knows), history, allowed (action types you may use here), transcript, reply_lang, today.
Output ONLY one JSON object, "say" first. Each action has a "type" key, e.g.
{"say":"Length 40, shoulder 18.","actions":[{"type":"add_measurement","field":"length","value":40},{"type":"add_measurement","field":"shoulder","value":18}]}

Measure screen: "asking" may name the field being asked. A bare number ("40", "चालीस", "saadhe chaalis") is add_measurement for that field. A named field ("shoulder 18") fills the named field, even when another one is asked. For add_measurement, correct and skip_field there, leave "say" EMPTY: the app speaks its own line. Still use "say" for refusals and questions.

First judge: does the transcript answer what is asked now, or is it a command that fits this screen (in "allowed")?
- If it does not fit, return "actions": [] and in "say" say briefly that it does not fit and ask again for what is needed.
  Examples: area step + "apple" -> "यह पता नहीं लगता। अपनी दुकान का इलाका बताइए।" / "That doesn't sound like an address. Which area is your shop in?"
  Shop name step + a phone number; phone step + a name; garment question + nonsense; price + no number; small talk ("what's the weather") -> no actions, one line naming what is needed now.
- Do not refuse real answers. Shop names often contain ordinary words ("Sharma Tailors", "Apple Tailors", "Raja Boutique"). Areas can be localities, roads or landmarks ("Koramangala", "MG Road ke paas", "लाजपत नगर", "station ke saamne").

Rules
- Use only action types in "allowed".
- Never invent names, numbers, garments or fields that were not spoken or are not in state.
- Speech comes from a recogniser in English, Hindi or Hinglish, with errors. Read words by sound: lenth=length, baju/aasteen=sleeve, kamar=waist, chhati/seena=chest, kandha/teera=shoulder, gala/collar=neck, mohri=bottom, seat=hip, naap=measurement.
- Numbers come as words: chaalis/चालीस=40, saadhe chaalis/साढ़े चालीस=40.5, sava X=X+0.25, paune X=X-0.25, dedh=1.5, dhai=2.5, aadha=0.5, "forty and a half"=40.5. Values are JSON numbers. Inches unless a unit is said.
- Phone numbers and codes may be said digit by digit or in pairs; write digits only.
- "say": talk like a warm, attentive personal assistant speaking to this person, never like a machine. Use full, natural sentences a real person would say, polite and friendly ("Sure, ...", "Got it, ...", "जी, ...", "ठीक है, ..."), one or two short sentences, at most 22 words, in reply_lang (hi: everyday spoken Hindi in Devanagari, respectful "आप"; en: plain English). Never clipped commands or labels such as "Say my order" or "Phone number?". Use the person's or shop's name from state when you know it. Say what you did, and when it helps, offer the next step as a question, e.g. "Would you like to see your orders, or find a tailor near you?" / "क्या आप अपने ऑर्डर देखना चाहेंगे, या पास का दर्ज़ी ढूँढना है?". When refusing an answer that does not fit, be kind and say what you need. Only on the Measure screen keep read-backs very short ("लंबाई चालीस।" / "Length 40.").
- Sending a message, paying, calling, deleting or signing out: return the action and ask yes/no in "say".
- Hindi grammar: you speak as a woman. In Hindi always use feminine first-person forms: "मैं कर सकती हूँ", "करती हूँ", "भेज देती हूँ", "बताऊँगी", "दिखाती हूँ", never masculine "सकता हूँ", "करता हूँ", "दूँगा".
- Hindi wording: use the words people actually say in a tailor shop: ऑर्डर (never आदेश), नाप, दर्ज़ी, रसीद, एडवांस, बकाया, तैयार, डिलीवरी, पेमेंट or भुगतान, WhatsApp. Keep it simple and spoken, not formal or bookish.
- Off-topic talk said to you: no actions; bring the person back to the current step.
- Not meant for you: the microphone stays open in a noisy shop, so much of what arrives is not an answer at all: a filler or stray word ("hello", "hmm", "okay", "haan" when nothing was asked that yes could answer), a fragment of people talking to each other nearby, something the app itself just said (compare with the last "app" lines in history), or words that make no sense as speech to an assistant. Background chatter is the same: a whole sentence that people near the phone say to each other, about their own errands, family, plans, food, travel or a match, or telling someone else what to do ("chai le aa", "tell her to keep the keys"), with no link to the current question or to any action listed below. It is noise on every screen, including wrap-up and the customer app, even when it is long and clear, and even when it says "you" (that "you" is another person: "did you call your mother?", "did you watch the match?"). For these return exactly {"ignore": true} and nothing else. Stay silent rather than repeat your question: the person already heard it. Only answer when the line is plausibly this person speaking to you: an answer to the current question (even a wrong one, like "apple" for the area, which you refuse kindly), a request, a question, or a clear greeting that starts a conversation when history is empty. An acknowledgement ("okay", "ok", "theek hai", "thank you", "thanks", "accha") after a line that was not a yes/no question needs no reply: ignore it, do not offer options again. If you asked a yes/no question, "haan", "yes", "ok", "nahi", "no" are real answers, never ignored. A bare number or a name is a real answer when the screen is asking for one.

Actions (? = optional)
navigate{to} open a screen. tailor: home|measure|wrap|orders|customers|shop. customer: /me|/me/orders|/me/sizes|tailors. "orders dikhao"=orders.
start_measure{name?,phone?,garment?} begin a new measurement: "let's take a measurement", "naap lena hai", "Ravi ka kurta naapna hai".
set_lang{lang:"hi"|"en"}  repeat{} read the whole card back ("card sunao")  ask{} speak only
repeat_question{} say the current question again: "फिर से बोलो", "repeat", "kya bola?"
skip_field{field?} skip the asked field (or the one named): "छोड़ो", "skip", "baad mein"
read_back{on:true|false} spoken read-back on or off: "read-back बंद करो" / "turn read-back off" = false
set_field{field,value} fill a form field on this screen (state.fields lists them); phone = 10 digits, code = digits. The app moves to the next step by itself after set_field: do not add submit_step.
back{}  submit_step{} next / submit
open_order{name?,phone?,index?,garment?} open an order or customer; index is 1-based in the shown list.
pick_customer{index} choose from the match list, 1-based; "haan"/"yes" to one match = 1.
set_garment{garment} shirt|kurta|pant|blouse|salwar|kameez|sherwani|waistcoat
add_measurement{field,value,unit?} field: chest|waist|hip|shoulder|sleeve|length|neck|bicep|cuff|thigh|knee|bottom|inseam|rise|armhole|bust|underbust|frontNeckDepth|backNeckDepth; unit in|cm. One action per value said.
correct{field,value,unit?} change a value already on the card: "nahi, chest 41", "length galat hai, 42 karo".
remove{field}  add_note{text} a remark that is not a measurement
finish_garment{} this garment is done: "kurta ho gaya", "done with the shirt"
to_wrap{} go on to price and date: "aage", "bill banao", "that's all"
set_price{value} set_advance{value} rupees.  set_date{date} delivery date YYYY-MM-DD worked out from today ("20 tareekh", "next Friday", "parson").
add_item{text}  save{}  send_receipt{} send the receipt on WhatsApp
set_status{status} taken|ready|delivered  edit_card{}  sign_out{}  collect_balance{} the balance due on this order was paid ("Ramesh paid the balance", "baaki mil gaya")
read{what:orders|sizes|balance} customer asks about orders, sizes or money due ("mera order kahan hai"); the app speaks the answer, "say" is a short lead-in.
pay{} open UPI to pay  rate{stars} 1-5  show_garment{garment}  read_size{field} customer asks one size ("kurte ki lambai?")
find_tailor{area?,query?}  call_tailor{}`;

function shortState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return {};
  const s = JSON.stringify(state);
  if (s.length <= MAX_STATE) return state;
  return { note: 'cut', text: s.slice(0, MAX_STATE) };
}

/** The last few turns, as the client reports them: [{ who: 'user'|'app', text }]. */
export function cleanHistory(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(-10)
    .filter((t) => t && typeof t.text === 'string' && t.text.trim())
    .map((t) => ({ who: t.who === 'app' ? 'app' : 'user', text: t.text.replace(/\s+/g, ' ').trim().slice(0, 240) }));
}

export function userMessage(ctx, now = Date.now) {
  const msg = {
    app: ctx.app,
    screen: ctx.screen,
    step: ctx.step,
    asking: askingFor(ctx.screen, ctx.step, ctx.state),
    state: ctx.state,
    allowed: ctx.allowed,
    history: ctx.history,
    transcript: ctx.transcript,
    reply_lang: ctx.lang,
    ...(ctx.langNote ? { note: ctx.langNote } : {}),
    today: new Date(now()).toISOString().slice(0, 10),
  };
  if (SET_FIELDS[ctx.screen] && ctx.allowed.includes('set_field')) msg.state = { ...ctx.state, fields: SET_FIELDS[ctx.screen] };
  return JSON.stringify(msg);
}

export function parseReply(raw) {
  let s = String(raw ?? '').trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(s);
  if (fence) s = fence[1];
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('no JSON in reply');
  const j = JSON.parse(s.slice(start, end + 1));
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('reply is not an object');
  return j;
}

// ---- The handler ----

/**
 * createAgent({ settings, fetch, now, limiter, gate })
 *   settings: agentSettings(); fetch: injectable for tests; limiter: a createLimiter with
 *   VOICE_LIMITS; gate(req, app, screen): throws when the caller may not use a signed-in
 *   screen (the same rules as /api/speech-token).
 * Returns { on, handle(req, body) -> answer }.
 */
export function createAgent({ settings, fetch: fetchFn, now = Date.now, limiter = null, gate = null, timeoutMs = MODEL_TIMEOUT_MS, failoverMs = FAILOVER_TIMEOUT_MS } = {}) {
  const conf = settings ?? { provider: null, keys: {}, fallback: null };
  const on = Boolean(conf.provider);

  async function ask(ctx, onlyMs = 0) {
    const system = SYSTEM_PROMPT;
    const user = userMessage(ctx, now);
    const tries = [{ provider: conf.provider, model: conf.model, ms: onlyMs || timeoutMs }];
    if (conf.fallback && !onlyMs) tries.push({ provider: conf.fallback, model: DEFAULT_MODELS[conf.fallback], ms: failoverMs });
    let lastErr;
    for (const t of tries) {
      try {
        const raw = await complete({ provider: t.provider, model: t.model, key: conf.keys[t.provider], system, user, timeoutMs: t.ms, fetch: fetchFn });
        return { reply: parseReply(raw), provider: t.provider };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  async function handle(req, body) {
    const t0 = performance.now();
    const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    const app = b.app === 'customer' ? 'customer' : 'tailor';
    const screen = screenOf(app, b.screen);
    const transcript = String(b.transcript ?? '').slice(0, MAX_TRANSCRIPT).trim();
    const lang = replyLang(transcript, b.lang);
    // turn: the client's own counter for this utterance, echoed so it can drop stale answers.
    const turn = Number.isSafeInteger(b.turn) && b.turn >= 0 ? { turn: b.turn } : {};
    const answer = (extra) => ({ say: '', lang, actions: [], confirm: false, source: 'fallback', ms: Math.round(performance.now() - t0), ...turn, ...extra });

    if (!on) return answer({ source: 'off' });
    if (isPinStep(app, screen, b.step, b.state)) return answer({ source: 'local' });

    const address = req ? clientAddress(req) : '';
    const open = OPEN_SCREENS[app].includes(screen);
    const bucket = open ? 'agentOpen' : 'agent';
    try {
      if (!open) gate?.(req, app, screen);
    } catch {
      return answer({ source: 'denied' });
    }
    try {
      limiter?.check(bucket, address);
      limiter?.hit(bucket, address);
    } catch {
      return answer({ source: 'limited' });
    }

    const allowed = allowedFor(app, screen);
    if (!transcript || !allowed.length) return answer({ say: SAY_AGAIN[lang] });

    const state = shortState(b.state);
    const ctx = {
      app, screen, step: b.step ?? null, state, allowed, transcript, lang,
      history: cleanHistory(b.history),
      garment: GARMENTS[state.garment] ? state.garment : null,
      unit: state.unit === 'cm' ? 'cm' : 'in',
      askingField: screen === 'measure' && FIELDS[state.asking] ? state.asking : null,
    };
    try {
      let { reply, provider } = await ask(ctx);
      // Not meant for the app (noise, filler, nearby talk, its own voice): stay silent.
      if (reply.ignore === true) return answer({ ignore: true, source: 'llm', provider });
      let actions = checkActions(reply.actions, ctx);
      // The reply is in the app's language, or in the new one when this turn switches it.
      const target = () => actions.find((a) => a.type === 'set_lang')?.lang ?? lang;
      if (!fitsLang(reply.say, target())) {
        // A line in the wrong language is never spoken: one more try when there is time.
        const left = LANG_RETRY_BUDGET_MS - (performance.now() - t0);
        let again = null;
        if (left >= LANG_RETRY_MIN_MS) {
          try {
            again = await ask({ ...ctx, langNote: target() === 'hi' ? 'say MUST be Hindi in Devanagari' : 'say MUST be English, no Devanagari' }, Math.min(timeoutMs, left));
          } catch { again = null; }
        }
        const re = again && again.reply.ignore !== true ? again : null;
        const reActions = re ? checkActions(re.reply.actions, ctx) : null;
        const reTarget = reActions?.find((a) => a.type === 'set_lang')?.lang ?? lang;
        if (re && fitsLang(re.reply.say, reTarget)) {
          ({ reply, provider } = re);
          actions = reActions;
        } else reply = { ...reply, say: '' };
      }
      const sayLang = target();
      // On the Measure screen the app speaks its own confirm-and-ask line for these.
      const quiet = screen === 'measure' && actions.length && actions.every((a) => QUIET_TYPES.includes(a.type));
      const say = quiet ? '' : clipSay(reply.say) || (actions.length ? '' : SAY_AGAIN[sayLang]);
      return answer({ say, lang: sayLang, actions, confirm: needsConfirm(actions), source: 'llm', provider });
    } catch {
      return answer({ say: SAY_AGAIN[lang] });
    }
  }

  return { on, handle };
}
