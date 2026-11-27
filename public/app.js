import { createListener, speak, canSpeak, speechSupported } from './speech.js';
import { renderFlat, formatValue } from './flat.js';

const $ = (sel) => document.querySelector(sel);

const EXAMPLES = [
  'customer 98765 43210 Ramesh, shirt',
  'chest 40 waist 34 shoulder 17 and a half sleeve 24 length 29 neck 15',
  'customer 98765 43210, pant, same as last time, waist one inch loose',
];

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
};

let core = null; // { parseUtterance, emptyCard, applyActions, warnings, missingFields, readBack, receiptText, GARMENTS, FIELDS }
let card = null;
let config = { shopName: 'Tape Talk Tailors' };
let lang = store.get('tt.lang') === 'hi-IN' ? 'hi-IN' : 'en-IN';
let saved = null; // { id, sig }
let known = null; // { phone, name, orders }
let flat = null;
let listener = null;
let micState = 'idle';
let busy = Promise.resolve();
let confirmSig = null; // a card with odd values is saved only when save is asked twice
const heard = [];

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- small helpers ---------- */

function toast(message, kind = 'info') {
  const t = $('#toast');
  t.textContent = message;
  t.dataset.kind = kind;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 4200);
}

function prettyPhone(p) {
  return p && p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : (p || '');
}

function digits(text) {
  let d = String(text || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  return d;
}

function fieldLabel(id) {
  return core.FIELDS[id]?.label ?? { en: id, hi: '' };
}

function garmentLabel(id) {
  return core.GARMENTS[id]?.label ?? { en: id ?? '', hi: '' };
}

function humanDate(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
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
  if (digits(before.customer?.phone) !== digits(card.customer?.phone)) lookupCustomer();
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
      if (isCmd(a, 'new')) { flush(); saved = null; known = null; }
      batch.push(a);
    }
  }
  flush();
}

function handleText(text, source = 'voice') {
  const clean = String(text || '').trim();
  if (!clean || !core) return;
  busy = busy.then(async () => {
    const { actions = [], leftover = [] } = core.parseUtterance(clean, { garment: card.garment, filled: Object.keys(card.measurements || {}), now: new Date() });
    addHeard(clean, leftover, source, actions.length);
    try {
      await run(actions);
    } catch (err) {
      toast(err.message || 'Something went wrong', 'warn');
    }
  });
  return busy;
}

/* ---------- commands ---------- */

// The customer's last order for the garment on the card (as it will be after `pending`).
async function fetchPrevious(pending) {
  const phone = digits(pending.customer?.phone);
  if (phone.length !== 10) { toast('Say the customer’s phone number first, then “same as last time”.', 'warn'); return null; }
  const garment = pending.garment || known?.orders?.[0]?.garment;
  if (!garment) { toast('Say the garment first, then “same as last time”.', 'warn'); return null; }
  try {
    const order = await api(`/api/customers/${phone}/last?garment=${encodeURIComponent(garment)}`);
    const when = order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'earlier';
    toast(`Loaded ${garmentLabel(garment).en.toLowerCase()} card No. ${order.id} from ${when}.`);
    return { garment: order.garment, unit: order.unit, measurements: order.measurements };
  } catch (err) {
    if (err.status === 404) toast(`No earlier ${garmentLabel(garment).en.toLowerCase()} card for ${prettyPhone(phone)}.`, 'warn');
    else toast(err.message, 'warn');
    return null;
  }
}

async function save() {
  const p = orderPayload();
  if (p.customer.phone.length !== 10) { toast('Add a 10-digit phone number before saving.', 'warn'); focusField('#cust-phone'); return null; }
  if (!p.garment) { toast('Choose the garment before saving.', 'warn'); return null; }
  if (!Object.keys(p.measurements).length) { toast('No measurements yet. Say them, then “save”.', 'warn'); return null; }
  const sig = JSON.stringify(p);
  if (saved && saved.sig === sig) { toast(`Already saved as card No. ${saved.id}.`); return saved; }
  const warns = core.warnings(card) || [];
  if (warns.length && confirmSig !== sig) {
    confirmSig = sig;
    toast(`${warns[0].message} Or say “save” again to keep it.`, 'warn');
    return null;
  }
  try {
    const order = await api('/api/orders', { method: 'POST', body: sig });
    saved = { id: order.id, sig };
    store.set('tt.examples', 'done');
    renderStub();
    toast(`Saved as card No. ${order.id}.`);
    lookupCustomer(true);
    return saved;
  } catch (err) {
    toast(`Not saved: ${err.message}`, 'warn');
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
  if (digits(card.customer?.phone).length !== 10) { toast('Add the customer’s phone number to send.', 'warn'); return; }
  const s = (saved && saved.sig === JSON.stringify(orderPayload())) ? saved : await save();
  if (!s) return;
  const url = whatsappUrl(s.id);
  renderStub();
  toast(`Opening WhatsApp for ${prettyPhone(digits(card.customer.phone))}.`);
  const w = window.open(url, '_blank');
  if (w) { try { w.opener = null; } catch { /* cross origin */ } }
  else toast('Tap “Open WhatsApp” on the counterfoil to send.', 'warn');
}

async function readBack() {
  const text = core.readBack(card, lang.startsWith('hi') ? 'hi' : 'en');
  if (!canSpeak) { toast(text); return; }
  listener?.pause();
  toast(text);
  await speak(text, lang);
  listener?.resume();
}

function focusField(sel) {
  const el = $(sel);
  el?.focus();
}

/* ---------- customer lookup ---------- */

let lookupSeq = 0;
async function lookupCustomer(force = false) {
  const phone = digits(card.customer?.phone);
  const seq = ++lookupSeq;
  if (phone.length !== 10) { known = null; renderReturning(); return; }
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
  renderReturning();
}

/* ---------- rendering ---------- */

function renderGarments() {
  const wrap = $('#garments');
  const ids = Object.keys(core.GARMENTS);
  if (wrap.childElementCount !== ids.length) {
    wrap.replaceChildren(...ids.map((id) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'garment';
      b.dataset.garment = id;
      const l = garmentLabel(id);
      b.innerHTML = `<span class="g-en"></span><span class="g-hi" lang="hi"></span>`;
      b.querySelector('.g-en').textContent = l.en;
      b.querySelector('.g-hi').textContent = l.hi;
      b.addEventListener('click', () => apply([{ type: 'garment', garment: id }]));
      return b;
    }));
  }
  for (const b of wrap.children) b.setAttribute('aria-pressed', String(b.dataset.garment === card.garment));
}

function fieldsOf(garment) {
  return core.GARMENTS[garment]?.fields ?? [];
}

// The garment's standard rows, then any other field that was spoken for this card.
function rowIds(c = card) {
  const base = c.garment ? fieldsOf(c.garment) : [];
  const extra = Object.keys(c.measurements || {}).filter((f) => !base.includes(f) && core.FIELDS[f]);
  return [...base, ...extra];
}

let rowsKey = null;
function renderRows(changed) {
  const list = $('#rows');
  const fields = rowIds();
  const key = `${card.garment}|${fields.join(',')}`;
  if (rowsKey !== key) {
    rowsKey = key;
    if (!card.garment) {
      const li = document.createElement('li');
      li.className = 'rows-empty';
      li.textContent = 'Choose or say the garment: shirt, kurta, pant, blouse, salwar or kameez.';
      list.replaceChildren(li);
    } else {
      list.replaceChildren(...fields.map((f, i) => {
        const li = document.createElement('li');
        li.className = card.garment && !fieldsOf(card.garment).includes(f) ? 'row row-extra' : 'row';
        li.dataset.field = f;
        const l = fieldLabel(f);
        li.innerHTML = `
          <span class="row-no" aria-hidden="true"></span>
          <label class="row-label" for="v-${f}"><span class="row-en"></span><span class="row-hi" lang="hi"></span></label>
          <input class="row-value" id="v-${f}" inputmode="decimal" autocomplete="off" placeholder="—">
          <span class="row-unit" aria-hidden="true"></span>
          <p class="row-warn" hidden></p>`;
        li.querySelector('.row-no').textContent = String(i + 1).padStart(2, '0');
        li.querySelector('.row-en').textContent = l.en;
        li.querySelector('.row-hi').textContent = l.hi;
        const input = li.querySelector('.row-value');
        input.addEventListener('change', () => {
          const raw = input.value.trim().replace('¼', '.25').replace('½', '.5').replace('¾', '.75').replace(/\s+/g, '');
          if (!raw) return;
          const v = Number.parseFloat(raw);
          if (Number.isFinite(v) && v > 0) apply([{ type: 'set', field: f, value: v }]);
          else { input.value = formatValue(card.measurements[f]); toast('Type a number, like 40 or 17.5', 'warn'); }
        });
        input.addEventListener('focus', () => { if (card.measurements[f] !== undefined) input.value = String(card.measurements[f]); });
        input.addEventListener('blur', () => { input.value = formatValue(card.measurements[f]); });
        return li;
      }));
    }
  }
  const hi = lang.startsWith('hi');
  const warns = new Map((core.warnings(card) || []).map((w) => [w.field, (hi && w.messageHi) || w.message]));
  for (const li of list.querySelectorAll('.row')) {
    const f = li.dataset.field;
    const v = card.measurements[f];
    const input = li.querySelector('.row-value');
    if (document.activeElement !== input) input.value = formatValue(v);
    li.classList.toggle('is-empty', v === undefined);
    li.querySelector('.row-unit').textContent = card.unit === 'cm' ? 'cm' : 'in';
    const warn = li.querySelector('.row-warn');
    const msg = warns.get(f);
    warn.hidden = !msg;
    warn.textContent = msg || '';
    li.classList.toggle('has-warn', Boolean(msg));
    if (changed.includes(f)) flashEl(li);
  }
}

function flashEl(el) {
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 1400);
}

function renderFlatPanel(changed) {
  const garment = card.garment || 'shirt';
  const fields = card.garment ? fieldsOf(card.garment) : fieldsOf('shirt');
  const drawn = card.garment ? rowIds() : fields;
  const labels = Object.fromEntries(drawn.map((f) => [f, fieldLabel(f).en]));
  const key = `${garment}|${drawn.join(',')}`;
  if (!flat || flat.key !== key) {
    flat = renderFlat($('#flat'), garment, { fieldIds: drawn, labels });
    flat.key = key;
  }
  flat.update(card.measurements, card.unit, changed);
  const isPant = ['pant', 'salwar'].includes(garment);
  $('#pt-garment').textContent = garmentLabel(garment).en || 'Shirt';
  $('#pt-piece').textContent = isPant ? 'Front · cut 2' : 'Front · cut 2 · on fold for back';
  const name = card.customer?.name || prettyPhone(digits(card.customer?.phone));
  $('#pt-customer').textContent = `Customer: ${name || '—'}`;
  const filled = fields.filter((f) => card.measurements[f] !== undefined).length;
  $('#pattern-count').textContent = `${filled} of ${fields.length} measured`;
  $('#pattern-cap').firstElementChild.textContent = `Pattern piece, ${garmentLabel(garment).en.toLowerCase()} front`;
  $('#progress-fill').style.width = fields.length ? `${(filled / fields.length) * 100}%` : '0%';
}

function renderCustomer(changed) {
  const phoneEl = $('#cust-phone');
  const nameEl = $('#cust-name');
  const phone = digits(card.customer?.phone);
  if (document.activeElement !== phoneEl) phoneEl.value = prettyPhone(phone);
  if (document.activeElement !== nameEl) nameEl.value = card.customer?.name || '';
  if (changed.includes('customer')) flashEl($('.customer'));
}

function renderReturning() {
  const box = $('#returning');
  const phone = digits(card.customer?.phone);
  if (!known || known.phone !== phone || !known.orders?.length) { box.hidden = true; return; }
  const n = known.orders.length;
  const g = card.garment;
  const hasGarment = g ? known.orders.some((o) => o.garment === g) : true;
  $('#returning-text').textContent = `Returning customer, ${n} earlier card${n === 1 ? '' : 's'}`
    + (g && !hasGarment ? ` (none for ${garmentLabel(g).en.toLowerCase()})` : '');
  const btn = $('#repeat-btn');
  btn.disabled = !hasGarment;
  btn.textContent = g ? `Same as last ${garmentLabel(g).en.toLowerCase()}` : 'Same as last time';
  box.hidden = false;
}

function renderExtras(changed) {
  const del = $('#delivery');
  if (document.activeElement !== del) del.value = card.deliveryDate || '';
  $('#delivery-human').textContent = card.deliveryDate ? humanDate(card.deliveryDate) : 'not set';
  if (changed.includes('delivery')) flashEl(del.closest('.field'));
  const notes = $('#notes-list');
  const list = card.notes || [];
  notes.replaceChildren(...(list.length ? list : ['none']).map((n) => {
    const li = document.createElement('li');
    li.textContent = n;
    if (!list.length) li.className = 'note-empty';
    return li;
  }));
  if (changed.includes('notes')) flashEl(notes);
}

function renderUnit() {
  for (const b of document.querySelectorAll('[data-unit]')) b.setAttribute('aria-pressed', String(b.dataset.unit === (card.unit || 'in')));
}

function renderStub() {
  const p = orderPayload();
  const fresh = saved && saved.sig === JSON.stringify(p);
  const slip = $('#slip');
  slip.classList.toggle('is-saved', Boolean(fresh));
  $('#slip-no').textContent = fresh ? `No. ${String(saved.id).padStart(4, '0')}` : (saved ? `No. ${String(saved.id).padStart(4, '0')} · changed since save` : 'No. — not saved');
  const line = $('#stub-line');
  const links = $('#stub-links');
  if (fresh) {
    const who = p.customer.name || prettyPhone(p.customer.phone);
    line.textContent = `Card No. ${saved.id} · ${who} · ${garmentLabel(p.garment).en}`
      + (p.deliveryDate ? ` · delivery ${humanDate(p.deliveryDate)}` : '');
    links.innerHTML = '';
    const open = document.createElement('a');
    open.href = `/card/${saved.id}`;
    open.textContent = `Open /card/${saved.id}`;
    open.target = '_blank';
    open.rel = 'noopener';
    const wa = document.createElement('a');
    wa.href = whatsappUrl(saved.id);
    wa.textContent = 'Open WhatsApp';
    wa.target = '_blank';
    wa.rel = 'noopener';
    links.append(open, wa);
  } else {
    line.textContent = saved ? 'Changed after saving. Say “save” again to keep the change.' : 'Not saved yet. Say “save” when the card is complete.';
    links.replaceChildren();
  }
}

function render(changed = []) {
  renderGarments();
  renderCustomer(changed);
  renderRows(changed);
  renderFlatPanel(changed);
  renderExtras(changed);
  renderUnit();
  renderReturning();
  renderStub();
}

/* ---------- heard log ---------- */

function addHeard(text, leftover, source, count) {
  heard.unshift({ text, leftover, source, count });
  heard.length = Math.min(heard.length, 4);
  const list = $('#heard-list');
  list.replaceChildren(...heard.map((h, i) => {
    const li = document.createElement('li');
    if (i === 0) li.className = 'latest';
    const q = document.createElement('q');
    q.textContent = h.text;
    li.append(q);
    const meta = document.createElement('span');
    meta.className = 'heard-meta';
    meta.textContent = h.source === 'voice' ? 'spoken' : 'typed';
    li.append(meta);
    if (h.leftover?.length) {
      const lo = document.createElement('p');
      lo.className = 'leftover';
      lo.textContent = `not understood: ${h.leftover.join(' ')}`;
      li.append(lo);
    } else if (!h.count) {
      const lo = document.createElement('p');
      lo.className = 'leftover';
      lo.textContent = 'nothing to fill from this';
      li.append(lo);
    }
    return li;
  }));
}

/* ---------- mic ---------- */

const MIC_TEXT = {
  idle: 'Tap to speak',
  starting: 'Starting the mic…',
  listening: 'Listening. Tap to stop.',
  paused: 'Reading the card aloud…',
  denied: 'Microphone blocked. Allow it from the lock icon in the address bar, then tap again.',
  nomic: 'No microphone found. Type below instead.',
  unsupported: 'Speech needs Chrome. Type what you would say below.',
  error: 'Speech service could not be reached. Typing still works.',
};

function setMic(state, detail) {
  micState = state;
  const btn = $('#mic');
  const dock = $('#mic-dock');
  dock.dataset.state = state;
  btn.setAttribute('aria-pressed', String(['listening', 'starting', 'paused'].includes(state)));
  $('#mic-label').textContent = btn.getAttribute('aria-pressed') === 'true' ? 'Stop listening' : 'Start listening';
  $('#mic-status').textContent = detail || MIC_TEXT[state] || '';
  btn.disabled = state === 'unsupported';
  document.body.classList.toggle('no-speech', state === 'unsupported');
}

function setLang(next) {
  lang = next;
  store.set('tt.lang', next);
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === next));
  document.documentElement.dataset.speech = next;
  listener?.setLang(next);
  $('#say-input').placeholder = next === 'hi-IN' ? 'छाती 40 कमर 34 कंधा साढ़े 17' : 'chest 40 waist 34 shoulder 17 and a half';
  if (card) render([]);
}

/* ---------- views ---------- */

async function showView(name) {
  const reg = name === 'register';
  $('#card').hidden = reg;
  $('#register').hidden = !reg;
  for (const a of document.querySelectorAll('[data-view]')) {
    if (a.dataset.view === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (reg) await loadRegister();
}

async function loadRegister() {
  const list = $('#register-list');
  list.innerHTML = '<li class="register-empty">Loading…</li>';
  try {
    const orders = await api('/api/orders?limit=30');
    if (!orders.length) { list.innerHTML = '<li class="register-empty">No cards yet. Saved cards appear here.</li>'; return; }
    list.replaceChildren(...orders.map((o) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `/card/${o.id}`;
      a.className = 'reg-row';
      const filled = Object.keys(o.measurements || {}).length;
      a.innerHTML = `<span class="reg-no"></span><span class="reg-who"><strong></strong><span class="reg-phone"></span></span>
        <span class="reg-garment"></span><span class="reg-meta"></span>`;
      a.querySelector('.reg-no').textContent = `No. ${String(o.id).padStart(4, '0')}`;
      a.querySelector('strong').textContent = o.customer?.name || 'No name';
      a.querySelector('.reg-phone').textContent = prettyPhone(o.customer?.phone);
      a.querySelector('.reg-garment').textContent = `${garmentLabel(o.garment).en} · ${filled} sizes`;
      const made = o.createdAt ? new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';
      a.querySelector('.reg-meta').textContent = `${made}${o.deliveryDate ? ` → ${humanDate(o.deliveryDate)}` : ''}`;
      li.append(a);
      return li;
    }));
  } catch (err) {
    list.innerHTML = '';
    const li = document.createElement('li');
    li.className = 'register-empty';
    li.textContent = `Could not load the register: ${err.message}`;
    list.append(li);
  }
}

/* ---------- wiring ---------- */

function wire() {
  $('#say').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#say-input');
    const text = input.value;
    input.value = '';
    handleText(text, 'typed');
  });

  for (const b of document.querySelectorAll('[data-cmd]')) {
    b.addEventListener('click', () => {
      busy = busy.then(() => run([{ type: 'command', name: b.dataset.cmd }]).catch((err) => toast(err.message, 'warn')));
    });
  }
  $('#repeat-btn').addEventListener('click', () => { busy = busy.then(() => run([{ type: 'command', name: 'repeat' }])); });

  for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang));
  for (const b of document.querySelectorAll('[data-unit]')) b.addEventListener('click', () => apply([{ type: 'unit', unit: b.dataset.unit }]));

  $('#cust-phone').addEventListener('change', (e) => {
    const d = digits(e.target.value);
    if (d && d.length !== 10) { toast('Phone number needs 10 digits.', 'warn'); return; }
    apply([{ type: 'customer', phone: d }]);
  });
  $('#cust-name').addEventListener('change', (e) => apply([{ type: 'customer', name: e.target.value.trim() }]));
  $('#delivery').addEventListener('change', (e) => { if (e.target.value) apply([{ type: 'delivery', date: e.target.value }]); });

  $('#mic').addEventListener('click', () => {
    if (!listener?.supported) return;
    if (canSpeak) { try { speechSynthesis.cancel(); } catch { /* ignore */ } }
    listener.toggle();
  });

  for (const a of document.querySelectorAll('[data-view]')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      history.replaceState(null, '', `#${a.dataset.view}`);
      showView(a.dataset.view);
      document.getElementById(a.dataset.view)?.focus({ preventScroll: true });
    });
  }

  const ex = $('#examples');
  if (store.get('tt.examples') !== 'done') {
    ex.hidden = false;
    $('#examples-list').replaceChildren(...EXAMPLES.map((s) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'example';
      b.textContent = s;
      b.addEventListener('click', () => {
        handleText(s, 'typed');
        b.classList.add('used');
      });
      li.append(b);
      return li;
    }));
  }
}

async function boot() {
  wire();
  listener = createListener({
    onInterim: (t) => { $('#interim').textContent = t; },
    onFinal: (t) => { $('#interim').textContent = ''; handleText(t, 'voice'); },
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
      missingFields: cardMod.missingFields,
      readBack: cardMod.readBack,
      receiptText: cardMod.receiptText,
      GARMENTS: garments.GARMENTS,
      FIELDS: garments.FIELDS,
    };
  } catch (err) {
    document.body.classList.add('core-missing');
    $('#mic-status').textContent = 'The measurement parser did not load. Reload the page.';
    console.error(err);
    return;
  }
  card = core.emptyCard();
  render([]);
  api('/api/config').then((c) => { if (c?.shopName) config = c; }).catch(() => {});
  const view = location.hash === '#register' ? 'register' : 'card';
  if (view === 'register') showView('register');
  document.body.classList.add('ready');
}

reduceMotion.addEventListener?.('change', () => document.body.classList.toggle('reduce-motion', reduceMotion.matches));
boot();
