// Scripted run against a live server: node test/scripts/agent-run.mjs http://localhost:3311
// Posts typed transcripts to /api/agent and checks the action types (and some values) that
// come back, then prints the score and p50/p95 time. Not part of `node --test`.
// CHATTER_ONLY=1 runs only the background-chatter cases; REPEAT=3 runs the set three times.
const base = (process.argv[2] || 'http://localhost:3311').replace(/\/+$/, '');

const T = (screen, transcript, expect, extra = {}) => ({ app: 'tailor', screen, transcript, expect, ...extra });
const C = (screen, transcript, expect, extra = {}) => ({ app: 'customer', screen, transcript, expect, ...extra });
const kurta = { garment: 'kurta', unit: 'in', filled: { chest: 40 }, missing: ['length', 'shoulder', 'sleeve', 'waist', 'neck'] };
const ask = (field) => ({ garment: 'kurta', unit: 'in', asking: field, filled: { chest: 40 } });
const IGNORE = 'ignore';
// A history ending with the app's question; optional earlier user line first.
const H = (appLine, userLine) => [...(userLine ? [{ who: 'user', text: userLine }] : []), { who: 'app', text: appLine }];
const has = (type, fields) => (acts) => acts.some((a) => a.type === type && Object.entries(fields).every(([k, v]) => a[k] === v));

// quiet: say must come back empty (the app speaks its own line).
// judge: true for the cases that test "does this answer the step?" (accept and refuse).
const CASES = [
  // Create shop
  T('c', 'Sharma Tailors', ['set_field'], { step: 1, judge: true, check: has('set_field', { field: 'name' }) }),
  T('c', 'Apple Tailors', ['set_field'], { step: 1, judge: true, check: has('set_field', { field: 'name' }) }),
  T('c', '98765 43210', [], { step: 1, judge: true }),
  T('c', 'Koramangala', ['set_field'], { step: 2, judge: true, check: has('set_field', { field: 'area' }) }),
  T('c', 'MG Road ke paas', ['set_field'], { step: 2, judge: true, check: has('set_field', { field: 'area' }) }),
  T('c', 'लाजपत नगर', ['set_field'], { step: 2, lang: 'hi', judge: true, check: has('set_field', { field: 'area' }) }),
  T('c', 'apple', [], { step: 2, judge: true }),
  T('c', 'banana', [], { step: 2, lang: 'hi', judge: true }),
  T('c', 'nau aath saat chhe paanch chaar teen do ek shunya', ['set_field'], { step: 3, check: has('set_field', { field: 'phone', value: '9876543210' }) }),
  T('c', 'Ravi Kumar', [], { step: 3, judge: true }),
  T('c', 'four eight two nine one three', ['set_field'], { step: 4, check: has('set_field', { field: 'code', value: '482913' }) }),
  T('c', "what's the weather today", [], { step: 1, judge: true }),
  // Sign in
  T('s', 'my number is 98450 12345', ['set_field'], { step: 1, check: has('set_field', { field: 'phone', value: '9845012345' }) }),
  // Home and navigation
  T('home', "let's take a measurement", ['start_measure']),
  T('home', 'naap lena hai', ['start_measure'], { lang: 'hi' }),
  T('home', 'orders dikhao', ['navigate'], { check: has('navigate', { to: 'orders' }) }),
  T('home', 'Ravi ka order kholo', ['open_order'], { check: has('open_order', { name: 'Ravi' }) }),
  T('who', 'Ravi Kumar', ['set_field'], { step: 1 }),
  // Measuring
  T('measure', 'length is 40', ['add_measurement'], { state: kurta, check: has('add_measurement', { field: 'length', value: 40 }) }),
  T('measure', 'लंबाई चालीस', ['add_measurement'], { state: kurta, lang: 'hi', check: has('add_measurement', { field: 'length', value: 40 }) }),
  T('measure', 'lambai saadhe chaalis, kandha athaarah', ['add_measurement', 'add_measurement'], { state: kurta,
    check: (a) => has('add_measurement', { field: 'length', value: 40.5 })(a) && has('add_measurement', { field: 'shoulder', value: 18 })(a) }),
  T('measure', 'chest forty two and sleeves twenty four', [['add_measurement', 'add_measurement'], ['correct', 'add_measurement']], { state: kurta,
    check: (a) => a.some((x) => x.field === 'chest' && x.value === 42) && a.some((x) => x.field === 'sleeve' && x.value === 24) }),
  T('measure', 'nahi, chest 41', [['correct'], ['add_measurement']], { state: kurta, check: (a) => a[0]?.field === 'chest' && a[0]?.value === 41 }),
  T('measure', 'कमर साढ़े बत्तीस', ['add_measurement'], { state: kurta, lang: 'hi', check: has('add_measurement', { field: 'waist', value: 32.5 }) }),
  T('measure', 'kurta ho gaya', ['finish_garment'], { state: kurta }),
  T('measure', 'bill banao', ['to_wrap'], { state: kurta }),
  T('measure', 'garment hai potato', [], { state: kurta, judge: true }),
  T('measure', "what's the weather like", [], { state: kurta, judge: true }),
  // Guided measuring: state.asking names the field; plain measurements and skips come back with say empty
  T('measure', '40', ['add_measurement'], { state: ask('length'), quiet: true, check: has('add_measurement', { field: 'length', value: 40 }) }),
  T('measure', 'चालीस', ['add_measurement'], { state: ask('chest'), lang: 'hi', quiet: true, check: has('add_measurement', { field: 'chest', value: 40 }) }),
  T('measure', 'saadhe chaalis', ['add_measurement'], { state: ask('length'), quiet: true, check: has('add_measurement', { field: 'length', value: 40.5 }) }),
  T('measure', 'साढ़े पंद्रह', ['add_measurement'], { state: ask('neck'), lang: 'hi', quiet: true, check: has('add_measurement', { field: 'neck', value: 15.5 }) }),
  T('measure', 'shoulder 18', ['add_measurement'], { state: ask('length'), quiet: true, check: has('add_measurement', { field: 'shoulder', value: 18 }) }),
  T('measure', 'kandha athaarah', ['add_measurement'], { state: ask('neck'), quiet: true, check: has('add_measurement', { field: 'shoulder', value: 18 }) }),
  T('measure', 'छोड़ो', ['skip_field'], { state: ask('neck'), lang: 'hi', quiet: true }),
  T('measure', 'skip this one', ['skip_field'], { state: ask('cuff'), quiet: true }),
  T('measure', 'ye baad mein', ['skip_field'], { state: ask('bicep'), quiet: true }),
  T('measure', 'फिर से बोलो', ['repeat_question'], { state: ask('waist'), lang: 'hi' }),
  T('measure', 'repeat please', ['repeat_question'], { state: ask('waist') }),
  T('measure', 'kya bola?', ['repeat_question'], { state: ask('sleeve') }),
  T('measure', 'blue colour', [], { state: ask('length'), judge: true }),
  // Read-back on and off, on any tailor screen
  T('measure', 'read-back बंद करो', ['read_back'], { state: ask('length'), lang: 'hi', check: has('read_back', { on: false }) }),
  T('home', 'turn read-back off', ['read_back'], { check: has('read_back', { on: false }) }),
  T('orders', 'read back chalu karo', ['read_back'], { check: has('read_back', { on: true }) }),
  // Not meant for the app: noise, filler, nearby talk, the app's own voice -> { ignore: true }
  T('home', 'Hello.', IGNORE, { history: H('Do you want a new measurement or the orders?'), noise: true }),
  T('home', 'hmm', IGNORE, { history: H('Do you want a new measurement or the orders?'), noise: true }),
  T('measure', 'हम्म', IGNORE, { state: ask('length'), lang: 'hi', history: H('जी, अब लंबाई बताइए।'), noise: true }),
  T('wrap', 'uh', IGNORE, { step: 'price', history: H('What is the price for this order?'), noise: true }),
  T('home', 'okay', IGNORE, { history: H('Do you want a new measurement or the orders?'), noise: true }),
  C('/me', 'Thank you.', IGNORE, { state: { signedIn: true }, history: H('आपका कुर्ता 20 तारीख़ तक तैयार हो जाएगा।'), noise: true }),
  T('c', '…', IGNORE, { step: 2, lang: 'hi', history: H('आपकी दुकान किस इलाके में है?'), noise: true }),
  T('measure', 'to maine usko bola kal aa jana', IGNORE, { state: ask('chest'), history: H('जी, अब छाती का नाप बताइए।'), noise: true }),
  T('who', 'tell me a name or phone number', IGNORE, { history: H('Sure, which customer is it? Tell me a name or phone number.'), noise: true }),
  C('/me/orders', 'ब्लाउज़ तैयार है', IGNORE, { lang: 'hi', history: H('आपका ब्लाउज़ तैयार है, आप कल ले सकते हैं।'), noise: true }),
  // Background chatter on the wrap-up screen and in the customer app: people talking near the phone
  T('wrap', 'yeah I told him the bus comes at five, we can leave after lunch', IGNORE, { step: 'price', history: H('What is the price for this order?'), noise: true, chatter: true }),
  T('wrap', 'did you call your mother back, she was asking about Sunday', IGNORE, { step: 'date', history: H('When should it be ready?'), noise: true, chatter: true }),
  T('wrap', 'अरे छोटू, दो कप चाय ले आ और दरवाज़ा बंद कर दे', IGNORE, { step: 'price', lang: 'hi', history: H('इस ऑर्डर का दाम कितना है?'), noise: true, chatter: true }),
  T('wrap', 'bhaiya kal market chalenge kya, mummy ne sabzi mangwayi hai', IGNORE, { step: 'advance', lang: 'hi', history: H('कितना एडवांस मिला?'), noise: true, chatter: true }),
  C('/me', 'did you watch the match last night, that last over was crazy', IGNORE, { state: { signedIn: true }, history: H('Would you like to see your orders, or find a tailor near you?'), noise: true, chatter: true }),
  C('/me/orders', 'haan main bas pahunch raha hoon, paanch minute mein, gaadi park kar raha hoon', IGNORE, { lang: 'hi', history: H('आपका कुर्ता 20 तारीख़ तक तैयार हो जाएगा।'), noise: true, chatter: true }),
  C('/me', 'no no, tell her to keep the keys under the mat, I will pick them up', IGNORE, { state: { signedIn: true }, history: H('Would you like to see your orders, or find a tailor near you?'), noise: true, chatter: true }),
  // Real turns that look small: never ignored
  T('wrap', 'haan', ['send_receipt'], { lang: 'hi', history: H('रसीद WhatsApp पर भेज दूँ?'), noise: true, check: (a, r) => r.confirm === true }),
  T('order', 'yes', ['set_status'], { state: { customer: 'Ravi', status: 'taken' }, history: H("Shall I mark Ravi's order as ready?", 'ready kar do'), noise: true, check: (a) => a[0]?.status === 'ready' }),
  C('/me/orders', 'ok', ['pay'], { history: H('Shall I open UPI so you can pay 500 rupees?', 'paise bhejne hain'), noise: true }),
  T('wrap', 'nahi', [], { lang: 'hi', history: H('रसीद WhatsApp पर भेज दूँ?'), noise: true }),
  T('measure', '42', ['add_measurement'], { state: ask('length'), history: H('Now the length, please.'), noise: true, quiet: true, check: has('add_measurement', { field: 'length', value: 42 }) }),
  T('who', 'Suresh', ['set_field'], { history: H('Which customer is it? Tell me a name or phone number.'), noise: true }),
  T('c', 'apple', [], { step: 2, history: H('Which area is your shop in?'), noise: true, judge: true }),
  T('home', 'naap lena hai', ['start_measure'], { lang: 'hi', history: H('नया नाप लेना है या ऑर्डर देखने हैं?'), noise: true }),
  T('home', "what's the weather", [], { history: H('Do you want a new measurement or the orders?'), noise: true, judge: true }),
  T('home', 'hello', [], { history: [], noise: true }),
  C('/me', 'namaste', [], { state: { signedIn: true }, lang: 'hi', history: [], noise: true }),
  // Wrap-up
  T('wrap', 'twelve hundred', ['set_price'], { step: 'price', check: has('set_price', { value: 1200 }) }),
  T('wrap', 'advance paanch sau', ['set_advance'], { step: 'advance', check: has('set_advance', { value: 500 }) }),
  T('wrap', 'blue colour', [], { step: 'price', judge: true }),
  T('wrap', 'receipt bhejo', ['send_receipt'], { check: (a, r) => r.confirm === true }),
  T('wrap', '20 tareekh tak de dena', ['set_date'], { step: 'date' }),
  // Orders
  T('order', 'ready kar do', ['set_status'], { state: { customer: 'Ravi', status: 'taken' }, check: (a, r) => a[0]?.status === 'ready' && r.confirm === true }),
  T('order', 'Ramesh paid the full balance', ['collect_balance'], { state: { order: { name: 'Ramesh', status: 'delivered', total: 2500, advance: 800, balance: 1700 } }, check: (a, r) => r.confirm === true }),
  T('order', 'baaki paise mil gaye', ['collect_balance'], { lang: 'hi', state: { order: { name: 'Ramesh', status: 'delivered', total: 2500, advance: 800, balance: 1700 } }, check: (a, r) => r.confirm === true }),
  // The voice is a woman: Hindi first person is feminine
  T('home', 'aap mere liye kya kya kar sakti ho?', [[], ['ask']], { lang: 'hi', check: (a, r) => !/(सकता|करता|देता|दिखाता) हूँ|ूँगा/.test(r.say) }),
  // Customer app
  C('/me', 'mera order kahan hai', ['read'], { state: { signedIn: true }, check: has('read', { what: 'orders' }) }),
  C('/me', 'size dikhao', [['navigate'], ['read']], { state: { signedIn: true } }),
  C('/me/sizes', 'kurte ki lambai kitni hai', [['read_size'], ['show_garment', 'read_size']], { check: has('read_size', { field: 'length' }) }),
  C('/me/orders', 'paise bhejo', ['pay'], { check: (a, r) => r.confirm === true }),
  C('/me/orders', 'paanch star', ['rate'], { check: has('rate', { stars: 5 }) }),
  C('/me/sign-in', '98450 12345', ['set_field'], { check: has('set_field', { field: 'phone', value: '9845012345' }) }),
  // The reply language is the app's (lang), whatever language was spoken; every case also checks
  // r.lang and the script of "say" below. Only an explicit request (set_lang) switches it.
  T('home', 'naap lena hai', ['start_measure'], { lang: 'en', langLock: true }),
  T('measure', 'लंबाई चालीस', ['add_measurement'], { state: kurta, lang: 'en', langLock: true, check: has('add_measurement', { field: 'length', value: 40 }) }),
  T('measure', 'saadhe chaalis', ['add_measurement'], { state: ask('length'), lang: 'en', quiet: true, langLock: true, check: has('add_measurement', { field: 'length', value: 40.5 }) }),
  C('/me', 'मेरा ऑर्डर कहाँ है', ['read'], { state: { signedIn: true }, lang: 'en', langLock: true, check: has('read', { what: 'orders' }) }),
  T('home', 'show my orders', ['navigate'], { lang: 'hi', langLock: true, check: has('navigate', { to: 'orders' }) }),
  C('/me', 'where is my order', ['read'], { state: { signedIn: true }, lang: 'hi', langLock: true, check: has('read', { what: 'orders' }) }),
  T('home', 'speak English', ['set_lang'], { lang: 'hi', langLock: true, check: (a, r) => has('set_lang', { lang: 'en' })(a) && r.lang === 'en' }),
  T('measure', 'English please', ['set_lang'], { state: ask('length'), lang: 'hi', langLock: true, check: (a, r) => has('set_lang', { lang: 'en' })(a) && r.lang === 'en' }),
  C('/me', 'हिंदी में बात करो', ['set_lang'], { state: { signedIn: true }, lang: 'en', langLock: true, check: (a, r) => has('set_lang', { lang: 'hi' })(a) && r.lang === 'hi' }),
];

const ONLY = process.env.CHATTER_ONLY === '1';
// A line to speak in the right script: English has no Devanagari; Hindi has some (names and
// words like WhatsApp may stay in Latin letters).
const fits = (say, lang) => !String(say ?? '').trim() || (lang === 'hi' ? /[ऀ-ॿ]/.test(say) : !/[ऀ-ॿ]/.test(say));
const REPEAT = Math.max(1, Number(process.env.REPEAT) || 1);
const RUN = [];
for (let i = 0; i < REPEAT; i++) RUN.push(...CASES.filter((c) => !ONLY || c.chatter));

const sameTypes = (got, want) => {
  const a = got.map((x) => x.type).sort().join(',');
  const options = Array.isArray(want[0]) ? want : [want];
  return options.some((w) => [...w].sort().join(',') === a);
};

const times = [];
let pass = 0, judgePass = 0, judgeAll = 0, noisePass = 0, noiseAll = 0, langPass = 0, langAll = 0;
const providers = {};
for (const c of RUN) {
  const { expect, check, judge, quiet, noise, chatter, langLock, ...rest } = c;
  const body = { step: 1, state: {}, lang: 'en', parser: { understood: false, partial: [] }, turn: times.length + 1, ...rest };
  const t0 = performance.now();
  let r;
  try {
    const res = await fetch(base + '/api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    r = await res.json();
  } catch (err) {
    r = { actions: [], say: '', source: `error ${err.message}` };
  }
  const ms = Math.round(performance.now() - t0);
  times.push(ms);
  providers[r.provider || r.source] = (providers[r.provider || r.source] || 0) + 1;
  let ok;
  if (expect === IGNORE) ok = r.source === 'llm' && r.turn === body.turn && r.ignore === true && !r.say && !r.actions.length;
  else {
    const okTypes = r.source === 'llm' && r.turn === body.turn && !r.ignore && sameTypes(r.actions, expect);
    ok = okTypes && (!check || check(r.actions, r)) && (expect.length || r.say) && (!quiet || r.say === '');
    // Every reply: in the app's language, or the new one when this turn switches it.
    const want = r.actions.find((a) => a.type === 'set_lang')?.lang ?? body.lang;
    ok = ok && r.lang === want && fits(r.say, want);
  }
  if (ok) pass++;
  if (judge) { judgeAll++; if (ok) judgePass++; }
  if (noise) { noiseAll++; if (ok) noisePass++; }
  if (langLock) { langAll++; if (ok) langPass++; }
  console.log(`${ok ? 'PASS' : 'FAIL'} ${String(ms).padStart(5)}ms ${c.app}/${c.screen}${body.step != null ? '#' + body.step : ''} "${c.transcript}"\n      -> ${JSON.stringify(r.actions)} say="${r.say}"${r.ignore ? ' IGNORED' : ''} ${r.source}${r.provider ? '/' + r.provider : ''}${r.confirm ? ' confirm' : ''}`);
}
const s = [...times].sort((a, b) => a - b);
const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
console.log(`\nscore ${pass}/${RUN.length}  (judge cases ${judgePass}/${judgeAll}, noise cases ${noisePass}/${noiseAll}, language lock ${langPass}/${langAll})  p50 ${q(0.5)} ms  p95 ${q(0.95)} ms  answered by ${JSON.stringify(providers)}`);
