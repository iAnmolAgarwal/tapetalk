// Noise and self-hearing checks for voice mode (public/voice/noise.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { junkKind, echoOf, clean } from '../../public/voice/noise.js';

test('fillers and stray words are noise', () => {
  for (const t of ['Hello.', 'hello', 'hi', 'Hmm...', 'uh', 'um', 'okay', 'OK', 'Thank you.', 'thank you', 'हम्म', 'अच्छा', 'हाँ जी', '.', '?!', 'a', 'Oh.', 'ठीक है']) {
    assert.equal(junkKind(t), 'junk', t);
  }
});

test('real requests are not noise', () => {
  for (const t of ['where is my order', 'kitna dena hai', 'मेरा ऑर्डर कहाँ है', 'orders', 'show my sizes', 'call', 'naap', 'hello where is my order']) {
    assert.equal(junkKind(t), null, t);
  }
});

test('a yes or no counts when a question is waiting', () => {
  assert.equal(junkKind('haan', { pending: true }), null);
  assert.equal(junkKind('okay', { pending: true }), null);
  assert.equal(junkKind('नहीं', { pending: true }), null);
  assert.equal(junkKind('हाँ जी', { pending: true }), null);
  assert.equal(junkKind('haan'), 'junk', 'with nothing asked, "haan" is noise');
  assert.equal(junkKind('nahi'), 'junk');
  assert.equal(junkKind('nahi', { pending: true }), null);
  assert.equal(junkKind('hmm', { pending: true }), 'junk');
});

test('digits count on a number step', () => {
  assert.equal(junkKind('5', { expectDigits: true }), null);
  assert.equal(junkKind('nine eight', { expectDigits: true }), null);
  assert.equal(junkKind('पाँच', { expectDigits: true }), null);
  assert.equal(junkKind('5'), 'junk');
});

test('a greeting is greeted back only as the very first thing said', () => {
  assert.equal(junkKind('Hello!', { first: true }), 'greeting');
  assert.equal(junkKind('नमस्ते', { first: true }), 'greeting');
  assert.equal(junkKind('hmm', { first: true }), 'junk');
  assert.equal(junkKind('Hello!'), 'junk');
});

test('the app hearing itself is dropped, in either script', () => {
  const recent = ['Would you like to see your orders, or find a tailor near you?', 'ये रहे आपके ऑर्डर। आप पूछ सकते हैं कि ऑर्डर कहाँ तक पहुँचा।'];
  assert.equal(echoOf('see your orders or find a tailor', recent), true, 'a run of its words');
  assert.equal(echoOf('would you like to see', recent), true);
  assert.equal(echoOf('find a tailor near you would', recent), true, 'mostly its words');
  assert.equal(echoOf('आप पूछ सकते हैं', recent), true);
  assert.equal(echoOf('where is my kurta', recent), false);
  // Real questions that share words with what the app just offered are not echoes.
  const offer = ['Here are your orders. You can ask me where an order is, or how much is left to pay.'];
  assert.equal(echoOf('where is my order', offer), false);
  assert.equal(echoOf('how much do I have to pay', offer), false);
  assert.equal(echoOf('pay now', offer), false);
  assert.equal(echoOf('how much is left to pay', offer), true, 'a run of its words is');
  assert.equal(echoOf('kitna dena hai', recent), false);
  assert.equal(echoOf('orders', recent), false, 'one word is never an echo');
  assert.equal(echoOf('anything', []), false);
});

test('clean strips punctuation in both scripts', () => {
  assert.equal(clean('Hello, World!  ।'), 'hello world');
  assert.equal(clean('“हाँ”।'), 'हाँ');
});

test('short Hindi words with vowel signs are words, not noise', () => {
  for (const t of ['हिंदी', 'तीस', 'बीस']) assert.equal(junkKind(t), null, t);
  for (const t of ['हाँ', 'है', 'जी']) assert.equal(junkKind(t), 'junk', t);
});
