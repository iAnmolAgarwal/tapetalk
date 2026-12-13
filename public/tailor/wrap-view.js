// The wrap-up screen after measuring (approved W1, prototype finale/design/wrapup ?only=a):
// PRICE card (one row per garment: mini drawing, name, quantity stepper, price; the steppers
// in one column; tap a price to type it), the money line Total | Advance | Balance, READY BY
// day pills for the next 10 days and a calendar, CLOTH photos from the camera, NOTE, the V1
// voice pill, the phone row when the number was skipped, and "Send on WhatsApp". After the
// send, the "Sent to <name>." page shows the customer's card.
//
// It draws and handles taps; app.js owns the card, the voice and the sending.
// createWrapView(root, app) -> { open(opts), render(), heard(text, final), micChanged(), showSent(o), sending(on) }
import { $, $$, esc, IC, toast, ymd, parseYmd, garmentSVG, prettyPhone, digitsOf, phoneTen, reduced, readyDays, pastDay, advanceTooBig } from './ui.js';
import { createVoicePill } from './voice-pill.js';

const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

export function createWrapView(root, app) {
  const { T, core } = app;
  root.innerHTML = `
    <div class="wu-scroll">
      <header class="wu-top"><button class="wu-back" type="button" data-w="back">${IC.back}</button><h1 class="wu-name"></h1></header>
      <section class="wu-sec" data-sec="price"><h2 class="wu-lbl"></h2><div class="wu-prices"></div><div class="wu-money"></div></section>
      <section class="wu-sec" data-sec="ready"><h2 class="wu-lbl"></h2>
        <div class="wu-dayrow"><div class="wu-days"></div><button class="wu-cal" type="button" data-w="cal">${IC.cal}</button><input class="wu-calin" type="date" tabindex="-1" aria-hidden="true"></div></section>
      <section class="wu-sec" data-sec="cloth"><h2 class="wu-lbl"></h2><div class="wu-cloth"></div>
        <input class="wu-camin" type="file" accept="image/*" capture="environment" hidden></section>
      <section class="wu-sec" data-sec="note"><h2 class="wu-lbl"></h2><textarea class="wu-note" rows="1" enterkeyhint="done" maxlength="300"></textarea></section>
      <button class="wu-later" type="button" data-w="later"></button>
    </div>
    <div class="topfade" aria-hidden="true"></div>
    <div class="wu-fade" aria-hidden="true"></div>
    <div class="wu-bot">
      <div class="wu-phone" hidden><label class="wu-ph-help" for="wu-ph"></label><label class="wu-ph-in"><span>+91</span><input id="wu-ph" type="tel" inputmode="numeric" autocomplete="off" placeholder="98765 43210" maxlength="17"></label></div>
      <div class="wu-row"><div class="wu-pillslot"></div><button class="wu-send" type="button" data-w="send"><span class="wu-send-t"></span>${IC.plane}</button></div>
    </div>
    <section class="wu-done" aria-live="polite" hidden>
      <div class="wu-dslip"><img class="wu-cardimg" alt=""></div>
      <div class="wu-dfoot"><h2 class="wu-dhl"><span></span><em></em></h2><p class="wu-dsub"></p>
        <a class="wu-retry" target="_blank" rel="noopener" hidden></a>
        <button class="wu-dbtn" type="button" data-w="next"></button><button class="wu-dlink" type="button" data-w="home"></button></div>
    </section>`;
  const scroll = $('.wu-scroll', root);
  const bot = $('.wu-bot', root);
  // The mic and "Send on WhatsApp" share one row. Tapping the round mic grows the voice pill over
  // the Send button and starts listening; it folds back (listening off) 4 s after the last words
  // were used, on a tap of the mic, on a tap anywhere on the page, or on Escape.
  const pill = createVoicePill({
    T,
    collapsible: true,
    onMic: (on) => (on ? expand() : contract()),
    onNote: () => { if (lastLost) { app.apply([{ type: 'note', text: lastLost }]); flashKeys.add('note'); lastLost = ''; restPill(); armFold(); } },
    onType: (text) => heard(text, true),
  });
  pill.foldedLabel(() => T().wrapMic);
  $('.wu-pillslot', root).replaceWith(pill.el);
  const row = $('.wu-row', root);
  const sendBtn = $('.wu-send', root);
  const FOLD_AFTER_MS = 4000;
  const HINT_KEY = 'tt.wrapHinted';
  let foldTimer = null;
  let hintNow = false;
  const hinted = () => { try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return false; } };
  function expand() {
    if (pill.expanded || row.classList.contains('nomic')) return;
    hintNow = !hinted();
    pill.expand();
    row.classList.add('open');
    sendBtn.setAttribute('aria-hidden', 'true');
    sendBtn.inert = true;
    app.setMic(true);
  }
  function contract({ quiet = false } = {}) {
    clearTimeout(foldTimer); foldTimer = null;
    if (!pill.expanded) return;
    if (hintNow) { try { localStorage.setItem(HINT_KEY, '1'); } catch { /* private mode */ } hintNow = false; }
    pill.collapse();
    row.classList.remove('open');
    sendBtn.removeAttribute('aria-hidden');
    sendBtn.inert = false;
    pill.wave(false);
    lastLost = '';
    clearTimeout(quietTimer);
    pill.box.idle('', 'silent'); // the next time it opens, it starts clean
    if (!quiet) app.setMic(false);
    else pill.setMic(false, false);
  }
  // Fold 4 s after the last words were used; never while words come in or a field still glows.
  function armFold() {
    clearTimeout(foldTimer);
    if (!pill.expanded) return;
    foldTimer = setTimeout(function fold() {
      if (!pill.expanded) return;
      if ($('.flash', root)) { foldTimer = setTimeout(fold, 400); return; }
      contract();
    }, FOLD_AFTER_MS);
  }

  const S = { edit: null, showPhone: false, used: false, sending: false, sent: false };
  let flashKeys = new Set();
  let lastLost = '';
  let quietTimer = null;
  let noteTimer = null;

  const card = () => app.card();
  const items = () => core.itemsOf(card());
  const firstName = () => (card().customer?.name || '').replace(/\([^)]*\)/g, ' ').trim().split(/\s+/)[0] || '';
  const phoneDigits = () => digitsOf(card().customer?.phone || '');
  // The phone box, when it shows, is the number the receipt goes to: exactly what is in it.
  const boxPhone = () => phoneTen($('#wu-ph', root).value);
  const sendPhone = () => (S.showPhone ? boxPhone() : phoneDigits());
  function takeBoxPhone() {
    const d = boxPhone();
    if (S.showPhone && d.length === 10 && d !== phoneDigits()) app.apply([{ type: 'customer', phone: d }]);
  }
  const money = (n) => core.formatMoney(n);

  /* ---------- the parts ---------- */
  function entryHTML(v, label) {
    const s = v == null ? '' : String(v);
    return `<span class="wu-entry"><span class="rs">₹</span><input class="wu-ein" type="text" inputmode="numeric" pattern="[0-9]*" enterkeyhint="done" autocomplete="off" value="${esc(s)}" aria-label="${esc(label)}" style="width:${Math.max(3, s.length) + 0.4}ch"></span>`;
  }
  function renderPrices() {
    const t = T();
    $('.wu-prices', root).innerHTML = items().map((it, i) => {
      const g = app.garmentLabel(it.garment);
      const ed = S.edit && S.edit.k === 'price' && S.edit.i === i;
      const pp = ed ? entryHTML(it.price, t.priceOne(g))
        : `<button class="wu-pv${flashKeys.has(`price:${i}`) ? ' flash' : ''}" type="button" data-w="price" data-i="${i}" aria-label="${esc(t.priceOne(g))}">${it.price == null ? `<span class="q">${esc(t.addPrice)}</span>` : esc(money(it.price * it.qty))}</button>`;
      return `<div class="wu-prow" data-i="${i}"><span class="wu-pm" aria-hidden="true">${garmentSVG(it.garment)}</span>
        <span class="wu-pn"><span class="wu-pn-t">${esc(g)}</span>${it.qty > 1 && it.price != null ? `<span class="wu-pn-e">${esc(t.each(money(it.price)))}</span>` : ''}</span>
        <span class="wu-step" role="group" aria-label="${esc(`${t.qty}: ${g}`)}"><button type="button" data-w="dec" data-i="${i}" aria-label="${esc(t.less)}"${it.qty <= 1 ? ' disabled' : ''}>${IC.minus}</button><span class="qn" aria-live="polite">${it.qty}</span><button type="button" data-w="inc" data-i="${i}" aria-label="${esc(t.more)}"${it.qty >= 20 ? ' disabled' : ''}>${IC.plusS}</button></span>
        <span class="wu-pp">${pp}</span></div>`;
    }).join('');
  }
  function renderMoney() {
    const t = T();
    const m = core.moneyOf(card());
    const also = app.alsoPaid();
    const bal = m.total == null ? null : Math.max(0, m.total - (m.advance ?? 0) - also);
    const paidFull = m.total != null && m.total > 0 && bal === 0;
    const ed = S.edit && S.edit.k === 'adv';
    const dash = '<span class="ma dash">—</span>';
    const adv = ed ? `<span class="ml">${esc(t.advance)}</span>${entryHTML(m.advance, t.advance)}`
      : `<button class="wu-advb${flashKeys.has('advance') ? ' flash' : ''}" type="button" data-w="adv"><span class="ml">${esc(t.advance)}</span>${m.advance == null ? `<span class="amtq">${esc(t.addAmt)}</span>` : `<span class="ma">${esc(money(m.advance))}</span>`}</button>`;
    const balance = paidFull ? `<span class="ma paid">${esc(t.paidFull)}</span>`
      : `<span class="ml">${esc(t.balance)}</span>${bal == null ? dash : `<span class="ma bal">${esc(money(bal))}</span>`}`;
    const el = $('.wu-money', root);
    el.innerHTML = `<span class="mc"><span class="ml">${esc(t.total)}</span>${m.total == null ? dash : `<span class="ma">${esc(money(m.total))}</span>`}</span>
      <span class="msep" aria-hidden="true"></span><span class="mc">${adv}</span><span class="msep" aria-hidden="true"></span><span class="mc">${balance}</span>`;
    el.classList.remove('tight');
    if (el.scrollWidth > el.clientWidth + 1) el.classList.add('tight');
  }
  const pillText = (d) => `${T().dshort[d.getDay()]} ${d.getDate()}`;
  const dateText = (d) => `${T().dshort[d.getDay()]} ${d.getDate()} ${T().mshort[d.getMonth()]}`;
  function renderDays(center = true) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const ready = card().deliveryDate || null;
    // Sorted, each day once, never before today; a few days after the chosen one, so even the
    // last can sit at the left edge on a whole chip.
    const days = readyDays(today, ready).map(parseYmd);
    $('.wu-days', root).innerHTML = days.map((d) => {
      const k = ymd(d); const on = k === ready; const sun = d.getDay() === 0;
      const far = on && (d > addDays(today, 10) || d < today);
      const txt = sun && !far ? `<small>${esc(T().dshort[0])}</small>${d.getDate()}` : esc(far ? dateText(d) : pillText(d));
      return `<button class="wu-day${on ? ' on' : ''}${sun ? ' sun' : ''}${on && flashKeys.has('delivery') ? ' flash' : ''}" type="button" data-w="day" data-d="${k}" aria-pressed="${on}" aria-label="${esc(dateText(d))}">${txt}</button>`;
    }).join('');
    $('.wu-calin', root).min = ymd(addDays(today, 0));
    if (center) centerDay(false);
  }
  function centerDay(smooth) {
    const box = $('.wu-days', root);
    const on = $('.wu-day.on', box);
    if (!on) { box.scrollLeft = 0; box.classList.remove('sl'); return; }
    // Roughly centre the chosen day, then start the row on a whole day (never "ue 15"),
    // keeping the chosen one fully in view.
    const want = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
    const starts = $$('.wu-day', box).map((d) => d.offsetLeft).filter((x) => x <= on.offsetLeft);
    let left = starts.reduce((best, x) => (Math.abs(x - want) < Math.abs(best - want) ? x : best), 0);
    if (on.offsetLeft + on.offsetWidth > left + box.clientWidth) left = starts.find((x) => on.offsetLeft + on.offsetWidth <= x + box.clientWidth) ?? on.offsetLeft;
    left = Math.max(0, Math.min(left, box.scrollWidth - box.clientWidth));
    box.scrollTo({ left, behavior: smooth && !reduced() ? 'smooth' : 'auto' });
    box.classList.toggle('sl', left > 2);
  }
  function renderCloth() {
    const t = T();
    const ph = app.photos();
    $('.wu-cloth', root).innerHTML = ph.map((p) => `<span class="wu-th">${p.src ? `<img src="${esc(p.src)}" alt="">` : '<i class="ld"></i>'}<button class="wu-x" type="button" data-w="rm" data-id="${esc(p.id)}" aria-label="${esc(t.removePhoto)}">${IC.xs}</button></span>`).join('')
      + (ph.length < 3 ? `<button class="wu-cam" type="button" data-w="cam" aria-label="${esc(t.camera)}">${IC.cam}</button>` : '');
  }
  function sizeNote() { const n = $('.wu-note', root); n.style.height = 'auto'; n.style.height = `${Math.min(n.scrollHeight, 92)}px`; }
  function renderNote() {
    const n = $('.wu-note', root);
    const text = (card().notes || []).join(', ');
    if (document.activeElement !== n && n.value !== text) n.value = text;
    if (flashKeys.has('note')) flash(n);
    sizeNote();
  }
  function missing() {
    if (items().some((it) => it.price == null)) return 'price';
    if (!card().deliveryDate) return 'ready';
    if (sendPhone().length !== 10) return 'phone';
    return null;
  }
  function renderSend() {
    const b = $('.wu-send', root);
    b.classList.toggle('off', Boolean(missing()));
    b.classList.toggle('sending', S.sending);
    $('.wu-send-t', b).textContent = S.sending ? T().sending : T().sendOnWa;
  }
  function renderStatic() {
    const t = T();
    const c = card();
    const ph = phoneDigits();
    $('.wu-name', root).textContent = c.customer?.name || (ph.length === 10 ? `+91 ${prettyPhone(ph)}` : t.newCust);
    $('.wu-back', root).setAttribute('aria-label', t.back);
    [['price', 'wPrice'], ['ready', 'wReady'], ['cloth', 'wCloth'], ['note', 'wNote']].forEach(([s, k]) => { $(`[data-sec="${s}"] .wu-lbl`, root).textContent = t[k]; });
    $('.wu-cal', root).setAttribute('aria-label', t.otherDate);
    $('.wu-note', root).placeholder = t.notePh2;
    $('.wu-note', root).setAttribute('aria-label', t.wNote);
    $('.wu-later', root).textContent = t.sendLater;
    $('.wu-phone', root).hidden = !S.showPhone;
    $('.wu-ph-help', root).textContent = t.phoneHelp(firstName());
  }
  function measureBottom() { root.style.setProperty('--bot', `${bot.offsetHeight}px`); }
  function flash(el) { if (!el) return; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1200); }

  function render() {
    renderStatic(); renderPrices(); renderMoney(); renderDays(!flashKeys.has('delivery')); renderCloth(); renderNote(); renderSend();
    if (flashKeys.has('delivery')) centerDay(true);
    const first = [...flashKeys][0];
    if (first) {
      const target = first.startsWith('price') ? $(`.wu-prow[data-i="${first.split(':')[1]}"]`, root)
        : first === 'advance' ? $('.wu-money', root) : first === 'delivery' ? $('[data-sec="ready"]', root) : $('.wu-note', root);
      reveal(target);
    }
    flashKeys = new Set();
    measureBottom();
  }

  /* ---------- taps ---------- */
  function reveal(el, smooth = true) {
    if (!el) return;
    const r = el.getBoundingClientRect(); const s = scroll.getBoundingClientRect();
    const top = r.top - s.top + scroll.scrollTop;
    const viewTop = scroll.scrollTop + 70;
    const viewBot = scroll.scrollTop + scroll.clientHeight - bot.offsetHeight - 40;
    let to = null;
    if (top < viewTop) to = top - 70;
    else if (top + r.height > viewBot) to = top + r.height - (scroll.clientHeight - bot.offsetHeight - 40);
    if (to != null) scroll.scrollTo({ top: Math.max(0, to), behavior: smooth && !reduced() ? 'smooth' : 'auto' });
  }
  function openEdit(e) {
    S.edit = e;
    if (e.k === 'price') renderPrices(); else renderMoney();
    const inp = $('.wu-ein', root);
    if (!inp) return;
    inp.focus({ preventScroll: true });
    inp.select();
    reveal(inp, false);
  }
  function commitEdit(cancel) {
    const e = S.edit;
    const inp = $('.wu-ein', root);
    if (!e) return;
    // A price of 0 is not taken, and not silently wiped: the box stays open and says why.
    if (!cancel && inp && e.k === 'price' && /^0+$/.test(inp.value.replace(/\D/g, ''))) {
      toast(T().zeroPrice, 2600);
      inp.classList.remove('shake'); void inp.offsetWidth; inp.classList.add('shake');
      return;
    }
    if (!cancel && inp && e.k === 'adv') {
      const d = inp.value.replace(/\D/g, '');
      const total = core.moneyOf(card()).total;
      if (d && advanceTooBig(parseInt(d, 10), total)) {
        toast(T().advTooBig(money(total)), 2600);
        inp.classList.remove('shake'); void inp.offsetWidth; inp.classList.add('shake');
        return;
      }
    }
    S.edit = null;
    if (!cancel && inp) {
      const d = inp.value.replace(/\D/g, '');
      const v = d ? Math.min(9999999, parseInt(d, 10)) : null;
      if (e.k === 'price') app.apply([{ type: 'price', index: e.i, amount: v || null }]);
      else app.apply([{ type: 'advance', amount: v }]);
    }
    renderPrices(); renderMoney(); renderSend();
  }
  function want(sec) {
    const t = T();
    toast(sec === 'price' ? t.missPrice : sec === 'ready' ? t.missDate : t.missPhone, 2200);
    if (sec === 'phone') {
      const p = $('.wu-phone', root);
      S.showPhone = true; p.hidden = false; measureBottom();
      p.classList.add('want'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake');
      $('#wu-ph', root).focus({ preventScroll: true });
      setTimeout(() => p.classList.remove('want', 'shake'), 1800);
      return;
    }
    const s = $(`[data-sec="${sec}"]`, root); const l = $('.wu-lbl', s);
    reveal(s);
    l.classList.remove('shake', 'want'); void l.offsetWidth; l.classList.add('shake', 'want');
    setTimeout(() => l.classList.remove('shake', 'want'), 1800);
  }
  async function trySend() {
    if (S.sending || S.sent) return;
    if (S.edit) commitEdit();
    clearTimeout(noteTimer); flushNote();
    const miss = missing();
    if (miss) { want(miss); return; }
    takeBoxPhone();
    S.sending = true; renderSend();
    try { await app.send(); } finally { S.sending = false; renderSend(); }
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-w]');
    if (!b || !root.contains(b)) return;
    const act = b.dataset.w; const i = Number(b.dataset.i);
    if (act !== 'price' && act !== 'adv' && S.edit) {
      commitEdit();
      if (S.edit && (act === 'send' || act === 'later')) return; // the open box was refused (₹0, advance over the total)
    }
    if (act === 'back') app.back();
    else if (act === 'dec' || act === 'inc') {
      const it = items()[i];
      app.setQty(i, Math.max(1, Math.min(20, it.qty + (act === 'inc' ? 1 : -1))));
      $(`.wu-prow[data-i="${i}"] [data-w="${act}"]`, root)?.focus({ preventScroll: true });
    } else if (act === 'price') { if (S.edit) commitEdit(); openEdit({ k: 'price', i }); }
    else if (act === 'adv') { if (S.edit) commitEdit(); openEdit({ k: 'adv' }); }
    else if (act === 'day') app.apply([{ type: 'delivery', date: b.dataset.d }]);
    else if (act === 'cal') {
      const c = $('.wu-calin', root); c.value = card().deliveryDate || '';
      try { c.showPicker(); } catch { c.focus(); c.click(); }
    } else if (act === 'cam') $('.wu-camin', root).click();
    else if (act === 'rm') app.removePhoto(b.dataset.id);
    else if (act === 'send') trySend();
    else if (act === 'later') { takeBoxPhone(); app.sendLater(); }
    else if (act === 'next') app.next();
    else if (act === 'home') app.home();
  });
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.classList.contains('wu-ein')) { el.value = el.value.replace(/\D/g, '').slice(0, 7); el.style.width = `${Math.max(3, el.value.length) + 0.4}ch`; }
    else if (el.classList.contains('wu-note')) { sizeNote(); clearTimeout(noteTimer); noteTimer = setTimeout(flushNote, 500); }
    else if (el.id === 'wu-ph') {
      const d = phoneTen(el.value);
      el.value = d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d;
      renderSend();
    }
  });
  function flushNote() {
    const n = $('.wu-note', root);
    const text = n.value.trim();
    const now = (card().notes || []).join(', ');
    if (text !== now) app.apply([{ type: 'notes', list: text ? [text] : [] }]);
  }
  root.addEventListener('keydown', (e) => {
    if (e.target.classList.contains('wu-ein')) { if (e.key === 'Enter') { e.preventDefault(); commitEdit(); } else if (e.key === 'Escape') commitEdit(true); }
    if (e.target.classList.contains('wu-note') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
  });
  // While a price is open, pressing another price (or the advance) must not blur the box first:
  // the blur would redraw the row under the finger and lose the tap. The click commits and opens.
  root.addEventListener('mousedown', (e) => {
    if (S.edit && e.target.closest('[data-w="price"], [data-w="adv"]')) e.preventDefault();
  });
  root.addEventListener('focusout', (e) => {
    if (e.target.classList.contains('wu-note')) { clearTimeout(noteTimer); flushNote(); return; }
    if (!e.target.classList.contains('wu-ein')) return;
    setTimeout(() => { if (S.edit && !document.activeElement?.classList.contains('wu-ein')) commitEdit(); }, 0);
  });
  $('.wu-days', root).addEventListener('scroll', (e) => e.target.classList.toggle('sl', e.target.scrollLeft > 2), { passive: true });
  $('.wu-calin', root).addEventListener('change', (e) => { if (e.target.value && !pastDay(e.target.value)) app.apply([{ type: 'delivery', date: e.target.value }]); });
  $('.wu-camin', root).addEventListener('change', async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (files.length) await app.addPhotos(files);
  });
  new ResizeObserver(measureBottom).observe(bot);
  // A toast on this page sits just above the bottom row (the phone box, the mic, Send), never on
  // top of the box the tailor is asked to fill. Elsewhere the toast keeps its usual place.
  const toastEl = document.getElementById('toast');
  function placeToast() {
    if (!toastEl?.classList.contains('show')) return;
    if (root.hidden || S.sent) { toastEl.style.removeProperty('bottom'); return; }
    const host = toastEl.offsetParent?.getBoundingClientRect();
    if (!host) return;
    toastEl.style.bottom = `${Math.max(0, host.bottom - bot.getBoundingClientRect().top + 10)}px`;
  }
  if (toastEl) {
    new MutationObserver(() => requestAnimationFrame(placeToast)).observe(toastEl, { attributes: true, attributeFilter: ['class'] });
    new ResizeObserver(() => placeToast()).observe(bot);
  }

  /* ---------- voice ---------- */
  function restPill() {
    const t = T();
    clearTimeout(quietTimer);
    if (!pill.expanded) pill.box.idle('', 'silent');
    else if (!app.micOn()) pill.box.idle(t.wrapHint, 'off');
    else if (hintNow && !S.used) pill.box.idle(t.wrapHint, 'first');
    else pill.box.idle('', 'silent');
    pill.setMic(app.micOn(), false);
  }
  function heard(text, final) {
    const t = T();
    const words = String(text || '').trim();
    if (!final) {
      if (!words) return;
      clearTimeout(foldTimer); foldTimer = null;
      clearTimeout(quietTimer);
      pill.box.words([{ text: words, kind: '' }], { speaking: true });
      pill.wave(true);
      return;
    }
    pill.wave(false);
    if (!words) { restPill(); return false; }
    const acts = core.parseWrap(words, { garments: items().map((it) => it.garment), qty: items().map((it) => it.qty), now: new Date() });
    if (acts.length) {
      S.used = true;
      lastLost = '';
      // A total no whole-rupee prices add up to is not applied; the tailor is told and says each price.
      const uneven = acts.find((a) => a.type === 'uneven');
      let live = acts.filter((a) => a.type !== 'uneven');
      // An advance larger than the total is not taken; a line says why.
      const after = core.applyActions(card(), live);
      const total = core.moneyOf(after).total;
      const bigAdv = live.some((a) => a.type === 'advance') && advanceTooBig(after.advance, total);
      if (bigAdv) live = live.filter((a) => a.type !== 'advance');
      const undoAt = live.map((a) => a.type).lastIndexOf('command');
      for (const a of live.slice(undoAt + 1)) flashKeys.add(a.type === 'price' ? `price:${a.index}` : a.type === 'delivery' ? 'delivery' : a.type === 'advance' ? 'advance' : 'note');
      pill.box.words([{ text: words, kind: '' }]);
      if (live.length) app.apply(live);
      if (uneven) toast(t.uneven(money(uneven.amount), uneven.pieces), 3600);
      else if (bigAdv) toast(t.advTooBig(money(total)), 3600);
      render();
    } else {
      lastLost = words;
      pill.box.words([{ text: words, kind: 'lost' }], { note: t.addNote });
    }
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => { if (!lastLost) restPill(); }, 2600);
    armFold();
    return acts.length > 0; // voice mode: whether the words were understood here
  }
  // A tap anywhere on the page (a price, a day, the note, the phone) or Escape folds the pill.
  scroll.addEventListener('pointerdown', () => { if (pill.expanded) contract(); });
  $('.wu-phone', root).addEventListener('pointerdown', () => { if (pill.expanded) contract(); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pill.expanded) { e.preventDefault(); contract(); pill.el.querySelector('.vmic').focus({ preventScroll: true }); } });

  return {
    /** opts: { fresh } — a fresh open (from Done or Edit) resets the page. */
    open({ fresh = true } = {}) {
      contract({ quiet: true });
      row.classList.toggle('nomic', !app.canListen());
      if (fresh) {
        S.edit = null; S.sent = false; S.sending = false; S.used = false; lastLost = '';
        S.showPhone = phoneDigits().length !== 10;
        $('#wu-ph', root).value = S.showPhone ? '' : prettyPhone(phoneDigits());
        $('.wu-done', root).hidden = true;
        root.classList.remove('is-sent');
        $('.wu-note', root).value = '';
        render();
        scroll.scrollTop = 0;
      }
      restPill();
    },
    render,
    heard,
    // The listener paused for a read-back clip, or came back: the words on show stay.
    micChanged() { if (pill.box.kind === 'words') pill.setMic(app.micOn(), false); else restPill(); },
    /** No listening here: the mic goes and Send takes the whole row. */
    noSpeech(state = 'unsupported') {
      const was = pill.expanded;
      contract({ quiet: true });
      row.classList.add('nomic');
      measureBottom();
      if (was || state !== 'unsupported') toast(T()['c.noMic']);
    },
    /** The "Sent to <name>." page with the card picture. */
    showSent({ img, name, retryHref = null }) {
      const t = T();
      S.sent = true;
      const d = $('.wu-done', root);
      const [a, b] = t.sentHl(name);
      $('.wu-dhl span', d).textContent = a;
      $('.wu-dhl em', d).textContent = b;
      $('.wu-dsub', d).textContent = t.sentSub(name);
      $('.wu-dbtn', d).textContent = t.nextCust;
      $('.wu-dlink', d).textContent = t.backHome;
      const im = $('.wu-cardimg', d);
      im.alt = t.cardAlt(name);
      if (img) im.src = img;
      im.hidden = !img;
      const r = $('.wu-retry', d);
      r.hidden = !retryHref;
      if (retryHref) { r.href = retryHref; r.innerHTML = `${IC.wa}<span>${esc(t.openWa)}</span>`; }
      d.hidden = false;
      void d.offsetWidth;
      root.classList.add('is-sent');
    },
    get sent() { return S.sent; },
    /** Voice mode: a send with no number shows the phone box, as a tap on Send does. */
    wantPhone() { want('phone'); },
    /** Voice mode: the number said, put in the box and on the card. */
    setPhone(d) {
      S.showPhone = true;
      $('#wu-ph', root).value = prettyPhone(d);
      app.apply([{ type: 'customer', phone: d }]);
      render();
    },
  };
}
