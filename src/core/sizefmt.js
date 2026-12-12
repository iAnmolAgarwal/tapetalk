/**
 * How the customer's "My sizes" shows a size, a date and the copied text.
 *
 * Pure: no I/O. The browser loads it as /core/sizefmt.js; the server tests use it too.
 *
 * - Inches as the tailor writes them: 24½, 15¼ (quarters and halves as glyphs).
 * - Centimetres: inches x 2.54, rounded to the nearest 0.5.
 * - A size stored in cm and shown in inches is rounded to the nearest quarter inch.
 * - Dates: "3 Nov" (Hindi "3 नवंबर"), with the year when it is not this year.
 */

const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
};

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** 24.5 -> "24½", 15.25 -> "15¼", 0.5 -> "½", 29 -> "29". Other fractions: up to 2 decimals. */
export function inchText(value) {
  if (!isNum(value)) return '';
  const whole = Math.floor(value);
  const frac = Math.round((value - whole) * 100) / 100;
  if (frac === 0) return String(whole);
  if (frac === 1) return String(whole + 1);
  const glyph = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[frac];
  if (glyph) return `${whole || ''}${glyph}`;
  return String(Math.round(value * 100) / 100);
}

/** Inches to centimetres, rounded to the nearest 0.5. */
export const toCm = (inches) => Math.round(inches * 2.54 * 2) / 2;

/** Centimetres to inches, rounded to the nearest quarter. */
export const toIn = (cm) => Math.round((cm / 2.54) * 4) / 4;

/**
 * A size as text in the unit asked for. `from` is the unit the tailor saved it in.
 * showValue(24.5, 'in', 'in') -> "24½"; showValue(40, 'in', 'cm') -> "101.5"; showValue(101.6, 'cm', 'in') -> "40".
 */
export function showValue(value, from = 'in', to = 'in') {
  if (!isNum(value)) return '';
  if (to === 'cm') {
    const cm = from === 'cm' ? Math.round(value * 2) / 2 : toCm(value);
    return String(cm);
  }
  return inchText(from === 'cm' ? toIn(value) : value);
}

/**
 * "3 Nov" / "3 नवंबर" from YYYY-MM-DD (a calendar day), with the year when it is not
 * the year of `today`: "14 Dec 2025". Empty for anything else.
 */
export function dateText(ymd, lang = 'en', today = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd ?? ''));
  if (!m) return '';
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  if (mo < 0 || mo > 11 || d < 1 || d > 31) return '';
  const names = MONTHS[lang === 'hi' ? 'hi' : 'en'];
  const base = `${d} ${names[mo]}`;
  return y === today.getFullYear() ? base : `${base} ${y}`;
}

/**
 * The text "Copy sizes" puts on the clipboard:
 * "Shirt (Agarwal Tailors, 3 Nov): Chest 40, Waist 36, Sleeve 24½ in inches".
 * rows: [{ label, value }] where value is already shown in the chosen unit.
 * unitWords: { in: 'in inches', cm: 'in cm' } in the screen's language.
 */
export function copyText({ garment, shop, date, rows, unit = 'in', unitWords = { in: 'in inches', cm: 'in cm' } }) {
  const head = [shop, date].filter(Boolean).join(', ');
  const list = rows.map((r) => `${r.label} ${r.value}`).join(', ');
  return `${garment}${head ? ` (${head})` : ''}: ${list} ${unitWords[unit === 'cm' ? 'cm' : 'in']}`;
}
