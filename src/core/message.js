/**
 * The WhatsApp text that goes with the customer's card after measuring (the receipt), and
 * the later "ready" and "thank you" texts (readyMessage, thanksMessage) in the same shape.
 *
 * One builder for every place that writes it: the server's messages route, the phone's
 * offline fallback and the share sheet on the wrap-up screen. Formatted with WhatsApp's
 * markers (*bold*), English or Hindi:
 *
 *   Hi Ramesh,
 *   your order is booked at *Sharma Tailors*.
 *
 *   Shirt × 2, Trousers
 *   Ready by *Fri 18 Dec*
 *   Balance *₹800*            (or *Paid in full*)
 *
 *   Your sizes are saved, so next time is quicker.
 *   https://…/r/<token>
 *
 * Lines with nothing to say are left out. The text never says that anything is attached.
 * Pure: no I/O. The browser loads it too.
 */
import { garmentLabel } from './garments.js';
import { itemsOf, formatMoney } from './order.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Names the customer reads, where they differ from the card's own garment names.
const NAMES = {
  en: { pant: 'Trousers' },
  hi: {},
};
const DAYS = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  hi: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'],
};
const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
};

const langOf = (lang) => (String(lang ?? '').startsWith('hi') ? 'hi' : 'en');

/** "Shirt", "Trousers", "शर्ट". */
export function garmentName(garment, lang = 'en') {
  const l = langOf(lang);
  return NAMES[l][garment] ?? garmentLabel(garment)[l];
}

/** "Shirt × 2, Trousers": one entry per garment, pieces added up, in card order. */
export function garmentList(card, lang = 'en') {
  const counts = new Map();
  for (const it of itemsOf(card)) counts.set(it.garment, (counts.get(it.garment) ?? 0) + it.qty);
  return [...counts].map(([g, n]) => `${garmentName(g, lang)}${n > 1 ? ` × ${n}` : ''}`).join(', ');
}

/** "Fri 18 Dec" (or "शुक्र 18 दिसंबर") from YYYY-MM-DD, read as a calendar day. */
export function shortDay(ymd, lang = 'en') {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd ?? ''));
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (Number.isNaN(d.getTime())) return '';
  const l = langOf(lang);
  return `${DAYS[l][d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[l][d.getUTCMonth()]}`;
}

/** First name for the greeting, without "(sample)". Empty when unknown. */
export function firstNameOf(card) {
  const name = String(card?.customer?.name ?? '').replace(/\([^)]*\)/g, ' ').trim();
  return name.split(/\s+/)[0] ?? '';
}

/**
 * Money as the customer sees it. Price is per piece; total = Σ price × qty (null when nothing
 * is priced). Paid = advance + anything else already received (reported or collected).
 * @returns {{ total:number|null, paid:number, balance:number|null, paidInFull:boolean }}
 */
export function customerMoney(card, alsoPaid = 0) {
  const priced = itemsOf(card).filter((it) => isNum(it.price));
  const total = priced.length ? priced.reduce((a, it) => a + it.price * it.qty, 0) : null;
  const paid = (isNum(card?.advance) ? card.advance : 0) + (isNum(alsoPaid) ? alsoPaid : 0);
  const balance = total == null ? null : Math.max(0, total - paid);
  return { total, paid, balance, paidInFull: total != null && total > 0 && balance === 0 };
}

const WORDS = {
  en: {
    hi: (n) => (n ? `Hi ${n},` : 'Hi,'),
    booked: (s) => `your order is booked at *${s}*.`,
    ready: (d) => `Ready by *${d}*`,
    balance: (a) => `Balance *${a}*`,
    paid: '*Paid in full*',
    sizes: 'Your sizes are saved, so next time is quicker.',
  },
  hi: {
    hi: (n) => (n ? `नमस्ते ${n},` : 'नमस्ते,'),
    booked: (s) => `*${s}* में आपका ऑर्डर बुक हो गया है।`,
    ready: (d) => `*${d}* तक तैयार`,
    balance: (a) => `बाकी *${a}*`,
    paid: '*पूरा भुगतान हो गया*',
    sizes: 'आपके नाप सेव हैं, अगली बार और जल्दी होगा।',
  },
};

// The "ready" and "thank you" texts, in the same shape as the receipt.
const LATER = {
  en: {
    ready: (s) => `your order is ready at *${s}*.`,
    readyPay: 'Pay online here, or at the shop:',
    readyLink: 'Your order:',
    thanks: (s) => `thank you for collecting your order from *${s}*.`,
    thanksPay: 'How did it go? Tell us in three taps, and pay online here:',
    thanksRate: 'How did it go? Tell us in three taps:',
  },
  hi: {
    ready: (s) => `*${s}* में आपका ऑर्डर तैयार है।`,
    readyPay: 'यहाँ ऑनलाइन या दुकान पर पैसे दे सकते हैं:',
    readyLink: 'आपका ऑर्डर:',
    thanks: (s) => `*${s}* से ऑर्डर लेने के लिए धन्यवाद।`,
    thanksPay: 'कैसा लगा? तीन टैप में बताइए, और यहाँ ऑनलाइन पैसे दें:',
    thanksRate: 'कैसा लगा? तीन टैप में बताइए:',
  },
};

/**
 * The receipt text.
 * @param {{ shopName:string, card:object, link?:string, lang?:string, alsoPaid?:number }} o
 *   card: a stored record or the server's card (items, advance, promisedDate or deliveryDate, customer)
 * @returns {string}
 */
export function receiptMessage({ shopName, card, link = '', lang = 'en', alsoPaid = 0 }) {
  const l = langOf(lang);
  const w = WORDS[l];
  const lines = [w.hi(firstNameOf(card)), w.booked(String(shopName ?? '').trim() || 'tapetalk'), ''];
  const list = garmentList(card, l);
  if (list) lines.push(list);
  const day = shortDay(card?.promisedDate ?? card?.deliveryDate, l);
  if (day) lines.push(w.ready(day));
  const money = customerMoney(card, alsoPaid);
  if (money.paidInFull) lines.push(w.paid);
  else if (money.balance != null) lines.push(w.balance(formatMoney(money.balance)));
  if (lines.at(-1) === '') lines.pop();
  lines.push('', w.sizes);
  if (link) lines.push(link);
  return lines.join('\n');
}

/**
 * The "ready" text, when the tailor marks the order ready:
 *
 *   Hi Ramesh,
 *   your order is ready at *Sharma Tailors*.
 *
 *   Shirt × 2, Trousers
 *   Balance *₹800*            (or *Paid in full*)
 *
 *   Pay online here, or at the shop:
 *   https://…/r/<token>
 *
 * @param {{ shopName:string, card:object, link?:string, lang?:string, alsoPaid?:number }} o
 */
export function readyMessage({ shopName, card, link = '', lang = 'en', alsoPaid = 0 }) {
  const l = langOf(lang);
  const w = WORDS[l];
  const v = LATER[l];
  const lines = [w.hi(firstNameOf(card)), v.ready(String(shopName ?? '').trim() || 'tapetalk'), ''];
  const list = garmentList(card, l);
  if (list) lines.push(list);
  const money = customerMoney(card, alsoPaid);
  if (money.paidInFull) lines.push(w.paid);
  else if (money.balance != null) lines.push(w.balance(formatMoney(money.balance)));
  if (lines.at(-1) === '') lines.pop();
  if (link) lines.push('', money.balance > 0 ? v.readyPay : v.readyLink, link);
  return lines.join('\n');
}

/**
 * The "thank you" text, when the tailor marks the order delivered: a thank-you, the balance
 * if any is left, and the link to rate (and pay).
 * @param {{ shopName:string, card:object, link?:string, lang?:string, alsoPaid?:number }} o
 */
export function thanksMessage({ shopName, card, link = '', lang = 'en', alsoPaid = 0 }) {
  const l = langOf(lang);
  const w = WORDS[l];
  const v = LATER[l];
  const lines = [w.hi(firstNameOf(card)), v.thanks(String(shopName ?? '').trim() || 'tapetalk')];
  const money = customerMoney(card, alsoPaid);
  if (money.balance > 0) lines.push('', w.balance(formatMoney(money.balance)));
  if (link) lines.push('', money.balance > 0 ? v.thanksPay : v.thanksRate, link);
  return lines.join('\n');
}

/** The one-tap WhatsApp link to a 10-digit Indian number with this text. */
export function waLink(phone, text) {
  const p = String(phone ?? '').replace(/\D/g, '').slice(-10);
  const base = /^\d{10}$/.test(p) ? `https://wa.me/91${p}` : 'https://wa.me/';
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
