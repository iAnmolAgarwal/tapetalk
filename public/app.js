import { createListener, speak, canSpeak, speechSupported } from './speech.js';
import { renderFlat, formatValue, withUnit, silhouette } from './flat.js';

const $ = (sel) => document.querySelector(sel);

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
};

/* ---------- words on screen, one language at a time ---------- */

const TEXT = {
  en: {
    skip: 'Skip to the card', card: 'Card', register: 'Register', phone: 'Phone', name: 'Name',
    note: 'Note', delivery: 'Delivery', readback: 'Read back',
    new: 'New customer', print: 'Print', save: 'Save', send: 'Send', undo: 'Undo', done: 'Done',
    typeLabel: 'Type what you would say', enter: 'Enter', close: 'Close', kbd: 'Type instead',
    sayAgain: 'SAY AGAIN', saved: 'Saved', sent: 'Sent', noName: 'No name', find: 'Find a phone or name', findPh: 'Phone or name',
    sendLabel: 'Send on WhatsApp', due: 'due', from: (n) => `From No. ${n}`,
    same: (g) => (g ? `Same as last ${g.toLowerCase()}` : 'Same as last time'),
    typePh: 'Type a sentence', notePh: 'hidden button',
    mic: {
      idle: 'Tap to speak', starting: 'Starting…', listening: 'Listening', paused: 'Reading aloud',
      denied: 'Mic blocked', nomic: 'No mic found', unsupported: 'No speech here', error: 'Speech offline',
    },
    micStart: 'Start listening', micStop: 'Stop listening',
    msg: {
      already: (n) => `Already saved · No. ${n}`,
      needPhone: 'Say or type the 10-digit phone first', needGarment: 'Choose the garment first',
      needNums: 'No measurements yet', keepOdd: (m) => `${m} Save again to keep it.`,
      blocked: 'Open WhatsApp', notNumber: 'Type a number, like 40 or 17½',
      loaded: (n) => `Copied from No. ${n}`, noEarlier: (g) => `No earlier ${g.toLowerCase()} card`,
      phoneDigits: 'Phone needs 10 digits', notSaved: (e) => `Not saved: ${e}`, empty: 'No cards yet', none: 'No card matches', loadFail: 'Could not load the register',
    },
  },
  hi: {
    skip: 'कार्ड पर जाएँ', card: 'कार्ड', register: 'रजिस्टर', phone: 'फ़ोन', name: 'नाम',
    note: 'नोट', delivery: 'डिलीवरी', readback: 'सुनाएँ',
    new: 'नया ग्राहक', print: 'छापें', save: 'सेव', send: 'भेजें', undo: 'वापस', done: 'ठीक',
    typeLabel: 'जो बोलते, वह लिखें', enter: 'डालें', close: 'बंद करें', kbd: 'लिखकर डालें',
    sayAgain: 'फिर बोलिए', saved: 'सेव', sent: 'भेजा', noName: 'बिना नाम', find: 'फ़ोन या नाम खोजें', findPh: 'फ़ोन या नाम',
    sendLabel: 'WhatsApp पर भेजें', due: 'देना है', from: (n) => `नं. ${n} से`,
    same: () => 'पिछली बार जैसा',
    typePh: 'वाक्य लिखें', notePh: 'छिपा बटन',
    mic: {
      idle: 'दबाकर बोलिए', starting: 'शुरू हो रहा है…', listening: 'सुन रहा है', paused: 'सुना रहा है',
      denied: 'माइक बंद है', nomic: 'माइक नहीं मिला', unsupported: 'यहाँ आवाज़ नहीं', error: 'आवाज़ सेवा बंद',
    },
    micStart: 'सुनना शुरू करें', micStop: 'सुनना बंद करें',
    msg: {
      already: (n) => `पहले से सेव · नं. ${n}`,
      needPhone: 'पहले 10 अंकों का फ़ोन नंबर', needGarment: 'पहले कपड़ा चुनिए',
      needNums: 'अभी कोई नाप नहीं', keepOdd: (m) => `${m} रखना हो तो फिर सेव करें।`,
      blocked: 'WhatsApp खोलें', notNumber: 'नंबर लिखिए, जैसे 40 या 17½',
      loaded: (n) => `नं. ${n} से कॉपी`, noEarlier: () => 'इस कपड़े का पुराना कार्ड नहीं',
      phoneDigits: 'फ़ोन में 10 अंक चाहिए', notSaved: (e) => `सेव नहीं हुआ: ${e}`, empty: 'अभी कोई कार्ड नहीं', none: 'कोई कार्ड नहीं मिला', loadFail: 'रजिस्टर नहीं खुला',
    },
  },
};

// Shorter names where the drawing has little room; the card's own names everywhere else.
const SHORT = {
  frontNeckDepth: { en: 'Front neck', hi: 'आगे गला' },
  backNeckDepth: { en: 'Back neck', hi: 'पीछे गला' },
  inseam: { en: 'Inseam', hi: 'इनसीम' },
  underbust: { en: 'Under bust', hi: 'नीचे छाती' },
};

// One sentence to try, always the next step; tapping it says it.
const EXAMPLES = {
  customer: { en: 'customer 98765 43210 Ramesh, shirt', hi: 'ग्राहक 98765 43210 रमेश, शर्ट' },
  shirt: { en: 'chest 40 waist 34 shoulder 17 and a half sleeve 24 length 29 neck 15', hi: 'छाती 40 कमर 34 कंधा साढ़े 17 बाजू 24 लंबाई 29 गला 15' },
  kurta: { en: 'chest 40 waist 38 shoulder 18 sleeve 24 length 40 neck 15', hi: 'छाती 40 कमर 38 कंधा 18 बाजू 24 लंबाई 40 गला 15' },
  pant: { en: 'waist 34 hip 40 length 41 thigh 24 knee 17 bottom 15 inseam 31 rise 11' },
  salwar: { en: 'waist 34 hip 42 length 40 thigh 26 knee 22 bottom 14' },
  blouse: { en: 'bust 34 under bust 30 waist 28 shoulder 14 armhole 16 sleeve 10 bicep 11 length 15 front neck 7 back neck 8' },
  kameez: { en: 'chest 38 waist 33 hip 40 shoulder 15 sleeve 18 length 40 armhole 17 front neck 7 back neck 6' },
};

let core = null;
let card = null;
let config = { shopName: 'Tape Talk Tailors' };
let lang = store.get('tt.lang') === 'hi-IN' ? 'hi-IN' : 'en-IN';
let saved = null; // { id, sig }
let sentSig = null;
let known = null; // { phone, name, orders }
let earlier = null; // the card copied by "same as last time": { id, garment, unit, measurements }
let flat = null;
let listener = null;
let busy = Promise.resolve();
let confirmSig = null; // a card with odd values is saved only when save is asked twice
let editing = null; // field being edited in place
let trayOpen = false;
let micState = 'idle';
let line = null; // what the strip says: { kind, build, undoable }
let guided = false; // following the examples one after another
let thump = false; // the stamp lands on the next render
let registerRows = [];
// Everything heard for this card while speaking or typing; the card is rebuilt from it (see update).
let session = null;

const hi = () => lang === 'hi-IN';
const T = () => (hi() ? TEXT.hi : TEXT.en);
const pad = (id) => String(id).padStart(4, '0');

/* ---------- small helpers ---------- */

function prettyPhone(p) {
  return p && p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : (p || '');
}

function digits(text) {
  let d = String(text || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  return d;
}

function fieldLabel(id, short = false) {
  const l = (short && SHORT[id]) || core.FIELDS[id]?.label || { en: id, hi: id };
  return hi() ? (l.hi || l.en) : l.en;
}

function garmentLabel(id) {
  const l = core.GARMENTS[id]?.label ?? { en: id ?? '', hi: id ?? '' };
  return hi() ? (l.hi || l.en) : l.en;
}

function humanDate(iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(hi() ? 'hi-IN' : 'en-IN', opts);
}

function orderPayload(c = card) {
  return {
    customer: { phone: digits(c.customer?.phone), name: (c.customer?.name || '').trim() },
    garment: c.garment,
    unit: c.unit || 'in',
    measurements: { ...c.measurements },
    deliveryDate: c.deliveryDate || null,
    notes: [...(c.notes || [])],
  };
}

const sigOf = () => JSON.stringify(orderPayload());
const isFresh = () => Boolean(saved && saved.sig === sigOf());
const hasNums = () => Object.keys(card.measurements || {}).length > 0;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wide = () => innerWidth >= 1024;
// Where the drawing starts on the page, read with the page scrolled to the top.
const drawingTop = () => { const d = $('#drawing'); return d ? d.getBoundingClientRect().top + scrollY : 300; };

// Every standard row of the garment, a full phone number and nothing out of range.
function isComplete() {
  const g = core.GARMENTS[card.garment];
  if (!g || digits(card.customer?.phone).length !== 10) return false;
  if (!g.fields.every((f) => typeof card.measurements[f] === 'number')) return false;
  return !(core.warnings(card) || []).length;
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/* ---------- the strip by the mic: what was just heard, or what needs doing ---------- */

function say(kind, build, undoable = false) {
  line = { kind, build, undoable };
  renderStrip();
}

function toast(message, kind = 'info') { say(kind, message); }

function quiet() { line = null; renderStrip(); }

function renderStrip() {
  const t = $('#toast');
  const msg = $('#strip-msg');
  const ex = exampleNow();
  // While someone follows the examples, the next example stands where the heard line would.
  const showExample = Boolean(ex) && (!line || (guided && (line.kind === 'heard')));
  $('#example').hidden = !showExample;
  $('#example-text').textContent = ex || '';
  $('#example').lang = ex && /[ऀ-ॿ]/.test(ex) ? 'hi' : 'en';
  if (!line || showExample) { t.hidden = true; return; }
  msg.replaceChildren();
  if (typeof line.build === 'string') msg.textContent = line.build;
  else line.build(msg);
  t.dataset.kind = line.kind;
  // The running transcript changes with every word; screen readers hear the messages, not each word.
  t.setAttribute('aria-live', line.kind === 'heard' ? 'off' : 'polite');
  t.hidden = false;
  if (line.kind === 'heard') msg.scrollTop = msg.scrollHeight;
  // Undo means one thing only: take back what was just heard.
  $('#undo-btn').hidden = !(line.undoable && card.history?.length);
}

/* ---------- applying what was said ---------- */

function changedFields(before, after) {
  const out = [];
  const keys = new Set([...Object.keys(before.measurements || {}), ...Object.keys(after.measurements || {})]);
  for (const k of keys) if (before.measurements?.[k] !== after.measurements?.[k]) out.push(k);
  return out;
}

function commit(next, { flash = true } = {}) {
  const before = card;
  card = next;
  const changed = flash ? changedFields(before, card) : [];
  const extra = [];
  if (before.customer?.phone !== card.customer?.phone || before.customer?.name !== card.customer?.name) extra.push('customer');
  if (before.deliveryDate !== card.deliveryDate) extra.push('delivery');
  if ((before.notes || []).length !== (card.notes || []).length) extra.push('notes');
  if (before.garment !== card.garment) extra.push('garment');
  render(flash ? [...changed, ...extra] : []);
  if (digits(before.customer?.phone) !== digits(card.customer?.phone)) {
    if (digits(before.customer?.phone)) earlier = null;
    lookupCustomer();
  }
}

function apply(actions, opts = {}) {
  if (!actions.length) return;
  if (session) {
    // A tap while a transcript is running is placed at this point in it, so re-reading older
    // words never overwrites it.
    if (opts.previous) session.previous = opts.previous;
    session.edits.push({ at: session.text?.length ?? 0, actions });
    update();
    return;
  }
  let next = core.applyActions(card, actions, { previous: opts.previous ?? null });
  // A different phone number is a different person: drop a name that was not said with it.
  const was = digits(card.customer?.phone);
  const now = digits(next.customer?.phone);
  const namedNow = actions.some((a) => a.type === 'customer' && a.name);
  if (was && now && was !== now && !namedNow && next.customer?.name) {
    next = { ...next, customer: { ...next.customer, name: '' } };
  }
  commit(next, opts);
}

const SCREEN_COMMANDS = new Set(['save', 'send', 'readback']);
const isCmd = (a, name) => a?.type === 'command' && (name ? a.name === name : true);

// Runs one utterance's actions in order. Card changes go through applyActions in batches
// (one undo step per batch); save, send and read back are acted on here.
async function run(actions) {
  let previous = null;
  const ri = actions.findIndex((a) => isCmd(a, 'repeat'));
  if (ri >= 0) {
    const upTo = actions.slice(0, ri).filter((a) => !(isCmd(a) && SCREEN_COMMANDS.has(a.name)));
    previous = await fetchPrevious(core.applyActions(card, upTo));
  }
  let batch = [];
  const flush = () => { apply(batch, { previous }); batch = []; };
  for (const a of actions) {
    if (isCmd(a) && SCREEN_COMMANDS.has(a.name)) {
      flush();
      if (a.name === 'save') await save();
      else if (a.name === 'send') await send();
      else await readBack();
    } else {
      if (isCmd(a, 'new')) { flush(); resetSession(); }
      batch.push(a);
    }
  }
  flush();
}

function resetSession() {
  session = null;
  saved = null; sentSig = null; known = null; earlier = null; confirmSig = null;
  closeFieldEdit(false);
  quiet();
}

function handleText(text, { fromExample = false } = {}) {
  const clean = String(text || '').trim();
  if (!clean || !core) return busy;
  addFinal(clean);
  guided = fromExample;
  renderStrip();
  return busy;
}

/* ---------- the running transcript ---------- */

// Speech and typed sentences go into one transcript per card. On every change the whole text is
// replayed into a card, so a pause never splits a measurement and a later statement wins.
// Commands (save, send, read back, new customer) fire once, and only from committed words.

function startSession() {
  session ??= {
    base: card, segments: [], tentative: '', edits: [], firedUpTo: 0,
    previous: null, pendingNew: false, tried: new Set(), text: '', shown: null,
  };
  return session;
}

function addFinal(text) {
  const clean = String(text || '').trim();
  if (!clean || !core) return;
  const s = startSession();
  s.segments.push(clean);
  s.tentative = '';
  update();
}

function heardFinal(text) { guided = false; addFinal(text); }

function heardInterim(text) {
  if (!core) return;
  const t = String(text || '').trim();
  if (!session && !t) return;
  const s = startSession();
  if (s.tentative === t) return;
  s.tentative = t;
  if (t) guided = false;
  update();
}

function update() {
  const s = session;
  if (!s || !core) return;
  const { text, committedLength } = core.assemble(s.segments, s.tentative);
  const r = core.replay(text, { previous: s.previous, base: s.base, edits: s.edits, now: new Date() });
  s.text = text;
  if (!s.pendingNew) {
    const due = core.commandsToFire(r.commands, { committed: committedLength, firedUpTo: s.firedUpTo });
    s.firedUpTo = due.firedUpTo;
    if (due.newCard) s.pendingNew = true;
    for (const c of due.fire) queueCommand(s, c);
  }
  lookForEarlier(s, r, committedLength);
  commit(r.card);
  showHeard(s, r, committedLength);
}

function queueCommand(s, c) {
  busy = busy.then(async () => {
    if (session !== s) return;
    if (c.name === 'new') { nextCard(s, c); return; }
    // Act on the card as it stood when the command was said.
    card = c.card;
    try {
      if (c.name === 'save') await save();
      else if (c.name === 'send') await send();
      else if (c.name === 'readback') await readBack();
    } catch (err) {
      toast(err.message || 'Something went wrong', 'warn');
    }
    if (session === s) update();
  });
}

// "New customer": the closed card stays saved or not as it was; the words after it start the next card.
function nextCard(s, c) {
  const next = core.afterNewCard(s, c.end);
  const tentative = s.tentative;
  resetSession();
  card = core.emptyCard();
  startSession();
  Object.assign(session, { segments: next.segments, edits: next.edits, firedUpTo: next.firedUpTo, tentative });
  update();
}

// "Same as last time": fetch the customer's last order for this garment once, then replay with it.
function lookForEarlier(s, r, committedLength) {
  if (s.previous) return;
  const rep = r.commands.filter((c) => c.name === 'repeat' && c.start >= r.cardStart).at(-1);
  if (!rep) return;
  const phone = digits(rep.card.customer?.phone);
  const garment = rep.card.garment || known?.orders?.[0]?.garment || '';
  const ready = phone.length === 10 && Boolean(garment);
  if (!ready && rep.end > committedLength) return;
  const key = `${phone}|${garment}`;
  if (s.tried.has(key)) return;
  s.tried.add(key);
  fetchPrevious(rep.card).then((prev) => {
    if (prev && session === s) { s.previous = prev; update(); }
  });
}

// The strip shows the whole transcript while there is one; a message stays until new words come.
function showHeard(s, r, committedLength) {
  if (!r.text) {
    s.shown = '';
    if (line?.kind === 'heard') quiet();
    return;
  }
  if (s.shown === r.text && line?.kind !== 'heard') return;
  s.shown = r.text;
  line = { kind: 'heard', build: (n) => transcriptInto(n, r, committedLength), undoable: true };
  renderStrip();
}

// Committed words in ink, words not understood marked, the tentative tail in pencil.
function transcriptInto(node, r, committedLength) {
  const text = r.text;
  const flat = (a, b) => text.slice(a, b).replace(/\n/g, ' ');
  const span = (cls, str) => { const e = document.createElement('span'); e.className = cls; e.textContent = str; return e; };
  let pos = 0;
  for (const l of r.leftover || []) {
    if (l.end > committedLength || l.start < pos) continue;
    node.append(flat(pos, l.start), span('tx-lost', flat(l.start, l.end)));
    pos = l.end;
  }
  node.append(flat(pos, committedLength));
  if (text.length > committedLength) node.append(span('tx-tail', flat(committedLength, text.length)));
  if (micState === 'listening') node.append(span('tx-caret', ''));
}

/* ---------- commands ---------- */

// The customer's last order for the garment on the card (as it will be after `pending`).
async function fetchPrevious(pending) {
  const m = T().msg;
  const phone = digits(pending.customer?.phone);
  if (phone.length !== 10) { toast(m.needPhone, 'warn'); return null; }
  const garment = pending.garment || known?.orders?.[0]?.garment;
  if (!garment) { toast(m.needGarment, 'warn'); return null; }
  try {
    const order = await api(`/api/customers/${phone}/last?garment=${encodeURIComponent(garment)}`);
    earlier = { id: order.id, garment: order.garment, unit: order.unit, measurements: order.measurements };
    toast(m.loaded(pad(order.id)));
    return { garment: order.garment, unit: order.unit, measurements: order.measurements };
  } catch (err) {
    toast(err.status === 404 ? m.noEarlier(garmentLabel(garment)) : err.message, 'warn');
    return null;
  }
}

async function save() {
  const m = T().msg;
  const p = orderPayload();
  if (p.customer.phone.length !== 10) { toast(m.needPhone, 'warn'); $('#cust-phone').focus(); return null; }
  if (!p.garment) { toast(m.needGarment, 'warn'); return null; }
  if (!Object.keys(p.measurements).length) { toast(m.needNums, 'warn'); return null; }
  const sig = JSON.stringify(p);
  if (saved && saved.sig === sig) { toast(m.already(pad(saved.id))); return saved; }
  const warns = core.warnings(card) || [];
  if (warns.length && confirmSig !== sig) {
    confirmSig = sig;
    toast(m.keepOdd(hi() ? warns[0].messageHi : warns[0].message), 'warn');
    return null;
  }
  try {
    let order = null;
    if (saved) {
      try { order = await api(`/api/orders/${saved.id}`, { method: 'PUT', body: sig }); }
      catch (err) { if (err.status !== 404) throw err; }
    }
    if (!order) order = await api('/api/orders', { method: 'POST', body: sig });
    saved = { id: order.id, sig };
    store.set('tt.examples', 'done');
    guided = false;
    // The stamp says it; the strip goes quiet.
    line = null;
    thump = true;
    trayOpen = false;
    render([]);
    lookupCustomer(true);
    return saved;
  } catch (err) {
    toast(m.notSaved(err.message), 'warn');
    return null;
  }
}

function cardUrl(id) {
  return `${location.origin}/card/${id}`;
}

function whatsappUrl(id) {
  const text = core.receiptText(card, { shopName: config.shopName, cardUrl: cardUrl(id) });
  return `https://wa.me/91${digits(card.customer.phone)}?text=${encodeURIComponent(text)}`;
}

async function send() {
  const m = T().msg;
  if (digits(card.customer?.phone).length !== 10) { toast(m.needPhone, 'warn'); return; }
  const s = isFresh() ? saved : await save();
  if (!s) return;
  const url = whatsappUrl(s.id);
  sentSig = s.sig;
  line = null;
  render([]);
  const w = window.open(url, '_blank');
  if (w) {
    try { w.opener = null; } catch { /* cross origin */ }
  } else {
    // Speech is not a click, so the browser may hold the new tab back: one tap opens it.
    say('warn', (n) => {
      const a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = m.blocked;
      n.append(a);
    });
  }
}

async function readBack() {
  const text = core.readBack(card, hi() ? 'hi' : 'en');
  toast(text);
  if (!canSpeak) return;
  listener?.pause();
  await speak(text, lang);
  listener?.resume();
}

/* ---------- customer lookup ---------- */

let lookupSeq = 0;
async function lookupCustomer(force = false) {
  const phone = digits(card.customer?.phone);
  const seq = ++lookupSeq;
  if (phone.length !== 10) { known = null; renderRepeat(); return; }
  if (!force && known?.phone === phone) return;
  try {
    const c = await api(`/api/customers/${phone}`);
    if (seq !== lookupSeq) return;
    known = c;
    if (session) knownName(c.name);
    else if (!card.customer?.name && c.name) apply([{ type: 'customer', phone, name: c.name }], { flash: true });
  } catch {
    if (seq !== lookupSeq) return;
    known = { phone, name: '', orders: [] };
    if (session) knownName('');
  }
  renderRepeat();
}

// While a transcript runs, the register's name for this phone sits underneath everything said,
// so a name spoken with the number wins over it.
function knownName(name) {
  const before = session.edits.length;
  session.edits = session.edits.filter((e) => !e.known);
  if (name) session.edits.unshift({ at: 0, known: true, actions: [{ type: 'customer', name }] });
  if (name || session.edits.length !== before) update();
}

/* ---------- editing a value in place, beside its line ---------- */

function openFieldEdit(field) {
  const form = $('#field-edit');
  const input = $('#field-input');
  const anchor = flat?.boxOf(field)?.isConnected ? flat.boxOf(field) : document.querySelector(`.mdim[data-dim="${field}"] .mdim-value`);
  if (!anchor) return;
  editing = field;
  form.hidden = false;
  const host = (form.offsetParent ?? $('#pattern')).getBoundingClientRect();
  const r = anchor.getBoundingClientRect();
  const w = Math.max(r.width + 8, 72);
  // The editor carries the field's own name, so it may sit right over the label it replaces.
  $('#field-name').textContent = fieldLabel(field, true);
  $('#field-name').lang = hi() ? 'hi' : 'en';
  form.style.setProperty('--w', `${Math.round(w)}px`);
  const fw = form.offsetWidth; const fh = form.offsetHeight;
  form.style.left = `${Math.round(Math.min(Math.max(r.left + r.width / 2 - fw / 2 - host.left, 4), host.width - fw - 4))}px`;
  form.style.top = `${Math.round(Math.max(r.top + r.height / 2 - fh / 2 - host.top, 0))}px`;
  const v = card.measurements[field];
  input.value = v === undefined ? '' : formatValue(v, card.unit);
  input.setAttribute('aria-label', fieldLabel(field));
  for (const n of document.querySelectorAll('[data-dim]')) n.classList.toggle('is-editing', n.dataset.dim === field);
  input.focus();
  input.select();
}

function closeFieldEdit(keep = true) {
  if (!editing) return;
  const field = editing;
  const raw = $('#field-input').value.trim().replace('¼', '.25').replace('½', '.5').replace('¾', '.75').replace(/\s+/g, '');
  editing = null;
  $('#field-edit').hidden = true;
  for (const n of document.querySelectorAll('.is-editing')) n.classList.remove('is-editing');
  if (!keep || !raw) return;
  const v = Number.parseFloat(raw);
  if (!(Number.isFinite(v) && v > 0)) { toast(T().msg.notNumber, 'warn'); return; }
  if (v === card.measurements[field]) return;
  quiet();
  apply([{ type: 'set', field, value: v }]);
}

function openNoteEdit() {
  const f = $('#note-edit');
  f.hidden = false;
  $('#note-btn').hidden = true;
  const input = $('#note-input');
  input.placeholder = T().notePh;
  input.value = '';
  input.focus();
}

function closeNoteEdit(keep = true) {
  const f = $('#note-edit');
  if (f.hidden) return;
  const text = $('#note-input').value.trim();
  f.hidden = true;
  $('#note-btn').hidden = false;
  if (keep && text) apply([{ type: 'note', text }]);
}

/* ---------- rendering ---------- */

function fieldsOf(garment) {
  return core.GARMENTS[garment]?.fields ?? [];
}

// The garment's standard rows, then any other field that was spoken for this card.
function rowIds(c = card, garment = c.garment) {
  const base = garment ? fieldsOf(garment) : [];
  const extra = Object.keys(c.measurements || {}).filter((f) => !base.includes(f) && core.FIELDS[f]);
  return [...base, ...extra];
}

function flashEl(el) {
  if (!el) return;
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 1400);
}

// A long name shrinks to fit its line rather than being cut off.
function fitInput(input, max, min = 14) {
  input.style.fontSize = '';
  let size = max;
  while (size > min && input.scrollWidth > input.clientWidth + 1) {
    size -= 1;
    input.style.fontSize = `${size}px`;
  }
}

function renderCustomer(changed) {
  const phoneEl = $('#cust-phone');
  const nameEl = $('#cust-name');
  const phone = digits(card.customer?.phone);
  if (document.activeElement !== phoneEl) phoneEl.value = prettyPhone(phone);
  if (document.activeElement !== nameEl) nameEl.value = card.customer?.name || '';
  phoneEl.placeholder = T().phone;
  nameEl.placeholder = T().name;
  fitInput(nameEl, parseFloat(getComputedStyle(phoneEl).fontSize) || 19);
  if (changed.includes('customer')) flashEl($('.cust'));
}

// "Same as last time" is offered only to a returning customer, and only before measuring starts.
function renderRepeat() {
  const btn = $('#repeat-btn');
  const phone = digits(card.customer?.phone);
  const g = card.garment;
  const orders = known && known.phone === phone ? known.orders || [] : [];
  const match = g ? orders.some((o) => o.garment === g) : orders.length > 0;
  btn.hidden = hasNums() || !match;
  $('#repeat-label').textContent = T().same(g ? garmentLabel(g) : '');
}

// Garment tabs along the top of the pattern paper: each shows its own outline.
function renderTabs() {
  const wrap = $('#garments');
  const ids = Object.keys(core.GARMENTS);
  if (wrap.childElementCount !== ids.length) {
    wrap.replaceChildren(...ids.map((id) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'garment';
      b.dataset.garment = id;
      const s = silhouette(id);
      b.innerHTML = `<svg class="g-sil" viewBox="${s.viewBox}" aria-hidden="true"><path d="${s.d}"/></svg><span class="g-name"></span>`;
      b.addEventListener('click', () => {
        if (card.garment === id) return;
        quiet();
        apply([{ type: 'garment', garment: id }]);
      });
      return b;
    }));
  }
  for (const b of wrap.children) {
    const n = b.querySelector('.g-name');
    n.textContent = garmentLabel(b.dataset.garment);
    n.lang = hi() ? 'hi' : 'en';
    b.setAttribute('aria-pressed', String(b.dataset.garment === card.garment));
  }
  wrap.classList.toggle('is-open', !card.garment);
}

function renderDrawing(changed) {
  const ghost = !card.garment;
  const garment = card.garment || 'shirt';
  const svg = $('#flat');
  const fields = rowIds(card, garment);
  const labels = Object.fromEntries(fields.map((f) => [f, fieldLabel(f, true)]));
  const key = `${garment}|${fields.join(',')}|${lang}|${ghost}|${wide()}`;
  if (!flat || flat.key !== key) {
    flat = renderFlat(svg, garment, {
      fieldIds: fields, standardIds: fieldsOf(garment), labels, hindi: hi(), sayAgain: T().sayAgain, ghost,
      // Tapping a blank on the pencilled shirt starts a shirt card and opens that blank.
      onPick: (f) => {
        if (card.garment) { openFieldEdit(f); return; }
        quiet();
        apply([{ type: 'garment', garment: 'shirt' }]);
        requestAnimationFrame(() => openFieldEdit(f));
      },
      wide,
      // Laptop: the drawing fills the paper down to the bottom of the window.
      maxHeight: () => (wide() ? Math.max(440, innerHeight - drawingTop() - 40) : Math.max(320, innerHeight - 330)),
    });
    flat.key = key;
  }
  const warn = new Set((core.warnings(card) || []).map((w) => w.field));
  const before = {};
  if (earlier && earlier.garment === garment && (earlier.unit || 'in') === (card.unit || 'in')) {
    for (const [f, v] of Object.entries(earlier.measurements || {})) before[f] = v;
  }
  flat.update(card.measurements, card.unit, changed, { warn, before });
  svg.setAttribute('aria-label', ghost ? 'Measurements' : `${garmentLabel(garment)}, measurements`);

  // Rows the drawing cannot hold cleanly are written in the margin, as a ruled list.
  const rest = ghost ? [] : fields.filter((f) => !flat.drawn.has(f));
  const margin = $('#margin');
  margin.hidden = !rest.length;
  margin.replaceChildren(...rest.map((f) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mdim';
    b.dataset.dim = f;
    const v = card.measurements[f];
    const has = typeof v === 'number';
    b.dataset.value = has ? formatValue(v, card.unit) : '';
    b.classList.toggle('is-empty', !has);
    b.classList.toggle('is-warn', has && warn.has(f));
    b.innerHTML = '<span class="mdim-name"></span><span class="mdim-old"></span><span class="mdim-value"></span>';
    b.querySelector('.mdim-name').textContent = fieldLabel(f);
    b.querySelector('.mdim-name').lang = hi() ? 'hi' : 'en';
    const was = before[f];
    b.querySelector('.mdim-old').textContent = has && typeof was === 'number' && was !== v ? formatValue(was, card.unit) : '';
    b.querySelector('.mdim-value').textContent = has ? withUnit(v, card.unit) : '';
    b.addEventListener('click', () => openFieldEdit(f));
    if (changed.includes(f) && has) flashEl(b);
    li.append(b);
    return li;
  }));

  $('#paper-foot').hidden = ghost;
  const from = $('#from-tag');
  from.hidden = !earlier || earlier.garment !== card.garment;
  if (earlier) from.textContent = T().from(pad(earlier.id));
  for (const b of document.querySelectorAll('[data-unit]')) b.setAttribute('aria-pressed', String(b.dataset.unit === (card.unit || 'in')));
}

function renderStub(changed) {
  const t = T();
  const started = Boolean(card.garment || digits(card.customer?.phone) || hasNums());
  $('#stub').hidden = !started;
  const del = $('#delivery');
  del.value = card.deliveryDate || '';
  const dh = $('#delivery-human');
  dh.textContent = card.deliveryDate ? humanDate(card.deliveryDate) : t.delivery;
  dh.lang = hi() && !card.deliveryDate ? 'hi' : 'en';
  const dk = $('#delivery-k');
  dk.hidden = !card.deliveryDate;
  dk.textContent = t.due;
  dk.lang = hi() ? 'hi' : 'en';
  $('#delivery-btn').classList.toggle('is-set', Boolean(card.deliveryDate));
  if (changed.includes('delivery')) flashEl($('#delivery-btn'));

  const notes = $('#notes-list');
  notes.replaceChildren(...(card.notes || []).map((n) => {
    const li = document.createElement('li');
    li.textContent = n;
    return li;
  }));
  if (changed.includes('notes')) flashEl(notes.lastElementChild);

  const fresh = isFresh();
  const sent = Boolean(saved) && sentSig === saved.sig && fresh;
  const stamp = $('#stamp');
  stamp.hidden = !saved;
  stamp.classList.toggle('is-stale', Boolean(saved) && !fresh);
  $('#slip-no').textContent = saved ? `No. ${pad(saved.id)}` : '';
  $('#stamp-state').textContent = sent ? t.sent : t.saved;
  if (thump && !reduced()) { stamp.classList.remove('thump'); void stamp.offsetWidth; stamp.classList.add('thump'); }
  thump = false;
  // Sent: the counterfoil is torn off along its perforation.
  const slip = $('#slip');
  if (sent && !slip.classList.contains('is-sent')) {
    slip.classList.add('is-sent');
    if (!reduced()) { slip.classList.remove('tearing'); void slip.offsetWidth; slip.classList.add('tearing'); }
  } else if (!sent) slip.classList.remove('is-sent', 'tearing');

  const links = $('#stub-links');
  links.replaceChildren();
  if (saved) {
    const a = document.createElement('a');
    a.href = `/card/${saved.id}`;
    a.className = 'tool';
    a.target = '_blank';
    a.rel = 'noopener';
    a.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-print"/></svg><span></span>';
    a.querySelector('span').textContent = t.print;
    links.append(a);
  }
}

const NEXT_ICON = { save: '#i-save', send: '#i-chat', new: '#i-blank' };

// The one thing to do next. While the card is being filled it is the mic; once the card is
// complete it is Save; after saving, Send; after sending, the next customer.
function nextStep() {
  if (!card.garment && !hasNums()) return null;
  if (!hasNums()) return null;
  if (isFresh()) return sentSig === saved.sig ? { cmd: 'new', solid: true } : { cmd: 'send', solid: true };
  return { cmd: 'save', solid: isComplete() };
}

function renderNext() {
  const step = nextStep();
  for (const btn of document.querySelectorAll('[data-next]')) {
    btn.hidden = !step;
    if (!step) continue;
    btn.dataset.cmd = step.cmd;
    btn.classList.toggle('is-quiet', !step.solid);
    btn.querySelector('use').setAttribute('href', NEXT_ICON[step.cmd]);
    btn.querySelector('.next-label').textContent = T()[step.cmd];
    btn.lang = hi() ? 'hi' : 'en';
    if (step.cmd === 'send') btn.setAttribute('aria-label', T().sendLabel); else btn.removeAttribute('aria-label');
  }
  // Exactly one solid thing: the mic, unless an action has taken over.
  const primary = Boolean(step?.solid);
  $('#mic-dock').classList.toggle('has-primary', primary);
  $('.tool-new').hidden = step?.cmd === 'new';
}

// First visit only, and only until the card is complete: the next sentence to try.
function exampleNow() {
  if (!core || !card || store.get('tt.examples') === 'done') return null;
  const pick = (e) => (e ? (hi() && e.hi) || e.en : null);
  if (!digits(card.customer?.phone) || !card.garment) return pick(EXAMPLES.customer);
  if (!hasNums()) return pick(EXAMPLES[card.garment]);
  return null;
}

function renderStatic() {
  const t = T();
  document.documentElement.lang = hi() ? 'hi' : 'en';
  for (const n of document.querySelectorAll('[data-i18n]')) {
    const v = t[n.dataset.i18n];
    if (typeof v === 'string') n.textContent = v;
  }
  for (const n of document.querySelectorAll('[data-i18n-aria]')) {
    const v = t[n.dataset.i18nAria];
    if (typeof v === 'string') n.setAttribute('aria-label', v);
  }
  const lb = $('#lang-btn');
  lb.dataset.lang = hi() ? 'en-IN' : 'hi-IN';
  lb.textContent = hi() ? 'English' : 'हिंदी';
  lb.lang = hi() ? 'en' : 'hi';
  lb.setAttribute('aria-label', hi() ? 'Switch to English' : 'हिंदी में बदलें');
  $('#say-input').placeholder = t.typePh;
  $('#reg-search').placeholder = t.findPh;
  setMic(micState);
}

function renderTray() {
  const open = trayOpen || micState === 'unsupported';
  $('#console').dataset.tray = open ? 'open' : 'closed';
  $('#kbd').setAttribute('aria-expanded', String(open));
}

function render(changed = []) {
  renderCustomer(changed);
  renderRepeat();
  renderTabs();
  renderDrawing(changed);
  renderStub(changed);
  renderNext();
  renderTray();
  renderStrip();
}

/* ---------- mic ---------- */

function setMic(state, detail) {
  micState = state;
  const t = T();
  const btn = $('#mic');
  $('#mic-dock').dataset.state = state;
  btn.setAttribute('aria-pressed', String(['listening', 'starting', 'paused'].includes(state)));
  $('#mic-label').textContent = btn.getAttribute('aria-pressed') === 'true' ? t.micStop : t.micStart;
  $('#mic-status').textContent = (state === 'error' ? null : detail) || t.mic[state] || '';
  btn.disabled = state === 'unsupported';
  // Streaming failed and the browser cannot listen by itself: typing is what is left.
  if (state === 'error' && !speechSupported) trayOpen = true;
  document.body.classList.toggle('no-speech', state === 'unsupported');
  if (core) renderTray();
  // The caret at the end of the transcript shows only while listening.
  if (core && line?.kind === 'heard') renderStrip();
}

function setLang(next) {
  lang = next;
  store.set('tt.lang', next);
  document.documentElement.dataset.speech = next;
  listener?.setLang(next);
  renderStatic();
  line = null;
  if (card) { flat = null; render([]); }
  if (document.body.dataset.view === 'register') loadRegister();
}

/* ---------- views ---------- */

async function showView(name) {
  const reg = name === 'register';
  document.body.dataset.view = name;
  $('#card').hidden = reg;
  $('#register').hidden = !reg;
  $('#console').hidden = reg;
  for (const a of document.querySelectorAll('a[data-view]')) {
    if (a.dataset.view === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  if (reg) await loadRegister();
  else flat?.layout(true);
}

async function loadRegister() {
  const list = $('#register-list');
  try {
    registerRows = await api('/api/orders?limit=60');
    renderRegister();
  } catch {
    const li = document.createElement('li');
    li.className = 'register-empty';
    li.textContent = T().msg.loadFail;
    list.replaceChildren(li);
  }
}

function renderRegister() {
  const list = $('#register-list');
  const t = T();
  const q = $('#reg-search').value.trim().toLowerCase();
  const qd = digits(q);
  const rows = registerRows.filter((o) => !q
    || (qd && (o.customer?.phone || '').includes(qd))
    || (o.customer?.name || '').toLowerCase().includes(q));
  if (!rows.length) {
    const li = document.createElement('li');
    li.className = 'register-empty';
    li.textContent = registerRows.length ? t.msg.none : t.msg.empty;
    list.replaceChildren(li);
    return;
  }
  list.replaceChildren(...rows.map((o) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = `/card/${o.id}`;
    a.className = 'reg-row';
    const s = silhouette(o.garment);
    a.innerHTML = `<span class="reg-no"><span>No.</span><b></b></span><strong class="reg-who"></strong>
      <span class="reg-meta"><svg class="reg-sil" viewBox="${s.viewBox}" aria-hidden="true"><path d="${s.d}"/></svg><span class="reg-garment"></span><span class="reg-phone"></span></span>
      <span class="reg-due"></span>`;
    a.querySelector('.reg-no b').textContent = pad(o.id);
    a.querySelector('.reg-no').setAttribute('aria-label', `No. ${pad(o.id)}`);
    a.querySelector('.reg-who').textContent = o.customer?.name || t.noName;
    a.querySelector('.reg-phone').textContent = prettyPhone(o.customer?.phone);
    a.querySelector('.reg-garment').textContent = garmentLabel(o.garment);
    a.querySelector('.reg-garment').lang = hi() ? 'hi' : 'en';
    const due = a.querySelector('.reg-due');
    // Only the date that matters at the counter: when it is due.
    if (o.deliveryDate) {
      due.innerHTML = '<span class="reg-due-k"></span><span class="reg-due-d"></span>';
      due.querySelector('.reg-due-k').textContent = t.due;
      due.querySelector('.reg-due-k').lang = hi() ? 'hi' : 'en';
      due.querySelector('.reg-due-d').textContent = humanDate(o.deliveryDate);
      due.setAttribute('aria-label', `${t.delivery} ${humanDate(o.deliveryDate)}`);
    }
    li.append(a);
    return li;
  }));
}

/* ---------- wiring ---------- */

function command(name) {
  busy = busy.then(() => run([{ type: 'command', name }]).catch((err) => toast(err.message, 'warn')));
  return busy;
}

function wire() {
  $('#say').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#say-input');
    const text = input.value;
    input.value = '';
    handleText(text);
  });
  $('#say-x').addEventListener('click', () => { trayOpen = false; renderTray(); });
  $('#kbd').addEventListener('click', () => {
    trayOpen = !trayOpen;
    renderTray();
    if (trayOpen) $('#say-input').focus();
  });

  // Editing a value in place.
  const fe = $('#field-edit');
  fe.addEventListener('submit', (e) => { e.preventDefault(); closeFieldEdit(true); });
  $('#field-input').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeFieldEdit(false); } });
  $('#field-input').addEventListener('blur', () => setTimeout(() => { if (editing && !fe.contains(document.activeElement)) closeFieldEdit(true); }, 0));
  fe.querySelector('.field-ok').addEventListener('pointerdown', (e) => e.preventDefault());

  // A note, written straight onto the stub.
  $('#note-btn').addEventListener('click', openNoteEdit);
  $('#note-edit').addEventListener('submit', (e) => { e.preventDefault(); closeNoteEdit(true); });
  $('#note-input').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeNoteEdit(false); } });
  $('#note-input').addEventListener('blur', () => closeNoteEdit(true));

  for (const b of document.querySelectorAll('[data-cmd]')) {
    if (b.hasAttribute('data-next')) continue;
    b.addEventListener('click', () => command(b.dataset.cmd));
  }
  for (const b of document.querySelectorAll('[data-next]')) b.addEventListener('click', () => command(b.dataset.cmd));
  $('#repeat-btn').addEventListener('click', () => { busy = busy.then(() => run([{ type: 'command', name: 'repeat' }])); });

  const del = $('#delivery');
  del.addEventListener('click', (e) => {
    try { del.showPicker(); e.preventDefault(); } catch { /* the browser opens its own picker */ }
  });
  del.addEventListener('change', () => { if (del.value) apply([{ type: 'delivery', date: del.value }]); });

  $('#lang-btn').addEventListener('click', (e) => setLang(e.currentTarget.dataset.lang));
  for (const b of document.querySelectorAll('[data-unit]')) b.addEventListener('click', () => apply([{ type: 'unit', unit: b.dataset.unit }]));

  $('#cust-phone').addEventListener('change', (e) => {
    const d = digits(e.target.value);
    if (d && d.length !== 10) { toast(T().msg.phoneDigits, 'warn'); return; }
    apply([{ type: 'customer', phone: d }]);
  });
  $('#cust-name').addEventListener('change', (e) => apply([{ type: 'customer', name: e.target.value.trim() }]));
  $('#cust-name').addEventListener('input', (e) => fitInput(e.target, parseFloat(getComputedStyle($('#cust-phone')).fontSize) || 19));

  $('#mic').addEventListener('click', () => {
    if (!listener?.supported) return;
    if (canSpeak) { try { speechSynthesis.cancel(); } catch { /* ignore */ } }
    listener.toggle();
  });

  for (const a of document.querySelectorAll('a[data-view]')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      history.replaceState(null, '', `#${a.dataset.view}`);
      showView(a.dataset.view);
      document.getElementById(a.dataset.view)?.focus({ preventScroll: true });
    });
  }
  $('#reg-search').addEventListener('input', renderRegister);

  $('#example').addEventListener('click', () => handleText($('#example-text').textContent, { fromExample: true }));

  // The fixed dock on a phone grows and shrinks; keep the page's end clear of it.
  const ro = new ResizeObserver(() => {
    document.documentElement.style.setProperty('--dock-h', `${Math.ceil($('#console').getBoundingClientRect().height)}px`);
    if (!editing) flat?.layout();
  });
  ro.observe($('#console'));
  ro.observe($('#drawing'));
}

async function boot() {
  wire();
  let cfg = null;
  try {
    const [parse, cardMod, garments, sessionMod, transcript, c] = await Promise.all([
      import('/core/parse.js'), import('/core/card.js'), import('/core/garments.js'),
      import('/core/session.js'), import('/core/transcript.js'),
      api('/api/config').catch(() => null),
    ]);
    cfg = c;
    core = {
      bestTranscript: parse.bestTranscript,
      emptyCard: cardMod.emptyCard,
      applyActions: cardMod.applyActions,
      warnings: cardMod.warnings,
      readBack: cardMod.readBack,
      receiptText: cardMod.receiptText,
      GARMENTS: garments.GARMENTS,
      FIELDS: garments.FIELDS,
      replay: sessionMod.replay,
      assemble: transcript.assemble,
      commandsToFire: transcript.commandsToFire,
      afterNewCard: transcript.afterNewCard,
    };
  } catch (err) {
    document.body.classList.add('core-missing');
    $('#mic-status').textContent = 'Reload the page';
    console.error(err);
    return;
  }
  if (cfg?.shopName) config = cfg;
  card = core.emptyCard();
  // The server streams speech when it has a key; otherwise the browser listens by itself.
  listener = createListener({
    onInterim: heardInterim,
    onFinal: heardFinal,
    onState: setMic,
    onEngine: (name) => { $('#mic-dock').dataset.engine = name; },
    pick: (alts) => core.bestTranscript(alts, { garment: card.garment, filled: Object.keys(card.measurements || {}) }),
  }, { stream: cfg?.speech === 'elevenlabs' });
  setLang(lang);
  document.fonts?.ready.then(() => flat?.layout(true));
  if (location.hash === '#register') showView('register');
  document.body.classList.add('ready');
}

boot();
