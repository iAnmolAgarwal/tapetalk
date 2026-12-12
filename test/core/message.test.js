import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { receiptMessage, readyMessage, thanksMessage, garmentList, customerMoney, shortDay, waLink } from '../../src/core/message.js';

const rec = {
  customer: { phone: '9845012345', name: 'Ramesh Kumar' },
  items: [{ garment: 'shirt', qty: 2, price: 600 }, { garment: 'pant', qty: 1, price: 700 }],
  advance: 500,
  promisedDate: '2026-12-18',
};

describe('receiptMessage', () => {
  test('English: greeting, shop in bold, garments with quantity, date and balance in bold, the link last', () => {
    assert.equal(receiptMessage({ shopName: 'Sharma Tailors', card: rec, link: 'https://x.test/r/abc' }), [
      'Hi Ramesh,',
      'your order is booked at *Sharma Tailors*.',
      '',
      'Shirt × 2, Trousers',
      'Ready by *Fri 18 Dec*',
      'Balance *₹1,400*',
      '',
      'Your sizes are saved, so next time is quicker.',
      'https://x.test/r/abc',
    ].join('\n'));
  });
  test('quantity times price: 2 × 600 + 700 - 500 = 1,400', () => {
    assert.deepEqual(customerMoney(rec), { total: 1900, paid: 500, balance: 1400, paidInFull: false });
  });
  test('paid in full, in English and Hindi', () => {
    const paid = { ...rec, advance: 1900 };
    assert.match(receiptMessage({ shopName: 'S', card: paid }), /\n\*Paid in full\*\n/);
    assert.match(receiptMessage({ shopName: 'S', card: paid, lang: 'hi' }), /\n\*पूरा भुगतान हो गया\*\n/);
    assert.match(receiptMessage({ shopName: 'S', card: rec, alsoPaid: 1400 }), /\*Paid in full\*/);
  });
  test('Hindi', () => {
    assert.equal(receiptMessage({ shopName: 'शर्मा टेलर्स', card: rec, link: 'L', lang: 'hi' }), [
      'नमस्ते Ramesh,',
      '*शर्मा टेलर्स* में आपका ऑर्डर बुक हो गया है।',
      '',
      'शर्ट × 2, पैंट',
      '*शुक्र 18 दिसंबर* तक तैयार',
      'बाकी *₹1,400*',
      '',
      'आपके नाप सेव हैं, अगली बार और जल्दी होगा।',
      'L',
    ].join('\n'));
  });
  test('no name, no price, no date: only what is known; never claims an attachment or a "sent with" line', () => {
    const text = receiptMessage({ shopName: 'S', card: { items: [{ garment: 'blouse', qty: 1 }] }, link: 'L' });
    assert.equal(text, 'Hi,\nyour order is booked at *S*.\n\nBlouse\n\nYour sizes are saved, so next time is quicker.\nL');
    assert.doesNotMatch(text, /attach|sent with|tapetalk/i);
  });
  test('a card built while measuring (deliveryDate) reads the same', () => {
    assert.match(receiptMessage({ shopName: 'S', card: { ...rec, promisedDate: undefined, deliveryDate: '2026-12-21' } }), /Ready by \*Mon 21 Dec\*/);
  });
  test('helpers', () => {
    assert.equal(garmentList({ items: [{ garment: 'kurta', qty: 1 }, { garment: 'kurta', qty: 2 }] }), 'Kurta × 3');
    assert.equal(shortDay('2026-12-18'), 'Fri 18 Dec');
    assert.equal(shortDay('nope'), '');
  });
  test('the wa.me link keeps * markers and line breaks once decoded', () => {
    const text = receiptMessage({ shopName: 'Sharma Tailors', card: rec, link: 'https://x.test/r/abc' });
    const link = waLink('98450 12345', text);
    assert.ok(link.startsWith('https://wa.me/919845012345?text='));
    assert.equal(new URL(link).searchParams.get('text'), text);
    assert.equal(waLink('', ''), 'https://wa.me/');
  });
});

describe('readyMessage and thanksMessage', () => {
  test('ready, English: same shape as the receipt, the link on its own line', () => {
    assert.equal(readyMessage({ shopName: 'Sharma Tailors', card: rec, link: 'https://x.test/r/abc' }), [
      'Hi Ramesh,',
      'your order is ready at *Sharma Tailors*.',
      '',
      'Shirt × 2, Trousers',
      'Balance *₹1,400*',
      '',
      'Pay online here, or at the shop:',
      'https://x.test/r/abc',
    ].join('\n'));
  });
  test('ready, Hindi, paid in full', () => {
    assert.equal(readyMessage({ shopName: 'शर्मा टेलर्स', card: rec, link: 'L', lang: 'hi', alsoPaid: 1400 }), [
      'नमस्ते Ramesh,',
      '*शर्मा टेलर्स* में आपका ऑर्डर तैयार है।',
      '',
      'शर्ट × 2, पैंट',
      '*पूरा भुगतान हो गया*',
      '',
      'आपका ऑर्डर:',
      'L',
    ].join('\n'));
  });
  test('thank you, English with a balance left and Hindi without', () => {
    assert.equal(thanksMessage({ shopName: 'S', card: rec, link: 'L' }),
      'Hi Ramesh,\nthank you for collecting your order from *S*.\n\nBalance *₹1,400*\n\nHow did it go? Tell us in three taps, and pay online here:\nL');
    assert.equal(thanksMessage({ shopName: 'S', card: rec, link: 'L', lang: 'hi', alsoPaid: 1400 }),
      'नमस्ते Ramesh,\n*S* से ऑर्डर लेने के लिए धन्यवाद।\n\nकैसा लगा? तीन टैप में बताइए:\nL');
  });
  test('without a link or a name: no dangling lines, never a "sent with" line', () => {
    const r = readyMessage({ shopName: 'S', card: { items: [{ garment: 'blouse', qty: 1 }] } });
    assert.equal(r, 'Hi,\nyour order is ready at *S*.\n\nBlouse');
    const t = thanksMessage({ shopName: 'S', card: { items: [] } });
    assert.equal(t, 'Hi,\nthank you for collecting your order from *S*.');
    for (const x of [r, t]) assert.doesNotMatch(x, /attach|sent with|tapetalk/i);
  });
});
