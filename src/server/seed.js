// Invented people so the first screen is not blank and "same as last time" works at once.
const day = (n) => new Date(Date.UTC(2026, 10, n, 9)).toISOString();

const SAMPLES = [
  {
    customer: { phone: '9876543210', name: 'Ramesh (sample)' },
    orders: [
      {
        garment: 'shirt', unit: 'in', deliveryDate: '2026-11-20', notes: ['full sleeve'],
        measurements: { chest: 40, waist: 34, shoulder: 17.5, sleeve: 24, length: 29, neck: 15 },
        createdAt: day(10),
      },
      {
        garment: 'pant', unit: 'in', deliveryDate: '2026-11-20', notes: ['double pleat'],
        measurements: { waist: 34, hip: 40, length: 41, thigh: 24, knee: 17, bottom: 15, inseam: 31 },
        createdAt: day(10),
      },
    ],
  },
  {
    customer: { phone: '9123456780', name: 'Sunita (sample)' },
    orders: [
      {
        garment: 'shirt', unit: 'in', deliveryDate: null, notes: [],
        measurements: { chest: 36, waist: 31, shoulder: 15, sleeve: 22.5, length: 26, neck: 13.5 },
        createdAt: day(12),
      },
    ],
  },
];

export function seed(store) {
  for (const { customer, orders } of SAMPLES) {
    for (const o of orders) {
      const { createdAt, ...order } = o;
      store.createOrder({ customer, ...order }, createdAt);
    }
  }
}
