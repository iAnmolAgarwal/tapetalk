// One order, the customer's mirror of the tailor's Order screen (approved prototype:
// finale/design/customer-order, layout round-15/P1). Reached two ways:
//   /me/order/<id>  from the Orders list (signed in): a back button to the list
//   /r/<token>      from the WhatsApp receipt (no sign-in): the logo, and a quiet
//                   "See all my orders" link at the end
// Garment rows open that garment's sizes for this order. The pay sheet opens the UPI app
// (and shows a QR on a wide screen), copies the UPI ID, and takes "I've paid". Once the order
// is delivered the customer rates it in three parts: Fit, On time, Service.
// The page asks the server every 2 seconds whether the order changed (Ready, Delivered).
import { esc, garmentSVG } from '/tailor/ui.js';
import { qrSvgFirst } from '/vendor/qr.js';
import { WORDS, ymdText, isoText, rupees, sizeText, gName, fName } from './words.js';
import { findArea, areaName } from '/core/areas.js';
import { createSheets } from './sheet.js';
import { drawGarment } from './draw.js';

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.75 5.9 6.45.75-4.78 4.4 1.27 6.38L12 16.85l-5.69 3.18 1.27-6.38L2.8 9.25l6.45-.75z"/></svg>';
const IC = {
  chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5.5M11 6l-6 6 6 6"/></svg>',
};
let uid = 0;
function brandHTML() {
  uid += 1;
  const id = `olg${uid}`;
  // The wave mark with the word, as the customer Welcome screen.
  const d = (() => {
    const MK = { cy: 29.5, a0: 12, a1: 100, xa: 2, xb: 110, A: 22 };
    let s = '';
    for (let i = 0; i <= 200; i++) {
      const x = MK.xa + ((MK.xb - MK.xa) * i) / 200;
      let y = MK.cy;
      if (x > MK.a0 && x < MK.a1) { const u = (x - MK.a0) / (MK.a1 - MK.a0); const sn = Math.sin(Math.PI * u); y = MK.cy + MK.A * (0.18 + 0.82 * sn * sn) * Math.sin(7 * Math.PI * u); }
      s += `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
    }
    return s;
  })();
  return `<div class="brand" role="img" aria-label="tapetalk"><span class="mkw"><svg viewBox="0 0 112 56" aria-hidden="true" focusable="false"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="12" y1="0" x2="100" y2="0"><stop offset="0" stop-color="#747FFF"/><stop offset=".5" stop-color="#F26FA3"/><stop offset="1" stop-color="#FF5A0A"/></linearGradient></defs><path d="${d}" fill="none" stroke="url(#${id})" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="word" aria-hidden="true">tapetalk</span></div>`;
}
const miniSVG = (g) => `<span class="mini" aria-hidden="true">${garmentSVG(g)}</span>`;

export function mount(container, ctx) {
  const viaLink = ctx.route === 'receipt';
  const key = ctx.params[0];
  const base = viaLink ? `/api/r/${encodeURIComponent(key)}` : `/api/me/orders/${encodeURIComponent(key)}`;
  const T = () => WORDS[ctx.lang];
  let data = null;
  let version = null;
  let draft = { fit: 0, ontime: null, service: 0 };
  let sizesAt = 0; // which item the sizes sheet shows
  let copiedT = 0;
  let paying = false;
  let payErr = false; // the last "I've paid" did not reach the shop
  let copyFail = false; // the last "Copy UPI ID" did not copy
  let alive = true;

  container.innerHTML = `<div class="v-order">
    <div class="scroll">
      <header class="topbar">${viaLink ? brandHTML() : `<div class="lead"><a class="ib" data-k="back" href="/me/orders">${IC.back}</a>${brandHTML()}</div>`}<span data-lang-slot></span></header>
      <div class="body" hidden>
        <p class="shop"></p>
        <h1 class="hl"><span></span><em></em></h1>
        <div class="trk"><div class="tline" role="img"><span class="rail"></span><span class="fill"></span><span class="dot d1"></span><span class="dot d2"></span><span class="dot d3"></span></div>
          <div class="tlab" aria-hidden="true"><span class="l1"></span><span class="l2"></span><span class="l3"></span></div><p class="tnote"></p></div>
        <section class="sec" aria-labelledby="lb-o"><h2 class="lbl" id="lb-o"></h2><div class="gcard"></div></section>
        <section class="sec sec-bill" aria-labelledby="lb-b"><h2 class="lbl" id="lb-b"></h2><p class="money"></p><p class="tnote paidnote" hidden></p></section>
        <p class="seeall" hidden><a class="link" href="/me/orders"></a></p>
      </div>
      <div class="problem" hidden><h1 class="hl"><span></span></h1><p class="tnote"></p></div>
      <p class="opening tnote"></p>
    </div>
    <div class="bot" hidden></div>
    <div class="dim" aria-hidden="true"></div>
    <div class="sheet full" id="o-sizes" role="dialog" aria-modal="true" aria-labelledby="sz-h" tabindex="-1" hidden>
      <div class="grab" aria-hidden="true"><span></span></div>
      <div class="shead sz"><h2 id="sz-h"></h2><button class="xb" type="button" data-act="close">${IC.x}</button></div>
      <p class="sub szsub"></p>
      <div class="sz-body"><div class="stage"></div><dl class="szl"></dl><p class="unit"></p></div>
    </div>
    <div class="sheet" id="o-pay" role="dialog" aria-modal="true" aria-labelledby="py-h" tabindex="-1" hidden>
      <div class="grab" aria-hidden="true"><span></span></div>
      <div class="shead"><h2 id="py-h"></h2><button class="xb" type="button" data-act="close">${IC.x}</button></div>
      <p class="amt"></p>
      <div class="has-upi"><p class="upi"><span></span><strong></strong></p>
        <figure class="qr"><div class="qrc"></div><figcaption></figcaption></figure>
        <div class="acts"><a class="btn" data-k="openUpi"></a><button class="btn ghost" type="button" data-act="copy"></button></div></div>
      <p class="sub noupi" hidden></p>
      <p class="paidsaid sub" hidden></p>
      <p class="sub perr" role="alert" hidden></p>
      <p class="ipaid"><button class="link" type="button" data-act="ipaid"></button></p>
    </div>
    <div class="sheet" id="o-rate" role="dialog" aria-modal="true" aria-labelledby="rt-h" tabindex="-1" hidden>
      <div class="grab" aria-hidden="true"><span></span></div>
      <div class="shead"><div><h2 id="rt-h"></h2><p class="sub rsub"></p></div><button class="xb" type="button" data-act="close">${IC.x}</button></div>
      <div class="rrows"></div>
      <p class="sub rerr" hidden></p>
      <div class="acts"><button class="btn" type="button" data-act="send"></button></div>
    </div>
  </div>`;
  const root = container.firstElementChild;
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => [...root.querySelectorAll(s)];
  const sheets = createSheets(root, { bg: () => [$('.scroll'), $('.bot'), ctx.nav] });

  /* ---------- reading the order ---------- */
  const stage = () => (data.order.status === 'delivered' ? 2 : data.order.status === 'ready' ? 1 : 0);
  const due = () => (data.order.balance > 0 ? data.order.balance : 0);
  const shopName = () => data.shop.displayName;

  function renderProblem(kind) {
    const [title, text] = T()[kind] ?? T().invalid;
    $('.opening').hidden = true;
    $('.body').hidden = true;
    $('.bot').hidden = true;
    const p = $('.problem');
    p.hidden = false;
    p.querySelector('.hl span').textContent = title;
    p.querySelector('.tnote').textContent = text;
    p.dataset.kind = kind;
  }

  function render() {
    const t = T();
    const bk = $('[data-k=back]');
    if (bk) bk.setAttribute('aria-label', t.backOrders);
    if (!data) {
      const p = $('.problem');
      if (!p.hidden) renderProblem(p.dataset.kind);
      else $('.opening').textContent = t.loading;
      return;
    }
    $('.opening').hidden = true;
    $('.problem').hidden = true;
    $('.body').hidden = false;
    const o = data.order;
    const st = stage();
    const name = data.customer?.firstName || '';
    // A known Bengaluru area reads in the app's language (as on Find a tailor); any other as typed.
    const known = data.shop.area ? findArea(data.shop.area) : null;
    const area = known ? areaName(known, ctx.lang) : data.shop.area;
    $('.shop').textContent = area ? `${shopName()} · ${area}` : shopName();
    const [h1, h2] = st === 2 ? [t.thanks1, t.thanks2(name)] : [t.hi1(name), st === 1 ? t.ready : t.booked];
    $('.hl span').textContent = h1;
    $('.hl em').textContent = h2;
    // track
    $('.tline').style.setProperty('--f', [0, 0.5, 1][st]);
    $$('.tline .dot').forEach((d, i) => d.classList.toggle('on', i <= st));
    $$('.tlab span').forEach((s, i) => { s.textContent = t.stage[i]; s.classList.toggle('on', i <= st); });
    $('.tline').setAttribute('aria-label', t.stepNow(t.stage[st]));
    const tn = $('.trk .tnote');
    tn.hidden = st !== 0 || !o.promisedDate;
    tn.textContent = o.promisedDate ? t.readyBy(ymdText(o.promisedDate, ctx.lang)) : '';
    // garments
    $('#lb-o').textContent = t.order;
    $('.gcard').innerHTML = o.items.map((it, i) => {
      const g = `${gName(it.garment, ctx.lang)}${it.qty > 1 ? ` × ${it.qty}` : ''}`;
      return `<button class="grow" type="button" data-item="${i}" aria-haspopup="dialog" aria-label="${esc(`${g}. ${t.showSizes(gName(it.garment, ctx.lang))}`)}">${miniSVG(it.garment)}
        <span class="gt"><span class="gn">${esc(g)}</span></span>${IC.chev}</button>`;
    }).join('');
    // bill
    const bill = $('.sec-bill');
    bill.hidden = o.total == null;
    $('#lb-b').textContent = t.bill;
    if (o.total != null) {
      const paidLabel = o.paid === o.advance ? t.advance : t.paid;
      const last = due() > 0
        ? `<span class="mc"><span class="ml">${esc(t.balance)}</span><span class="ma bal">${esc(rupees(due()))}</span></span>`
        : `<span class="mc"><span class="ml">${esc(t.balance)}</span><span class="ma">${esc(rupees(0))}</span><span class="pd">${esc(t.paid)}</span></span>`;
      $('.money').innerHTML = `<span class="mc"><span class="ml">${esc(t.total)}</span><span class="ma">${esc(rupees(o.total))}</span></span><span class="msep" aria-hidden="true"></span>
        <span class="mc"><span class="ml">${esc(paidLabel)}</span><span class="ma">${esc(rupees(o.paid ?? 0))}</span></span><span class="msep" aria-hidden="true"></span>${last}`;
      fitMoney();
    }
    const pn = $('.paidnote');
    pn.hidden = !o.paidReport;
    if (o.paidReport) pn.textContent = t.youPaid(rupees(o.paidReport.amount), isoText(o.paidReport.reportedAt, ctx.lang));
    const sa = $('.seeall');
    sa.hidden = !viaLink;
    sa.querySelector('a').textContent = t.seeAll;
    sa.querySelector('a').href = ctx.signedIn ? '/me/orders' : '/me/sign-in';
    renderBot();
    renderSheets();
  }

  function fitMoney() {
    const el = $('.money');
    const over = () => el.scrollWidth > el.clientWidth + 1;
    el.classList.remove('compact', 'tight');
    if (over()) el.classList.add('compact');
    if (over()) el.classList.add('tight');
  }

  // delivered: one "Rate this order" button; once sent, a calm summary in its place
  function rateHTML(withPay) {
    const t = T();
    const r = data.rating;
    if (r) {
      const st = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.75 5.9 6.45.75-4.78 4.4 1.27 6.38L12 16.85l-5.69 3.18 1.27-6.38L2.8 9.25l6.45-.75z"/></svg>`;
      const ot = r.onTime === null ? '' : `<span aria-hidden="true">·</span><b>${esc(r.onTime ? t.onTime : t.late)}</b>`;
      return `<div class="rated" aria-live="polite"><p>${esc(t.rated(shopName()))}</p>
        <small><b>${esc(t.fit)} ${r.fit}${st}</b>${ot}<span aria-hidden="true">·</span><b>${esc(t.service)} ${r.service}${st}</b></small></div>`;
    }
    if (!data.rateWindow.open || !data.can.rate) return '';
    return `<button class="btn${withPay ? ' ghost' : ''}" type="button" data-act="rate" aria-haspopup="dialog">${esc(t.rateBtn)}</button>`;
  }
  function renderBot() {
    const t = T();
    const st = stage();
    const payBtn = due() > 0 ? `<button class="btn" type="button" data-act="pay" aria-haspopup="dialog">${esc(t.pay(rupees(due())))}</button>` : '';
    let mid;
    if (st === 2) mid = payBtn + rateHTML(Boolean(payBtn));
    else if (payBtn) mid = payBtn;
    else if (data.order.total != null) mid = `<p class="calm">${esc(st === 1 ? t.allPaid : t.allPaidBooked)}</p>`;
    else mid = '';
    const tel = data.shop.phone ? `<a class="link" href="tel:+91${esc(data.shop.phone)}">${esc(t.call(shopName()))}</a>` : '';
    const bot = $('.bot');
    bot.hidden = false;
    bot.innerHTML = mid + tel;
    root.style.setProperty('--bot', `${bot.offsetHeight}px`);
  }

  /* ---------- sheets ---------- */
  function upiHref(pn = shopName()) {
    const p = new URLSearchParams({ pa: data.shop.upiId, ...(pn ? { pn } : {}), am: Number(due()).toFixed(2), cu: 'INR',
      tn: data.order.number != null ? `Card ${data.order.number}` : 'Tailoring' });
    return `upi://pay?${p.toString().replace(/\+/g, '%20')}`;
  }
  // The QR holds only so much: a long (or Hindi) shop name is shortened word by word, then left
  // out; the UPI ID, amount and note stay. Empty when even that does not fit.
  function qrHTML(label) {
    const words = shopName().trim().split(/\s+/);
    const names = [...words.map((_, i) => words.slice(0, words.length - i).join(' ')), ''];
    return qrSvgFirst(names.map((pn) => upiHref(pn)), { label });
  }
  function renderSheets() {
    const t = T();
    $$('[data-act=close]').forEach((b) => b.setAttribute('aria-label', t.close));
    // pay
    $('#py-h').textContent = t.payTitle(shopName());
    $('.amt').textContent = rupees(due() || data.order.paidReport?.amount || 0);
    const hasUpi = Boolean(data.shop.upiId);
    $('.has-upi').hidden = !hasUpi || !due();
    $('.noupi').hidden = hasUpi || !due();
    $('.noupi').textContent = t.noUpi;
    if (hasUpi) {
      $('.upi span').textContent = t.upiId;
      $('.upi strong').textContent = data.shop.upiId;
      const o = $('[data-k=openUpi]');
      o.textContent = t.openUpi;
      if (due()) {
        o.href = upiHref();
        if (!$('.qrc').dataset.for || $('.qrc').dataset.for !== o.href) {
          const qr = qrHTML(t.scan);
          $('.qrc').innerHTML = qr;
          $('.qr').style.display = qr ? '' : 'none';
          $('.qrc').dataset.for = o.href;
        }
      }
      $('.qr figcaption').textContent = t.scan;
      $('[data-act=copy]').textContent = copiedT ? t.copied : t.copy;
    }
    // A report covers the balance at that time; if the bill went up since, "I've paid" is back for the rest.
    const said = $('.paidsaid');
    said.hidden = !data.order.paidReport || due() > 0;
    if (data.order.paidReport) said.textContent = t.paidSaid(rupees(data.order.paidReport.amount));
    const pe = $('.perr');
    pe.hidden = !(payErr || copyFail) || !due();
    pe.textContent = copyFail ? t.copyFail : t.paidError;
    const ip = $('.ipaid');
    ip.hidden = !due();
    ip.querySelector('button').textContent = t.iPaid;
    ip.querySelector('button').disabled = paying;
    // rate
    $('#rt-h').textContent = t.rateTitle;
    $('.rsub').textContent = `${shopName()} · ${data.order.items.map((i) => gName(i.garment, ctx.lang)).filter((v, i, a) => a.indexOf(v) === i).join(', ')}`;
    renderRate();
    if (sheets.current?.id === 'o-sizes') renderSizes();
    // Paid in full meanwhile (at the counter, say) with no report of the customer's to show:
    // nothing to pay, so the pay sheet closes and the page shows the order as paid.
    if (sheets.current?.id === 'o-pay' && !due() && !data.order.paidReport) sheets.close(true);
  }
  function renderRate() {
    const t = T();
    const d = draft;
    const stars = (k) => `<div class="rstars" role="group" aria-label="${esc(t[k])}">${[1, 2, 3, 4, 5].map((i) => `<button class="rstar${i <= d[k] ? ' on' : ''}" type="button" data-rk="${k}" data-rv="${i}" aria-label="${esc(t.starN(i))}" aria-pressed="${i === d[k]}">${STAR}</button>`).join('')}</div>`;
    const row = (k, q, ctl) => `<div class="rrow"><div><span class="rl">${esc(t[k])}</span><span class="rh">${esc(q)}</span></div>${ctl}</div>`;
    const by = data.order.promisedDate ? ymdText(data.order.promisedDate, ctx.lang) : '';
    $('.rrows').innerHTML = row('fit', t.fitQ, stars('fit'))
      + row('onTime', t.onTimeQ(by), `<div class="seg" role="group" aria-label="${esc(t.onTime)}"><button type="button" data-ot="yes" aria-pressed="${d.ontime === true}">${esc(t.yes)}</button><button type="button" data-ot="no" aria-pressed="${d.ontime === false}">${esc(t.no)}</button></div>`)
      + row('service', t.serviceQ, stars('service'));
    const s = $('[data-act=send]');
    s.textContent = t.send;
    s.disabled = !(d.fit && d.service && d.ontime !== null);
  }
  function renderSizes() {
    const t = T();
    const it = data.order.items[sizesAt];
    if (!it) return;
    $('#sz-h').textContent = `${gName(it.garment, ctx.lang)}${it.qty > 1 ? ` × ${it.qty}` : ''}`;
    const when = data.order.takenAt ? isoText(data.order.takenAt, ctx.lang) : '';
    $('.szsub').textContent = when ? t.measured(when, shopName()) : shopName();
    const rows = Object.entries(it.measurements);
    $('.szl').innerHTML = rows.length
      ? rows.map(([f, v]) => `<div><dt>${esc(fName(it.garment, f, ctx.lang))}</dt><dd>${esc(sizeText(v, it.unit))}</dd></div>`).join('')
      : '';
    $('.unit').textContent = rows.length ? (it.unit === 'cm' ? t.cms : t.inches) : t.noSizes;
    drawGarment($('.stage'), it.garment, rows.map(([f, v]) => [f, `${fName(it.garment, f, ctx.lang)} ${sizeText(v, it.unit)}`]));
  }
  new ResizeObserver(() => { if (sheets.current?.id === 'o-sizes') renderSizes(); }).observe($('.stage'));
  const ro = new ResizeObserver(() => { if (data) { fitMoney(); root.style.setProperty('--bot', `${$('.bot').offsetHeight}px`); } });
  ro.observe(root);

  /* ---------- talking to the server ---------- */
  async function load(first = false) {
    let next;
    try {
      next = await ctx.api(base);
    } catch (err) {
      if (err.status === 401 && !viaLink) { ctx.signInAgain?.(); return false; }
      if (first || err.status === 404 || err.status === 410) {
        data = null;
        renderProblem(err.status === 410 ? 'expired' : err.status === 404 ? (viaLink ? 'invalid' : 'gone') : 'offline');
      }
      return false;
    }
    data = next;
    version = data.version;
    // A drawing problem is not a connection problem: never "check your internet" for it.
    try { render(); } catch (err) { console.error(err); }
    return true;
  }
  async function poll() {
    if (!alive || document.visibilityState !== 'visible' || !data) return;
    try {
      const s = await ctx.api(`${base}/state`);
      if (s.version !== version) await load();
    } catch (err) {
      if (err.status === 401 && !viaLink) ctx.signInAgain?.(); // else offline for a moment: try again next tick
    }
  }
  const timer = setInterval(poll, 2000);
  document.addEventListener('visibilitychange', poll);

  async function sendRating() {
    const d = draft;
    if (!(d.fit && d.service && d.ontime !== null)) return;
    const s = $('[data-act=send]');
    s.disabled = true;
    $('.rerr').hidden = true;
    try {
      const r = await ctx.api(`${base}/rating`, { method: 'POST', body: { fit: d.fit, onTime: d.ontime, service: d.service } });
      data.rating = r.rating;
      sheets.close(true);
      await load();
    } catch (err) {
      $('.rerr').textContent = err.offline ? T().rateError : (err.message || T().rateError);
      $('.rerr').hidden = false;
      renderRate();
    }
  }
  async function iPaid() {
    paying = true;
    payErr = false;
    renderSheets();
    try {
      await ctx.api(`${base}/paid`, { method: 'POST' });
      await load();
    } catch (err) {
      if (err.status === 409) await load(); // nothing left to pay: show the order as it is now
      else payErr = true; // offline or a server error: say so; the button can be tapped again
    }
    paying = false;
    if (data) renderSheets();
  }

  // "Copied" only when it was; otherwise the UPI ID on the sheet is selected, with a line to copy it by hand.
  async function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch { /* try the older way */ }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(ta);
    let ok = false;
    try { ta.select(); ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
  async function copyUpi(b) {
    const ok = await copyText(data.shop.upiId);
    clearTimeout(copiedT);
    copiedT = 0;
    copyFail = !ok;
    if (ok) copiedT = setTimeout(() => { copiedT = 0; b.textContent = T().copy; }, 1800);
    renderSheets();
    if (!ok) { try { getSelection().selectAllChildren($('.upi strong')); } catch { /* nothing to select */ } }
  }

  /* ---------- taps ---------- */
  root.addEventListener('click', (e) => {
    const row = e.target.closest('.grow');
    if (row) { sizesAt = Number(row.dataset.item); sheets.open($('#o-sizes'), { onOpen: () => { renderSizes(); $('.sz-body').scrollTop = 0; } }); setTimeout(renderSizes, 0); return; }
    const rs = e.target.closest('[data-rk]');
    if (rs) { draft[rs.dataset.rk] = Number(rs.dataset.rv); renderRate(); root.querySelector(`[data-rk="${rs.dataset.rk}"][data-rv="${rs.dataset.rv}"]`).focus({ preventScroll: true }); return; }
    const ot = e.target.closest('[data-ot]');
    if (ot) { draft.ontime = ot.dataset.ot === 'yes'; renderRate(); root.querySelector(`[data-ot="${ot.dataset.ot}"]`).focus({ preventScroll: true }); return; }
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (a === 'pay') { payErr = false; copyFail = false; renderSheets(); sheets.open($('#o-pay')); }
    else if (a === 'rate') {
      if (data.rating) draft = { fit: data.rating.fit, ontime: data.rating.onTime, service: data.rating.service };
      renderRate();
      sheets.open($('#o-rate'));
    } else if (a === 'send') sendRating();
    else if (a === 'close') sheets.close();
    else if (a === 'ipaid') iPaid();
    else if (a === 'copy') {
      copyUpi(b);
    }
  });
  // The back button: to the list it came from when there is one, else open the list.
  $('[data-k=back]')?.addEventListener('click', (e) => { e.preventDefault(); ctx.back('/me/orders'); });

  const offLang = ctx.onLang(() => render());
  render();
  load(true);

  return {
    unmount() {
      alive = false;
      offLang();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
      ro.disconnect();
      sheets.destroy();
    },
  };
}
