// What a card means to its customer: items, money and the WhatsApp texts (plan 8.2).
// Pure functions over the decrypted card JSON. The receipt text itself comes from
// src/core/message.js, the same builder the phone uses.
import { receiptMessage, readyMessage, thanksMessage } from '../core/message.js';

const IST = 'Asia/Kolkata';

/** The card's garments as items. An older card with only top-level fields counts as one item. */
export function itemsOf(card) {
  if (Array.isArray(card.items) && card.items.length) return card.items;
  if (card.garment) {
    return [{ garment: card.garment, qty: 1, unit: card.unit ?? 'in', measurements: card.measurements ?? {}, notes: card.notes ?? [], price: card.price ?? null }];
  }
  return [];
}

/**
 * Money for the customer. Total is the sum of priced lines (price is per line, as the
 * tailor said it); null when no line has a price. Paid is the advance plus anything the
 * customer reported paying by link plus what the tailor collected at the counter
 * (card.collected). Balance is null without a total. Same sum as core dueOf().
 */
export function moneyOf(card, reportedPaid = null) {
  const priced = itemsOf(card).filter((i) => typeof i.price === 'number');
  const total = priced.length ? priced.reduce((a, i) => a + i.price * (i.qty ?? 1), 0) : null;
  const advance = typeof card.advance === 'number' ? card.advance : null;
  const reported = typeof reportedPaid === 'number' ? reportedPaid : 0;
  const collected = typeof card.collected === 'number' ? card.collected : 0;
  const paid = advance === null && !reported && !collected ? null : (advance ?? 0) + reported + collected;
  const balance = total === null ? null : Math.max(0, total - (paid ?? 0));
  return { total, advance, paid, balance };
}

export const rupees = (n) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const plural = (garment, n) => (n > 1 && !/[sz]$/.test(garment) ? `${garment}s` : garment);

/** "1 shirt, 1 pant" */
export function orderLine(items) {
  const counts = new Map();
  for (const i of items) counts.set(i.garment, (counts.get(i.garment) ?? 0) + (Number.isInteger(i.qty) ? i.qty : 1));
  return [...counts].map(([g, n]) => `${n} ${plural(g, n)}`).join(', ');
}

/** First name for the greeting, without the "(sample)" label. Empty when unknown. */
export function firstName(card) {
  const name = String(card.customer?.name ?? '').replace(/\(sample\)/i, '').trim();
  return name.split(/\s+/)[0] ?? '';
}

/** "Sat 13 Dec 2026, 4:05 pm" in India time. */
export function stamp(ms) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: IST, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
  }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return `${parts.weekday} ${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${String(parts.dayPeriod).toLowerCase()}`;
}

/** "Fri 18 Dec" from YYYY-MM-DD. */
export function shortDate(ymd) {
  if (!ymd) return '';
  const d = new Date(`${ymd}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(d).replace(',', '');
}

/**
 * The WhatsApp text for one message kind. Lines with no value are left out.
 * shop: { name, area }. link: the full https link to /r/<token>. lang: 'en' or 'hi'
 * (every kind, built by src/core/message.js).
 */
export function messageText(kind, { shop, card, link, reportedPaid = null, lang = 'en' }) {
  const collected = typeof card?.collected === 'number' ? card.collected : 0;
  const o = { shopName: shop.name, card, link, lang, alsoPaid: (reportedPaid ?? 0) + collected };
  if (kind === 'ready') return readyMessage(o);
  if (kind === 'delivered') return thanksMessage(o);
  // A receipt sent again later says what is still owed today, counter collection included.
  return receiptMessage(o);
}
