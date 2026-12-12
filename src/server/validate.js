export const GARMENTS = ['shirt', 'kurta', 'pant', 'blouse', 'salwar', 'kameez'];

// extra: more JSON fields for the error answer, e.g. { triesLeft: 3 }. index.js adds
// them next to `error`, so the screen can say how many tries are left.
export class HttpError extends Error {
  constructor(status, message, extra = null) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const bad = (message) => new HttpError(400, message);

/** A real YYYY-MM-DD day: "2026-02-31" and "2026-13-01" are not. */
export function isCalendarDate(v) {
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// Accepts "98765 43210", "098765 43210", "+91 98765-43210" and similar; stores 10 digits.
export function normalizePhone(value) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1); // 098765 43210
  return /^\d{10}$/.test(digits) ? digits : null;
}

export function parseOrder(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Body must be a JSON object');

  const phone = normalizePhone(body.customer?.phone);
  if (!phone) throw bad('customer.phone must be a 10-digit number');
  const name = body.customer?.name ?? '';
  if (typeof name !== 'string' || name.length > 100) throw bad('customer.name must be text up to 100 characters');

  if (!GARMENTS.includes(body.garment)) throw bad(`garment must be one of: ${GARMENTS.join(', ')}`);

  const unit = body.unit ?? 'in';
  if (unit !== 'in' && unit !== 'cm') throw bad('unit must be "in" or "cm"');

  const m = body.measurements;
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw bad('measurements must be an object');
  const measurements = {};
  for (const [field, value] of Object.entries(m)) {
    if (!/^[A-Za-z]{1,30}$/.test(field)) throw bad(`Invalid measurement name: ${field}`);
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1000) {
      throw bad(`Measurement "${field}" must be a positive number`);
    }
    measurements[field] = value;
  }

  const deliveryDate = body.deliveryDate ?? null;
  if (deliveryDate !== null && !isCalendarDate(deliveryDate)) {
    throw bad('deliveryDate must be YYYY-MM-DD or null');
  }

  const notes = body.notes ?? [];
  if (!Array.isArray(notes) || notes.length > 50 || notes.some((n) => typeof n !== 'string' || n.length > 500)) {
    throw bad('notes must be a list of short texts');
  }

  return { customer: { phone, name: name.trim() }, garment: body.garment, unit, measurements, deliveryDate, notes };
}
