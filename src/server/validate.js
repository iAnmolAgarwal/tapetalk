export const GARMENTS = ['shirt', 'kurta', 'pant', 'blouse', 'salwar', 'kameez'];

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const bad = (message) => new HttpError(400, message);

// Accepts "98765 43210", "+91 98765-43210" and similar; stores 10 digits.
export function normalizePhone(value) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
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
  if (deliveryDate !== null && !(typeof deliveryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)
      && !Number.isNaN(Date.parse(deliveryDate)))) {
    throw bad('deliveryDate must be YYYY-MM-DD or null');
  }

  const notes = body.notes ?? [];
  if (!Array.isArray(notes) || notes.length > 50 || notes.some((n) => typeof n !== 'string' || n.length > 500)) {
    throw bad('notes must be a list of short texts');
  }

  return { customer: { phone, name: name.trim() }, garment: body.garment, unit, measurements, deliveryDate, notes };
}
