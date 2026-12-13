// tapetalk, the tailor app: screens, and the measuring engine behind them.
//
// Screens (index.html): the way in (tailor/entry.js), Home / Orders / Customers / My shop and the
// pages opened from them (tailor/pages.js), "Who is it for?" (here), and the Measure screen
// (tailor/measure-view.js draws it; this file feeds it).
//
// The engine is the Round 2 / slice 2-3 one: everything heard for a card goes into one running
// transcript that is replayed into the card on every change (core/session), each settled value
// is read back in the earphone from recorded clips (core/settle, core/speakplan, tailor/clips),
// the app's own voice is never taken as speech (core/echo), the card is kept on the phone
// (tailor/store) and backed up to the shop's server (tailor/sync).
import { createListener, speechSupported, streamSupported, setTrace } from './speech.js';
import { unlock as unlockAudio, load as loadClips, createPlayer, revive as reviveAudio, played as clipsPlayed } from './tailor/clips.js';
import { formatValue } from './flat.js';
import { openStore } from './tailor/store.js';
import { createSync } from './tailor/sync.js';
import * as auth from './tailor/auth.js';
import { WORDS, LANGS } from './tailor/words.js';
import { $, $$, esc, IC, markSVG, toast, ymd, prettyPhone, digitsOf, phoneTen, artOf, reduced, blankItems, restorable } from './tailor/ui.js';
import { createWrapView } from './tailor/wrap-view.js';
import { renderCard } from './tailor/slip.js';
import { createEntry, playSplash } from './tailor/entry.js';
import { createPages } from './tailor/pages.js';
import { createMeasureView } from './tailor/measure-view.js';
import { startVoice } from './voice/driver.js';
import { watchDom, swapDom, askForms, matches as matchForms, variants as formVariants, shown as shownForm } from './forms.js';

// Small settings of this browser (language, earphones, the day the PIN was last entered).
const local = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* private mode */ } },
};

/* ---------- language: one at a time; the pill cycles ---------- */
let lang = (local.get('tt.lang') || '').startsWith('hi') ? 'hi' : 'en';
const hi = () => lang === 'hi';
watchDom(document.body, () => lang);
const T = () => WORDS[lang];
const speechLang = () => LANGS.find((l) => l.code === lang).speech;
const clipLang = () => lang;

// The rail on the Measure screen, in the approved order. A kameez appears only on a card that has one.
const RAIL = ['shirt', 'kurta', 'pant', 'blouse', 'salwar', 'sherwani', 'waistcoat'];
const TABS = new Set(['home', 'orders', 'customers', 'shop']);

let core = null;
let config = { shopName: 'tapetalk' };
let card = null;
let currentRec = null; // the stored record of this card once saved, and the card's content then
let savedSig = null;
let sentSig = null;
let earlier = null; // the card copied by "same as last time"
let db = null;
let sync = null;
let shop = null; // { shopId, shopName, pinCheck } kept on the phone
let shopInfo = null; // the server's view of the shop (name, area, UPI ID, phone, kind)
let allCards = [];
let customers = [];
let matches = [];
let listener = null;
let busy = Promise.resolve();
let confirmSig = null; // a card with odd values is saved only when Done is asked twice
let doneAsked = null; // "done" with sizes still missing: a second "done" finishes
let session = null;
let player = null;
let settle = null;
let settleTimer = null;
let idleTimer = null;
let resumeTimer = null;
let voice = null; // voice mode (public/voice/driver.js), when the server has it on
let draftTimer = null;
let hearTimer = null;
let earphones = local.get('tt.earphones') !== 'off';
// "Read sizes back" (My shop): when off, nothing is read back in the earphone. Default on.
let readBackOn = local.get('tt.readback') !== 'off';
let wrapMicOn = false; // the wrap-up page's own mic: starts off, independent of Measure's
let earSetByHand = false;
let dropFinal = null;
let micState = 'idle';
let userPaused = false;
let justField = null; // the size spoken last, drawn in orange
let screen = null;
let measureFrom = 'home';
let unusedKey = null; // "Heard, not used": the phrase offered as a note
let entry = null;
let pages = null;
let mview = null;
let who = null;
let wview = null;
let wrapFrom = 'measure'; // where the wrap-up's back arrow goes: 'measure' or 'order'
const photoCache = new Map(); // cloth photos fetched from the server, by id
const IDLE_AFTER_SAVE_MS = 20_000;
const LOUDSPEAKER_TAIL_MS = 150;

const pad = (id) => String(id).padStart(4, '0');
const digits = digitsOf;
const money = (n) => core.formatMoney(n);
const serialOf = (rec) => (rec?.serial ? pad(rec.serial) : '');

function fieldLabel(garment, id) {
  const l = core.fieldLabelFor(garment, id);
  return hi() ? (l.hi || l.en) : l.en;
}
function garmentLabel(id) {
  const shown = T().garmentNames?.[id];
  if (shown) return shown;
  const l = core.GARMENTS[id]?.label ?? { en: id ?? '', hi: id ?? '' };
  return hi() ? (l.hi || l.en) : l.en;
}
const fmt = (v, unit = 'in') => formatValue(v, unit);

// Everything about the card that a save keeps.
const sigOf = (c = card) => JSON.stringify([
  digits(c.customer?.phone), (c.customer?.name || '').trim(), core.itemsOf(c), core.activeIndex(c),
  c.advance ?? null, c.deliveryDate || null, c.notes || [],
]);
const isFresh = () => Boolean(currentRec && savedSig === sigOf());
const hasNums = () => core.itemsOf(card).some((it) => Object.keys(it.measurements).length > 0);

async function api(path, options = {}) {
  let res;
  try {
    res = await fetch(path, { ...options, credentials: 'same-origin', headers: options.body ? { 'Content-Type': 'application/json' } : undefined });
  } catch {
    throw Object.assign(new Error('No connection'), { offline: true });
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw Object.assign(new Error(data?.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}

/* ---------- words on screen ---------- */

function applyWords(root = document) {
  const t = T();
  for (const n of $$('[data-t]', root)) { const v = t[n.dataset.t]; if (typeof v === 'string') n.textContent = v; }
  for (const n of $$('[data-tl]', root)) { const v = t[n.dataset.tl]; if (typeof v === 'string') n.setAttribute('aria-label', v); }
  for (const n of $$('[data-ph]', root)) { const v = t[n.dataset.ph]; if (typeof v === 'string') n.placeholder = v; }
  const next = LANGS[(LANGS.findIndex((l) => l.code === lang) + 1) % LANGS.length];
  for (const b of $$('.lang[data-act="lang"]', root)) {
    b.textContent = next.name;
    b.lang = next.code;
    b.classList.toggle('latin', next.latin);
    b.setAttribute('aria-label', next.code === 'hi' ? 'हिंदी में बदलें' : 'Switch to English');
  }
}

function setLang(next, { fade = false } = {}) {
  lang = next;
  local.set('tt.lang', speechLang());
  const write = () => {
    document.documentElement.lang = lang;
    document.body.classList.toggle('hi', hi());
    listener?.setLang(speechLang());
    voice?.langChanged(lang);
    if (player) loadClips(clipLang());
    applyWords();
    renderNav();
    entry?.refresh();
    who?.refresh();
    renderScreen();
    try { swapDom(document.body, lang); } catch { /* display only */ }
  };
  if (!fade || reduced()) { write(); return; }
  document.body.classList.add('swapping');
  setTimeout(() => { write(); requestAnimationFrame(() => document.body.classList.remove('swapping')); }, 160);
}
function cycleLang() {
  const i = LANGS.findIndex((l) => l.code === lang);
  setLang(LANGS[(i + 1) % LANGS.length].code, { fade: true });
}

/* ---------- screens ---------- */

function go(name, { back = false } = {}) {
  const was = screen;
  if (was === 'measure' && name !== 'measure') leaveMeasure();
  if (was === 'wrap' && name !== 'wrap') { wrapMicOn = false; if (listener?.on) listener.stop(); hearing(false); }
  if (was === 'orders' && name !== 'orders') pages?.closeOrdersSheet();
  screen = name;
  for (const s of $$('#app > .scr')) {
    const on = s.dataset.scr === name;
    if (on && s.hidden) {
      s.hidden = false;
      s.classList.remove('enter', 'back');
      if (!reduced() && was) { void s.offsetWidth; s.classList.add('enter'); if (back) s.classList.add('back'); }
    } else if (!on) s.hidden = true;
  }
  const nav = $('#nav');
  nav.hidden = !TABS.has(name);
  $('#app').classList.toggle('no-nav', nav.hidden);
  $('#app').classList.toggle('on-order', name === 'order');
  for (const b of $$('[data-tab]', nav)) {
    if (b.dataset.tab === name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  renderScreen();
  const s = $(`#scr-${name}`);
  // Back to a tab keeps where the list was; opening a tab starts at the top.
  if (TABS.has(name) && !back) $('.scroll', s)?.scrollTo?.(0, 0);
  if (restorable(name)) session_.set('tt.tab', name);
  guardBack();
  if (authWait && !WAIT_SCREENS.has(name)) queueMicrotask(authLost);
  voice?.screenChanged();
}

/* ---------- the phone's Back button ---------- */
// While the app is away from Home, one extra history entry stands in front of it, so the
// phone's (or the browser's) Back runs the app's own back step instead of leaving the app.
// The address never changes. Home, Welcome and the PIN pad let Back leave as usual.
const session_ = {
  get(key) { try { return sessionStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { if (value == null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value); } catch { /* private mode */ } },
};
const BACK_ROOTS = new Set(['home', 'w', 'p']);
let guarded = false;
function guardBack() {
  if (guarded || !screen || BACK_ROOTS.has(screen)) return;
  try { history.pushState({ tt: 'back' }, ''); guarded = true; } catch { /* no history here */ }
}
function onPopState(e) {
  if (e.state?.tt === 'back') { guarded = true; return; } // Forward, onto the guard again
  guarded = false;
  backStep();
  guardBack();
}
// One step back: an open sheet or ask closes first; otherwise the screen's own back arrow.
function backStep() {
  if (pages?.closeTop()) return;
  switch (screen) {
    case 'order': go(orderBack || 'home', { back: true }); break;
    case 'customer': go('customers', { back: true }); break;
    case 'orders': case 'customers': case 'shop': go('home', { back: true }); break;
    case 'measure': mview?.closeEditor(); busy = busy.then(measureBack).catch((err) => { console.error(err); }); break;
    case 'wrap': if (wview?.sent) go('home', { back: true }); else wrapBack(); break;
    case 'who': who?.back(); break;
    case 'c': case 's': {
      const b = $(`#scr-${screen} [data-act="back"]`);
      if (b && b.style.visibility !== 'hidden') b.click();
      break;
    }
    default: break;
  }
}

/* ---------- the shop's session ended on the server (401) ---------- */
// The tailor is taken to sign in, with one line saying why. Cards stay on the phone and are
// backed up after the sign-in. In the middle of an order (or on the way in) it waits.
const WAIT_SCREENS = new Set(['measure', 'wrap', 'who', 'w', 'c', 's', 'p']);
let authAsked = false;
let authWait = false;
function authLost() {
  if (!shop || authAsked || !entry) return;
  if (!screen || WAIT_SCREENS.has(screen)) { authWait = true; return; }
  authAsked = true;
  authWait = false;
  entry.signIn({ phone: shopInfo?.phone || '' });
  toast(T().signInAgain, 3600);
}

function renderScreen() {
  if (!core || !pages) return;
  switch (screen) {
    case 'home': pages.home(); break;
    case 'orders': pages.orders(); break;
    case 'customers': pages.customers(); break;
    case 'customer': pages.customer(); break;
    case 'shop': pages.shop(); break;
    case 'order': pages.order(); break;
    case 'wrap': wview?.render(); break;
    case 'measure': renderMeasure([]); break;
    default: break;
  }
}

function renderNav() {
  const t = T();
  const nav = $('#nav');
  nav.setAttribute('aria-label', t.navLabel);
  for (const b of $$('[data-tab]', nav)) {
    const k = b.dataset.tab;
    b.setAttribute('aria-label', t.nav[k]);
    if (!b.firstChild) b.innerHTML = k === 'voice' ? markSVG() : IC[k];
  }
  for (const b of $$('[data-back]')) if (!b.firstChild) b.innerHTML = IC.back;
}

function goTab(name) {
  if (name === 'measure') { openWho(); return; }
  go(name);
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
  if (before.garment !== card.garment) { justField = null; changed.push('$garment'); }
  render(changed);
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
    if (screen !== 'measure') keepRecordFresh();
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
  if (screen !== 'measure') keepRecordFresh();
}

// A change made on the wrap-up page to a card already saved is saved again at once.
function keepRecordFresh() {
  if (currentRec && !isFresh() && hasNums()) save({ quiet: true, silentWarn: true });
}

const SCREEN_COMMANDS = new Set(['save', 'send', 'readback', 'balance', 'done']);
const isCmd = (a, name) => a?.type === 'command' && (name ? a.name === name : true);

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
      await screenCommand(a.name);
    } else {
      if (isCmd(a, 'new')) { flush(); resetSession(); }
      batch.push(a);
    }
  }
  flush();
}

async function screenCommand(name) {
  if (name === 'save') await save();
  else if (name === 'send') await send();
  else if (name === 'balance') sayBalance();
  else if (name === 'done') await finishGarment({ spoken: true });
  else await readBack();
}

function resetSession() {
  session = null;
  settle = null;
  clearTimeout(settleTimer);
  clearTimeout(draftTimer);
  db?.setDraft(null);
  currentRec = null; savedSig = null; sentSig = null; earlier = null; confirmSig = null; doneAsked = null; matches = [];
  justField = null; unusedKey = null;
  mview?.closeEditor();
  mview?.matches([], () => {});
}

function handleText(text) {
  const clean = String(text || '').trim();
  if (!clean || !core) return busy;
  addFinal(clean);
  return busy;
}

/* ---------- the running transcript ---------- */

function startSession() {
  if (!session) {
    session = {
      base: card, segments: [], tentative: '', edits: [], firedUpTo: 0,
      previous: null, pendingNew: false, tried: new Set(), text: '', shown: null,
      last: null, unusedDone: new Set(),
    };
    // Values already on the card when it opened are not read back.
    settle = core.createSettle(settleValues(card));
  }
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

// The app's own read-back, heard again through a loudspeaker, is not speech to act on.
function echoed(text) {
  if (!core || !text) return false;
  const yes = core.isEcho(text, clipsPlayed, performance.now());
  if (yes) (globalThis.__echoLog ??= []).push({ text, at: performance.now() });
  return yes;
}

function heardFinal(text) {
  if (voice?.take(text)) return;
  heardHere(text);
}
function heardHere(text) {
  if (screen === 'wrap') { if (wrapMicOn) wview?.heard(String(text || ''), true); return; }
  if (userPaused) return;
  const t = String(text || '').trim();
  if (dropFinal && t === dropFinal) { dropFinal = null; return; }
  if (echoed(t)) { if (session?.tentative) { session.tentative = ''; update(); } return; }
  if (t) { touchIdle(); wordsMoved(true); }
  hearing(false);
  addFinal(t);
}

function heardInterim(raw) {
  if (!core) return;
  if (voice?.on && voice.interim(raw)) return;
  if (screen === 'wrap') { if (wrapMicOn) wview?.heard(String(raw || ''), false); return; }
  if (userPaused) return;
  let t = String(raw || '').trim();
  if (echoed(t)) t = '';
  if (t) { touchIdle(); hearing(true); }
  if (!session && !t) return;
  const s = startSession();
  if (s.tentative === t) return;
  if (t) wordsMoved(false);
  s.tentative = t;
  update();
}

function hearing(on) {
  clearTimeout(hearTimer);
  if (on) mview?.wave(true);
  else hearTimer = setTimeout(() => mview?.wave(false), 250);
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
    for (const c of due.fire) {
      // "send" and "done" count only as a whole utterance or its last words.
      if ((c.name === 'send' || c.name === 'done') && !core.endsUtterance(text, c.end)) continue;
      queueCommand(s, c);
    }
  }
  lookForEarlier(s, r, committedLength);
  lookByName(s, r, committedLength);
  s.last = { r, committedLength };
  commit(r.card);
  settleCheck(s);
  keepDraft();
}

/* ---------- reading back in the earphone ---------- */

// Every value that is read back, keyed by item and field: '0:chest', '1:waist', '1:$price',
// '$advance', each with the path of its words in replay()'s spans.
function readableValues(c) {
  const many = Boolean(c.items);
  const out = [];
  core.itemsOf(c).forEach((it, i) => {
    for (const [field, value] of Object.entries(it.measurements)) {
      out.push({ key: `${i}:${field}`, value, path: many ? `items.${i}.${field}` : `measurements.${field}` });
    }
    if (it.price != null) out.push({ key: `${i}:$price`, value: it.price, path: `items.${i}.price` });
  });
  if (c.advance != null) out.push({ key: '$advance', value: c.advance, path: 'advance' });
  return out;
}

function settleValues(c) {
  return Object.fromEntries(readableValues(c).map((v) => [v.key, v.value]));
}

// A value settles when its words are committed, or unchanged for 400 ms in the running text;
// then field and number are read back. A later change is read back again.
function settleCheck(s) {
  if (!s?.last || !settle) return;
  const { r, committedLength } = s.last;
  const values = readableValues(r.card).map(({ key, value, path }) => {
    const spans = r.spans?.[path] || [];
    const last = spans.at(-1);
    const committed = !last || Boolean(last.tap) || spans.every((sp) => sp.end <= committedLength);
    return { field: key, value, committed, step: last ? `${last.start}:${last.end}${last.tap ? 't' : ''}` : undefined };
  });
  const { due, wait } = core.observe(settle, values, performance.now());
  for (const d of due) sayValue(d.field, d.value);
  clearTimeout(settleTimer);
  if (wait != null) settleTimer = setTimeout(() => { if (session === s) settleCheck(s); }, wait + 15);
}

function sayValue(key, value) {
  const l = clipLang();
  if (key === '$advance') { speakOut(['p.advance', ...core.speakValue(value, { lang: l })], { key, value: money(value), raw: value }); return; }
  const [i, field] = key.split(':');
  if (field === '$price') { speakOut(['p.price', ...core.speakValue(value, { lang: l })], { key, value: money(value), raw: value }); return; }
  const it = core.itemsOf(card)[Number(i)];
  const unit = it?.unit || card.unit || 'in';
  const names = core.speakField(field, value, { unit, lang: l });
  speakOut(names, { key: `f:${key}`, field, garment: it?.garment, value: fmt(value, unit), raw: value });
  // A size outside its usual range ("chest 400"): the warning in words too, not only the red outline.
  const idx = Number(i);
  const w = screen === 'measure' && (core.warnings(card) || []).find((x) => x.field === field && x.value === value
    && (Number.isInteger(x.index) ? x.index === idx : idx === core.activeIndex(card)));
  if (w) notify(hi() ? w.messageHi : w.message, '', (l) => (l === 'hi' ? w.messageHi : w.message));
}

// "kitna baaki": the balance, on screen and in the earphone.
function sayBalance() {
  const { total, balance } = core.moneyOf(card);
  if (total == null) { notify(T().noPrice); return; }
  notify(T().balanceIs(money(balance)));
  speakOut(['p.balance', ...core.speakValue(Math.max(balance, 0), { lang: clipLang() })], { key: 'balance' });
}

function speakOut(names, { key = null, field = null, garment = null, value = null, raw } = {}) {
  names = core.clipsToSay(names, readBackOn);
  if (!player || !names.length) return;
  const item = { names, key, field, garment, value, raw };
  // On a loudspeaker the mic is muted while a clip plays, so nothing starts while the tailor
  // is still talking: it waits for a pause in the words, then everything waiting plays in one go.
  if (holdSpeech()) {
    const at = key ? held.findIndex((h) => h.key === key) : -1;
    if (at >= 0) held[at] = item; else held.push(item);
    if (!heldSince) heldSince = performance.now();
    releaseHeld();
    return;
  }
  sayNow(item);
}

function sayNow({ names, key, field, garment, value }) {
  const text = core.captionOf(names, clipLang());
  (globalThis.__said ??= []).push(text); // for checks in a test browser: what was queued
  // Voice mode: one voice for everything, so the read-back goes through the same speaker.
  // Voice mode: one voice for everything. A size is confirmed by voice mode's own guided line.
  if (voice?.readback(text, clipLang(), /^f:|\$|^customer$/.test(String(key || '')))) return;
  player.say(names, { key, text, lang: clipLang(), field, garment, value });
}

// Read-backs held while the tailor talks on a loudspeaker (core/settle holdWait says how long).
let held = [];
let heldSince = 0;
let heldTimer = null;
let heardAt = 0;
let heardFinalLast = false;

const holdSpeech = () => !earphones && Boolean(listener?.on) && !userPaused;

function wordsMoved(final) {
  heardAt = performance.now();
  heardFinalLast = final;
}

function releaseHeld() {
  clearTimeout(heldTimer);
  if (!held.length) return;
  const left = holdSpeech() ? core.holdWait({ now: performance.now(), heardAt, finalLast: heardFinalLast, tentative: Boolean(session?.tentative), heldSince }) : 0;
  if (left > 0) { heldTimer = setTimeout(releaseHeld, left + 15); return; }
  const list = held;
  held = [];
  heldSince = 0;
  // A size that changed or went while it waited ("forty" heard as "neck 40", then rewritten) is not read.
  const nowValues = card ? settleValues(card) : {};
  for (const item of list) {
    if (item.raw !== undefined && nowValues[String(item.key).replace(/^f:/, '')] !== item.raw) continue;
    sayNow(item);
  }
}

function onClipStart(item) {
  // On a loudspeaker the microphone would hear the clip: outgoing audio pauses while it plays.
  clearTimeout(resumeTimer);
  if (!earphones && listener?.on) listener.pause();
}

function onClipEnd() {
  if (earphones || player?.busy) return;
  clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => listener?.resume(), LOUDSPEAKER_TAIL_MS);
}

// A message: in the Measure screen's box, or as a toast elsewhere.
// by(l): the whole spoken line in language l, for voice mode when he is speaking the other one.
function notify(msg, spoken = '', by = null) {
  if (screen === 'measure' && mview) mview.box.warn(msg);
  else toast(msg);
  voice?.tell(spoken ? `${msg}. ${spoken}` : msg, clipLang(), by);
}

/* ---------- the draft: kept on the phone after every change ---------- */

function keepDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(writeDraft, 200);
}

function writeDraft() {
  clearTimeout(draftTimer);
  if (!session || !db) return;
  const { segments, edits, base, tentative } = session;
  const all = tentative ? [...segments, tentative] : segments;
  db.setDraft({ segments: all, edits, base, cardId: currentRec?.id ?? null, savedSig, previous: session.previous, at: Date.now() });
}

async function restoreDraft() {
  const d = await db.getDraft();
  if (!d || !Array.isArray(d.segments) || Date.now() - (d.at || 0) > 12 * 3600_000) return false;
  if (!d.segments.length && !(d.edits || []).length) return false;
  card = d.base && typeof d.base === 'object' ? core.applyActions(d.base, []) : core.emptyCard();
  startSession();
  Object.assign(session, { segments: d.segments, edits: d.edits || [], previous: d.previous || null });
  settle = core.createSettle({});
  currentRec = d.cardId ? (await db.getCard(d.cardId)) ?? null : null;
  savedSig = currentRec ? d.savedSig ?? null : null;
  // Everything in the draft was heard before: mark it as already read back.
  const r = core.replay(core.assemble(d.segments, '').text, { base: session.base, edits: session.edits, previous: session.previous, now: new Date() });
  session.firedUpTo = core.assemble(d.segments, '').text.length;
  core.observe(settle, readableValues(r.card).map(({ key, value }) => ({ field: key, value, committed: true, step: 'draft' })), 0, { bulk: Infinity });
  update();
  return hasNums() && !isFresh();
}

function queueCommand(s, c) {
  busy = busy.then(async () => {
    if (session !== s) return;
    if (c.name === 'new') { nextCard(s, c); return; }
    // Act on the card as it stood when the command was said.
    card = c.card;
    try {
      await screenCommand(c.name);
    } catch (err) {
      notify(err.message || T().wrong);
    }
    if (session === s) update();
  });
}

// "New customer": the closed card stays saved or not as it was; the words after it start the next card.
function nextCard(s, c) {
  const next = core.afterNewCard(s, c.end);
  const tentative = s.tentative;
  resetSession();
  // The next card starts on Shirt, as the screen shows (and as a new card from a tap does).
  card = core.applyActions(core.emptyCard(), [{ type: 'garment', garment: 'shirt' }]);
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
  const garment = rep.card.garment || lastGarmentOf(phone) || '';
  const ready = phone.length === 10 && Boolean(garment);
  if (!ready && rep.end > committedLength) return;
  const key = `${phone}|${garment}`;
  if (s.tried.has(key)) return;
  s.tried.add(key);
  fetchPrevious(rep.card).then((prev) => {
    if (prev && session === s) { s.previous = prev; update(); }
  });
}

/* ---------- commands ---------- */

function lastGarmentOf(phone) {
  const c = customers.find((x) => x.phone === phone);
  if (!c) return null;
  return Object.entries(c.lastByGarment || {}).sort((a, b) => String(b[1].date).localeCompare(String(a[1].date)))[0]?.[0] ?? null;
}

function previousFor(phone, garment) {
  return core.lastOrderFor(allCards, digits(phone), garment, { excludeId: currentRec?.id ?? null });
}

async function fetchPrevious(pending) {
  const t = T();
  const phone = digits(pending.customer?.phone);
  if (phone.length !== 10) { notify(t.needPhone); return null; }
  const garment = pending.garment || lastGarmentOf(phone);
  if (!garment) { notify(t.needGarment); return null; }
  const order = previousFor(phone, garment);
  if (!order) { notify(t.noEarlier(garmentLabel(garment))); return null; }
  earlier = { serial: order.serial, garment: order.garment, unit: order.unit, measurements: order.measurements };
  toast(t.loaded(order.serial ? pad(order.serial) : '—'));
  return { garment: order.garment, unit: order.unit, measurements: order.measurements };
}

function allWarnings() {
  return [...(core.warnings(card) || []), ...(core.moneyWarnings(card) || [])];
}

function speakWarningOf(w) {
  const l = clipLang();
  if (w.kind === 'price' || w.kind === 'advance') return [`p.${w.kind}`, ...core.speakValue(w.value, { lang: l }), 'p.check'];
  const unit = Number.isInteger(w.index) ? core.itemsOf(card)[w.index]?.unit : card.unit;
  return core.speakWarning(w.field, w.value, { unit: unit || 'in', lang: l });
}

// Saved on the phone first (IndexedDB); the backup loop sends it to the shop's server.
async function save({ quiet = false, silentWarn = false } = {}) {
  const t = T();
  if (!shop) return null;
  if (!card.garment) { notify(t.needGarment); return null; }
  if (!hasNums()) { notify(t.needNums); return null; }
  const sig = sigOf();
  if (currentRec && savedSig === sig) return currentRec;
  const warns = allWarnings();
  if (warns.length && confirmSig !== sig && !silentWarn) {
    confirmSig = sig;
    // Every warning, on screen and in the earphone: "chest four hundred, check".
    const listOf = (l) => warns.map((w) => (l === 'hi' ? w.messageHi : w.message)).join(' ');
    if (voice?.on && WORDS.en.v.checkSay) {
      // Voice mode: one spoken line, "... Say done again to keep it." (no "Tap", no second read-out).
      if (screen === 'measure' && mview) mview.box.warn(t.checkThese(listOf(lang))); else toast(t.checkThese(listOf(lang)));
      voice.tell(WORDS[clipLang()].v.checkSay(listOf(clipLang())), clipLang(), (l) => WORDS[l].v.checkSay(listOf(l)));
      return null;
    }
    notify(t.checkThese(warns.map((w) => (hi() ? w.messageHi : w.message)).join(' ')), '', (l) => WORDS[l].checkThese(warns.map((w) => (l === 'hi' ? w.messageHi : w.message)).join(' ')));
    warns.forEach((w, n) => speakOut(speakWarningOf(w), { key: `w:${n}` }));
    return null;
  }
  try {
    const now = new Date().toISOString();
    const prev = currentRec ? ((await db.getCard(currentRec.id)) ?? currentRec) : null;
    const rec = core.toRecord(card, {
      prev,
      id: prev?.id ?? crypto.randomUUID(),
      serial: prev?.serial ?? await db.nextSerial(),
      now,
      transcript: session?.text ?? prev?.transcript ?? '',
      edits: (session?.edits ?? []).filter((e) => !e.known),
    });
    if (rec !== prev) await db.putCard(rec);
    currentRec = rec;
    savedSig = sig;
    await refreshCards();
    sync?.kick();
    if (!quiet) speakOut(core.speakPhrase('saved'));
    armIdle();
    writeDraft();
    return currentRec;
  } catch (err) {
    notify(t.notSaved(err.message));
    return null;
  }
}

// "Send" said on the Measure screen: the card is saved and the wrap-up page asks for what is
// still missing (price, date, phone); the receipt goes from there with a tap.
async function send() {
  if (!shop) return;
  if (screen === 'wrap') return;
  if (!hasNums()) { notify(T().needNums); return; }
  const rec = isFresh() ? currentRec : await save({ quiet: true });
  if (!rec) return;
  stopMeasuring();
  openWrap({ from: 'measure' });
}

// The whole card, from clips: each garment, its sizes in card order, then the money.
async function readBack() {
  const l = clipLang();
  const names = [];
  core.itemsOf(card).forEach((it) => {
    names.push(...core.speakGarment(it.garment));
    for (const f of rowIds(it, it.garment)) {
      if (typeof it.measurements[f] === 'number') names.push(...core.speakField(f, it.measurements[f], { unit: it.unit, lang: l }));
    }
    if (it.price != null) names.push('p.price', ...core.speakValue(it.price, { lang: l }));
  });
  const { advance, balance } = core.moneyOf(card);
  if (advance != null) names.push('p.advance', ...core.speakValue(advance, { lang: l }));
  if (balance != null) names.push('p.balance', ...core.speakValue(Math.max(balance, 0), { lang: l }));
  speakOut(names, { key: 'readback' });
}

/* ---------- customer lookup, on the phone ---------- */

function lookupCustomer() {
  const phone = digits(card.customer?.phone);
  if (phone.length !== 10) return;
  const c = customers.find((x) => x.phone === phone);
  if (session) knownName(c?.name || '');
  else if (!card.customer?.name && c?.name) apply([{ type: 'customer', phone, name: c.name }], { flash: true });
}

// "customer Ravi", "Ravi ending 3210": looked up in this phone's customers by sound.
function lookByName(s, r, committedLength) {
  const cust = r.card.customer || {};
  if (!cust.name || digits(cust.phone).length === 10) { if (matches.length) { matches = []; renderMatches(); } return; }
  const spans = r.spans?.['customer.name'] || [];
  const end = spans.at(-1)?.end ?? 0;
  if (end > committedLength) return;
  const key = `${core.nameKey(cust.name)}|${cust.ending || ''}|${end}`;
  if (s.nameTried === key) return;
  s.nameTried = key;
  const found = core.matchCustomers(customers, cust);
  if (found.length === 1) {
    matches = [];
    s.edits.push({ at: end, known: 'phone', actions: [{ type: 'customer', phone: found[0].phone, name: found[0].name }] });
    speakOut(core.speakPhrase('customerFound'), { key: 'customer' });
    queueMicrotask(update);
  } else {
    matches = found.slice(0, 6);
    if (!found.length) speakOut(core.speakPhrase('newCustomer'), { key: 'customer' });
  }
  renderMatches();
}

function renderMatches() {
  mview?.matches(matches.map((c) => ({ ...c, label: `${c.name || T().noName} · ${prettyPhone(c.phone)}` })), (c) => {
    matches = [];
    renderMatches();
    apply([{ type: 'customer', phone: c.phone, name: c.name }]);
  });
}

function knownName(name) {
  const before = session.edits.length;
  session.edits = session.edits.filter((e) => e.known !== true);
  if (name) session.edits.unshift({ at: 0, known: true, actions: [{ type: 'customer', name }] });
  if (name || session.edits.length !== before) update();
}

/* ---------- the Measure screen ---------- */

function fieldsOf(garment) { return core.GARMENTS[garment]?.fields ?? []; }

// The garment's standard rows, then any other field that was spoken for this card.
function rowIds(c, garment = c.garment) {
  const base = garment ? fieldsOf(garment) : [];
  const extra = Object.keys(c.measurements || {}).filter((f) => !base.includes(f) && core.FIELDS[f]);
  return [...base, ...extra];
}
const rowsOf = (garment, measurements) => rowIds({ measurements }, garment);

function railState() {
  const items = core.itemsOf(card);
  const ids = [...RAIL];
  for (const it of items) if (!ids.includes(it.garment)) ids.push(it.garment);
  return ids.map((id) => {
    const it = items.find((x) => x.garment === id);
    return { id, label: garmentLabel(id), has: Boolean(it && Object.keys(it.measurements).length), qty: it?.qty || 1 };
  });
}

function completeNow() {
  const g = card.garment;
  return Boolean(g) && fieldsOf(g).every((f) => typeof card.measurements[f] === 'number');
}

function renderMeasure(changed) {
  if (!mview || !card) return;
  const t = T();
  const g = card.garment || 'shirt';
  const unit = card.unit || 'in';
  const fields = rowIds(card, g);
  const art = artOf(g);
  const newOnes = changed.filter((f) => fields.includes(f) && typeof card.measurements[f] === 'number');
  if (newOnes.length) justField = newOnes.at(-1);
  if (justField && typeof card.measurements[justField] !== 'number') justField = null;
  const phone = digits(card.customer?.phone);
  const prev = phone.length === 10 ? previousFor(phone, g) : null;
  const warn = new Set((core.warnings(card) || []).filter((w) => !Number.isInteger(w.index) || w.index === core.activeIndex(card)).map((w) => w.field));
  mview.render({
    name: card.customer?.name || (phone ? `+91 ${prettyPhone(phone)}` : t.newCust),
    ear: earphones,
    rail: railState(),
    garment: g,
    fields,
    values: card.measurements || {},
    unit,
    just: justField,
    warn,
    last: prev?.measurements ?? null,
    extras: fields.filter((f) => !art.m[f] && typeof card.measurements[f] === 'number').map((f) => ({ field: f, value: card.measurements[f] })),
  }, { fade: changed.includes('$garment'), land: newOnes.at(-1) ?? null });
  renderAct();
  renderBox();
}

const micLive = () => !userPaused && ['listening', 'starting', 'paused'].includes(micState);

function renderAct() {
  if (!mview) return;
  // The Done tick shows once this garment has a size: quiet while sizes are missing, full when complete.
  const some = Boolean(card?.garment) && Object.keys(card.measurements || {}).length > 0;
  mview.setMic(micLive(), completeNow() ? true : some ? 'part' : false);
}

// The bottom box: what was just said (understood words in ink, words not understood in grey with
// "Add as note"), a hint when quiet, or a line to type into when there is no listening here.
function renderBox() {
  if (!mview || screen !== 'measure') return;
  const t = T();
  const box = mview.box;
  if (box.kind === 'saved') return;
  const noListen = ['unsupported', 'denied', 'nomic', 'error'].includes(micState);
  if (noListen && !session?.tentative) {
    if (box.kind !== 'typing') {
      box.typing(t.typeSize, t.typeLabel);
      toast(micState === 'unsupported' ? t.noSpeech : t.micBlocked, 3200);
    }
    return;
  }
  if (box.kind === 'typing' && !session?.tentative) return;
  const s = session;
  const r = s?.last?.r;
  const committed = s?.last?.committedLength ?? 0;
  if (s?.tentative) {
    s.quietAt = 0;
    box.words([{ text: s.tentative, kind: '' }], { speaking: true });
    return;
  }
  if (!r?.text || box.kind === 'warn') {
    if (box.kind === 'warn') return;
    const returning = digits(card.customer?.phone).length === 10 && Boolean(previousFor(card.customer.phone, card.garment || 'shirt'));
    if (!micLive()) box.idle(t.paused, 'off');
    else box.idle(returning && !hasNums() ? t.hintBack : t.hint, 'first');
    return;
  }
  if (!micLive() && box.kind !== 'saved') { box.idle(t.paused, 'off'); return; }
  if (s.quietSeg !== s.segments.length) { s.quietSeg = s.segments.length; s.quietAt = 0; }
  // A moment after the last words, the pill goes back to waiting (the faint drifting line).
  if (s.quietAt && Date.now() >= s.quietAt && !s.tentative) {
    const unusedNow = unusedPhrase(s, r, committed);
    if (!unusedNow) { box.idle('', 'silent'); return; }
  }
  // The last utterance only, with the words the card did not use marked.
  const start = r.text.lastIndexOf('\n', Math.max(0, committed - 1)) + 1;
  const parts = [];
  let pos = start;
  for (const l of r.leftover || []) {
    if (l.end <= start || l.start >= committed) continue;
    const a = Math.max(l.start, start);
    if (a > pos) parts.push({ text: r.text.slice(pos, a), kind: '' });
    parts.push({ text: r.text.slice(a, l.end), kind: 'lost' });
    pos = l.end;
  }
  if (committed > pos) parts.push({ text: r.text.slice(pos, committed), kind: '' });
  const unused = unusedPhrase(s, r, committed);
  unusedKey = unused?.key ?? null;
  box.words(parts, { note: unused ? t.addNote : '' });
  if (!s.quietAt) {
    s.quietAt = Date.now() + 2200;
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => { if (screen === 'measure') renderBox(); }, 2300);
  }
}
let quietTimer = null;

// Off-script speech is never dropped silently: the last committed stretch the card did not use
// is offered as a note.
function unusedPhrase(s, r, committedLength) {
  const parts = (r.leftover || []).filter((l) => l.end <= committedLength && l.start >= (r.cardStart || 0));
  let phrase = null;
  for (const l of parts) {
    if (phrase && l.start - phrase.end <= 8 && !/[\n\d]/.test(r.text.slice(phrase.end, l.start))) phrase.end = l.end;
    else phrase = { start: l.start, end: l.end };
  }
  const text = phrase ? r.text.slice(phrase.start, phrase.end).replace(/\s+/g, ' ').trim() : '';
  const lastStart = r.text.lastIndexOf('\n', Math.max(0, committedLength - 1)) + 1;
  if (!text || phrase.start < lastStart || s.unusedDone.has(`${phrase.start}:${text}`)) return null;
  return { key: `${phrase.start}:${text}`, text };
}

function addUnusedAsNote() {
  if (!session || !unusedKey) return;
  const text = unusedKey.slice(unusedKey.indexOf(':') + 1);
  session.unusedDone.add(unusedKey);
  unusedKey = null;
  apply([{ type: 'note', text }]);
  toast(T().noted);
}

function render(changed = []) {
  if (screen === 'measure') renderMeasure(changed);
  else if (screen === 'wrap') wview?.render();
}

// Start a new card for a customer (or none yet) and open the Measure screen. Call from a tap.
function startCard({ phone = '', name = '' } = {}, { from = 'home', garment = null } = {}) {
  resetSession();
  card = core.emptyCard();
  const actions = [];
  if (phone || name) actions.push({ type: 'customer', ...(phone ? { phone } : {}), ...(name ? { name } : {}) });
  const g = garment || (phone && lastGarmentOf(phone)) || 'shirt';
  actions.push({ type: 'garment', garment: core.GARMENTS[g] ? g : 'shirt' });
  card = core.applyActions(card, actions);
  measureFrom = from;
  wrapFrom = 'measure';
  openMeasure();
}

function openMeasure() {
  userPaused = false;
  mview.box.idle(T().hint, 'first');
  go('measure');
  startMeasuring();
}

function leaveMeasure() {
  stopMeasuring();
  mview?.closeEditor();
  if (session) writeDraft();
}

// A garment tab tapped but never measured leaves the card (Done, Back, the wrap-up page).
function dropBlank() {
  const drop = blankItems(core.itemsOf(card));
  if (drop.length) apply(drop.map((index) => ({ type: 'removeItem', index })), { flash: false });
}

// The Measure screen's back arrow: back to where Measure was opened from, never on to the
// wrap-up page. Sizes taken are kept (saved) first.
async function measureBack() {
  dropBlank();
  if (hasNums() && !isFresh()) {
    const rec = await save({ quiet: true, silentWarn: true });
    if (!rec) return;
  }
  if (screen !== 'measure') return;
  if (hasNums()) closeCard();
  if (measureFrom === 'who') { who.open(); return; }
  go(measureFrom === 'order' || measureFrom === 'customer' ? measureFrom : 'home', { back: true });
}

// Done: this garment's sizes are in. The card is saved, then the wrap-up page asks for the
// price, the ready-by date and the receipt.
async function finishGarment({ spoken = false } = {}) {
  const t = T();
  dropBlank();
  if (!card.garment || !Object.keys(card.measurements || {}).length) { notify(t.sayFirst); return; }
  if (!completeNow()) {
    const missing = fieldsOf(card.garment).filter((f) => typeof card.measurements[f] !== 'number').length;
    const sig = sigOf();
    if (spoken && doneAsked !== sig) { doneAsked = sig; notify(t.moreToGo(missing), t.v.doneAgain, (l) => `${WORDS[l].moreToGo(missing)}. ${WORDS[l].v.doneAgain}`); return; }
  }
  const rec = await save();
  if (!rec) return;
  doneAsked = null;
  const n = Object.keys(card.measurements).length;
  mview.box.saved(t.saved(garmentLabel(card.garment), n));
  stopMeasuring();
  setTimeout(() => { if (screen === 'measure') openWrap({ from: 'measure' }); }, 1000);
}

// The voice pill: the mic is the on/off switch; the tick is Done.
function onAct(s) {
  if (s === 'done') { finishGarment(); return; }
  if (s === 'on') {
    userPaused = false;
    unlockAudio();
    startMeasuring();
    renderBox(); renderAct();
    return;
  }
  // Off: the microphone is really closed until it is tapped again.
  userPaused = true;
  stopMeasuring();
  renderBox(); renderAct();
}

/* ---------- the measuring loop: mic, pause ---------- */

// Unlocks audio (this is the tap iPhone needs), loads the clips, opens the mic and the speech
// socket.
function startMeasuring() {
  unlockAudio();
  loadClips(clipLang());
  if (!listener?.supported) { setMic('unsupported'); return; }
  if (!listener.on) listener.start();
  guessEarphones();
}

function stopMeasuring() {
  clearTimeout(idleTimer);
  idleTimer = null;
  if (listener?.on) listener.stop();
  hearing(false);
}

function armIdle() {
  clearTimeout(idleTimer);
  if (!listener?.on) { idleTimer = null; return; }
  idleTimer = setTimeout(() => { idleTimer = null; if (isFresh()) stopMeasuring(); }, IDLE_AFTER_SAVE_MS);
}
function touchIdle() { if (idleTimer) armIdle(); }

// Leaving the app or locking the phone: keep what was heard, save the draft, close the socket.
function pauseForLeaving() {
  if (!listener?.on) return;
  if (session?.tentative) {
    dropFinal = session.tentative;
    session.segments.push(session.tentative);
    session.tentative = '';
    update();
  }
  writeDraft();
  userPaused = true;
  stopMeasuring();
  renderBox(); renderAct();
}

// An earphone pulled out (or put in): rebuild the audio path, reconnect, ask for the last words again.
let deviceTimer = null;
function onDeviceChange() {
  guessEarphones();
  clearTimeout(deviceTimer);
  deviceTimer = setTimeout(async () => {
    if (!listener?.on) return;
    listener.stop();
    await reviveAudio();
    listener.start();
    speakOut(core.speakPhrase('sayAgain'), { key: 'sayAgain' });
  }, 400);
}

// The earphones pill: what the phone's device list says (names are known once the mic is
// allowed), unless the tailor has set it by hand.
function guessEarphones() {
  const md = navigator.mediaDevices;
  if (!md?.enumerateDevices || earSetByHand) return;
  md.enumerateDevices().then((list) => {
    const named = list.filter((d) => (d.kind === 'audiooutput' || d.kind === 'audioinput') && d.label);
    if (!named.length || earSetByHand) return;
    const on = named.some((d) => /airpods|buds|earphone|headphone|headset|bluetooth|hands-?free|wired|external|usb audio/i.test(d.label));
    if (on !== earphones) { earphones = on; renderMeasure([]); }
  }).catch(() => {});
}

function setMic(state) {
  micState = state;
  if (screen === 'measure') { renderAct(); renderBox(); }
  if (voice?.on) return;
  if (screen === 'wrap') {
    if (['unsupported', 'denied', 'nomic', 'error'].includes(state)) { wrapMicOn = false; wview?.noSpeech(state); }
    else wview?.micChanged();
  }
}

/* ---------- "Who is it for?" ---------- */

function setupWho() {
  const root = $('#scr-who');
  root.innerHTML = `<header class="topbar c-top">
      <button class="icon-btn" type="button" data-act="w-back" data-tl="back">${IC.back}</button>
      <span class="mkw">${markSVG()}</span>
      <button class="lang" type="button" data-act="lang"></button>
    </header>
    <div class="w-main">
      <div class="wstep" data-w="1">
        <h1 class="q" id="wq1"><span data-t="who.q1"></span><em data-t="who.q2"></em></h1>
        <div class="entry"><label class="uline"><input class="big smaller" data-f="who" type="text" autocomplete="off" enterkeyhint="next" data-ph="who.ph" aria-labelledby="wq1"></label>
          <button class="mic" type="button" data-act="w-mic" data-tl="who.mic">${IC.mic}</button></div>
        <p class="help w1-help" aria-live="polite"></p>
        <div class="clist" role="list"></div>
      </div>
      <div class="wstep" data-w="2">
        <h1 class="q" id="wq2"><span class="q2a"></span><em class="q2b"></em></h1>
        <div class="entry w2-phone"><label class="uline"><span class="prefix">+91</span><input class="big" data-f="phone" type="tel" inputmode="numeric" autocomplete="off" placeholder="98765 43210" maxlength="17" aria-labelledby="wq2"></label>
          <button class="mic" type="button" data-act="w-mic3" data-tl="who.mic">${IC.mic}</button></div>
        <div class="entry w2-name"><label class="uline"><input class="big smaller" data-f="name" type="text" maxlength="100" autocomplete="off" data-ph="who.namePh" aria-labelledby="wq2"></label>
          <button class="mic" type="button" data-act="w-mic2" data-tl="who.mic">${IC.mic}</button></div>
        <p class="help w2-help" aria-live="polite"></p>
      </div>
      <div class="w-spacer"></div>
      <button class="btn" type="button" data-act="w-next"></button>
      <button class="link" type="button" data-act="w-skip" data-t="who.skip" hidden></button>
    </div>`;
  const W = { step: 1, kind: 'name', typed: '' };
  const whoIn = $('[data-f="who"]', root);
  const phoneIn = $('[data-f="phone"]', root);
  const nameIn = $('[data-f="name"]', root);
  const isDigits = (s) => /^[\d\s+]+$/.test(s.trim()) && /\d/.test(s);
  const helpKey = () => (canDictate() ? 'who.help' : 'who.helpType');
  function find(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    if (isDigits(q)) { const d = digits(q); return customers.filter((c) => c.phone.includes(d)).slice(0, 4); }
    // The name as saved or either of its forms (forms.js): "Geeta" and "गीता" both find her.
    return customers.filter((c) => formVariants(c.name || '').some((n) => n.toLowerCase().startsWith(q) || n.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)))).slice(0, 4);
  }
  function mark(name, q) {
    q = q.trim();
    if (!q || isDigits(q)) return esc(name);
    const lo = name.toLowerCase();
    const i = lo.startsWith(q.toLowerCase()) ? 0 : lo.indexOf(` ${q.toLowerCase()}`) + 1;
    if (i < 0 || (i === 0 && !lo.startsWith(q.toLowerCase()))) return esc(name);
    return `${esc(name.slice(0, i))}<b>${esc(name.slice(i, i + q.length))}</b>${esc(name.slice(i + q.length))}`;
  }
  function noteOf(c) {
    const gs = Object.entries(c.lastByGarment || {}).sort((a, b) => String(b[1].date).localeCompare(String(a[1].date))).map(([g]) => garmentLabel(g)).join(', ');
    const n = Math.round((Date.now() - new Date(c.lastSeen).getTime()) / 86400000);
    const a = T().ago;
    const when = !c.lastSeen ? '' : n <= 0 ? a.today : n === 1 ? a.yesterday : n < 14 ? a.days(n) : n < 60 ? a.weeks(Math.round(n / 7)) : n < 365 ? a.months(Math.round(n / 30)) : a.years(Math.round(n / 365));
    return [gs, when].filter(Boolean).join(' · ');
  }
  function renderList() {
    const q = whoIn.value;
    const list = $('.clist', root);
    W.typed = q.trim();
    if (!W.typed) { list.innerHTML = ''; return; }
    const ms = find(q);
    if (ms.length) {
      list.innerHTML = ms.map((c, i) => `<button class="crow" type="button" role="listitem" data-phone="${esc(c.phone)}" style="animation-delay:${i * 30}ms">
        <span class="tx"><span class="r1"><span class="cn">${mark(c.name || `+91 ${prettyPhone(c.phone)}`, q)}</span><span class="ph">${esc(prettyPhone(c.phone))}</span></span><span class="nt">${esc(noteOf(c))}</span></span></button>`).join('');
    } else {
      const shown = isDigits(W.typed) ? `+91 ${prettyPhone(digits(W.typed).slice(-10))}` : W.typed;
      list.innerHTML = `<button class="crow new" type="button" role="listitem" data-phone="new"><span class="plus">${IC.plus}</span>
        <span class="tx"><span class="cn">${esc(T()['who.new'])} <i>${esc(shown)}</i></span></span></button>`;
    }
  }
  function help(el, key, cls = '') { el.className = `help ${el.classList.contains('w2-help') ? 'w2-help' : 'w1-help'}${cls ? ` ${cls}` : ''}`; el.textContent = T()[key]; el.dataset.key = key; }
  function show(step, back) {
    W.step = step;
    $$('.wstep', root).forEach((s) => { const on = +s.dataset.w === step; s.classList.toggle('cur', on); s.classList.toggle('back', on && Boolean(back)); });
    const t = T();
    const next = $('[data-act="w-next"]', root);
    const skip = $('[data-act="w-skip"]', root);
    if (step === 1) { next.textContent = t.next; skip.hidden = true; help($('.w1-help', root), helpKey()); }
    else {
      W.kind = isDigits(W.typed) ? 'name' : 'phone';
      const p = W.kind === 'phone';
      $('.q2a', root).textContent = t[p ? 'who.pq1' : 'who.nq1'];
      $('.q2b', root).textContent = t[p ? 'who.pq2' : 'who.nq2'];
      $('.w2-phone', root).style.display = p ? '' : 'none';
      $('.w2-name', root).style.display = p ? 'none' : '';
      help($('.w2-help', root), p && !canDictate() ? 'who.phelp' : helpKey());
      next.textContent = t['who.start'];
      skip.hidden = false;
      setTimeout(() => (p ? phoneIn : nameIn).focus({ preventScroll: true }), 60);
    }
    $$('.mic', root).forEach((m) => { m.hidden = !canDictate(); });
  }
  function begin(second) {
    const typed = W.typed;
    const d = isDigits(typed);
    const phone = d ? digits(typed).slice(-10) : digits(second || '');
    const name = d ? (second || '').trim() : typed;
    startCard({ phone: phone.length === 10 ? phone : '', name }, { from: 'who' });
  }
  whoIn.addEventListener('input', () => {
    if ($('.w1-help', root).classList.contains('bad')) help($('.w1-help', root), helpKey());
    whoIn.closest('.uline').classList.remove('bad'); // the red line goes once they type again
    renderList();
  });
  phoneIn.addEventListener('input', () => { phoneIn.value = prettyPhone(phoneTen(phoneIn.value)); });
  [whoIn, phoneIn, nameIn].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('[data-act="w-next"]', root).click(); } }));
  root.addEventListener('click', (e) => {
    const row = e.target.closest('.crow');
    if (row) {
      if (row.dataset.phone === 'new') show(2);
      else { const c = customers.find((x) => x.phone === row.dataset.phone); startCard({ phone: c.phone, name: c.name }, { from: 'who' }); }
      return;
    }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'lang') cycleLang();
    if (a === 'w-back') back();
    if (a === 'w-mic') dictate({ input: whoIn, btn: e.target.closest('.mic'), help: $('.w1-help', root), helpKey: helpKey(), listenKey: 'who.say' });
    if (a === 'w-mic3') dictate({ input: phoneIn, btn: e.target.closest('.mic'), help: $('.w2-help', root), helpKey: helpKey(), listenKey: 'who.sayNum', phone: true, next: $('[data-act="w-next"]', root) });
    if (a === 'w-mic2') dictate({ input: nameIn, btn: e.target.closest('.mic'), help: $('.w2-help', root), helpKey: helpKey(), listenKey: 'who.say' });
    if (a === 'w-skip') begin('');
    if (a === 'w-next') {
      if (W.step === 1) {
        const q = whoIn.value.trim();
        if (!q) { help($('.w1-help', root), 'who.empty', 'bad'); const u = whoIn.closest('.uline'); u.classList.remove('bad'); void u.offsetWidth; u.classList.add('bad'); return; }
        const ms = find(q);
        if (ms.length === 1 && ((ms[0].name || '').toLowerCase() === q.toLowerCase() || ms[0].phone === digits(q))) startCard({ phone: ms[0].phone, name: ms[0].name }, { from: 'who' });
        else show(2);
      } else {
        const v = W.kind === 'phone' ? phoneIn.value : nameIn.value;
        if (W.kind === 'phone' && digits(v).length && digits(v).length !== 10) { help($('.w2-help', root), 'who.badPhone', 'bad'); return; }
        begin(v);
      }
    }
  });
  function back() { if (W.step === 2) show(1, true); else go('home', { back: true }); }
  return {
    back,
    // Voice mode: a name or number said for the step showing, as if typed, then Next.
    voice: {
      get step() { return W.step; },
      get kind() { return W.kind; },
      get typed() { return W.step === 1 ? whoIn.value.trim() : W.typed; },
      fill(v) {
        const inp = W.step === 1 ? whoIn : W.kind === 'phone' ? phoneIn : nameIn;
        inp.value = v;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        $('[data-act="w-next"]', root).click();
      },
      skip() { begin(''); },
      pick(i) { $$('.crow', root)[i]?.click(); },
    },
    open() {
      whoIn.value = ''; phoneIn.value = ''; nameIn.value = '';
      renderList();
      show(1);
      go('who');
      setTimeout(() => whoIn.focus({ preventScroll: true }), 80);
    },
    refresh() {
      applyWords(root);
      if (screen !== 'who') return;
      renderList();
      const keep = (el) => { if (el.dataset.key) el.textContent = T()[el.dataset.key]; };
      show(W.step);
      keep($('.w1-help', root)); keep($('.w2-help', root));
    },
  };
}

function openWho() { who.open(); }

/* ---------- filling a field by voice (shop name, area, phone number, customer name) ---------- */

let dictation = null;
// With voice mode the one wave button covers every field, so the per-field mics step aside.
const canDictate = () => !voice && Boolean(speechSupported || (config?.speech === 'elevenlabs' && streamSupported));
// phone: the field takes a phone number. The words heard fill it as digits while the tailor speaks;
// at ten digits listening stops and `next` gets the focus. Words with no digit leave the field as it was.
function dictate({ input, btn, help, helpKey = 'c.mic', listenKey = 'c.listen', failKey = 'c.noMic', phone = false, next = null }) {
  const t = T();
  let said = ''; // phone: the words committed so far
  const finish = (keepHelp = false) => {
    if (!dictation) return;
    const d = dictation;
    if (d.l !== l) return;
    dictation = null;
    d.btn.classList.remove('on');
    try { d.l.stop(); } catch { /* already stopped */ }
    if (!keepHelp) { d.help.className = d.help.className.replace(/\b(live|bad)\b/g, '').trim(); d.help.textContent = T()[helpKey]; }
  };
  if (dictation) { const same = dictation.btn === btn; dictation.stop(); if (same) return; }
  const live = () => dictation?.l === l;
  const fillPhone = (words) => {
    const h = core.readPhoneWords(words);
    if (h.digits && h.digits !== digits(input.value)) { input.value = h.digits; input.dispatchEvent(new Event('input')); }
    return h;
  };
  const filled = () => { finish(); next?.focus({ preventScroll: true }); };
  const l = createListener({
    onInterim: (text) => {
      if (phone) { if (live() && fillPhone(`${said} ${text}`).done) filled(); return; }
      if (text) { input.value = text; input.dispatchEvent(new Event('input')); }
    },
    onFinal: (text) => {
      if (phone) {
        if (!live()) return;
        said = `${said} ${text || ''}`;
        const h = fillPhone(said);
        if (h.digits.length === 10) filled();
        else if (!h.digits) {
          finish(true);
          help.textContent = T()['c.noNum'];
          help.className = `${help.className.replace(/\b(live|bad)\b/g, '').trim()} bad`;
          setTimeout(() => { if (help.textContent === T()['c.noNum'] && !dictation) { help.className = help.className.replace(/\bbad\b/g, '').trim(); help.textContent = T()[helpKey]; } }, 3000);
        }
        return;
      }
      const v = String(text || '').trim().replace(/[.।]+$/, '');
      if (v) { input.value = v; input.dispatchEvent(new Event('input')); }
      finish();
    },
    onState: (s) => {
      if (['denied', 'nomic', 'error', 'unsupported'].includes(s)) {
        help.textContent = T()[failKey] || T()['c.noMic'];
        help.className = `${help.className.replace(/\b(live|bad)\b/g, '').trim()} bad`;
        finish(true);
      }
    },
  }, { stream: config?.speech === 'elevenlabs' });
  if (!l.supported) return;
  l.setLang(speechLang());
  dictation = { l, btn, help, stop: () => finish() };
  btn.classList.add('on');
  help.className = `${help.className.replace(/\b(live|bad)\b/g, '').trim()} live`;
  help.textContent = t[listenKey];
  if (!phone) input.value = '';
  l.start();
}

/* ---------- the shop on this phone: sign-in, PIN, sign out ---------- */

// After any sign-in: this phone now belongs to that shop. Cards of another shop are cleared,
// the PIN check moves into IndexedDB, and every card of the shop is pulled.
async function becomeShop(data) {
  const before = await db.shop();
  if (before && before.shopId !== data.shop.id) {
    resetSession();
    await db.clearShop();
    card = core.emptyCard();
  }
  await db.setMeta('shopId', data.shop.id);
  await db.setMeta('shopName', data.shop.name);
  await db.setMeta('pinCheck', data.pinCheck);
  auth.clearPinCheck();
  shop = await db.shop();
  shopInfo = data.shop;
  markUnlocked();
  authAsked = false; authWait = false;
  sync.resume();
  sync.start();
  await sync.pull({ full: true });
  await refreshCards();
}

function markUnlocked() {
  local.set('tt.unlockDay', ymd(new Date()));
  local.set('tt.activeAt', String(Date.now()));
}

// The PIN once a day, and again after 10 minutes away.
function pinDue() {
  if (!shop?.pinCheck) return false;
  return local.get('tt.unlockDay') !== ymd(new Date()) || auth.needsPin(Number(local.get('tt.activeAt')) || null);
}

function showLock() {
  if (!shop?.pinCheck || screen === 'p') return;
  if (screen === 'measure') pauseForLeaving();
  resumeTo = ['w', 'c', 's', 'p'].includes(screen) ? 'home' : screen;
  entry.lock();
}

async function signOutHere() {
  try { await auth.signOut(); } catch { /* the phone signs out anyway */ }
  sync?.stop();
  pages?.resetLists();
  session_.set('tt.tab', null);
  authAsked = false; authWait = false;
  stopMeasuring();
  resetSession();
  await db.clearShop();
  shop = null; shopInfo = null;
  allCards = []; customers = [];
  card = core.emptyCard();
  local.set('tt.unlockDay', null);
  mview?.box.idle(T().hint, 'first');
  go('w', { back: true });
}

async function saveShop({ name, areaName, upiId }) {
  const area = areaName ? (areaName.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'other') : null;
  const body = {};
  if (upiId !== undefined) body.upiId = upiId;
  if (name) body.name = name;
  if (area) Object.assign(body, { area, areaName });
  const data = await api('/api/shop/me', { method: 'PUT', body: JSON.stringify(body) });
  shopInfo = data.shop;
  await db.setMeta('shopName', data.shop.name);
  shop = await db.shop();
  if (screen === 'shop') pages.shop();
}

// My shop asks the server again for the shop's own figures (rating, on time) when it opens.
let shopAsked = 0;
async function refreshShop() {
  if (!shop || Date.now() - shopAsked < 4000) return;
  shopAsked = Date.now();
  try {
    const data = await api('/api/shop/me');
    if (!data?.shop || data.shop.id !== shop.shopId) return;
    const was = JSON.stringify(shopInfo);
    shopInfo = data.shop;
    if (was !== JSON.stringify(shopInfo) && screen === 'shop') pages.shop();
  } catch { /* offline: keep what we have */ }
}

function setReadBack(on) {
  readBackOn = Boolean(on);
  local.set('tt.readback', readBackOn ? 'on' : 'off');
  if (!readBackOn) player?.cancel?.();
}

// A customer's name or number changed (Customer page): every card of theirs on this phone is
// changed and backed up again.
async function editCustomer(oldPhone, { name, phone }) {
  const now = new Date().toISOString();
  for (const rec of allCards.filter((r) => r.customer?.phone === oldPhone)) {
    const cur = (await db.getCard(rec.id)) ?? rec;
    await db.putCard({ ...cur, customer: { ...cur.customer, name, phone }, rev: (cur.rev ?? 0) + 1, updatedAt: now });
  }
  await refreshCards();
  sync?.kick();
}

/* ---------- the cards on this phone ---------- */

async function refreshCards() {
  if (!db) return;
  allCards = await db.allCards();
  customers = core.customersFrom(allCards);
  wantForms();
  db.replaceCustomers(customers).catch(() => {});
  if (currentRec) currentRec = allCards.find((c) => c.id === currentRec.id) ?? currentRec;
}

// Names, places and notes people typed, shown in the app's language (forms.js). The server
// makes missing forms in the background, so it is asked again a little later.
let formsTimer = null;
function wantForms(again = 2) {
  const texts = [];
  for (const c of allCards) {
    if (c.customer?.name) texts.push({ text: c.customer.name, kind: 'name' });
    for (const n of c.notes || []) texts.push({ text: n, kind: 'note' });
    for (const it of c.items || []) for (const n of it?.notes || []) texts.push({ text: n, kind: 'note' });
  }
  if (shopInfo) for (const v of [shopInfo.name, shopInfo.listing?.areaName, shopInfo.listing?.address]) if (v) texts.push({ text: v, kind: 'name' });
  clearTimeout(formsTimer);
  askForms(texts).catch(() => false).then(() => { if (again > 0) formsTimer = setTimeout(() => wantForms(again - 1), 8000); });
}

function syncWords(rec) {
  const t = T().sync;
  const state = core.backupState(rec);
  if (state === 'backedUp') return t.backedUp;
  if (rec.syncError && rec.syncErrorRev === rec.rev) return t.error(rec.syncError);
  if (sync?.state.authLost) return t.auth;
  if (sync?.state.offline) return t.offline;
  return t.phone;
}

let orderBack = 'home';
let lastOrderId = null; // the order on show, for voice mode
function openOrder(id) {
  lastOrderId = id;
  if (screen && !['order', 'wrap', 'measure'].includes(screen)) orderBack = screen;
  else if (screen === 'wrap' || screen === 'measure') orderBack = 'home';
  pages.order(id);
  go('order');
  // A payment the customer reported, or a rating, shows without waiting for the next pull.
  freshen();
}

// Pull the shop's latest from the server now (signed in and online), waiting at most a few seconds.
function freshen() {
  if (!shop || !sync || sync.state.authLost) return Promise.resolve();
  const pulled = sync.pull().then(refreshCards).catch(() => {});
  return Promise.race([pulled, new Promise((r) => setTimeout(r, 3000))]);
}

function openCustomer(phone) {
  pages.customer(phone);
  go('customer');
}

// Ready and Delivered are taps: set the status, bump rev, back up, send the message.
async function setStatus(id, status) {
  const rec = allCards.find((c) => c.id === id);
  if (!rec) return;
  const next = core.setStatus(rec, status);
  if (next === rec) return;
  await db.putCard(next);
  await refreshCards();
  pages.order(id);
  sync.kick();
  if (/^\d{10}$/.test(next.customer?.phone ?? '')) await sync.send(next.id, status);
  await refreshCards();
  if (screen === 'order') pages.order(id);
}

// Mark ready / delivered from the Order screen (and Undo). collected: what the tailor took
// at the counter on delivery. send: false for an Undo (no new message).
async function changeStatus(id, status, { collected, send: sendMsg = true } = {}) {
  const rec = allCards.find((c) => c.id === id);
  if (!rec) return;
  let next = core.setStatus(rec, status);
  if (collected !== undefined && (rec.collected ?? null) !== collected) {
    const now = new Date().toISOString();
    next = { ...next, collected, rev: (next === rec ? rec.rev ?? 0 : next.rev - 1) + 1, updatedAt: now };
  }
  if (next === rec) return;
  await db.putCard(next);
  await refreshCards();
  if (screen === 'order') pages.order(id);
  sync.kick();
  if (sendMsg && status !== 'taken' && /^\d{10}$/.test(next.customer?.phone ?? '')) await sync.send(next.id, status, { lang });
  await refreshCards();
  if (screen === 'order') pages.order(id);
}

async function sendReceipt(id, kind = 'receipt') {
  await sync.send(id, kind, { lang });
  await refreshCards();
  if (screen === 'order') pages.order(id);
}

// Open a saved card again on the Measure screen; what is said next changes it.
function editCard(id, index = null) {
  const rec = allCards.find((c) => c.id === id);
  if (!rec) return;
  resetSession();
  card = core.applyActions(core.toCardModel(rec), Number.isInteger(index) ? [{ type: 'item', index }] : []);
  currentRec = rec;
  savedSig = sigOf();
  sentSig = (rec.messages || []).some((m) => m.kind === 'receipt') ? savedSig : null;
  measureFrom = 'order';
  wrapFrom = 'order';
  openMeasure();
}

// The card being made is put away (after a send, a save from the wrap-up page, or sign out).
function closeCard() {
  resetSession();
  card = core.emptyCard();
}

async function wrapSave() {
  const rec = isFresh() ? currentRec : await save({ quiet: true });
  if (!rec) return;
  toast(T().savedNo(serialOf(rec)));
  const id = rec.id;
  closeCard();
  openOrder(id);
}


/* ---------- the wrap-up page: price, date, cloth, note, send ---------- */

// Opened after Done on Measure (from: 'measure') or from "Edit" on an order (from: 'order').
// The page opens with its mic off (Send in view at once); the mic button opens the voice pill.
function openWrap({ from = 'measure' } = {}) {
  wrapFrom = from;
  wrapMicOn = false;
  if (listener?.on) listener.stop();
  go('wrap');
  dropBlank();
  wview.open({ fresh: true });
  if (!listener?.supported) wview.noSpeech('unsupported');
}

function wrapBack() {
  if (wrapFrom === 'order') {
    const id = currentRec?.id;
    closeCard();
    if (id) { pages.order(id); go('order', { back: true }); } else go('home', { back: true });
    return;
  }
  mview.box.idle(userPaused ? T().paused : T().hint, userPaused ? 'off' : 'first');
  go('measure', { back: true });
  if (!userPaused) startMeasuring();
  renderBox(); renderAct();
}

function setWrapMic(on) {
  wrapMicOn = Boolean(on);
  if (on) { unlockAudio(); if (listener?.supported && !listener.on) listener.start(); }
  else if (listener?.on) listener.stop();
  wview.micChanged();
}

// Open a saved order's bill on the wrap-up page (the "Edit" on the Order screen).
function editBill(id) {
  const rec = allCards.find((c) => c.id === id);
  if (!rec) return;
  resetSession();
  card = core.applyActions(core.toCardModel(rec), []);
  currentRec = rec;
  savedSig = sigOf();
  sentSig = (rec.messages || []).some((m) => m.kind === 'receipt') ? savedSig : null;
  userPaused = true;
  openWrap({ from: 'order' });
}

const recNow = () => (currentRec ? (allCards.find((c) => c.id === currentRec.id) ?? currentRec) : null);
const firstOf = (c) => core.firstNameOf(c);

/* cloth photos: shrunk on the phone, kept with the card, backed up by sync */
function shrinkPhoto(file, max = 1280) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Not a picture')); };
    img.src = url;
  });
}

function photosOf(rec) {
  return (rec?.photos ?? []).map((p) => {
    const src = p.data || photoCache.get(p.id) || '';
    if (!src && rec.id) fetchPhoto(rec.id, p.id);
    return { id: p.id, src };
  });
}

const photoAsked = new Set();
async function fetchPhoto(cardId, id) {
  if (photoAsked.has(id)) return;
  photoAsked.add(id);
  try {
    const data = await api(`/api/shop/cards/${encodeURIComponent(cardId)}/photos/${encodeURIComponent(id)}`);
    if (!data?.image) return;
    photoCache.set(id, data.image);
    renderScreen();
  } catch { photoAsked.delete(id); }
}

async function changePhotos(fn) {
  let rec = currentRec ? await db.getCard(currentRec.id) : null;
  if (!rec) rec = await save({ quiet: true, silentWarn: true });
  if (!rec) return;
  rec = await db.getCard(rec.id) ?? rec;
  const now = new Date().toISOString();
  const next = { ...rec, photos: fn(rec.photos ?? []), rev: (rec.rev ?? 0) + 1, updatedAt: now };
  await db.putCard(next);
  await refreshCards();
  sync?.kick();
  if (screen === 'wrap') wview.render();
}

async function addPhotos(files) {
  const room = 3 - (recNow()?.photos?.length ?? 0);
  const added = [];
  for (const f of files.slice(0, Math.max(0, room))) {
    try { added.push({ id: `ph_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`, data: await shrinkPhoto(f), up: false }); } catch { /* not a picture */ }
  }
  if (added.length) await changePhotos((list) => [...list, ...added].slice(0, 3));
}

async function removePhoto(id) {
  const rec = recNow();
  const was = rec?.photos?.find((p) => p.id === id);
  await changePhotos((list) => list.filter((p) => p.id !== id));
  if (was?.up && rec) api(`/api/shop/cards/${encodeURIComponent(rec.id)}/photos/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
}

/* the customer's card picture (approved R1), from the stored order */
function cardPicture(rec) {
  const t = T();
  const l = lang;
  const items = core.itemsOf(rec);
  const m = core.customerMoney(rec, (rec.paid?.amount ?? 0) + (rec.collected ?? 0));
  const shopName = shopInfo?.name || shop?.shopName || config.shopName;
  return renderCard({
    hi: hi(),
    shop: shopName,
    order: t.cardOrder(serialOf(rec)),
    items: items.map((it) => ({ garment: it.garment, label: `${core.garmentName(it.garment, l)}${it.qty > 1 ? ` × ${it.qty}` : ''}`, amount: it.price != null ? money(it.price * it.qty) : '' })),
    more: items.length > 3 ? t.cardMore(items.length - 3) : '',
    balance: m.total == null ? null : {
      label: m.paidInFull ? t.paidFull : t.balance,
      amount: m.paidInFull ? '' : money(m.balance),
      sub: m.paidInFull || rec.advance == null ? t.cardTotal(money(m.total)) : t.cardTotalAdv(money(m.total), money(rec.advance)),
    },
    ready: rec.promisedDate ? { label: t.cardReady, value: core.shortDay(rec.promisedDate, l) } : null,
    photos: photosOf(rec).map((p) => p.src).filter(Boolean),
    made: t.cardMade,
  });
}
const blobToDataURL = (blob) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => resolve(null); r.readAsDataURL(blob); });

// The receipt, with a tap on "Send on WhatsApp": save, draw the card, ask the shop's server for
// the receipt (the link and the text; it records the send), then share the picture and the text
// (Web Share with files), or open WhatsApp with the text (wa.me). Then "Sent to <name>.".
async function wrapSend() {
  const t = T();
  if (!shop) return;
  // No number to send to: nothing is sent and nothing says "Sent" (voice mode asks for the number).
  if (digits(card.customer?.phone).length !== 10) { wview?.wantPhone?.(); return 'no-phone'; }
  const rec0 = isFresh() ? currentRec : await save({ quiet: true, silentWarn: true });
  if (!rec0) return;
  const id = rec0.id;
  await refreshCards();
  const rec = allCards.find((c) => c.id === id) ?? rec0;
  const name = firstOf(rec) || t.theCustomer;
  let blob = null;
  try { blob = await cardPicture(rec); } catch (err) { console.error(err); }
  const img = blob ? URL.createObjectURL(blob) : null;
  globalThis.__lastCard = blob;
  sentSig = savedSig;
  const image = blob && config.bot ? await blobToDataURL(blob) : null;
  await sync.send(id, 'receipt', { image, lang });
  await refreshCards();
  const after = allCards.find((c) => c.id === id) ?? rec;
  const msg = (after.messages || []).find((m) => m.kind === 'receipt');
  let text = msg?.text || null;
  let href = msg?.waLink || null;
  if (!text) {
    text = core.receiptMessage({ shopName: shopInfo?.name || shop?.shopName || config.shopName, card: after, lang });
    href = core.waLink(after.customer?.phone, text);
  }
  globalThis.__lastSend = { text, href, state: msg?.state ?? 'local' };
  let retry = null;
  if (!(msg && (msg.state === 'sent' || msg.state === 'waiting_hi'))) {
    const file = blob ? new File([blob], `order-${serialOf(after) || 'card'}.png`, { type: 'image/png' }) : null;
    let shared = false;
    if (file && navigator.canShare?.({ files: [file], text })) {
      try { await navigator.share({ files: [file], text }); shared = true; } catch (err) {
        if (err?.name === 'AbortError') return; // the tailor closed the share sheet: nothing was sent
      }
    }
    if (!shared) {
      const w = window.open(href, '_blank');
      if (w) { try { w.opener = null; } catch { /* other window */ } } else retry = href;
    }
    globalThis.__lastSend.via = shared ? 'share' : retry ? 'blocked' : 'wa.me';
    if (!retry) await markOpened(id, 'receipt');
  }
  closeCard();
  wview.showSent({ img, name, retryHref: retry });
}

// The tailor opened WhatsApp with this message (a manual send): shown on the Order screen.
async function markOpened(id, kind) {
  const rec = await db.getCard(id);
  if (!rec) return;
  const at = new Date().toISOString();
  const messages = (rec.messages ?? []).map((m) => (m.kind === kind ? { ...m, openedAt: at } : m));
  await db.putCard({ ...rec, messages });
  await refreshCards();
}

/* ---------- wiring ---------- */

function wire() {
  $('#nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    // The round wave button: voice mode on and off (without voice mode, a new measurement as before).
    if (b.dataset.tab === 'voice' && voice) { voice.tap(); return; }
    if (b.dataset.tab === 'voice' || b.dataset.tab === 'measure') { unlockAudio(); goTab('measure'); return; }
    goTab(b.dataset.tab);
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('.lang[data-act="lang"]')) { cycleLang(); return; }
    const back = e.target.closest('[data-back]');
    if (!back) return;
    if (screen === 'order') go(orderBack || 'home', { back: true });
    else if (screen === 'customer') go('customers', { back: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { pauseForLeaving(); local.set('tt.activeAt', String(Date.now())); }
    else { reviveAudio(); refreshCards().then(renderScreen); }
  });
  addEventListener('pagehide', pauseForLeaving);
  addEventListener('popstate', onPopState);
  navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);
  // While the app is in use the PIN is not due; the clock starts when it is left.
  setInterval(() => { if (shop && document.visibilityState === 'visible' && screen !== 'p') local.set('tt.activeAt', String(Date.now())); }, 30000);
}

async function boot() {
  wire();
  let cfg = null;
  try {
    const [parse, cardMod, garments, sessionMod, transcript, speakplan, echo, settleMod, order, wrapvoice, message, phonewords, c, opened] = await Promise.all([
      import('/core/parse.js'), import('/core/card.js'), import('/core/garments.js'),
      import('/core/session.js'), import('/core/transcript.js'),
      import('/core/speakplan.js'), import('/core/echo.js'), import('/core/settle.js'), import('/core/order.js'),
      import('/core/wrapvoice.js'), import('/core/message.js'), import('/core/phonewords.js'),
      api('/api/config').catch(() => null),
      openStore(),
    ]);
    cfg = c;
    db = opened;
    core = {
      ...order,
      ...message,
      parseWrap: wrapvoice.parseWrap,
      bestTranscript: parse.bestTranscript,
      emptyCard: cardMod.emptyCard,
      applyActions: cardMod.applyActions,
      warnings: cardMod.warnings,
      readBack: cardMod.readBack,
      receiptText: cardMod.receiptText,
      GARMENTS: garments.GARMENTS,
      FIELDS: garments.FIELDS,
      fieldLabelFor: garments.fieldLabelFor,
      replay: sessionMod.replay,
      assemble: transcript.assemble,
      commandsToFire: transcript.commandsToFire,
      afterNewCard: transcript.afterNewCard,
      endsUtterance: transcript.endsUtterance,
      speakField: speakplan.speakField,
      speakWarning: speakplan.speakWarning,
      speakPhrase: speakplan.speakPhrase,
      speakValue: speakplan.speakValue,
      speakGarment: speakplan.speakGarment,
      captionOf: speakplan.captionOf,
      isEcho: echo.isEcho,
      createSettle: settleMod.createSettle,
      observe: settleMod.observe,
      holdWait: settleMod.holdWait,
      readPhoneWords: phonewords.readPhoneWords,
      clipsToSay: speakplan.clipsToSay,
      readBackOn: speakplan.readBackOn,
    };
  } catch (err) {
    document.body.innerHTML = '<p style="padding:24px;font:16px/1.5 sans-serif">Reload the page to open tapetalk.</p>';
    console.error(err);
    return;
  }
  if (cfg) config = cfg;
  setTrace(Boolean(config.clientLog));
  readBackOn = core.readBackOn(local.get('tt.readback'));
  card = core.emptyCard();
  listener = createListener({
    onInterim: heardInterim,
    onFinal: heardFinal,
    onState: setMic,
    onEngine: () => {},
    pick: (alts) => core.bestTranscript(alts, { garment: card.garment, filled: Object.keys(card.measurements || {}) }),
  }, { stream: cfg?.speech === 'elevenlabs' });
  player = createPlayer({ lang: clipLang, onStart: onClipStart, onEnd: onClipEnd });
  sync = createSync({
    store: db,
    core,
    shopName: () => shop?.shopName || config.shopName,
    lang: () => lang,
    onChange: () => { refreshCards().then(() => { if (['home', 'orders', 'customers', 'customer', 'order', 'shop'].includes(screen)) renderScreen(); }); },
    onAuthLost: () => authLost(),
    onMessage: () => {},
  });

  const app = {
    T, auth, go: (n, o) => go(n, o), canDictate, dictate, hasShop: () => Boolean(shop),
    onShop: becomeShop,
    afterCreate: () => go('home'),
    afterSignIn: () => go('home'),
    stepChanged: () => voice?.screenChanged(),
    lockShop: () => (shop ? { shopName: shop.shopName, pinCheck: shop.pinCheck ?? auth.loadPinCheck(shop.shopId) } : null),
    onUnlock: () => { markUnlocked(); go(resumeTo || 'home'); if (resumeTo === 'measure') { userPaused = true; renderBox(); renderAct(); } resumeTo = null; },
  };
  entry = createEntry(app);
  pages = createPages({
    T, core, isHi: hi, words: applyWords,
    cards: () => allCards, customers: () => customers, shopName: () => shopInfo?.name || shop?.shopName || '',
    shopInfo: () => shopInfo, garmentLabel, fieldLabel, fmt, rowsOf, syncWords,
    pendingFor: async (id) => (db ? (await db.allPending()).filter((p) => p.cardId === id) : []),
    openOrder, openCustomer, goTab, setStatus, sendReceipt, editCard,
    measureFor: (c, garment = null, from = 'customer') => { unlockAudio(); startCard({ phone: c.phone, name: c.name }, { from, garment }); },
    saveShop, signOut: signOutHere, cycleLang, refreshShop, editCustomer,
    readBack: () => readBackOn, setReadBack,
    // Voice mode's brain (model, fast, off): a row on the shop page while voice mode exists.
    brain: () => voice?.brain || null,
    cycleBrain: () => { const order = ['model', 'fast', 'off']; voice?.setBrain(order[(order.indexOf(voice.brain) + 1) % order.length]); },
    card: () => card, apply,
    editBill, changeStatus, markOpened, photosOf, lang: () => lang, freshen,
    botOn: () => Boolean(config?.bot), // an automatic WhatsApp sender is connected
  });
  wview = createWrapView($('#scr-wrap'), {
    T, core, garmentLabel,
    card: () => card,
    apply,
    setQty: (i, qty) => {
      const it = core.itemsOf(card)[i];
      if (!it) return;
      const back = core.activeIndex(card);
      apply([{ type: 'item', index: i }, { type: 'garment', garment: it.garment, qty }, { type: 'item', index: back }]);
    },
    alsoPaid: () => { const r = recNow(); return (r?.paid?.amount ?? 0) + (r?.collected ?? 0); },
    photos: () => photosOf(recNow()),
    addPhotos: (files) => addPhotos(files),
    removePhoto: (id) => removePhoto(id),
    micOn: () => wrapMicOn && listener?.supported !== false,
    canListen: () => Boolean(listener?.supported),
    setMic: setWrapMic,
    back: wrapBack,
    send: () => (busy = busy.then(wrapSend).catch((err) => { console.error(err); toast(T().wrong); })),
    sendLater: () => { busy = busy.then(wrapSave); },
    next: () => { unlockAudio(); who.open(); },
    home: () => go('home'),
  });
  mview = createMeasureView($('#scr-measure'), {
    T, label: fieldLabel, fmt,
    onGarment: (id) => { mview.closeEditor(); apply([{ type: 'garment', garment: id, add: true }]); },
    onEdit: (field, value) => apply([{ type: 'set', field, value }]),
    onAct,
    onBack: () => { busy = busy.then(measureBack).catch((err) => { console.error(err); }); },
    onEar: () => { earphones = !earphones; earSetByHand = true; local.set('tt.earphones', earphones ? 'on' : 'off'); if (earphones) { clearTimeout(resumeTimer); listener?.resume(); } renderMeasure([]); },
    onNote: addUnusedAsNote,
    onType: (text) => handleText(text),
  });
  // Tap the box to type a size instead of saying it.
  $('#scr-measure .said').addEventListener('click', (e) => {
    if (e.target.closest('button, input')) return;
    mview.box.typing(T().typeSize, T().typeLabel);
    $('#scr-measure .said input')?.focus();
  });
  who = setupWho();
  renderNav();

  shop = await db.shop();
  // Which shop does the server's session belong to? (undefined: no connection.)
  const serverShop = await auth.currentShop().catch(() => undefined);
  if (serverShop && serverShop.id !== shop?.shopId) {
    // Signed in on the server as another shop than the one on this phone (the /demo page made
    // a shop here): take that shop, with the PIN lock the demo page saved. Without it the phone
    // keeps its own shop and is asked to sign in again before anything is backed up.
    const pinCheck = auth.loadPinCheck(serverShop.id);
    if (pinCheck) await becomeShop({ shop: serverShop, pinCheck }).catch(() => {});
  }
  await refreshCards();
  setLang(lang);
  const draft = shop ? await restoreDraft() : false;
  // A reload comes back to the main tab it was on (Home, Orders, Customers, My shop).
  const lastTab = restorable(session_.get('tt.tab')) || 'home';
  guarded = history.state?.tt === 'back';
  if (!shop) {
    go('w');
  } else if (pinDue()) {
    resumeTo = draft ? 'measure' : lastTab;
    entry.lock();
  } else {
    markUnlocked();
    go(draft ? 'measure' : lastTab);
    if (draft) { userPaused = true; renderBox(); renderAct(); }
  }
  // The opening animation, once per start of the app.
  await playSplash($(`#scr-${screen}`));
  if (shop && serverShop !== undefined) {
    if (!serverShop || serverShop.id !== shop.shopId) { sync.state.authLost = true; authLost(); }
    else {
      shopInfo = serverShop;
      if (serverShop.name && serverShop.name !== shop.shopName) db.setMeta('shopName', serverShop.name);
    }
  }
  sync.start();
  // What changed on the server while this phone was away (a customer's "I've paid") shows at once.
  freshen();
  auth.watchLock(showLock);

  await setupVoice(cfg);

  // For checks in a test browser: the same path the recogniser uses (interim, then final words).
  globalThis.__tapetalk = {
    hear: (text, final = true) => (final ? heardFinal(text) : heardInterim(text)),
    get card() { return card; },
    get cards() { return allCards; },
    get screen() { return screen; },
    get readBack() { return readBackOn; },
    get queued() { return (globalThis.__said ?? []).length; },
    pull: () => sync.pull().then(refreshCards).then(renderScreen),
  };

  // The shell for opening with no connection (public/sw.js: network first, never /api/).
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}
let resumeTo = null;

/* ---------- voice mode: the whole app by voice (public/voice/driver.js) ---------- */
async function setupVoice(cfg) {
  const off = new URLSearchParams(location.search).get('agent') === '0'
    || !cfg?.voiceAgent;
  if (off || !listener) return;
  let nums = null;
  try { nums = await import('/core/numbers.js'); } catch { return; }
  // In voice mode the one listener stays open across screens: only voice mode closes it.
  const stopHere = listener.stop;
  listener.stop = () => { if (!voice?.on) stopHere(); };
  const ev = entry.voice;
  voice = startVoice({
    T, words: WORDS, lang: () => lang, screen: () => screen, listener, toast,
    garments: core.GARMENTS, readPhoneWords: core.readPhoneWords,
    card: () => card,
    fieldLabel: (f, l) => core.FIELDS[f]?.label?.[l] || f,
    garmentLabel: (g, l) => core.GARMENTS[g]?.label?.[l] || g || '',
    numberWords: (v, l) => nums.numberToWords(v, l),
    // A line that is only a number ("40", "saadhe chaalis"): its value, else null.
    bareNumber: (text) => {
      const toks = nums.tokenize(String(text || '').replace(/[.,!?।]+$/g, ''));
      const r = toks.length ? nums.parseNumber(toks, 0) : null;
      return r && r.next === toks.length && r.value > 0 ? r.value : null;
    },
    // A line that is only an amount ("barah sau", "1200 rupees"): its value, else null.
    bareAmount: (text) => {
      const toks = nums.tokenize(String(text || '').replace(/[.,!?।]+$/g, '').replace(/\b(rupees?|rs|rupaye|rupaiye)\b|रुपये|रुपए|₹/gi, ' '));
      const r = toks.length ? nums.parseAmount(toks, 0) : null;
      return r && r.next === toks.length && r.value > 0 ? r.value : null;
    },
    readBackOn: () => readBackOn,
    // Today at a glance, for the welcome: orders due today (not yet delivered) and ready for pickup.
    dayPicture: () => {
      const today = ymd(new Date());
      return {
        dueToday: allCards.filter((r) => r.promisedDate === today && r.status !== 'delivered').length,
        ready: allCards.filter((r) => r.status === 'ready').length,
      };
    },
    // What the screen really shows, for the server (it answers free questions from this).
    screenState: (scr) => voiceState(scr),
    // "Sharma Tailors" -> "Sharma", for "Sharma ji".
    shopJi: () => String(shownForm(shopInfo?.name || shop?.shopName || '', lang)).trim().split(/\s+/)[0] || '',
    entryName: () => ($('#scr-c [data-f="name"]')?.value || '').trim(),
    // A garment named in the line ("kurta", "कुर्ता"), else null.
    garmentIn: (text) => {
      const words = ` ${String(text || '').toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ')} `;
      for (const [id, g] of Object.entries(core.GARMENTS)) if ((g.synonyms || [id]).some((w) => words.includes(` ${w.toLowerCase()} `))) return id;
      return null;
    },
    makeBill: () => finishGarment({ spoken: false }),
    money: (n) => money(n),
    total: () => core.moneyOf(card).total,
    dateWords: (d, l) => new Date(`${d}T00:00:00`).toLocaleDateString(l === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long' }),
    unlock: () => { unlockAudio(); loadClips(clipLang()); },
    stopListening: () => { stopHere(); hearing(false); setMic(micState); if (screen === 'measure') { renderBox(); renderAct(); } if (screen === 'wrap') wview?.micChanged(); },
    entry: ev,
    who: who.voice,
    fill: (field, value) => {
      if (screen === 'c') ev.c.fill(field, value);
      else if (screen === 's') ev.s.fill(field, value);
      else if (screen === 'p') ev.p.fill(field, value);
      else if (screen === 'who') who.voice.fill(value);
      else if (screen === 'shop' && ['name', 'areaName', 'upiId'].includes(field)) saveShop({ ...{ name: shopInfo?.name, areaName: shopInfo?.areaName, upiId: shopInfo?.upiId }, [field]: value });
    },
    // Measure: the parser path exactly as without voice mode; says whether it understood all of it.
    measureHear: (text) => {
      const before = sigOf();
      const fired = session?.firedUpTo ?? 0;
      const segs = session?.segments.length ?? 0;
      if (userPaused) { userPaused = false; renderBox(); renderAct(); }
      heardHere(text);
      const s = session;
      if (!s || s.segments.length === segs) return { understood: false, lost: '' };
      const lost = s.last ? unusedPhrase(s, s.last.r, s.last.committedLength) : null;
      const moved = sigOf() !== before || s.firedUpTo !== fired;
      return { understood: moved && !lost, lost: lost?.text || '' };
    },
    wrapHear: (text) => Boolean(wview?.heard(String(text || ''), true)),
    wrapInterim: (text) => wview?.heard(String(text || ''), false),
    go: (n) => go(n),
    goTab: (n) => goTab(n),
    back: () => backStep(),
    startMeasure: ({ name = '', phone = '', garment = null } = {}) => {
      unlockAudio();
      if (name || phone) startCard({ phone, name }, { from: 'who', garment });
      else openWho();
    },
    apply: (actions) => apply(actions),
    // Another garment on the order being wrapped up: added to the same card, then measured.
    addItem: (g) => {
      apply([{ type: 'garment', garment: g, add: true }]);
      if (screen === 'wrap' && wrapFrom !== 'order' && !wview?.sent) wrapBack();
    },
    activeIndex: () => core.activeIndex(card),
    unpricedIndex: () => { const i = core.itemsOf(card).findIndex((it) => it.price == null); return i < 0 ? core.activeIndex(card) : i; },
    finishGarment: () => finishGarment({ spoken: true }),
    openWrap: () => openWrap({ from: 'measure' }),
    wrapSave: () => { busy = busy.then(wrapSave); return busy; },
    sendReceipt: () => {
      if (screen === 'wrap') { busy = busy.then(wrapSend).catch((err) => { console.error(err); toast(T().wrong); }); return busy; }
      if (screen === 'order' && !/^\d{10}$/.test(allCards.find((c) => c.id === lastOrderId)?.customer?.phone ?? '')) return 'no-phone';
      const id = (screen === 'order' ? lastOrderId : currentRec?.id);
      return id ? sendReceipt(id) : null;
    },
    setStatus: (status) => { const id = (screen === 'order' ? lastOrderId : currentRec?.id); return id ? changeStatus(id, status) : null; },
    editCard: () => { const id = (screen === 'order' ? lastOrderId : currentRec?.id); return id ? editCard(id) : null; },
    // The order on show: its balance still owed (delivered orders only, as the "to collect" button).
    balanceDue: () => {
      const r = screen === 'order' ? allCards.find((c) => c.id === lastOrderId) : null;
      return r && r.status === 'delivered' ? core.dueOf(r) ?? 0 : 0;
    },
    // The same as "Yes" on the "₹X to collect" sheet: the balance taken at the counter is recorded.
    collectBalance: async () => {
      const r = screen === 'order' ? allCards.find((c) => c.id === lastOrderId) : null;
      const due = r && r.status === 'delivered' ? core.dueOf(r) ?? 0 : 0;
      if (!(due > 0)) return 'nothing';
      await changeStatus(r.id, 'delivered', { collected: (r.collected ?? 0) + due, send: false });
      toast(T().od.paid(firstOf(r) || T().theCustomer, money(due), new Date().toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' })));
      return 'ok';
    },
    cardPhone: () => (digits(card?.customer?.phone).length === 10 ? digits(card.customer.phone) : ''),
    setCardPhone: (d) => { if (wview?.setPhone) wview.setPhone(d); else apply([{ type: 'customer', phone: d }]); },
    unpricedGarment: () => core.itemsOf(card).find((it) => it.price == null)?.garment || null,
    wrapSent: () => screen === 'wrap' && Boolean(wview?.sent),
    setReadBack: (on) => setReadBack(on),
    signOut: () => signOutHere(),
    setLang: (l) => setLang(l),
    readBack: () => readBack(),
    openOrderFor: (q) => {
      const low = String(q).toLowerCase();
      const d = digits(q);
      // On the Customers list a name opens that customer's page.
      if (screen === 'customers') {
        const cu = customers.find((c) => (d.length >= 4 && digits(c.phone).includes(d)) || (low && matchForms(c.name || '', low)));
        if (cu?.phone) { openCustomer(cu.phone); return; }
      }
      const fits = (c) => (d.length >= 4 && digits(c.customer?.phone).includes(d)) || matchForms(c.customer?.name || '', low);
      // An order still open (not delivered) first: that is the one being asked about.
      const hit = allCards.find((c) => c.status !== 'delivered' && fits(c)) || allCards.find(fits);
      if (hit) openOrder(hit.id);
    },
    pickCustomer: (i) => who.voice.pick(i),
  });
  document.body.classList.add('has-voice');
  entry.refresh();
  who.refresh();
  if (screen === 'shop') renderScreen();
  globalThis.__voiceInject = (text) => voice.inject(text);
}

// The data behind the screen, for the voice agent: the shop, the card being made, the customer's
// past orders, the list on show. Kept under 6000 characters (lists are cut first).
function voiceState(scr) {
  // balance: what is still owed (advance, money collected and paid online all taken off).
  const money = (r) => { try { const m = core.moneyOf(r); return { total: m.total ?? null, advance: r.advance ?? null, balance: core.dueOf(r) ?? null }; } catch { return {}; } };
  const short = (r) => ({
    name: r.customer?.name || '', phone: r.customer?.phone || '', garments: core.itemsOf(r).map((it) => it.garment),
    status: r.status, due: r.promisedDate || null, ...money(r),
  });
  const out = {
    today: ymd(new Date()), lang, readBack: readBackOn, brain: voice?.brain || null,
    shop: { name: shopInfo?.name || shop?.shopName || '', area: shopInfo?.listing?.areaName || '' },
  };
  if (['measure', 'wrap', 'who'].includes(scr) && card) {
    out.card = {
      customer: { name: card.customer?.name || '', phone: card.customer?.phone || '' },
      unit: card.unit || 'in', notes: card.notes || [], date: card.deliveryDate || null, ...money(card),
      garments: core.itemsOf(card).map((it) => ({
        garment: it.garment, qty: it.qty ?? 1, price: it.price ?? null, sizes: it.measurements,
        missing: fieldsOf(it.garment).filter((f) => typeof it.measurements?.[f] !== 'number'),
      })),
    };
    const phone = digits(card.customer?.phone);
    if (phone) {
      out.customerPast = allCards.filter((r) => digits(r.customer?.phone) === phone && r.id !== currentRec?.id).slice(0, 5)
        .map((r) => ({ ...short(r), sizes: core.itemsOf(r).map((it) => ({ garment: it.garment, sizes: it.measurements })) }));
    }
  }
  if (scr === 'order' && lastOrderId) {
    const r = allCards.find((c) => c.id === lastOrderId);
    if (r) out.order = { ...short(r), notes: r.notes || [], sizes: core.itemsOf(r).map((it) => ({ garment: it.garment, sizes: it.measurements, price: it.price ?? null })) };
  }
  if (['home', 'orders', 'order', 'customer', 'measure', 'who'].includes(scr)) {
    const open = allCards.filter((r) => r.status !== 'delivered');
    out.orders = [...open, ...allCards.filter((r) => r.status === 'delivered')].slice(0, 30).map(short);
  }
  if (scr === 'customers' || scr === 'customer') out.customers = customers.slice(0, 30).map((c) => ({ name: c.name || '', phone: c.phone, lastSeen: c.lastSeen || null }));
  let json = JSON.stringify(out);
  for (const key of ['customers', 'orders', 'customerPast']) {
    while (json.length > 5800 && out[key]?.length) { out[key].pop(); json = JSON.stringify(out); }
  }
  return out;
}

boot();
