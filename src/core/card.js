/**
 * The measurement card: applying actions, warnings, read-back and receipt.
 * Every function here is pure; a card is never changed in place.
 */

import { FIELDS, GARMENTS, GARMENT_FAMILY, resolveField, fieldRange, cardRows, garmentLabel } from './garments.js';
import { numberToWords, formatValue } from './numbers.js';
import { formatDateWords } from './dates.js';
import { moneyOf, formatMoney } from './order.js';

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

/*
 * Several garments in one visit. Once a garment is chosen the card carries
 * `items` (one per garment: garment, qty, unit, measurements, price) and
 * `active`, the item being measured. The top-level `garment`, `unit` and
 * `measurements` always mirror the active item, so everything written for a
 * one-garment card still reads the same. `advance` is for the whole visit.
 * A blank card has none of these keys.
 */

function cloneItem(item) {
  return {
    garment: item.garment,
    qty: Number.isInteger(item.qty) && item.qty > 0 ? item.qty : 1,
    unit: item.unit === 'cm' ? 'cm' : 'in',
    measurements: { ...(item.measurements ?? {}) },
    price: Number.isFinite(item.price) ? item.price : null,
  };
}

/** The card without its history, deep enough to be safe to share. */
function snapshot(card) {
  const base = emptyCard();
  const out = {
    customer: { ...base.customer, ...(card.customer ?? {}) },
    garment: card.garment ?? null,
    unit: card.unit === 'cm' ? 'cm' : 'in',
    measurements: { ...(card.measurements ?? {}) },
    deliveryDate: card.deliveryDate ?? null,
    notes: [...(card.notes ?? [])],
  };
  if (Array.isArray(card.items) && card.items.length) {
    out.items = card.items.filter((it) => GARMENTS[it?.garment]).map(cloneItem);
    const n = Number.isInteger(card.active) ? card.active : 0;
    out.active = Math.min(Math.max(n, 0), Math.max(out.items.length - 1, 0));
    if (!out.items.length) { delete out.items; delete out.active; }
  }
  if (Number.isFinite(card.advance)) out.advance = card.advance;
  return out;
}

/**
 * A visit of one garment with no price and a quantity of one is fully said by
 * the top level, so it carries no `items`: a plain card reads as before.
 */
function compact(state) {
  const it = state.items;
  if (!it || it.length !== 1 || it[0].price != null || it[0].qty !== 1) return state;
  const { items: _i, active: _a, ...rest } = state;
  return rest;
}

/** The state with `items` written out, when a garment is chosen. */
function full(state) {
  return state.items || !state.garment ? state : sync(state);
}

/** Write the top-level garment, unit and measurements back into the active item. */
function sync(state) {
  if (!state.garment) return state;
  if (!state.items) {
    return {
      ...state,
      items: [{ garment: state.garment, qty: 1, unit: state.unit, measurements: { ...state.measurements }, price: null }],
      active: 0,
    };
  }
  const items = state.items.map((it, n) => (n === state.active
    ? { ...it, garment: state.garment, unit: state.unit, measurements: { ...state.measurements } }
    : it));
  return { ...state, items };
}

function selectItem(state, index) {
  state = full(state);
  const it = state.items?.[index];
  if (!it || index === state.active) return state;
  return { ...state, active: index, garment: it.garment, unit: it.unit, measurements: { ...it.measurements } };
}

function withQty(state, qty) {
  if (!Number.isInteger(qty) || qty < 1 || qty > 100 || !state.garment) return state;
  state = full(state);
  const it = state.items[state.active];
  if (it.qty === qty) return state;
  return { ...state, items: state.items.map((x, n) => (n === state.active ? { ...x, qty } : x)) };
}

const itemIsBlank = (it) => !Object.keys(it.measurements ?? {}).length && it.price == null && (it.qty ?? 1) === 1;

/**
 * A garment word. It selects that garment's item if the visit has one;
 * otherwise a blank item, or one of the same family ("shirt" then "kurta"),
 * becomes the new garment, keeping the values that fit; otherwise ("shirt"
 * then "pant") a new item is added. `add` (a tap) adds even within a family.
 */
function chooseGarment(state, garment, { qty, add = false } = {}) {
  if (!GARMENTS[garment]) return state;
  if (!state.garment) return withQty(sync(switchGarment(state, garment)), qty);
  const items = state.items ?? [{ garment: state.garment, qty: 1, unit: state.unit, measurements: state.measurements, price: null }];
  const base = state.items ? state : { ...state, items, active: 0 };
  if (base.garment === garment) return withQty(base === state ? state : base, qty);
  const found = items.findIndex((it, n) => n !== base.active && it.garment === garment);
  if (found >= 0) return withQty(selectItem(base, found), qty);
  const current = items[base.active];
  if (itemIsBlank(current) || (!add && GARMENT_FAMILY[current.garment] === GARMENT_FAMILY[garment])) {
    return withQty(sync(switchGarment(base, garment)), qty);
  }
  const item = { garment, qty: Number.isInteger(qty) && qty > 0 ? qty : 1, unit: base.unit, measurements: {}, price: null };
  return { ...base, items: [...items, item], active: items.length, garment, measurements: {} };
}

/** A price for the active item, or (a tap) for item `index`; null clears it. */
function withPrice(state, amount, index) {
  if (!state.garment || (amount !== null && (!Number.isFinite(amount) || amount < 0))) return state;
  state = full(state);
  const at = Number.isInteger(index) && state.items[index] ? index : state.active;
  const value = amount === null ? null : round2(amount);
  if (state.items[at].price === value) return state;
  return { ...state, items: state.items.map((x, n) => (n === at ? { ...x, price: value } : x)) };
}

/** Take an item out of the visit (a tap). The last one left cannot be removed. */
function removeItem(state, index) {
  if (!state.items || state.items.length < 2 || !state.items[index]) return state;
  const items = state.items.filter((_, n) => n !== index);
  const active = Math.min(index <= state.active ? Math.max(state.active - 1, 0) : state.active, items.length - 1);
  const it = items[active];
  return { ...state, items, active, garment: it.garment, unit: it.unit, measurements: { ...it.measurements } };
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
    case 'clear': return Object.keys(state.measurements).length ? sync({ ...state, measurements: {} }) : state;
    case 'repeat': {
      const next = applyPrevious(state, previous);
      return next === state ? state : sync(next);
    }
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
      // "Ravi ending 3210": kept until the phone number is known.
      if (typeof action.ending === 'string' && /^\d{4}$/.test(action.ending)) customer.ending = action.ending;
      if (customer.ending && /^\d{10}$/.test(customer.phone) && customer.phone !== state.customer.phone) delete customer.ending;
      const same = customer.phone === state.customer.phone && customer.name === state.customer.name
        && customer.ending === state.customer.ending;
      return same ? state : { ...state, customer };
    }
    case 'garment':
      return chooseGarment(state, action.garment, { qty: action.qty, add: Boolean(action.add) });
    case 'item':
      return Number.isInteger(action.index) ? selectItem(state, action.index) : state;
    case 'removeItem':
      return Number.isInteger(action.index) ? removeItem(state, action.index) : state;
    case 'price':
      return withPrice(state, action.amount, action.index);
    case 'advance': {
      if (action.amount === null && state.advance != null) {
        const { advance: _gone, ...rest } = state;
        return rest;
      }
      if (!Number.isFinite(action.amount) || action.amount < 0) return state;
      const value = round2(action.amount);
      return state.advance === value ? state : { ...state, advance: value };
    }
    case 'set': {
      const next = withMeasurement(state, action.field, action.value);
      return next === state ? state : sync(next);
    }
    case 'adjust': {
      const current = state.measurements[action.field];
      if (current == null || !Number.isFinite(action.delta)) return state;
      const delta = action.unit && action.unit !== state.unit
        ? convert(action.delta, action.unit, state.unit)
        : action.delta;
      const next = withMeasurement(state, action.field, current + delta);
      return next === state ? state : sync(next);
    }
    case 'unit': {
      const unit = action.unit === 'cm' ? 'cm' : 'in';
      if (unit === state.unit) return state;
      return sync({ ...state, unit, measurements: convertAll(state.measurements, state.unit, unit) });
    }
    case 'delivery':
      return /^\d{4}-\d{2}-\d{2}$/.test(action.date ?? '') && action.date !== state.deliveryDate
        ? { ...state, deliveryDate: action.date }
        : state;
    case 'note': {
      const text = String(action.text ?? '').trim();
      return text && !state.notes.includes(text) ? { ...state, notes: [...state.notes, text] } : state;
    }
    case 'notes': {
      // The note field on the wrap-up screen: its text replaces every note of the card.
      const list = (Array.isArray(action.list) ? action.list : []).map((n) => String(n ?? '').trim()).filter(Boolean);
      return JSON.stringify(list) === JSON.stringify(state.notes) ? state : { ...state, notes: list };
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
    const changed = reduce(state, action, previous);
    const next = changed === state ? state : compact(changed);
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
  const check = (measurements, unit, item) => {
    for (const [field, value] of Object.entries(measurements ?? {})) {
      const range = fieldRange(field, unit);
      if (!range) continue;
      if (!Number.isFinite(value) || value < range[0] || value > range[1]) {
        const shown = formatValue(value);
        // A value on another garment of the visit says which garment.
        const g = item ? garmentLabel(item.garment) : null;
        const w = {
          field,
          value,
          message: `${g ? `${g.en}: ` : ''}${label(field, 'en')} ${shown}? Say it again.`,
          messageHi: `${g ? `${g.hi}: ` : ''}${label(field, 'hi')} ${shown}? फिर से बोलिए।`,
        };
        if (item) w.index = item.index;
        out.push(w);
      }
    }
  };
  check(card?.measurements, card?.unit);
  (card?.items ?? []).forEach((it, index) => {
    if (index !== card.active) check(it.measurements, it.unit, { ...it, index });
  });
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
    price: 'Price', total: 'Total', advance: 'Advance', balance: 'Balance', rupees: 'rupees',
  },
  hi: {
    empty: 'कार्ड खाली है।', phone: 'फ़ोन', unit: { in: 'सब इंच में', cm: 'सब सेंटीमीटर में' },
    delivery: 'डिलीवरी', note: 'नोट', missing: 'अभी बाकी', stop: '।', join: ', ',
    price: 'दाम', total: 'कुल', advance: 'एडवांस', balance: 'बाकी', rupees: 'रुपये',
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
  const sayValues = (c) => orderedMeasurements(c).map(([f, v], n) => {
    const name = l === 'en' && n > 0 ? label(f, l).toLowerCase() : label(f, l);
    return `${name} ${numberToWords(v, l)}`;
  });
  const values = orderedMeasurements(card ?? emptyCard());
  if (card?.items?.length > 1) {
    // Every garment of the visit in turn.
    for (const it of card.items) {
      const said = sayValues(it);
      const name = `${garmentLabel(it.garment)[l]}${it.qty > 1 ? ` x ${it.qty}` : ''}`;
      parts.push(said.length ? `${name}: ${said.join(t.join)}, ${t.unit[it.unit === 'cm' ? 'cm' : 'in']}` : name);
    }
  } else {
    if (card?.garment) parts.push(garmentLabel(card.garment)[l]);
    if (values.length) parts.push(`${sayValues(card).join(t.join)}, ${t.unit[card.unit === 'cm' ? 'cm' : 'in']}`);
  }
  if (card?.deliveryDate) parts.push(`${t.delivery} ${formatDateWords(card.deliveryDate, l, { year: false })}`);
  if (card?.notes?.length) parts.push(`${t.note}: ${card.notes.join(t.join)}`);
  const money = moneyOf(card ?? emptyCard());
  const said = (n) => `${numberToWords(n, l)} ${t.rupees}`;
  if (money.total != null) parts.push(`${t.total} ${said(money.total)}`);
  if (money.advance != null) parts.push(`${t.advance} ${said(money.advance)}`);
  if (money.total != null && money.advance != null) parts.push(`${t.balance} ${said(money.balance)}`);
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
export function receiptText(card, { shopName = 'tapetalk', cardUrl = '' } = {}) {
  const lines = [`*${shopName}*`, 'Measurement card', ''];
  const { phone, name } = card?.customer ?? {};
  if (name || phone) {
    lines.push(`Customer: ${[name, phone ? displayPhone(phone) : ''].filter(Boolean).join(', ')}`);
  }
  const g = GARMENTS[card?.garment];
  const many = card?.items?.length > 1;
  const items = many ? card.items : (g ? [{ garment: card.garment, unit: card.unit, measurements: card.measurements, qty: card.items?.[0]?.qty ?? 1 }] : []);
  if (!g && !many) {
    if (card?.garment) lines.push(`Garment: ${garmentLabel(card.garment).en}`);
    const values = orderedMeasurements(card ?? emptyCard());
    if (values.length) {
      lines.push('', `Measurements (${card.unit === 'cm' ? 'cm' : 'inches'}):`);
      for (const [f, v] of values) lines.push(`${label(f, 'en')}: ${formatValue(v)}`);
    }
  }
  items.forEach((it, n) => {
    const name = `${garmentLabel(it.garment).en}${it.qty > 1 ? ` x ${it.qty}` : ''}`;
    if (many) lines.push(...(n ? [''] : []), `*${name}*`);
    else lines.push(`Garment: ${name}`);
    const values = orderedMeasurements(it);
    if (values.length) {
      if (many) lines.push(`Measurements (${it.unit === 'cm' ? 'cm' : 'inches'}):`);
      else lines.push('', `Measurements (${it.unit === 'cm' ? 'cm' : 'inches'}):`);
      for (const [f, v] of values) lines.push(`${label(f, 'en')}: ${formatValue(v)}`);
    }
  });
  const money = moneyOf(card ?? emptyCard());
  if (money.total != null || money.advance != null) {
    lines.push('');
    for (const l of money.lines) {
      if (l.amount != null && (many || l.qty > 1)) lines.push(`${garmentLabel(l.garment).en}${l.qty > 1 ? ` x ${l.qty}` : ''}: ${formatMoney(l.amount)}`);
    }
    if (money.total != null) lines.push(`Total: ${formatMoney(money.total)}`);
    if (money.advance != null) lines.push(`Advance paid: ${formatMoney(money.advance)}`);
    if (money.balance != null) lines.push(`Balance: ${formatMoney(money.balance)}`);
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
