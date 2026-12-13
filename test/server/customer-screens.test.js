// Guards on customer screen code that has no server side: a failed "I've paid" says so,
// "I've paid" comes back when a raised bill leaves a balance, and a denied location does
// not claim the fallback area is the customer's. (Checked on screen in headless Chrome too.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (f) => readFileSync(new URL(`../../public/customer/${f}`, import.meta.url), 'utf8');

test('pay sheet: a failed "I\'ve paid" shows a line in both languages and keeps the button', () => {
  const words = src('words.js');
  assert.ok(words.includes("paidError: 'Could not send this to the shop. Try again.'"));
  assert.ok(words.includes("paidError: 'दुकान को नहीं भेजा जा सका। फिर कोशिश कीजिए।'"));
  const js = src('order.js');
  assert.match(js, /<p class="sub perr" role="alert" hidden><\/p>/);
  assert.match(js, /else payErr = true;/);
  assert.match(js, /pe\.hidden = !\(payErr \|\| copyFail\) \|\| !due\(\);/);
  assert.doesNotMatch(js, /catch \{ \/\* stays as it was/, 'no silent catch on the paid report');
  // The error line uses the rating sheet's error style.
  assert.match(src('customer.css'), /\.v-order \.sheet \.rerr,\.v-order \.sheet \.perr\{color:var\(--crimson\)/);
});

test('pay sheet: "I\'ve paid" shows whenever a balance is left, even after an earlier report', () => {
  const js = src('order.js');
  assert.match(js, /ip\.hidden = !due\(\);/);
  assert.match(js, /said\.hidden = !data\.order\.paidReport \|\| due\(\) > 0;/);
});

test('find a tailor: a denied location says so and does not say "In your area" for the fallback', () => {
  const js = src('tailors.js');
  const fail = js.slice(js.indexOf('const fail = () => {'), js.indexOf('const geo = '));
  assert.match(fail, /S\.hint = true;/);
  assert.doesNotMatch(fail, /if \(user\) S\.hint = true/);
  assert.match(js, /const sameAreaText = \(\) => \(S\.how === 'default' \? '' : T\(\)\.inArea\);/);
  assert.equal((js.match(/s\.sameArea \? t\.inArea/g) ?? []).length, 0);
});

test('sign-in phone field: long enough for a pasted +91 number, and normalised', () => {
  const js = src('welcome.js');
  assert.match(js, /id="cphone"[^>]*maxlength="20"/);
  assert.match(js, /const d = phoneDigits\(phone\.value\);/);
});

test('pay sheet: "Copied" only when the copy worked; otherwise a line to copy the UPI ID by hand', () => {
  const words = src('words.js');
  assert.ok(words.includes("copyFail: 'Could not copy. Press and hold the UPI ID above to copy it.'"));
  assert.ok(words.includes("copyFail: 'कॉपी नहीं हुआ। ऊपर UPI आईडी को दबाकर रखें और कॉपी करें।'"));
  const js = src('order.js');
  assert.match(js, /copyFail = !ok;/);
  assert.match(js, /if \(ok\) copiedT = setTimeout/);
  assert.match(js, /document\.execCommand\('copy'\)/);
  // Nothing owed and no report to show: the pay sheet closes instead of an empty "₹0".
  assert.match(js, /if \(sheets\.current\?\.id === 'o-pay' && !due\(\) && !data\.order\.paidReport\) sheets\.close\(true\);/);
});

test('sizes sheet: centimetres stay centimetres, two columns that cannot overflow', () => {
  const words = src('words.js');
  assert.match(words, /return unit === 'cm' \? String\(Math\.round\(v \* 10\) \/ 10\) : frac\(v\);/);
  assert.match(src('order.js'), /sizeText\(v, it\.unit\)/);
  assert.doesNotMatch(src('order.js'), /\bfrac\(/);
  assert.match(src('customer.css'), /\.v-order \.szl\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test('words: churidar, petticoat, lehenga and coat have English and Hindi names', () => {
  const words = src('words.js');
  for (const w of ["churidar: { en: 'Churidar', hi: 'चूड़ीदार' }", "petticoat: { en: 'Petticoat', hi: 'पेटीकोट' }",
    "lehenga: { en: 'Lehenga', hi: 'लहंगा' }", "coat: { en: 'Coat', hi: 'कोट' }"]) assert.ok(words.includes(w), w);
  assert.match(src('sizes.js'), /import \{ gName as gNameOf \} from '\.\/words\.js';/);
});

test('session ended: the signed-in screens go to sign-in with one line, and come back', () => {
  assert.match(src('app.js'), /signInAgain\(\) \{/);
  assert.match(src('app.js'), /\/me\/sign-in\?next=\$\{encodeURIComponent\(location\.pathname \+ location\.search\)\}&again=1/);
  for (const f of ['orders.js', 'order.js', 'sizes.js']) assert.match(src(f), /signInAgain/, f);
  const words = src('words.js');
  assert.ok(words.includes("'p.again': 'Please sign in again.'"));
  assert.ok(words.includes("'p.again': 'कृपया फिर से साइन इन करें।'"));
});

test('find a tailor: an empty "all of Bengaluru" says so; a failed load drops the old list', () => {
  const js = src('tailors.js');
  assert.match(js, /\} else if \(S\.list && !L\.length\) \{\n\s+q\.hidden = false; \/\/ no tailor anywhere yet/);
  assert.match(js, /S\.failed = true;\n\s+S\.list = null;/);
});
