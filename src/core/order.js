/**
 * The order around the measurements: the garments of one visit, money,
 * status, the phone's customer list, and the bookkeeping that keeps a card
 * on the phone and backs it up.
 *
 * Two shapes of the same order meet here:
 *  - the card that replay() builds from speech (card.js): customer, garment,
 *    unit, measurements, deliveryDate, notes, and when it says more than one
 *    plain garment, items, active and advance;
 *  - the stored record on the phone (IndexedDB `cards`, plan 4.1): id,
 *    serial, rev, backedUpRev, customer, items[], active, advance,
 *    promisedDate, status, statusAt, transcript, edits, paid, createdAt,
 *    updatedAt, plus garment, unit, measurements and notes mirroring the
 *    active item.
 *
 * Pure: no I/O. The browser loads it too.
 */

import { FIELDS, GARMENTS, garmentLabel } from './garments.js';
import { normalizeScript, formatValue } from './numbers.js';

/** Money is accepted from 10 to 1,00,000 rupees without a warning. */
export const MONEY_MIN = 10;
export const MONEY_MAX = 100000;
export const STATUSES = Object.freeze(['taken', 'ready', 'delivered']);

const round2 = (v) => Math.round(v * 100) / 100;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// ---------------------------------------------------------------------------
// Items and money
// ---------------------------------------------------------------------------

/**
 * The garments of a card or record, each { garment, qty, unit, measurements, price, notes }.
 * A card with only top-level fields counts as one item.
 */
export function itemsOf(card) {
  const list = Array.isArray(card?.items) && card.items.length
    ? card.items
    : (card?.garment ? [{ garment: card.garment, qty: 1, unit: card.unit, measurements: card.measurements, price: null }] : []);
  return list.filter((it) => it && typeof it.garment === 'string').map((it) => ({
    garment: it.garment,
    qty: Number.isInteger(it.qty) && it.qty > 0 ? it.qty : 1,
    unit: it.unit === 'cm' ? 'cm' : 'in',
    measurements: { ...(it.measurements ?? {}) },
    price: isNum(it.price) ? it.price : null,
    notes: Array.isArray(it.notes) ? [...it.notes] : [],
  }));
}

/** Index of the item being measured. */
export function activeIndex(card) {
  const n = itemsOf(card).length;
  const a = Number.isInteger(card?.active) ? card.active : 0;
  return n ? Math.min(Math.max(a, 0), n - 1) : 0;
}

/**
 * Price is per piece. Total is the sum of priced lines (price x qty), null
 * when nothing is priced. Balance is total minus advance, null without a total.
 * @returns {{ lines: { index:number, garment:string, qty:number, price:number|null, amount:number|null }[],
 *   total:number|null, advance:number|null, balance:number|null }}
 */
export function moneyOf(card) {
  const lines = itemsOf(card).map((it, index) => ({
    index, garment: it.garment, qty: it.qty, price: it.price, amount: it.price == null ? null : round2(it.price * it.qty),
  }));
  const priced = lines.filter((l) => l.amount != null);
  const total = priced.length ? round2(priced.reduce((a, l) => a + l.amount, 0)) : null;
  const advance = isNum(card?.advance) ? card.advance : null;
  const balance = total == null ? null : round2(total - (advance ?? 0));
  return { lines, total, advance, balance };
}

/** "₹1,300", Indian grouping. */
export function formatMoney(n) {
  if (!isNum(n)) return '';
  const neg = n < 0;
  const [whole, frac] = String(round2(Math.abs(n))).split('.');
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}₹${rest ? `${rest},${last3}` : last3}${frac ? `.${frac.padEnd(2, '0')}` : ''}`;
}

const GARMENT_HI = (g) => garmentLabel(g).hi;
const GARMENT_EN = (g) => garmentLabel(g).en;

/**
 * Money that needs a second look: a price or advance outside 10 to 1,00,000,
 * or an advance bigger than the total.
 * @returns {{ kind:'price'|'advance', index?:number, value:number, message:string, messageHi:string }[]}
 */
export function moneyWarnings(card) {
  const out = [];
  const odd = (v) => !isNum(v) || v < MONEY_MIN || v > MONEY_MAX;
  itemsOf(card).forEach((it, index) => {
    if (it.price != null && odd(it.price)) {
      out.push({
        kind: 'price', index, value: it.price,
        message: `${GARMENT_EN(it.garment)} price ${formatMoney(it.price)}? Say it again.`,
        messageHi: `${GARMENT_HI(it.garment)} का दाम ${formatMoney(it.price)}? फिर से बोलिए।`,
      });
    }
  });
  const { total, advance } = moneyOf(card);
  if (advance != null && odd(advance)) {
    out.push({
      kind: 'advance', value: advance,
      message: `Advance ${formatMoney(advance)}? Say it again.`,
      messageHi: `एडवांस ${formatMoney(advance)}? फिर से बोलिए।`,
    });
  } else if (advance != null && total != null && advance > total) {
    out.push({
      kind: 'advance', value: advance,
      message: `Advance ${formatMoney(advance)} is more than the total ${formatMoney(total)}.`,
      messageHi: `एडवांस ${formatMoney(advance)} कुल ${formatMoney(total)} से ज़्यादा है।`,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Customers on the phone
// ---------------------------------------------------------------------------

const DEVANAGARI = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th', ड: 'd',
  ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y',
  र: 'r', ल: 'l', ळ: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h',
  अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऋ: 'ri',
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri',
  'ं': 'n', 'ः': 'h', '्': '',
};

function keyOfWord(word) {
  let w = [...normalizeScript(word).toLowerCase()].map((c) => DEVANAGARI[c] ?? c).join('').replace(/[^a-z]/g, '');
  if (!w) return '';
  w = w.replace(/ph/g, 'f').replace(/bh/g, 'b').replace(/kh/g, 'k').replace(/gh/g, 'g').replace(/chh|ch/g, 'c')
    .replace(/jh/g, 'j').replace(/th/g, 't').replace(/dh/g, 'd').replace(/sh/g, 's').replace(/w/g, 'v')
    .replace(/z/g, 'j').replace(/q/g, 'k').replace(/ck/g, 'k').replace(/x/g, 'ks').replace(/h/g, '');
  const consonants = w.replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
  return consonants || w[0];
}

/** The words of a name, without "(sample)" and the like. */
function nameWords(name) {
  return String(name ?? '').replace(/\([^)]*\)/g, ' ').split(/\s+/).filter(Boolean);
}

/**
 * A loose sound key for a name, so that "Ramesh", "Rameish" and "रमेश" meet:
 * script folded to Latin letters, similar sounds joined, vowels dropped.
 * @param {string} name
 * @returns {string} one key per word, joined by spaces
 */
export function nameKey(name) {
  return nameWords(name).map(keyOfWord).filter(Boolean).join(' ');
}

/**
 * Customers on the phone whose name sounds like the spoken one, best first
 * (most recently seen). The spoken words must match the start of the stored
 * name ("Ravi" finds "Ravi Kumar"). `ending` narrows to phones ending so.
 * @param {Iterable<{phone:string,name:string,nameKey?:string,lastSeen?:string}>} customers
 * @param {{ name?:string, ending?:string }} query
 */
export function matchCustomers(customers, { name = '', ending = '' } = {}) {
  const want = nameKey(name).split(' ').filter(Boolean);
  if (!want.length && !/^\d{4}$/.test(ending)) return [];
  const out = [];
  for (const c of customers ?? []) {
    if (!c?.phone) continue;
    if (ending && !String(c.phone).endsWith(ending)) continue;
    if (want.length) {
      const have = (c.nameKey ?? nameKey(c.name)).split(' ').filter(Boolean);
      if (want.length > have.length || !want.every((k, i) => k === have[i])) continue;
    }
    out.push(c);
  }
  return out.sort((a, b) => String(b.lastSeen ?? '').localeCompare(String(a.lastSeen ?? '')));
}

const phoneOf = (rec) => (/^\d{10}$/.test(rec?.customer?.phone ?? '') ? rec.customer.phone : null);
const whenOf = (rec) => String(rec?.createdAt ?? rec?.updatedAt ?? '');

/**
 * The customers store, rebuilt from the cards: one entry per phone with the
 * latest name and, per garment, the latest measurements.
 * @param {object[]} records stored cards
 * @returns {{ phone, name, nameKey, lastSeen, lastByGarment }[]}
 */
export function customersFrom(records) {
  const byPhone = new Map();
  const sorted = [...(records ?? [])].filter(phoneOf).sort((a, b) => whenOf(a).localeCompare(whenOf(b)));
  for (const rec of sorted) {
    const phone = phoneOf(rec);
    const c = byPhone.get(phone) ?? { phone, name: '', nameKey: '', lastSeen: '', lastByGarment: {} };
    if (rec.customer.name) c.name = rec.customer.name;
    c.nameKey = nameKey(c.name);
    const seen = String(rec.updatedAt ?? rec.createdAt ?? '');
    if (seen > c.lastSeen) c.lastSeen = seen;
    for (const it of itemsOf(rec)) {
      if (!Object.keys(it.measurements).length) continue;
      c.lastByGarment[it.garment] = { measurements: it.measurements, unit: it.unit, cardId: rec.id, date: whenOf(rec) };
    }
    byPhone.set(phone, c);
  }
  return [...byPhone.values()];
}

/**
 * The customer's latest measurements for a garment from another card, for
 * "same as last time" and the "last time 40" notes.
 * @returns {{ garment, unit, measurements, cardId, serial, date } | null}
 */
export function lastOrderFor(records, phone, garment, { excludeId = null } = {}) {
  if (!/^\d{10}$/.test(phone ?? '') || !GARMENTS[garment]) return null;
  let best = null;
  for (const rec of records ?? []) {
    if (rec.id === excludeId || phoneOf(rec) !== phone) continue;
    const it = itemsOf(rec).filter((x) => x.garment === garment && Object.keys(x.measurements).length).at(-1);
    if (!it || (best && whenOf(rec) <= best.date)) continue;
    best = { garment, unit: it.unit, measurements: it.measurements, cardId: rec.id, serial: rec.serial ?? null, date: whenOf(rec) };
  }
  return best;
}

function convert(value, from, to) {
  if (from === to) return value;
  return to === 'cm' ? Math.round(value * 2.54 * 2) / 2 : Math.round((value / 2.54) * 4) / 4;
}

/**
 * "Last time 40": the fields of this item whose value differs from the
 * customer's last order for the garment, with that old value in this item's unit.
 * @returns {{ field:string, was:number, now:number }[]}
 */
export function lastTimeNotes(item, previous) {
  if (!item || !previous || previous.garment !== item.garment) return [];
  const unit = item.unit === 'cm' ? 'cm' : 'in';
  const out = [];
  for (const [field, now] of Object.entries(item.measurements ?? {})) {
    const old = previous.measurements?.[field];
    if (!FIELDS[field] || !isNum(old) || !isNum(now)) continue;
    const was = convert(old, previous.unit === 'cm' ? 'cm' : 'in', unit);
    if (Math.abs(was - now) > 0.01) out.push({ field, was, now });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Stored records, revisions and backup
// ---------------------------------------------------------------------------

/** What makes a new revision: everything the tailor or customer could see change. */
function contentOf(rec) {
  return JSON.stringify([rec.customer, rec.items, rec.active, rec.advance, rec.promisedDate, rec.notes, rec.status, rec.transcript]);
}

/**
 * The stored record for a card built by replay(). A new record starts at rev 1
 * and is dirty (not backed up); a change to an existing one bumps rev.
 * @param {object} card from replay()
 * @param {{ prev?:object|null, id:string, serial?:number|null, now?:string, transcript?:string, edits?:object[] }} opts
 */
export function toRecord(card, { prev = null, id, serial = null, now = new Date().toISOString(), transcript = '', edits = [] }) {
  const items = itemsOf(card).map((it) => ({ ...it, notes: [] }));
  const active = activeIndex(card);
  const act = items[active];
  const rec = {
    ...(prev ?? {}),
    id: prev?.id ?? id,
    serial: prev?.serial ?? serial,
    customer: { phone: /^\d{10}$/.test(card.customer?.phone ?? '') ? card.customer.phone : '', name: String(card.customer?.name ?? '').trim() },
    items,
    active,
    garment: act?.garment ?? null,
    unit: act?.unit ?? (card.unit === 'cm' ? 'cm' : 'in'),
    measurements: { ...(act?.measurements ?? {}) },
    notes: [...(card.notes ?? [])],
    advance: isNum(card.advance) ? card.advance : null,
    promisedDate: card.deliveryDate ?? null,
    status: prev?.status ?? 'taken',
    statusAt: prev?.statusAt ?? now,
    transcript: String(transcript ?? ''),
    edits: Array.isArray(edits) ? edits : [],
    createdAt: prev?.createdAt ?? now,
    updatedAt: prev?.updatedAt ?? now,
    rev: prev?.rev ?? 0,
    backedUpRev: prev?.backedUpRev ?? 0,
  };
  if (prev && contentOf(prev) === contentOf(rec)) return prev;
  return { ...rec, rev: rec.rev + 1, updatedAt: now };
}

/** The card replay() starts from when a stored record is opened again. */
export function toCardModel(rec) {
  const items = itemsOf(rec);
  const active = activeIndex(rec);
  const act = items[active];
  const card = {
    customer: { phone: rec?.customer?.phone ?? '', name: rec?.customer?.name ?? '' },
    garment: act?.garment ?? null,
    unit: act?.unit ?? 'in',
    measurements: { ...(act?.measurements ?? {}) },
    deliveryDate: rec?.promisedDate ?? null,
    notes: [...(rec?.notes ?? [])],
  };
  if (items.length > 1 || items.some((it) => it.price != null || it.qty !== 1)) {
    card.items = items.map(({ notes: _n, ...it }) => it);
    card.active = active;
  }
  if (isNum(rec?.advance)) card.advance = rec.advance;
  return card;
}

/** A card is dirty (not yet backed up) while rev > backedUpRev. */
export function isDirty(rec) {
  return (rec?.rev ?? 0) > (rec?.backedUpRev ?? 0);
}

/** After the server took revision `rev`. A newer local change stays dirty. */
export function ackBackup(rec, rev) {
  if (!rec || !Number.isInteger(rev)) return rec;
  return rev > (rec.backedUpRev ?? 0) ? { ...rec, backedUpRev: rev } : rec;
}

/** Ready or Delivered (a tap). Bumps rev so the change is backed up. */
export function setStatus(rec, status, now = new Date().toISOString()) {
  if (!STATUSES.includes(status) || rec.status === status) return rec;
  return { ...rec, status, statusAt: now, rev: (rec.rev ?? 0) + 1, updatedAt: now };
}

/** The status line on the card. */
export function backupState(rec) {
  if (!rec) return 'unsaved';
  return isDirty(rec) ? 'phone' : 'backedUp';
}

const MAX_TRANSCRIPT = 20000;

/**
 * The body for PUT /api/shop/cards/:id: the record without what only this
 * phone needs, and with values the server would refuse made safe (a
 * measurement must be above 0 and at most 1000).
 */
export function serverBody(rec) {
  const { backedUpRev: _b, paid: _p, readyAt: _r, messages: _m, syncError: _e, rating: _t, ...body } = rec;
  // Cloth photos go up on their own (PUT .../photos/:id); the card carries their ids only.
  if (Array.isArray(rec.photos)) body.photos = rec.photos.filter((p) => typeof p?.id === 'string').slice(0, 3).map((p) => ({ id: p.id }));
  const cleanM = (m) => Object.fromEntries(Object.entries(m ?? {}).filter(([k, v]) => /^[A-Za-z]{1,30}$/.test(k) && isNum(v) && v > 0 && v <= 1000));
  const money = (v) => (isNum(v) && v >= 0 && v <= 10_000_000 ? v : null);
  body.customer = {
    phone: /^\d{10}$/.test(rec.customer?.phone ?? '') ? rec.customer.phone : '',
    name: String(rec.customer?.name ?? '').slice(0, 100),
  };
  body.items = itemsOf(rec).slice(0, 20).map((it) => ({
    ...it, qty: Math.min(it.qty, 100), measurements: cleanM(it.measurements), price: money(it.price),
    notes: it.notes.slice(0, 50).map((n) => String(n).slice(0, 500)),
  }));
  body.measurements = cleanM(rec.measurements);
  body.notes = (rec.notes ?? []).slice(0, 50).map((n) => String(n).slice(0, 500));
  body.advance = money(rec.advance);
  if (typeof body.transcript === 'string' && body.transcript.length > MAX_TRANSCRIPT) body.transcript = body.transcript.slice(-MAX_TRANSCRIPT);
  if (JSON.stringify(body.edits ?? []).length > 30000) body.edits = [];
  return body;
}

/**
 * The message history of a card: one entry per kind (receipt, ready, delivered), the later
 * one winning. The phone's own entry wins a tie (it holds the WhatsApp link it made).
 */
export function mergeMessages(local, server) {
  const byKind = new Map();
  for (const m of [...(server ?? []), ...(local ?? [])]) {
    if (!m?.kind) continue;
    const cur = byKind.get(m.kind);
    if (!cur || String(m.at ?? '') >= String(cur.at ?? '')) byKind.set(m.kind, m);
  }
  return [...byKind.values()];
}

/**
 * One card from GET /api/shop/cards ({ id, rev, status, paid, readyAt, rating, messages, card })
 * merged with the phone's copy. The newer rev wins; a phone copy with unsent changes is kept.
 * "Paid" and the customer's rating always come from the server; message history from both
 * sides is kept, so a pull never wipes what this phone sent.
 */
export function mergePulled(local, entry) {
  if (!entry?.card) return local ?? null;
  const server = {
    paid: entry.paid ?? null,
    readyAt: entry.readyAt ?? null,
    rating: entry.rating ?? local?.rating ?? null,
  };
  const messages = mergeMessages(local?.messages, entry.messages ?? entry.card.messages);
  if (!local || entry.rev > (local.rev ?? 0)) {
    const card = entry.card;
    // The server knows photo ids only: keep the pictures this phone already holds.
    const mine = new Map((local?.photos ?? []).map((p) => [p.id, p]));
    const photos = Array.isArray(card.photos) ? card.photos.map((p) => ({ up: true, ...p, ...(mine.get(p.id) ?? {}) })) : undefined;
    return {
      ...card,
      ...(photos ? { photos } : {}),
      ...server,
      id: entry.id,
      customer: { phone: card.customer?.phone ?? '', name: card.customer?.name ?? '' },
      status: entry.status ?? card.status ?? 'taken',
      rev: entry.rev,
      backedUpRev: entry.rev,
      messages,
    };
  }
  return { ...local, ...server, messages, backedUpRev: Math.max(local.backedUpRev ?? 0, entry.rev) };
}

/**
 * What the customer still owes: total minus advance, minus what they reported paying by
 * link (rec.paid, from the server) and what the tailor collected at the counter
 * (rec.collected). Null when nothing is priced.
 */
export function dueOf(rec) {
  const { balance } = moneyOf(rec);
  if (balance == null) return null;
  const paid = isNum(rec?.paid?.amount) ? rec.paid.amount : 0;
  const collected = isNum(rec?.collected) ? rec.collected : 0;
  return Math.max(0, round2(balance - paid - collected));
}

/** Wait before trying a message again: 15 s, 30 s, 1 min ... up to 10 minutes. */
export function retryAfter(tries) {
  return Math.min(15000 * 2 ** Math.max(0, tries), 600000);
}

/** Pending messages that may go now, oldest first. One that must wait holds back the ones after it. */
export function duePending(list, now) {
  const sorted = [...(list ?? [])].sort((a, b) => (a.key ?? 0) - (b.key ?? 0));
  const out = [];
  for (const p of sorted) {
    if ((p.nextAt ?? 0) > now) break;
    out.push(p);
  }
  return out;
}

/** A short text of the money for the screen and the receipt: "Total ₹1,300 · Advance ₹500 · Balance ₹800". */
export function moneyLine(card, lang = 'en') {
  const { total, advance, balance } = moneyOf(card);
  const hi = String(lang).startsWith('hi');
  const parts = [];
  if (total != null) parts.push(`${hi ? 'कुल' : 'Total'} ${formatMoney(total)}`);
  if (advance != null) parts.push(`${hi ? 'एडवांस' : 'Advance'} ${formatMoney(advance)}`);
  if (balance != null) parts.push(`${hi ? 'बाकी' : 'Balance'} ${formatMoney(balance)}`);
  return parts.join(' · ');
}

/** "Shirt ×2" style label of an item. */
export function itemLabel(item, lang = 'en') {
  const name = garmentLabel(item?.garment)[String(lang).startsWith('hi') ? 'hi' : 'en'];
  return item?.qty > 1 ? `${name} ×${item.qty}` : name;
}

/**
 * The Orders tab order: late orders first, then still being stitched (earliest date
 * first, undated last), then ready, then delivered (latest change first). today is
 * 'YYYY-MM-DD' on the phone's own calendar. Returns a new array.
 */
export function sortOrders(list, today) {
  const ymd = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  const stage = (r) => (r.status === 'ready' ? 1 : r.status === 'delivered' ? 2 : 0);
  // Always a boolean, so an undated order compares equal to an order that is not late.
  const late = (r) => stage(r) === 0 && ymd(r.promisedDate) !== null && ymd(r.promisedDate) < today;
  const when = (r) => String(r.statusAt || r.updatedAt || r.createdAt || '');
  return [...(list ?? [])].sort((a, b) => {
    const la = late(a); const lb = late(b);
    if (la !== lb) return la ? -1 : 1;
    const sa = stage(a); const sb = stage(b);
    if (sa !== sb) return sa - sb;
    if (sa === 0) return (ymd(a.promisedDate) || '9999').localeCompare(ymd(b.promisedDate) || '9999') || (b.serial ?? 0) - (a.serial ?? 0);
    return when(b).localeCompare(when(a)) || (b.serial ?? 0) - (a.serial ?? 0);
  });
}

export { formatValue };
