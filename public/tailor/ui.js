// Small shared pieces of the tailor app's screens: the wave mark, icons, garment drawings for
// cards and the rail, a toast, and date and money words.
import { ART } from './art.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- the wave mark (logo): a tape that is also a voice wave ---------- */
export const MK = { cy: 29.5, a0: 12, a1: 100, xa: 2, xb: 110, A: 22, sw: 6.5 };

export function waveY(x, amp = 1, ph = 0) {
  if (x <= MK.a0 || x >= MK.a1) return MK.cy;
  const u = (x - MK.a0) / (MK.a1 - MK.a0);
  const s = Math.sin(Math.PI * u);
  const a = typeof amp === 'function' ? amp(u) : amp;
  return MK.cy + MK.A * (0.18 + 0.82 * s * s) * Math.sin(7 * Math.PI * u + ph) * a;
}

export function waveD(amp = 1, { xa = MK.xa, xb = MK.xb, n = 160, ph = 0 } = {}) {
  if (xb - xa < 0.02) return `M${xa.toFixed(2)} ${MK.cy}L${(xa + 0.01).toFixed(2)} ${MK.cy}`;
  let d = '';
  for (let i = 0; i <= n; i += 1) {
    const x = xa + ((xb - xa) * i) / n;
    d += `${i ? 'L' : 'M'}${x.toFixed(2)} ${waveY(x, amp, ph).toFixed(2)}`;
  }
  return d;
}

let uid = 0;
export const gradDef = (id) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="12" y1="0" x2="100" y2="0"><stop offset="0" stop-color="#747FFF"/><stop offset=".5" stop-color="#F26FA3"/><stop offset="1" stop-color="#FF5A0A"/></linearGradient>`;
export function markSVG(amp = 1) {
  uid += 1;
  const id = `wg${uid}`;
  return `<svg viewBox="0 0 112 56" aria-hidden="true" focusable="false"><defs>${gradDef(id)}</defs><path d="${waveD(amp)}" fill="none" stroke="url(#${id})" stroke-width="${MK.sw}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
const letters = (w) => [...w].map((c) => `<span class="l">${c}</span>`).join('');
export const brandHTML = () => `<div class="brand" role="img" aria-label="tapetalk"><span class="mkw">${markSVG()}</span><span class="word" aria-hidden="true">${letters('tapetalk')}</span></div>`;
export const lettersHTML = letters;

/* ---------- icons ---------- */
export const IC = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/></svg>',
  del: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 6h13a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H10l-7-8z"/><path d="M13.5 11l6 6M19.5 11l-6 6"/></svg>',
  chk: '<svg viewBox="0 0 12 12" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6.3l2.3 2.2 4.7-5"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5.5l6.5 6.5L9 18.5"/></svg>',
  plus: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></svg>',
  ear: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><circle cx="7.2" cy="7" r="3.9"/><rect x="7.6" y="7.6" width="2.7" height="12.2" rx="1.35"/><circle cx="16.8" cy="7" r="3.9"/><rect x="13.7" y="7.6" width="2.7" height="12.2" rx="1.35"/></g><path class="sl" d="M3.5 21.5L20.5 2.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>',
  pause: '<svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6.8v10.4M15 6.8v10.4"/></svg>',
  play: '<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 6.4v11.2l9-5.6z"/></svg>',
  done: '<svg class="i-done" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.2 12.6l3.9 3.9 7.7-8.6"/></svg>',
  tick: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.6 6.3l2.3 2.3 4.6-5"/></svg>',
  x: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14"/></svg>',
  wa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.2a9.8 9.8 0 0 0-8.4 14.8L2.3 21.7l4.8-1.3A9.8 9.8 0 1 0 12 2.2zm0 1.8a8 8 0 1 1-4.1 14.9l-.3-.2-2.8.8.8-2.7-.2-.3A8 8 0 0 1 12 4zm-3.3 3.9c-.2 0-.5 0-.7.3-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.2 5 4.3 2.5 1 3 .8 3.5.7.6-.1 1.8-.7 2-1.4.3-.7.3-1.3.2-1.4l-.5-.3-1.8-.9c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2-1.3-.8-.7-1.3-1.5-1.4-1.8-.2-.2 0-.4.1-.5l.4-.4.3-.4v-.5l-.8-2c-.2-.5-.4-.5-.6-.5z"/></svg>',
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="f" d="M3.6 10.4 12 3.6l8.4 6.8v8.8a1.6 1.6 0 0 1-1.6 1.6h-4.1v-5.6a.9.9 0 0 0-.9-.9h-3.6a.9.9 0 0 0-.9.9v5.6H5.2a1.6 1.6 0 0 1-1.6-1.6z"/></svg>',
  orders: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="f" d="M5.5 3.4h13v17.4l-2.17-1.45-2.16 1.45L12 19.35l-2.17 1.45-2.16-1.45L5.5 20.8z"/><path d="M9 8.2h6M9 11.7h6M9 15.2h3.6"/></svg>',
  customers: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="f" cx="9" cy="8.2" r="3.4"/><path class="f" d="M2.8 19.8c0-3.5 2.8-5.9 6.2-5.9s6.2 2.4 6.2 5.9"/><path d="M15.4 4.9a3.1 3.1 0 0 1 0 6.1M17.6 14.3c2.2.6 3.6 2.6 3.6 5.5"/></svg>',
  // A tape measure: the round case with its hub, and the tape pulled out with its marks.
  measure: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="f" cx="9.4" cy="10.4" r="6.6"/><circle cx="9.4" cy="10.4" r="2"/><path d="M9.4 17h11.4v-3.7h-5.5"/><path d="M13.6 17v-1.7M16.4 17v-1.7M19.2 17v-1.7"/></svg>',
  shop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="f" d="M4.3 10.9v9.3h15.4v-9.3"/><path class="f" d="M2.6 8.6 4.2 3.8h15.6l1.6 4.8a2.2 2.2 0 0 1-4.7 0 2.2 2.2 0 0 1-4.7 0 2.2 2.2 0 0 1-4.7 0 2.2 2.2 0 0 1-4.7 0z"/><path d="M9.6 20.2v-5h4.8v5"/></svg>',
  // wrap-up, Orders and the Order screen (from the approved prototypes)
  minus: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3.5 8h9"/></svg>',
  plusS: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 7.5h3l1.6-2.3h5.8l1.6 2.3h3A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5V9a1.5 1.5 0 0 1 1.5-1.5z"/><circle cx="12" cy="13.4" r="3.6"/></svg>',
  xs: '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2 2l6 6M8 2L2 8"/></svg>',
  plane: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.2 2.8 10.4 13.6"/><path d="M21.2 2.8 14.4 21l-4-7.4-7.4-4z"/></svg>',
  lines: '<svg class="lines" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>',
  dn: '<svg class="dn" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 9.5L12 15l5.5-5.5"/></svg>',
  sx: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.6 3.5h2.6l1.5 4-2 1.4a11 11 0 0 0 6.4 6.4l1.4-2 4 1.5v2.6a2.1 2.1 0 0 1-2.3 2.1A16.6 16.6 0 0 1 4.5 5.8 2.1 2.1 0 0 1 6.6 3.5z"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.6a8.4 8.4 0 0 0-7.3 12.6L3.6 20.4l4.3-1.1A8.4 8.4 0 1 0 12 3.6z"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.75 5.9 6.45.75-4.78 4.4 1.27 6.38L12 16.85l-5.69 3.18 1.27-6.38L2.8 9.25l6.45-.75z"/></svg>',
  // My shop rows: thin-line icons
  shopLine: '<svg class="ri" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.4 10.6v9.4h15.2v-9.4"/><path d="M3 8.4 4.6 4h14.8L21 8.4a2.25 2.25 0 0 1-4.5.3 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0A2.25 2.25 0 0 1 3 8.4z"/><path d="M9.6 20v-5h4.8v5"/></svg>',
  rupee: '<svg class="ri" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 4.5h11M6.5 9h11"/><path d="M9 4.5c5.6 0 5.6 9 0 9H6.8l8 7"/></svg>',
  globe: '<svg class="ri" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2M12 3.4c2.6 2.4 3.8 5.3 3.8 8.6s-1.2 6.2-3.8 8.6c-2.6-2.4-3.8-5.3-3.8-8.6S9.4 5.8 12 3.4z"/></svg>',
  speaker: '<svg class="ri" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.6 9.3h3.3l4.8-4v13.4l-4.8-4H3.6z"/><path d="M15 9.4a3.8 3.8 0 0 1 0 5.2M17.6 6.9a7.3 7.3 0 0 1 0 10.2"/></svg>',
  okc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 12.5l3.6 3.6 7.4-8.2"/></svg>',
};

/* ---------- garment drawings ---------- */
// The kameez has no drawing of its own; it is drawn as a kurta.
export const artOf = (g) => ART[g] ?? ART[g === 'kameez' ? 'kurta' : 'shirt'];

export function garmentSVG(id) {
  const a = artOf(id);
  const vb = a.vb;
  const parts = a.parts.filter((p) => p.k === 'o' || p.k === 'l').map((p) => `<path class="${p.k}" d="${p.d}"/>`).join('');
  const bt = (a.buttons || []).map(([x, y]) => `<circle class="bt" cx="${x}" cy="${y}" r="15"/>`).join('');
  return `<svg viewBox="${vb[0]} ${vb[1]} ${vb[2] - vb[0]} ${vb[3] - vb[1]}" aria-hidden="true" focusable="false">${parts}${bt}</svg>`;
}
export const miniHTML = (gs) => `<span class="mini ${gs.length > 1 ? 'two' : 'one'}" aria-hidden="true">${gs.slice(0, 2).map(garmentSVG).join('')}</span>`;

export function railIconSVG(g) {
  const a = artOf(g);
  const vb = a.vb;
  const d = a.parts.filter((p) => p.ic).map((p) => `<path d="${p.d}"/>`).join('');
  return `<svg viewBox="${vb[0]} ${vb[1]} ${vb[2] - vb[0]} ${vb[3] - vb[1]}" aria-hidden="true">${d}</svg>`;
}

/* ---------- toast: one line at the bottom, for a moment ---------- */
let toastTimer = null;
export function toast(msg, ms = 2400) {
  const el = document.getElementById('toast');
  if (!el || !msg) return;
  el.textContent = msg;
  el.classList.remove('act');
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}
// A toast with one button ("Undo"); the button works until the toast goes.
export function toastAction(msg, label, fn, ms = 5000) {
  const el = document.getElementById('toast');
  if (!el || !msg) return;
  el.textContent = '';
  const span = document.createElement('span');
  span.textContent = msg;
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.addEventListener('click', () => { el.classList.remove('show'); clearTimeout(toastTimer); fn(); }, { once: true });
  el.append(span, b);
  el.classList.add('show', 'act');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/* ---------- dates and money ---------- */
export function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dayStart(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
export function parseYmd(s) { return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : null; }
export function daysBetween(a, b) { return Math.round((dayStart(b) - dayStart(a)) / 86400000); }
export const rupees = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
export const prettyPhone = (p) => (p && p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : (p || ''));
/**
 * The ten digits of a phone number typed or pasted into a +91 field: "+91 55500 12345",
 * "91-55500-12345", "0 55500 12345" all give "5550012345". A leading 91 (or 0091) is
 * dropped only when more than ten digits were given with it, a leading 0 only from eleven.
 */
export function phoneTen(text) {
  let d = String(text ?? '').replace(/\D/g, '');
  if (d.length >= 14 && d.startsWith('0091')) d = d.slice(4);
  else if (d.length >= 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.slice(0, 10);
}
export function digitsOf(text) {
  let d = String(text || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  return d;
}

/* ---------- small rules behind the screens (checked in test/core/tailor-flow.test.js) ---------- */
const hasSizes = (it) => Object.values(it?.measurements || {}).some((v) => typeof v === 'number');

/**
 * Garments on a card that were only tapped: no sizes and no price. They are dropped when the
 * tailor leaves Measure or taps Done, highest index first, so each removal keeps the others'
 * places. A card where every garment is blank keeps them (there is nothing else to keep).
 */
export function blankItems(items = []) {
  const blank = items.map((it, i) => (hasSizes(it) || it.price != null ? -1 : i)).filter((i) => i >= 0);
  return blank.length && blank.length < items.length ? blank.sort((a, b) => b - a) : [];
}

/**
 * The Ready-by day strip: the next ten days, the chosen day when it is later, and a few days
 * after the chosen one. Sorted, each day once, never a day before today.
 * Returns 'YYYY-MM-DD' strings.
 */
export function readyDays(today, ready = null) {
  const t0 = new Date(today); t0.setHours(0, 0, 0, 0);
  const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const keys = new Set(Array.from({ length: 10 }, (_, i) => ymd(plus(t0, i + 1))));
  const rd = parseYmd(ready);
  if (rd && rd >= t0) keys.add(ready);
  const list = [...keys].sort();
  const at = list.indexOf(ready);
  while (at >= 0 && list.length < at + 6) list.push(ymd(plus(parseYmd(list.at(-1)), 1)));
  return list;
}

/** A day before today cannot be the ready-by day. */
export const pastDay = (date, today = new Date()) => {
  const d = parseYmd(date);
  const t0 = new Date(today); t0.setHours(0, 0, 0, 0);
  return Boolean(d) && d < t0;
};

/** An advance larger than the bill's total is refused (it would read "Paid in full"). */
export function advanceTooBig(advance, total) {
  return Number.isFinite(advance) && Number.isFinite(total) && advance > total;
}

/** Orders search: a typed phone number matches however it was typed (+91, spaces, dashes). */
export function phoneMatches(stored, q) {
  const d = phoneTen(q);
  return d.length >= 3 && String(stored || '').includes(d);
}

/**
 * Home's figures. Work still to finish is the orders being made (taken); a ready order is
 * finished work. Money to collect is every balance still owed, delivered orders included.
 */
export function homeWork(cards = [], dueOf = () => 0) {
  return {
    making: cards.filter((r) => r.status !== 'ready' && r.status !== 'delivered'),
    collect: cards.reduce((s, r) => s + Math.max(0, dueOf(r) ?? 0), 0),
  };
}

/** "Measure again" changes the order itself only while it is being made; otherwise a new order starts. */
export const measuresInPlace = (rec) => (rec?.status ?? 'taken') === 'taken';

/** A delivered order with money still owed can still be marked paid at the counter. */
export const canCollect = (rec, dueOf) => rec?.status === 'delivered' && (dueOf(rec) ?? 0) > 0;

/** Screens a reload may come back to (the main tabs); anything else opens Home. */
const TOP = new Set(['home', 'orders', 'customers', 'shop']);
export const restorable = (name) => (TOP.has(name) ? name : null);
