import { createListener, speak, canSpeak, speechSupported } from './speech.js';
import { renderFlat, formatValue } from './flat.js';

const $ = (sel) => document.querySelector(sel);

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
};

/* ---------- words on screen, one language at a time ---------- */

const TEXT = {
  en: {
    skip: 'Skip to the card', card: 'Card', register: 'Register', phone: 'Phone', name: 'Name',
    h1: 'Hold the tape.', h2: 'Say the number.', note: 'Note', delivery: 'Delivery', readback: 'Read back',
    new: 'New customer', print: 'Print card', save: 'Save', send: 'Send', undo: 'Undo', try: 'Try',
    typeLabel: 'Type what you would say', enter: 'Enter', close: 'Close', kbd: 'Type instead',
    sayAgain: 'SAY AGAIN', saved: 'Saved', sent: 'Sent', from: 'From', noName: 'No name',
    same: (g) => (g ? `Same as last ${g.toLowerCase()}` : 'Same as last time'),
    typePh: 'Type a sentence', notePh: 'double pocket',
    mic: {
      idle: 'Tap to speak', starting: 'Starting…', listening: 'Listening', paused: 'Reading aloud',
      denied: 'Mic blocked', nomic: 'No mic found', unsupported: 'No speech in this browser', error: 'Speech offline',
    },
    micStart: 'Start listening', micStop: 'Stop listening',
    msg: {
      savedAs: (n) => `Saved · No. ${n}`, updated: (n) => `Updated · No. ${n}`, already: (n) => `Already saved · No. ${n}`,
      needPhone: 'Say or type the 10-digit phone first', needGarment: 'Choose the garment first',
      needNums: 'No measurements yet', keepOdd: (m) => `${m} Save again to keep it.`,
      whatsapp: (p) => `WhatsApp · ${p}`, blocked: 'Open WhatsApp', notNumber: 'Type a number, like 40 or 17½',
      loaded: (n, d) => `Copied card No. ${n} · ${d}`, noEarlier: (g) => `No earlier ${g.toLowerCase()} card`,
      phoneDigits: 'Phone needs 10 digits', notSaved: (e) => `Not saved: ${e}`, empty: 'No cards yet', loadFail: 'Could not load the register',
    },
  },
  hi: {
    skip: 'कार्ड पर जाएँ', card: 'कार्ड', register: 'रजिस्टर', phone: 'फ़ोन', name: 'नाम',
    h1: 'फीता पकड़िए।', h2: 'नाप बोलिए।', note: 'नोट', delivery: 'डिलीवरी', readback: 'सुनाएँ',
    new: 'नया ग्राहक', print: 'कार्ड छापें', save: 'सेव', send: 'भेजें', undo: 'वापस', try: 'बोलकर देखें',
    typeLabel: 'जो बोलते, वह लिखें', enter: 'डालें', close: 'बंद करें', kbd: 'लिखकर डालें',
    sayAgain: 'फिर बोलिए', saved: 'सेव', sent: 'भेजा', from: 'पिछला', noName: 'बिना नाम',
    same: () => 'पिछली बार जैसा',
    typePh: 'वाक्य लिखें', notePh: 'डबल पॉकेट',
    mic: {
      idle: 'बोलने के लिए दबाएँ', starting: 'शुरू हो रहा है…', listening: 'सुन रहा है', paused: 'पढ़कर सुना रहा है',
      denied: 'माइक बंद है', nomic: 'माइक नहीं मिला', unsupported: 'इस ब्राउज़र में आवाज़ नहीं', error: 'आवाज़ सेवा बंद',
    },
    micStart: 'सुनना शुरू करें', micStop: 'सुनना बंद करें',
    msg: {
      savedAs: (n) => `सेव हुआ · नं. ${n}`, updated: (n) => `बदला गया · नं. ${n}`, already: (n) => `पहले से सेव · नं. ${n}`,
      needPhone: 'पहले 10 अंकों का फ़ोन नंबर', needGarment: 'पहले कपड़ा चुनिए',
      needNums: 'अभी कोई नाप नहीं', keepOdd: (m) => `${m} रखना हो तो फिर सेव करें।`,
      whatsapp: (p) => `WhatsApp · ${p}`, blocked: 'WhatsApp खोलें', notNumber: 'नंबर लिखिए, जैसे 40 या 17½',
      loaded: (n, d) => `कार्ड नं. ${n} से · ${d}`, noEarlier: () => 'इस कपड़े का पुराना कार्ड नहीं',
      phoneDigits: 'फ़ोन में 10 अंक चाहिए', notSaved: (e) => `सेव नहीं हुआ: ${e}`, empty: 'अभी कोई कार्ड नहीं', loadFail: 'रजिस्टर नहीं खुला',
    },
  },
};

const EXAMPLES = {
  customer: 'customer 98765 43210 Ramesh, shirt',
  measures: 'chest 40 waist 34 shoulder 17 and a half sleeve 24 length 29 neck 15',
  delivery: 'delivery Friday',
  save: 'save',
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
let edit = null; // null | { kind: 'field', field } | { kind: 'note' }
let trayOpen = false;
let choosing = false;
let micState = 'idle';
const heard = [];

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

function fieldLabel(id) {
  const l = core.FIELDS[id]?.label ?? { en: id, hi: id };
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

/* ---------- the strip above the mic: what was heard, or what happened ---------- */

function strip(kind, build) {
  const t = $('#toast');
  const msg = $('#strip-msg');
  msg.replaceChildren();
  if (typeof build === 'string') msg.textContent = build;
  else build(msg);
  t.dataset.kind = kind;
  t.hidden = false;
}

function toast(message, kind = 'info') { strip(kind, message); }

// The heard sentence, with any words that were not understood marked in the warning colour.
function quoteInto(node, text, leftover, nothing) {
  const q = document.createElement('q');
  if (nothing) {
    q.className = 'is-lost';
    q.textContent = text;
  } else {
    const lost = new Set((leftover || []).flatMap((w) => String(w).toLowerCase().split(/\s+/)));
    for (const [i, word] of text.split(/(\s+)/).entries()) {
      const key = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      if (i % 2 === 0 && key && lost.has(key)) {
        const s = document.createElement('span');
        s.className = 'lost';
        s.textContent = word;
        q.append(s);
      } else q.append(word);
    }
  }
  node.append(q);
  if (nothing || leftover?.length) {
    const m = document.createElement('span');
    m.className = 'lost-mark';
    m.textContent = '?';
    m.setAttribute('aria-label', 'not understood');
    node.append(m);
  }
}

function addHeard(text, leftover, count) {
  heard.unshift({ text, leftover, nothing: !count });
  heard.length = Math.min(heard.length, 4);
  const h = heard[0];
  strip(h.nothing || h.leftover?.length ? 'lost' : 'heard', (n) => quoteInto(n, h.text, h.leftover, h.nothing));
  $('#heard-list').replaceChildren(...heard.slice(1).map((e) => {
    const li = document.createElement('li');
    quoteInto(li, e.text, e.leftover, e.nothing);
    return li;
  }));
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
  if (before.garment !== card.garment) { extra.push('garment'); choosing = false; }
  render(flash ? [...changed, ...extra] : []);
  if (digits(before.customer?.phone) !== digits(card.customer?.phone)) {
    if (digits(before.customer?.phone)) earlier = null;
    lookupCustomer();
  }
}

function apply(actions, opts = {}) {
  if (!actions.length) return;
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
  saved = null; sentSig = null; known = null; earlier = null; confirmSig = null; choosing = false;
  closeEdit();
}

function handleText(text) {
  const clean = String(text || '').trim();
  if (!clean || !core) return busy;
  busy = busy.then(async () => {
    const { actions = [], leftover = [] } = core.parseUtterance(clean, { garment: card.garment, filled: Object.keys(card.measurements || {}), now: new Date() });
    addHeard(clean, leftover, actions.length);
    try {
      await run(actions);
    } catch (err) {
      toast(err.message || 'Something went wrong', 'warn');
    }
    renderExamples();
  });
  return busy;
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
    toast(m.loaded(pad(order.id), humanDate(order.createdAt, { day: 'numeric', month: 'short' })));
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
    const updated = Boolean(order);
    if (!order) order = await api('/api/orders', { method: 'POST', body: sig });
    saved = { id: order.id, sig };
    store.set('tt.examples', 'done');
    render([]);
    toast(updated ? m.updated(pad(order.id)) : m.savedAs(pad(order.id)), 'ok');
    flashEl($('#stamp'));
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
  render([]);
  const w = window.open(url, '_blank');
  if (w) {
    try { w.opener = null; } catch { /* cross origin */ }
    toast(m.whatsapp(prettyPhone(digits(card.customer.phone))), 'ok');
  } else {
    // Speech is not a click, so the browser may hold the new tab back: one tap opens it.
    strip('warn', (n) => {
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
    if (!card.customer?.name && c.name) apply([{ type: 'customer', phone, name: c.name }], { flash: true });
  } catch {
    if (seq !== lookupSeq) return;
    known = { phone, name: '', orders: [] };
  }
  renderRepeat();
}

/* ---------- typing: a sentence, one value, or a note ---------- */

function openEdit(next) {
  edit = next;
  renderTray();
  const input = $('#say-input');
  if (edit?.kind === 'field') {
    const v = card.measurements[edit.field];
    input.value = v === undefined ? '' : String(v);
  } else input.value = '';
  input.focus();
  input.select?.();
}

function closeEdit() {
  edit = null;
  if (core) renderTray();
}

function renderTray() {
  const t = T();
  const tray = trayOpen || edit !== null || micState === 'unsupported';
  $('#console').dataset.tray = tray ? 'open' : 'closed';
  $('#kbd').setAttribute('aria-expanded', String(tray));
  const chip = $('#say-field');
  const input = $('#say-input');
  chip.hidden = !edit;
  for (const n of document.querySelectorAll('[data-dim]')) n.classList.toggle('is-editing', edit?.kind === 'field' && n.dataset.dim === edit.field);
  $('#say-x').hidden = !edit && !trayOpen;
  if (edit?.kind === 'field') {
    chip.textContent = fieldLabel(edit.field);
    input.inputMode = 'decimal';
    input.placeholder = '';
  } else if (edit?.kind === 'note') {
    chip.textContent = t.note;
    input.inputMode = 'text';
    input.placeholder = t.notePh;
  } else {
    input.inputMode = 'text';
    input.placeholder = t.typePh;
  }
}

function submitTyped() {
  const input = $('#say-input');
  const text = input.value.trim();
  if (edit?.kind === 'field') {
    const raw = text.replace('¼', '.25').replace('½', '.5').replace('¾', '.75').replace(/\s+/g, '');
    const v = Number.parseFloat(raw);
    if (!raw) { closeEdit(); return; }
    if (!(Number.isFinite(v) && v > 0)) { toast(T().msg.notNumber, 'warn'); return; }
    apply([{ type: 'set', field: edit.field, value: v }]);
    input.value = '';
    closeEdit();
    return;
  }
  if (edit?.kind === 'note') {
    if (text) apply([{ type: 'note', text }]);
    input.value = '';
    closeEdit();
    return;
  }
  input.value = '';
  handleText(text);
}

/* ---------- rendering ---------- */

function fieldsOf(garment) {
  return core.GARMENTS[garment]?.fields ?? [];
}

// The garment's standard rows, then any other field that was spoken for this card.
function rowIds(c = card) {
  const base = c.garment ? fieldsOf(c.garment) : [];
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

function renderCustomer(changed) {
  const phoneEl = $('#cust-phone');
  const nameEl = $('#cust-name');
  const phone = digits(card.customer?.phone);
  if (document.activeElement !== phoneEl) phoneEl.value = prettyPhone(phone);
  if (document.activeElement !== nameEl) nameEl.value = card.customer?.name || '';
  phoneEl.placeholder = T().phone;
  nameEl.placeholder = T().name;
  if (changed.includes('customer')) flashEl($('.cust'));
}

// "Same as last time" is offered only to a returning customer, and only before measuring starts.
function renderRepeat() {
  const btn = $('#repeat-btn');
  const phone = digits(card.customer?.phone);
  const has = Object.keys(card.measurements || {}).length > 0;
  const g = card.garment;
  const orders = known && known.phone === phone ? known.orders || [] : [];
  const match = g ? orders.some((o) => o.garment === g) : orders.length > 0;
  btn.hidden = has || !match;
  $('#repeat-label').textContent = T().same(g ? garmentLabel(g) : '');
}

function renderChooser() {
  const wrap = $('#garments');
  const ids = Object.keys(core.GARMENTS);
  if (wrap.childElementCount !== ids.length) {
    wrap.replaceChildren(...ids.map((id) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'garment';
      b.dataset.garment = id;
      b.addEventListener('click', () => {
        if (card.garment === id) { choosing = false; render([]); return; }
        apply([{ type: 'garment', garment: id }]);
      });
      return b;
    }));
  }
  for (const b of wrap.children) {
    b.textContent = garmentLabel(b.dataset.garment);
    b.lang = hi() ? 'hi' : 'en';
    b.setAttribute('aria-pressed', String(b.dataset.garment === card.garment));
  }
  const open = !card.garment || choosing;
  $('#choose').hidden = !open;
  $('#choose').classList.toggle('is-over', Boolean(card.garment));
  const empty = !card.garment && !Object.keys(card.measurements || {}).length && !digits(card.customer?.phone);
  $('#headline').hidden = !(empty && store.get('tt.examples') !== 'done');
  $('#garment-btn').setAttribute('aria-expanded', String(open && Boolean(card.garment)));
}

function renderDrawing(changed) {
  const garment = card.garment;
  const svg = $('#flat');
  const margin = $('#margin');
  $('#pattern-bar').hidden = !garment;
  svg.toggleAttribute('hidden', !garment || choosing);
  if (!garment) { margin.hidden = true; flat = null; return; }

  const fields = rowIds();
  const labels = Object.fromEntries(fields.map((f) => [f, fieldLabel(f)]));
  const key = `${garment}|${fields.join(',')}|${lang}`;
  if (!flat || flat.key !== key) {
    flat = renderFlat(svg, garment, {
      fieldIds: fields, labels, hindi: hi(), sayAgain: T().sayAgain,
      onPick: (f) => openEdit({ kind: 'field', field: f }),
    });
    flat.key = key;
  }
  const warn = new Set((core.warnings(card) || []).map((w) => w.field));
  const before = {};
  if (earlier && earlier.garment === garment && (earlier.unit || 'in') === (card.unit || 'in')) {
    for (const [f, v] of Object.entries(earlier.measurements || {})) before[f] = v;
  }
  flat.update(card.measurements, card.unit, changed, { warn, before });

  // Rows the drawing has no line for sit in the margin, written the same way.
  const rest = fields.filter((f) => !flat.drawn.has(f));
  margin.hidden = !rest.length || choosing;
  margin.replaceChildren(...rest.map((f) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mdim';
    b.dataset.dim = f;
    const v = card.measurements[f];
    const has = typeof v === 'number';
    b.dataset.value = has ? formatValue(v) : '';
    b.classList.toggle('is-empty', !has);
    b.classList.toggle('is-warn', has && warn.has(f));
    b.innerHTML = '<span class="mdim-name"></span><span class="mdim-rule" aria-hidden="true"></span><span class="mdim-old"></span><span class="mdim-value"></span>';
    b.querySelector('.mdim-name').textContent = fieldLabel(f);
    b.querySelector('.mdim-name').lang = hi() ? 'hi' : 'en';
    const was = before[f];
    b.querySelector('.mdim-old').textContent = has && typeof was === 'number' && was !== v ? formatValue(was) : '';
    b.querySelector('.mdim-value').textContent = has ? formatValue(v) + (card.unit === 'cm' ? ' cm' : '″') : '—';
    b.addEventListener('click', () => openEdit({ kind: 'field', field: f }));
    if (changed.includes(f) && has) flashEl(b);
    li.append(b);
    return li;
  }));

  $('#garment-name').textContent = garmentLabel(garment);
  $('#garment-name').lang = hi() ? 'hi' : 'en';
  const from = $('#from-tag');
  from.hidden = !earlier || earlier.garment !== garment;
  if (earlier) from.textContent = `${T().from} No. ${pad(earlier.id)}`;
  for (const b of document.querySelectorAll('[data-unit]')) b.setAttribute('aria-pressed', String(b.dataset.unit === (card.unit || 'in')));
}

function renderStub(changed) {
  const t = T();
  const del = $('#delivery');
  del.value = card.deliveryDate || '';
  const dh = $('#delivery-human');
  dh.textContent = card.deliveryDate ? humanDate(card.deliveryDate) : t.delivery;
  dh.lang = hi() && !card.deliveryDate ? 'hi' : 'en';
  $('#delivery-btn').classList.toggle('is-set', Boolean(card.deliveryDate));
  if (changed.includes('delivery')) flashEl($('#delivery-btn'));

  const notes = $('#notes-list');
  notes.replaceChildren(...(card.notes || []).map((n) => {
    const li = document.createElement('li');
    li.textContent = n;
    return li;
  }));
  if (changed.includes('notes')) flashEl(notes.lastElementChild);
  // With notes on the card, the add button shrinks to its plus sign beside them.
  const nb = $('#note-btn');
  nb.classList.toggle('is-compact', Boolean(card.notes?.length));
  if (card.notes?.length) nb.setAttribute('aria-label', t.note); else nb.removeAttribute('aria-label');

  const fresh = isFresh();
  const stamp = $('#stamp');
  stamp.hidden = !saved;
  stamp.classList.toggle('is-stale', Boolean(saved) && !fresh);
  $('#slip-no').textContent = saved ? `No. ${pad(saved.id)}` : '';
  $('#stamp-state').textContent = saved && sentSig === saved.sig && fresh ? t.sent : t.saved;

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
  const started = Boolean(card.garment || digits(card.customer?.phone) || Object.keys(card.measurements).length);
  $('#stub-tools').hidden = !started;
}

const NEXT_ICON = { save: '#i-save', send: '#i-send', new: '#i-blank' };

// One solid action at a time: Save once there are numbers, then Send, then New customer.
function renderNext() {
  const btn = $('#next');
  let cmd = null;
  if (Object.keys(card.measurements || {}).length) {
    if (!isFresh()) cmd = 'save';
    else if (sentSig !== saved.sig) cmd = 'send';
    else cmd = 'new';
  }
  btn.hidden = !cmd;
  if (!cmd) return;
  btn.dataset.cmd = cmd;
  btn.querySelector('use').setAttribute('href', NEXT_ICON[cmd]);
  $('#next-label').textContent = T()[cmd];
  btn.lang = hi() ? 'hi' : 'en';
}

function renderUndo() {
  $('#undo-btn').hidden = !(card.history?.length);
}

// First visit on a wide screen: one sentence to try, always the next step of the flow.
function renderExamples() {
  const box = $('#examples');
  if (store.get('tt.examples') === 'done' || !core) { box.hidden = true; return; }
  let s = null;
  if (!digits(card.customer?.phone) || !card.garment) s = EXAMPLES.customer;
  else if (!Object.keys(card.measurements).length) s = EXAMPLES.measures;
  else if (!card.deliveryDate) s = EXAMPLES.delivery;
  else if (!saved) s = EXAMPLES.save;
  box.hidden = !s;
  $('#example').textContent = s || '';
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
  setMic(micState);
}

function render(changed = []) {
  renderCustomer(changed);
  renderRepeat();
  renderChooser();
  renderDrawing(changed);
  renderStub(changed);
  renderNext();
  renderUndo();
  renderTray();
  renderExamples();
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
  document.body.classList.toggle('no-speech', state === 'unsupported');
  if (core) renderTray();
}

function setLang(next) {
  lang = next;
  store.set('tt.lang', next);
  document.documentElement.dataset.speech = next;
  listener?.setLang(next);
  renderStatic();
  $('#toast').hidden = true;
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
}

async function loadRegister() {
  const list = $('#register-list');
  const t = T();
  try {
    const orders = await api('/api/orders?limit=40');
    if (!orders.length) {
      const li = document.createElement('li');
      li.className = 'register-empty';
      li.textContent = t.msg.empty;
      list.replaceChildren(li);
      return;
    }
    list.replaceChildren(...orders.map((o) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `/card/${o.id}`;
      a.className = 'reg-row';
      a.innerHTML = `<span class="reg-no"></span><span class="reg-who"><strong></strong><span class="reg-phone"></span></span>
        <span class="reg-garment"></span><span class="reg-when"><span class="reg-made"></span><span class="reg-due"></span></span>`;
      a.querySelector('.reg-no').textContent = pad(o.id);
      a.querySelector('strong').textContent = o.customer?.name || t.noName;
      a.querySelector('.reg-phone').textContent = prettyPhone(o.customer?.phone);
      a.querySelector('.reg-garment').textContent = garmentLabel(o.garment);
      a.querySelector('.reg-made').textContent = o.createdAt ? humanDate(o.createdAt, { day: 'numeric', month: 'short' }) : '';
      const due = a.querySelector('.reg-due');
      if (o.deliveryDate) {
        due.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-cal"/></svg><span></span>';
        due.querySelector('span').textContent = humanDate(o.deliveryDate);
      }
      li.append(a);
      return li;
    }));
  } catch {
    const li = document.createElement('li');
    li.className = 'register-empty';
    li.textContent = t.msg.loadFail;
    list.replaceChildren(li);
  }
}

/* ---------- wiring ---------- */

function command(name) {
  busy = busy.then(() => run([{ type: 'command', name }]).catch((err) => toast(err.message, 'warn')));
  return busy;
}

function wire() {
  $('#say').addEventListener('submit', (e) => { e.preventDefault(); submitTyped(); });
  $('#say-input').addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeEdit(); } });
  $('#say-x').addEventListener('click', () => { if (edit) closeEdit(); else { trayOpen = false; renderTray(); } });
  $('#kbd').addEventListener('click', () => {
    trayOpen = !(trayOpen || edit);
    edit = null;
    renderTray();
    if (trayOpen) $('#say-input').focus();
  });

  for (const b of document.querySelectorAll('[data-cmd]')) {
    if (b.id === 'next') continue;
    b.addEventListener('click', () => command(b.dataset.cmd));
  }
  $('#next').addEventListener('click', () => command($('#next').dataset.cmd));
  $('#repeat-btn').addEventListener('click', () => { busy = busy.then(() => run([{ type: 'command', name: 'repeat' }])); });
  $('#garment-btn').addEventListener('click', () => { choosing = !choosing; render([]); });
  $('#note-btn').addEventListener('click', () => openEdit({ kind: 'note' }));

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

  $('#example').addEventListener('click', (e) => handleText(e.currentTarget.textContent));

  // The fixed dock on a phone grows and shrinks; keep the page's end clear of it.
  const ro = new ResizeObserver(() => {
    document.documentElement.style.setProperty('--dock-h', `${Math.ceil($('#console').getBoundingClientRect().height)}px`);
    flat?.layout();
  });
  ro.observe($('#console'));
  ro.observe($('#flat'));
}

async function boot() {
  wire();
  listener = createListener({
    onInterim: (t) => { $('#interim').textContent = t; $('#mic-dock').classList.toggle('has-interim', Boolean(t)); },
    onFinal: (t) => { $('#interim').textContent = ''; $('#mic-dock').classList.remove('has-interim'); handleText(t); },
    onState: setMic,
  });
  if (!speechSupported) setMic('unsupported');
  setLang(lang);

  try {
    const [parse, cardMod, garments] = await Promise.all([
      import('/core/parse.js'), import('/core/card.js'), import('/core/garments.js'),
    ]);
    core = {
      parseUtterance: parse.parseUtterance,
      emptyCard: cardMod.emptyCard,
      applyActions: cardMod.applyActions,
      warnings: cardMod.warnings,
      readBack: cardMod.readBack,
      receiptText: cardMod.receiptText,
      GARMENTS: garments.GARMENTS,
      FIELDS: garments.FIELDS,
    };
  } catch (err) {
    document.body.classList.add('core-missing');
    $('#mic-status').textContent = 'Reload the page';
    console.error(err);
    return;
  }
  card = core.emptyCard();
  render([]);
  document.fonts?.ready.then(() => flat?.layout());
  api('/api/config').then((c) => { if (c?.shopName) config = c; }).catch(() => {});
  if (location.hash === '#register') showView('register');
  document.body.classList.add('ready');
}

boot();
