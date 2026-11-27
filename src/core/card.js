/**
 * The measurement card: applying actions, warnings, read-back and receipt.
 * Every function here is pure; a card is never changed in place.
 */

import { FIELDS, GARMENTS, resolveField, fieldRange, cardRows } from './garments.js';
import { numberToWords, formatValue } from './numbers.js';
import { formatDateWords } from './dates.js';

const HISTORY_LIMIT = 50;
const CM_PER_INCH = 2.54;

/**
 * A blank card.
 * @returns {{ customer:{phone:string,name:string}, garment:string|null, unit:'in'|'cm',
 *   measurements:Object<string,number>, deliveryDate:string|null, notes:string[], history:object[] }}
 */
export function emptyCard() {
  return {
    customer: { phone: '', name: '' },
    garment: null,
    unit: 'in',
    measurements: {},
    deliveryDate: null,
    notes: [],
    history: [],
  };
}

/** The card without its history, deep enough to be safe to share. */
function snapshot(card) {
  const base = emptyCard();
  return {
    customer: { ...base.customer, ...(card.customer ?? {}) },
    garment: card.garment ?? null,
    unit: card.unit === 'cm' ? 'cm' : 'in',
    measurements: { ...(card.measurements ?? {}) },
    deliveryDate: card.deliveryDate ?? null,
    notes: [...(card.notes ?? [])],
  };
}

const round2 = (v) => Math.round(v * 100) / 100;

/** Round converted values to what a tailor would write: 1/4 inch or 1/2 cm. */
function convert(value, from, to) {
  if (from === to) return value;
  return to === 'cm'
    ? Math.round(value * CM_PER_INCH * 2) / 2
    : Math.round((value / CM_PER_INCH) * 4) / 4;
}

function convertAll(measurements, from, to) {
  const out = {};
  for (const [f, v] of Object.entries(measurements)) out[f] = convert(v, from, to);
  return out;
}

function withMeasurement(state, field, value) {
  if (!FIELDS[field] || !Number.isFinite(value)) return state;
  if (state.measurements[field] === round2(value)) return state;
  return { ...state, measurements: { ...state.measurements, [field]: round2(value) } };
}

/** Keep only the measurements that belong on the new garment's card (standard or optional rows). */
function switchGarment(state, garment) {
  if (!GARMENTS[garment] || state.garment === garment) return state;
  const rows = cardRows(garment);
  const measurements = {};
  for (const [f, v] of Object.entries(state.measurements)) {
    const target = resolveField(f, garment);
    if (rows.includes(target)) measurements[target] = v;
  }
  return { ...state, garment, measurements };
}

function applyPrevious(state, previous) {
  if (!previous || typeof previous !== 'object') return state;
  const unit = previous.unit === 'cm' ? 'cm' : 'in';
  const garment = state.garment ?? (GARMENTS[previous.garment] ? previous.garment : null);
  const measurements = { ...convertAll(previous.measurements ?? {}, unit, state.unit) };
  return { ...state, garment, measurements: { ...measurements, ...state.measurements } };
}

function applyCommand(state, name, previous) {
  switch (name) {
    case 'new': return snapshot(emptyCard());
    case 'clear': return Object.keys(state.measurements).length ? { ...state, measurements: {} } : state;
    case 'repeat': return applyPrevious(state, previous);
    default: return state; // save, send, readback are for the screen to act on
  }
}

/** One action applied to a history-free card. Returns the same object when nothing changes. */
function reduce(state, action, previous) {
  switch (action?.type) {
    case 'customer': {
      const customer = { ...state.customer };
      if (typeof action.phone === 'string' && /^\d{10}$/.test(action.phone)) customer.phone = action.phone;
      if (typeof action.name === 'string' && action.name.trim()) customer.name = action.name.trim();
      const same = customer.phone === state.customer.phone && customer.name === state.customer.name;
      return same ? state : { ...state, customer };
    }
    case 'garment':
      return switchGarment(state, action.garment);
    case 'set':
      return withMeasurement(state, action.field, action.value);
    case 'adjust': {
      const current = state.measurements[action.field];
      if (current == null || !Number.isFinite(action.delta)) return state;
      const delta = action.unit && action.unit !== state.unit
        ? convert(action.delta, action.unit, state.unit)
        : action.delta;
      return withMeasurement(state, action.field, current + delta);
    }
    case 'unit': {
      const unit = action.unit === 'cm' ? 'cm' : 'in';
      if (unit === state.unit) return state;
      return { ...state, unit, measurements: convertAll(state.measurements, state.unit, unit) };
    }
    case 'delivery':
      return /^\d{4}-\d{2}-\d{2}$/.test(action.date ?? '') && action.date !== state.deliveryDate
        ? { ...state, deliveryDate: action.date }
        : state;
    case 'note': {
      const text = String(action.text ?? '').trim();
      return text && !state.notes.includes(text) ? { ...state, notes: [...state.notes, text] } : state;
    }
    case 'command':
      return applyCommand(state, action.name, previous);
    default:
      return state;
  }
}

/**
 * Apply actions to a card and return a new card. The card is never mutated.
 *
 * Each call that changes something adds one step to `history`, so "undo"
 * takes back everything heard in the last utterance. An "undo" inside the
 * same batch first takes back that batch's own changes.
 *
 * "repeat" (same as last time) copies measurements from `opts.previous`, the
 * customer's last order for this garment, without overwriting values already
 * spoken on this card; without `previous` it does nothing.
 *
 * @param {object} card
 * @param {object[]} actions
 * @param {{ previous?: { garment?:string, unit?:'in'|'cm', measurements?:Object<string,number> } }} [opts]
 * @returns {object} new card
 */
export function applyActions(card, actions, { previous = null } = {}) {
  let state = snapshot(card ?? emptyCard());
  const history = [...(card?.history ?? [])];
  let before = null;
  for (const action of actions ?? []) {
    if (action?.type === 'command' && action.name === 'undo') {
      if (before) {
        state = before;
        before = null;
      } else if (history.length) {
        state = history.pop();
      }
      continue;
    }
    const next = reduce(state, action, previous);
    if (next !== state) {
      before ??= state;
      state = next;
    }
  }
  if (before) history.push(before);
  return { ...state, history: history.slice(-HISTORY_LIMIT) };
}

function label(fieldId, lang) {
  return FIELDS[fieldId]?.label[lang === 'hi' ? 'hi' : 'en'] ?? fieldId;
}

/**
 * Values outside the sane range for their field, in the card's unit.
 * @param {object} card
 * @returns {{ field:string, value:number, message:string, messageHi:string }[]}
 */
export function warnings(card) {
  const out = [];
  for (const [field, value] of Object.entries(card?.measurements ?? {})) {
    const range = fieldRange(field, card.unit);
    if (!range) continue;
    if (!Number.isFinite(value) || value < range[0] || value > range[1]) {
      const shown = formatValue(value);
      out.push({
        field,
        value,
        message: `${label(field, 'en')} ${shown}? Say it again.`,
        messageHi: `${label(field, 'hi')} ${shown}? फिर से बोलिए।`,
      });
    }
  }
  return out;
}

/**
 * Standard rows of the chosen garment that are still empty, in card order.
 * Optional rows (extras) are never reported missing.
 * @param {object} card
 * @returns {string[]}
 */
export function missingFields(card) {
  const g = GARMENTS[card?.garment];
  if (!g) return [];
  return g.fields.filter((f) => card.measurements?.[f] == null);
}

/** Standard rows first, then optional rows, then anything else that was measured. */
function orderedMeasurements(card) {
  const order = GARMENTS[card.garment] ? cardRows(card.garment) : Object.keys(FIELDS);
  const keys = Object.keys(card.measurements ?? {});
  const sorted = [...order.filter((f) => keys.includes(f)), ...keys.filter((f) => !order.includes(f))];
  return sorted.map((f) => [f, card.measurements[f]]);
}

/** "98765 43210" for display. */
function displayPhone(phone) {
  return /^\d{10}$/.test(phone ?? '') ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone ?? '';
}

/** Digits one by one, so speech does not read "ninety-eight thousand". */
function spokenPhone(phone) {
  if (!/^\d{10}$/.test(phone ?? '')) return '';
  return `${phone.slice(0, 5).split('').join(' ')}, ${phone.slice(5).split('').join(' ')}`;
}

const READBACK_TEXT = {
  en: {
    empty: 'The card is empty.', phone: 'phone', unit: { in: 'all in inches', cm: 'all in centimetres' },
    delivery: 'Delivery', note: 'Note', missing: 'Still empty', stop: '.', join: ', ',
  },
  hi: {
    empty: 'कार्ड खाली है।', phone: 'फ़ोन', unit: { in: 'सब इंच में', cm: 'सब सेंटीमीटर में' },
    delivery: 'डिलीवरी', note: 'नोट', missing: 'अभी बाकी', stop: '।', join: ', ',
  },
};

/**
 * A sentence for speechSynthesis that reads the card back, with halves
 * spoken naturally ("seventeen and a half", "साढ़े सत्रह").
 * @param {object} card
 * @param {'en'|'hi'} [lang='en']
 * @returns {string}
 */
export function readBack(card, lang = 'en') {
  const l = String(lang).startsWith('hi') ? 'hi' : 'en';
  const t = READBACK_TEXT[l];
  const parts = [];
  const { phone, name } = card?.customer ?? {};
  const who = [name, phone ? `${t.phone} ${spokenPhone(phone)}` : ''].filter(Boolean).join(', ');
  if (who) parts.push(who);
  const g = GARMENTS[card?.garment];
  if (g) parts.push(g.label[l]);
  const values = orderedMeasurements(card ?? emptyCard());
  if (values.length) {
    const said = values.map(([f, v], n) => {
      const name = l === 'en' && n > 0 ? label(f, l).toLowerCase() : label(f, l);
      return `${name} ${numberToWords(v, l)}`;
    });
    parts.push(`${said.join(t.join)}, ${t.unit[card.unit === 'cm' ? 'cm' : 'in']}`);
  }
  if (card?.deliveryDate) parts.push(`${t.delivery} ${formatDateWords(card.deliveryDate, l, { year: false })}`);
  if (card?.notes?.length) parts.push(`${t.note}: ${card.notes.join(t.join)}`);
  if (!parts.length) return t.empty;
  const missing = missingFields(card);
  if (g && values.length && missing.length) {
    const names = missing.map((f) => (l === 'en' ? label(f, l).toLowerCase() : label(f, l)));
    parts.push(`${t.missing}: ${names.join(t.join)}`);
  }
  return parts.map((p) => `${p}${t.stop}`).join(' ');
}

/**
 * The WhatsApp message for the customer: shop, customer, garment, one line
 * per measurement, delivery date in words, notes and the card link.
 * @param {object} card
 * @param {{ shopName?: string, cardUrl?: string }} [opts]
 * @returns {string}
 */
export function receiptText(card, { shopName = 'Tape Talk Tailors', cardUrl = '' } = {}) {
  const lines = [`*${shopName}*`, 'Measurement card', ''];
  const { phone, name } = card?.customer ?? {};
  if (name || phone) {
    lines.push(`Customer: ${[name, phone ? displayPhone(phone) : ''].filter(Boolean).join(', ')}`);
  }
  const g = GARMENTS[card?.garment];
  if (g) lines.push(`Garment: ${g.label.en}`);
  const values = orderedMeasurements(card ?? emptyCard());
  if (values.length) {
    lines.push('', `Measurements (${card.unit === 'cm' ? 'cm' : 'inches'}):`);
    for (const [f, v] of values) lines.push(`${label(f, 'en')}: ${formatValue(v)}`);
  }
  if (card?.deliveryDate) lines.push('', `Delivery: ${formatDateWords(card.deliveryDate, 'en')}`);
  if (card?.notes?.length) {
    lines.push('', 'Notes:');
    for (const n of card.notes) lines.push(`- ${n}`);
  }
  if (cardUrl) lines.push('', `Your card: ${cardUrl}`);
  lines.push('', 'Thank you!');
  return lines.join('\n');
}
