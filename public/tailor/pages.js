// The tailor's pages that read the cards on this phone: Home, Orders (approved O4 + F1/F3),
// Customers (and one customer), My shop, and the Order screen (prototype finale/design/order). The wrap-up page
// after measuring is tailor/wrap-view.js.
// Each render function draws from what app.js passes in; taps call back into app.js.
import {
  $, $$, esc, IC, miniHTML, railIconSVG, reduced, toast, toastAction, dayStart, parseYmd, daysBetween, rupees, prettyPhone, digitsOf, phoneTen, artOf,
  phoneMatches, homeWork, measuresInPlace, canCollect,
} from './ui.js';
import { shown, matches } from '../forms.js';

const pad = (n) => String(n ?? '').padStart(4, '0');
let closeOrdersSheet = null;
const lastWords = (s) => {
  const t = s.split(' ');
  return [t.slice(0, -1).join(' '), t.slice(-1)[0]];
};

export function createPages(app) {
  const { T, core } = app;
  const L = () => (app.isHi() ? 'hi' : 'en');

  /* ---------- shared bits ---------- */
  const garmentsOf = (rec) => core.itemsOf(rec).map((it) => it.garment);
  const itemLabel = (it) => `${app.garmentLabel(it.garment)}${it.qty > 1 ? ` ×${it.qty}` : ''}`;
  const itemsLine = (rec) => core.itemsOf(rec).map(itemLabel).join(', ');
  const nameOf = (rec) => rec.customer?.name || (rec.customer?.phone ? `+91 ${prettyPhone(rec.customer.phone)}` : T().noName);
  // Same due sum as the Order screen: advance, link payment and counter collection.
  const balanceOf = (rec) => core.dueOf(rec) ?? 0;
  function dayLabel(d) {
    const t = T();
    return `${t.dshort[d.getDay()]} ${d.getDate()}`;
  }
  function shortDate(iso) {
    const d = parseYmd(iso) ?? (iso ? new Date(iso) : null);
    if (!d || Number.isNaN(d.getTime())) return '';
    const t = T();
    return `${t.dshort[d.getDay()]} ${d.getDate()} ${t.mshort[d.getMonth()]}`;
  }
  function agoWords(iso) {
    const t = T().ago;
    if (!iso) return '';
    const n = daysBetween(new Date(iso), new Date());
    if (n <= 0) return t.today;
    if (n === 1) return t.yesterday;
    if (n < 7) return t.days(n);
    if (n < 30) return t.weeks(Math.floor(n / 7));
    if (n < 365) return t.months(Math.floor(n / 30));
    return t.years(Math.floor(n / 365));
  }
  function cardRow(rec, { sub = null, right = '' } = {}) {
    const t = T();
    const tag = rec.status === 'ready' ? ` · <span class="tag">${esc(t.status.ready)}</span>` : rec.status === 'delivered' ? ` · <span class="tag done">${esc(t.status.delivered)}</span>` : '';
    return `<li><button class="card" type="button" data-order="${esc(rec.id)}">${miniHTML(garmentsOf(rec))}<span class="txt"><span class="nm">${esc(nameOf(rec))}</span><span class="gs">${sub ?? esc(itemsLine(rec))}${tag}</span></span>${right ? `<span class="right">${esc(right)}</span>` : ''}${IC.chev}</button></li>`;
  }

  /* ---------- Home ---------- */
  function home() {
    const root = $('#scr-home');
    const t = T();
    const now = dayStart();
    const all = app.cards();
    // Work still to finish: orders being made (a ready order is finished work). Money to
    // collect: every balance still owed, delivered orders included.
    const { making: open, collect } = homeWork(all, core.dueOf);
    const dated = open.map((r) => ({ r, d: parseYmd(r.promisedDate) })).filter((x) => x.d).map((x) => ({ ...x, day: daysBetween(now, x.d) }));
    const inView = dated.filter((x) => x.day < 7).sort((a, b) => a.day - b.day || String(a.r.createdAt).localeCompare(String(b.r.createdAt)));
    // Late orders still have to be finished today, so the hero counts them too.
    const dueToday = inView.filter((x) => x.day <= 0);
    const isNew = all.length === 0;
    let head;
    const subs = [];
    if (isNew) head = t.hlNew;
    else if (dueToday.length) head = t.hlCount(dueToday.length);
    else {
      head = t.hlNone;
      const nx = dated.filter((x) => x.day > 0).sort((a, b) => a.day - b.day)[0];
      if (nx) subs.push(t.nextDue(dayLabel(nx.d), dated.filter((x) => x.day === nx.day).length));
    }
    if (collect > 0) subs.unshift(t.collect(rupees(collect)));
    const dateLine = `${t.days[now.getDay()]}, ${now.getDate()} ${t.months[now.getMonth()]}`;
    root.classList.toggle('empty-home', isNew);
    let list = '';
    if (isNew) {
      list = `<div class="card static">${miniHTML(['shirt'])}<span class="txt"><span class="gs">${esc(app.brain?.() ? t.emptyVoice : t.emptyLine)}</span></span></div>`;
    } else {
      const days = [...new Set(inView.map((x) => x.day))];
      list = days.map((day) => {
        const d = new Date(now); d.setDate(d.getDate() + day);
        const short = dayLabel(d);
        const [cls, label] = day < 0 ? ['g-late', `${t.late} · ${short}`] : day === 0 ? ['g-today', `${t.today} · ${short}`] : day === 1 ? ['g-tomorrow', `${t.tomorrow} · ${short}`] : ['g-later', short];
        return `<section class="grp ${cls}"><h2 class="gh">${esc(label)}</h2><ul class="cards">${inView.filter((x) => x.day === day).map((x) => cardRow(x.r)).join('')}</ul></section>`;
      }).join('');
      const undated = open.filter((r) => !r.promisedDate).length;
      if (undated) list += `<p class="empty-note"><button class="inl" type="button" data-go="orders">${esc(t.noDates(undated))}</button></p>`;
    }
    $('.scroll', root).innerHTML = `<header class="hm-head">
        <button class="icon-btn hm-shop" type="button" data-go="shop" aria-label="${esc(t.nav.shop)}">${IC.shop}</button>
        <p class="date">${esc(dateLine)}</p>
        <p class="shopname">${esc(app.shopName())}</p>
        <h1 class="home-hl"><span>${esc(head[0])}</span><em>${esc(head[1])}</em></h1>
        ${subs.map((s) => `<p class="sub">${esc(s)}</p>`).join('')}
      </header>
      <div class="list" aria-label="${esc(t.listLabel)}">${list}</div>`;
    requestAnimationFrame(drawArrow);
  }
  // A hand-drawn arrow from the empty card down to the round button.
  function drawArrow() {
    const root = $('#scr-home');
    const svg = $('.arrow', root);
    if (!root.classList.contains('empty-home') || root.hidden) { svg.innerHTML = ''; return; }
    const sr = root.getBoundingClientRect();
    const cr = $('.card', root)?.getBoundingClientRect();
    const mr = $('#nav .mid').getBoundingClientRect();
    if (!cr) return;
    const x0 = cr.left + cr.width * 0.5 - sr.left + 40; const y0 = cr.bottom - sr.top + 12;
    const xe = mr.left + mr.width / 2 - sr.left; const ye = mr.top - sr.top - 12;
    const h = ye - y0;
    if (h < 40) { svg.innerHTML = ''; return; }
    const c1x = x0 + 10; const c1y = y0 + h * 0.5; const c2x = xe; const c2y = ye - h * 0.55;
    const ang = Math.atan2(ye - c2y, xe - c2x); const len = 10; const sp = 0.5;
    const hx1 = xe - len * Math.cos(ang - sp); const hy1 = ye - len * Math.sin(ang - sp); const hx2 = xe - len * Math.cos(ang + sp); const hy2 = ye - len * Math.sin(ang + sp);
    svg.setAttribute('width', sr.width); svg.setAttribute('height', sr.height);
    svg.setAttribute('viewBox', `0 0 ${sr.width} ${sr.height}`);
    svg.innerHTML = `<path d="M${x0} ${y0}C${c1x} ${c1y} ${c2x} ${c2y} ${xe} ${ye}M${hx1} ${hy1}L${xe} ${ye}L${hx2} ${hy2}"/>`;
  }
  $('#scr-home .scroll').addEventListener('scroll', drawArrow, { passive: true });
  addEventListener('resize', drawArrow);

  /* ---------- Orders (approved O4 cards + F1 filter pill + F3 "Show me" sheet) ---------- */
  const STAGES = ['all', 'stitched', 'ready', 'delivered'];
  const PAYS = ['any', 'balance', 'paid'];
  const stageOf = (r) => (r.status === 'ready' ? 'ready' : r.status === 'delivered' ? 'delivered' : 'stitched');
  const O = { stage: 'all', pay: 'any', search: false, q: '', sheet: { stage: 'all', pay: 'any' } };
  const dueNow = (r) => core.dueOf(r);
  const payOf = (r) => { const d = dueNow(r); return d == null ? 'none' : d > 0 ? 'balance' : 'paid'; };
  const fits = (r, st, pay) => (st === 'all' || stageOf(r) === st) && (pay === 'any' || payOf(r) === pay);
  function sortedOrders() {
    const d = dayStart();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return core.sortOrders(app.cards(), today);
  }
  const filteredOrders = (st = O.stage, pay = O.pay) => sortedOrders().filter((r) => fits(r, st, pay));
  function searchMatch(r, q) {
    q = q.trim().toLowerCase();
    if (!q) return true;
    if (matches(r.customer?.name || '', q)) return true;
    const d = q.replace(/\D/g, '');
    if (d && /^[\d\s#+-]+$/.test(q)) return pad(r.serial).includes(d) || String(r.serial) === d || phoneMatches(r.customer?.phone, q);
    return false;
  }
  function detailHTML(r) {
    const t = T();
    const nw = (x) => `<span class="nw">${esc(x)}</span>`;
    const due = dueNow(r);
    const st = stageOf(r);
    if (st === 'stitched') {
      const d = parseYmd(r.promisedDate);
      if (!d) return nw(t.noDateW);
      const n = daysBetween(dayStart(), d);
      if (n < 0) return `<span class="late">${esc(t.lateWas(dayLabel(d)))}</span>`;
      return nw(n === 0 ? t.dueToday : t.dueOn(dayLabel(d)));
    }
    if (st === 'ready') return due ? `${nw(t.waiting)} · ${nw(t.toCollect(rupees(due)))}` : nw(t.waiting);
    return due ? `${nw(t.deliveredW)} · ${nw(t.toCollect(rupees(due)))}` : nw(due === 0 ? t.paidW : t.deliveredW);
  }
  function trackHTML(r, cls = 'ot-trk') {
    const t = T();
    const step = r.status === 'ready' ? 2 : r.status === 'delivered' ? 3 : 1;
    const f = step === 1 ? 0.25 : step === 2 ? 0.5 : 1;
    const dots = [1, 2, 3].map((k) => `<span class="tk-dot d${k}${k <= step ? ' on' : ''}"></span>`).join('');
    const lbs = t.steps.map((s, k) => `<span class="tk-lb l${k + 1}${k + 1 === step ? ' cur' : ''}">${esc(s)}</span>`).join('');
    return `<span class="${cls}" style="--f:${f}" aria-hidden="true"><span class="tk-rail"></span><span class="tk-fill"></span>${dots}${lbs}</span>`;
  }
  function starsHTML(r) {
    const n = Math.round(r.rating?.stars ?? 0);
    if (r.status !== 'delivered' || !n) return '';
    return `<span class="ot-stars" role="img" aria-label="${esc(T().ratedN(r.rating.stars))}">${[1, 2, 3, 4, 5].map((k) => IC.star.replace('<svg ', `<svg class="${k <= n ? 'f' : ''}" `)).join('')}</span>`;
  }
  function orderCard(r, i) {
    const t = T();
    const g = itemsLine(r);
    const label = `${nameOf(r)}, ${pad(r.serial)}, ${g}, ${detailHTML(r).replace(/<[^>]+>/g, '')}, ${t.steps[r.status === 'ready' ? 1 : r.status === 'delivered' ? 2 : 0]}`;
    return `<li class="rise" style="--i:${Math.min(i + 2, 9)}"><button class="ot-card" type="button" data-order="${esc(r.id)}" aria-label="${esc(label)}">${miniHTML(garmentsOf(r))}
      <span class="ot-txt"><span class="ot-top"><span class="ot-nm">${esc(nameOf(r))}</span><span class="ot-no">${esc(pad(r.serial))}</span></span>
      <span class="ot-gs"><span class="nw">${esc(g)}</span> · ${detailHTML(r)}</span>
      <span class="ot-tr">${trackHTML(r)}${starsHTML(r)}</span></span></button></li>`;
  }
  function orders() {
    const root = $('#scr-orders');
    const scroll = $('.scroll', root);
    if (!scroll.dataset.built) {
      scroll.dataset.built = '1';
      scroll.innerHTML = `<header class="ot-head">
          <div class="ot-trow"><h1 class="ot-ttl rise"></h1><button class="ot-sbtn rise" type="button">${IC.search}</button>
            <div class="ot-sfield" role="search">${IC.search}<input type="search" enterkeyhint="search" autocomplete="off" spellcheck="false"><button class="ot-sx" type="button">${IC.sx}</button></div></div>
          <div class="ot-frow rise" style="--i:1"><button class="ot-pill" type="button" aria-haspopup="dialog" aria-expanded="false">${IC.lines}<span class="pl"></span>${IC.dn}</button><span class="ot-cnt" aria-live="polite"></span></div>
        </header>
        <div class="ot-list"></div>`;
      root.insertAdjacentHTML('beforeend', `<div class="ot-dim" aria-hidden="true"></div>
        <div class="ot-sheet" role="dialog" aria-modal="true" aria-labelledby="ot-sh-h" tabindex="-1" hidden>
          <div class="ot-grab" aria-hidden="true"><span></span></div><h2 id="ot-sh-h"></h2>
          <p class="ot-lab" id="ot-lab-st"></p><div class="ot-chips" role="radiogroup" aria-labelledby="ot-lab-st" data-grp="stage"></div>
          <p class="ot-lab" id="ot-lab-pay"></p><div class="ot-chips" role="radiogroup" aria-labelledby="ot-lab-pay" data-grp="pay"></div>
          <div class="ot-act"><button class="ot-clear" type="button"></button><button class="ot-go" type="button"></button></div></div>`);
      wireOrders(root);
      root.classList.add('grow');
      setTimeout(() => root.classList.remove('grow'), 2000);
    }
    drawOrders(true);
  }
  function drawOrders(animate = false) {
    const root = $('#scr-orders');
    const t = T();
    const input = $('.ot-sfield input', root);
    $('.ot-ttl', root).textContent = t.ordersTitle;
    $('.ot-sbtn', root).setAttribute('aria-label', t.searchOrders);
    input.placeholder = t.findPh; input.setAttribute('aria-label', t.searchOrders);
    $('.ot-sx', root).setAttribute('aria-label', t.closeSearch);
    root.classList.toggle('searching', O.search);
    const pill = $('.ot-pill', root);
    const set = O.stage !== 'all' || O.pay !== 'any';
    const parts = [];
    if (O.stage !== 'all') parts.push(t.stage[O.stage]);
    if (O.pay !== 'any') parts.push(t.pay[O.pay]);
    pill.classList.toggle('set', set);
    $('.pl', pill).textContent = set ? parts.join(' · ') : t.allOrders;
    pill.setAttribute('aria-label', `${t.filterLabel}: ${set ? parts.join(', ') : t.allOrders}`);
    const list = O.search ? sortedOrders().filter((r) => searchMatch(r, O.q)) : filteredOrders();
    $('.ot-cnt', root).textContent = t.countN(list.length);
    const L = $('.ot-list', root);
    if (list.length) L.innerHTML = `<ul class="ot-cards" aria-label="${esc(t.ordersTitle)}">${list.map((r, i) => orderCard(r, i)).join('')}</ul>`;
    else if (O.search) L.innerHTML = O.q.trim() ? `<p class="ot-quiet">${esc(t.noMatchQ(O.q.trim()))}</p>` : '';
    else if (!app.cards().length) L.innerHTML = `<p class="ot-quiet">${esc(t.noOrders)}</p>`;
    else {
      const msg = O.stage !== 'all' && O.pay !== 'any' ? t.emptyBoth(O.stage, O.pay) : O.stage !== 'all' ? t.emptyStage[O.stage] : t.emptyPay[O.pay];
      L.innerHTML = `<div class="ot-quiet rise" style="--i:2"><p>${esc(msg)}</p><button type="button" data-oact="all">${esc(t.showAll)}</button></div>`;
    }
    if (animate) { root.classList.remove('enter-o'); void root.offsetWidth; root.classList.add('enter-o'); }
    drawSheet();
  }
  function drawSheet() {
    const root = $('#scr-orders');
    const t = T();
    const P = O.sheet;
    $('#ot-sh-h').textContent = t.showMe;
    $('#ot-lab-st').textContent = t.stageLab;
    $('#ot-lab-pay').textContent = t.payLab;
    $('.ot-clear', root).textContent = t.clear;
    const chip = (grp, v, label, n, on) => `<button class="ot-chip${n === 0 ? ' zero' : ''}" type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-grp="${grp}" data-v="${v}">${esc(label)}${grp === 'stage' ? `<span class="n">${n}</span>` : ''}</button>`;
    $('.ot-chips[data-grp=stage]', root).innerHTML = STAGES.map((v) => chip('stage', v, t.stage[v], filteredOrders(v, P.pay).length, v === P.stage)).join('');
    $('.ot-chips[data-grp=pay]', root).innerHTML = PAYS.map((v) => chip('pay', v, t.pay[v], filteredOrders(P.stage, v).length, v === P.pay)).join('');
    const n = filteredOrders(P.stage, P.pay).length;
    const go = $('.ot-go', root);
    go.textContent = t.showN(n);
    go.setAttribute('aria-disabled', String(n === 0));
  }
  function wireOrders(root) {
    const input = $('.ot-sfield input', root);
    const sh = $('.ot-sheet', root);
    const bg = () => [$('.scroll', root), $('#nav')];
    function openSheet() {
      O.sheet = { stage: O.stage, pay: O.pay };
      drawSheet();
      sh.hidden = false; void sh.offsetWidth;
      root.classList.add('open');
      bg().forEach((el) => { el.inert = true; });
      $('.ot-pill', root).setAttribute('aria-expanded', 'true');
      setTimeout(() => sh.focus({ preventScroll: true }), 60);
    }
    function closeSheet() {
      if (!root.classList.contains('open')) return;
      root.classList.remove('open'); sh.style.removeProperty('--dy');
      bg().forEach((el) => { el.inert = false; });
      $('.ot-pill', root).setAttribute('aria-expanded', 'false');
      setTimeout(() => { if (!root.classList.contains('open')) sh.hidden = true; }, 340);
      $('.ot-pill', root).focus({ preventScroll: true });
    }
    closeOrdersSheet = closeSheet;
    function applySheet() {
      if (filteredOrders(O.sheet.stage, O.sheet.pay).length === 0) return;
      const changed = O.sheet.stage !== O.stage || O.sheet.pay !== O.pay;
      O.stage = O.sheet.stage; O.pay = O.sheet.pay;
      closeSheet();
      if (changed) { $('.scroll', root).scrollTop = 0; drawOrders(true); }
    }
    sh.addEventListener('click', (e) => {
      const c = e.target.closest('.ot-chip');
      if (c) { O.sheet[c.dataset.grp] = c.dataset.v; drawSheet(); $(`.ot-chip[data-grp=${c.dataset.grp}][data-v=${c.dataset.v}]`, root).focus(); return; }
      if (e.target.closest('.ot-clear')) { O.sheet = { stage: 'all', pay: 'any' }; drawSheet(); $('.ot-clear', root).focus(); return; }
      if (e.target.closest('.ot-go')) applySheet();
    });
    $('.ot-dim', root).addEventListener('click', closeSheet);
    $('.ot-pill', root).addEventListener('click', openSheet);
    root.addEventListener('keydown', (e) => {
      if (root.classList.contains('open')) {
        if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
        if (e.key === 'Tab') {
          const f = $$('button', sh).filter((b) => b.tabIndex >= 0);
          const i = f.indexOf(document.activeElement);
          if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
        }
        const c = e.target.closest?.('.ot-chip');
        if (c && ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault();
          const grp = c.dataset.grp; const vals = grp === 'stage' ? STAGES : PAYS;
          const k = (vals.indexOf(c.dataset.v) + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : vals.length - 1)) % vals.length;
          O.sheet[grp] = vals[k]; drawSheet(); $(`.ot-chip[data-grp=${grp}][data-v=${vals[k]}]`, root).focus();
        }
        return;
      }
      if (e.key === 'Escape' && O.search) { e.preventDefault(); closeSearch(); }
    });
    // drag the handle down to close
    const g = $('.ot-grab', root);
    let y0 = null; let t0 = 0; let dy = 0;
    g.addEventListener('pointerdown', (e) => { y0 = e.clientY; t0 = performance.now(); dy = 0; sh.classList.add('drag'); g.setPointerCapture(e.pointerId); });
    g.addEventListener('pointermove', (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); sh.style.setProperty('--dy', `${dy}px`); });
    const end = () => {
      if (y0 === null) return;
      const v = dy / Math.max(1, performance.now() - t0);
      y0 = null; sh.classList.remove('drag');
      if (dy > 70 || v > 0.5) closeSheet(); else sh.style.removeProperty('--dy');
    };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    function openSearch() { O.search = true; drawOrders(false); setTimeout(() => input.focus({ preventScroll: true }), 40); }
    function closeSearch() { O.search = false; O.q = ''; input.value = ''; $('.scroll', root).scrollTop = 0; drawOrders(true); $('.ot-sbtn', root).focus({ preventScroll: true }); }
    $('.ot-sbtn', root).addEventListener('click', openSearch);
    $('.ot-sx', root).addEventListener('click', closeSearch);
    input.addEventListener('input', () => { O.q = input.value; $('.scroll', root).scrollTop = 0; drawOrders(false); });
    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-oact=all]')) { O.stage = 'all'; O.pay = 'any'; drawOrders(true); $('.ot-pill', root).focus({ preventScroll: true }); }
    });
  }

  /* ---------- Customers (approved K1) ---------- */
  const AV = ['#FFF1B8', '#F9DCE4', '#DDE1FF']; // butter, blush, pale periwinkle
  const graphemes = (w) => {
    try { return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(w)].map((x) => x.segment); } catch { return [...w]; }
  };
  // "Ramesh Kumar" -> RK, "Ramesh" -> RA, "रमेश कुमार" -> र कु (first grapheme of each word).
  function initialsOf(name, phone) {
    const words = String(name || '').replace(/\([^)]*\)/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return String(phone || '').slice(-2) || '·';
    if (words.length === 1) return graphemes(words[0]).slice(0, 2).join('').toLocaleUpperCase();
    return (graphemes(words[0])[0] + graphemes(words.at(-1))[0]).toLocaleUpperCase();
  }
  // A person keeps their colour: a small hash of the phone number (or the name) picks it.
  function avColour(key) {
    let h = 0;
    for (const ch of String(key || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return AV[h % AV.length];
  }
  const avatarHTML = (c) => `<span class="cu-av" style="background:${avColour(c.phone || c.name)}" aria-hidden="true"><span lang="${/[ऀ-ॿ]/.test(shown(c.name || '', app.isHi() ? 'hi' : 'en')) ? 'hi' : 'en'}">${esc(initialsOf(shown(c.name || '', app.isHi() ? 'hi' : 'en'), c.phone))}</span></span>`;
  const cardsOfPhone = (phone) => app.cards().filter((r) => r.customer?.phone === phone)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || (b.serial ?? 0) - (a.serial ?? 0));
  const garmentNamesOf = (rec) => [...new Set(core.itemsOf(rec).map((it) => app.garmentLabel(it.garment)))].join(', ');
  const dueOfPhone = (phone) => app.cards().filter((r) => r.customer?.phone === phone).reduce((a, r) => a + Math.max(0, core.dueOf(r) ?? 0), 0);
  function customerRows() {
    return app.customers().map((c) => {
      const recs = cardsOfPhone(c.phone);
      return { c, latest: recs[0] ?? null, due: dueOfPhone(c.phone) };
    }).sort((a, b) => String(b.latest?.createdAt ?? '').localeCompare(String(a.latest?.createdAt ?? '')));
  }
  const C = { search: false, q: '', keep: null };
  function custMatch(c, q) {
    q = q.trim().toLowerCase();
    if (!q) return true;
    if (matches(c.name || '', q)) return true;
    const d = digitsOf(q);
    return d.length >= 2 && /^[\d\s+-]+$/.test(q) && c.phone.includes(d);
  }
  function customers() {
    const root = $('#scr-customers');
    const scroll = $('.scroll', root);
    if (!scroll.dataset.built) {
      scroll.dataset.built = '1';
      scroll.innerHTML = `<header class="ot-head">
          <div class="ot-trow"><h1 class="ot-ttl"></h1><button class="ot-sbtn" type="button">${IC.search}</button>
            <div class="ot-sfield" role="search">${IC.search}<input type="search" enterkeyhint="search" autocomplete="off" spellcheck="false"><button class="ot-sx" type="button">${IC.sx}</button></div></div>
          <p class="cu-cnt" aria-live="polite"></p>
        </header>
        <div class="cu-list"></div>`;
      const input = $('.ot-sfield input', root);
      const close = () => { C.search = false; C.q = ''; input.value = ''; scroll.scrollTop = 0; drawCustomers(); $('.ot-sbtn', root).focus({ preventScroll: true }); };
      $('.ot-sbtn', root).addEventListener('click', () => { C.search = true; drawCustomers(); setTimeout(() => input.focus({ preventScroll: true }), 40); });
      $('.ot-sx', root).addEventListener('click', close);
      input.addEventListener('input', () => { C.q = input.value; scroll.scrollTop = 0; drawCustomers(); });
      root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && C.search) { e.preventDefault(); close(); } });
      // Back from a customer comes back to the same place in the list.
      root.addEventListener('click', (e) => { if (e.target.closest('[data-customer]')) C.keep = scroll.scrollTop; }, true);
    }
    drawCustomers();
    if (C.keep != null) { scroll.scrollTop = C.keep; C.keep = null; }
  }
  function drawCustomers() {
    const root = $('#scr-customers');
    const t = T();
    const input = $('.ot-sfield input', root);
    $('.ot-ttl', root).textContent = t.custTitle;
    $('.ot-sbtn', root).setAttribute('aria-label', t.searchCust);
    input.placeholder = t.custFind; input.setAttribute('aria-label', t.searchCust);
    $('.ot-sx', root).setAttribute('aria-label', t.closeSearch);
    root.classList.toggle('searching', C.search);
    const all = customerRows();
    const list = C.search ? all.filter((x) => custMatch(x.c, C.q)) : all;
    const cnt = $('.cu-cnt', root);
    cnt.textContent = all.length ? t.peopleN(all.length) : '';
    cnt.hidden = C.search || !all.length;
    const rows = list.map(({ c, latest, due }) => {
      const sub = [latest ? garmentNamesOf(latest) : '', latest ? agoWords(latest.createdAt) : ''].filter(Boolean).join(' · ');
      const name = c.name || `+91 ${prettyPhone(c.phone)}`;
      const dueTxt = due > 0 ? t.dueAmt(rupees(due)) : '';
      return `<li><button class="cu-row" type="button" data-customer="${esc(c.phone)}" aria-label="${esc([name, sub, dueTxt].filter(Boolean).join(', '))}">${avatarHTML(c)}
        <span class="cu-txt"><span class="cu-nm">${esc(name)}</span><span class="cu-sub">${esc(sub)}</span></span><span class="cu-due">${esc(dueTxt)}</span>${IC.chev}</button></li>`;
    });
    const L = $('.cu-list', root);
    if (rows.length) L.innerHTML = `<ul class="cu-rows" aria-label="${esc(t.custTitle)}">${rows.join('')}</ul>`;
    else if (C.search) L.innerHTML = C.q.trim() ? `<p class="ot-quiet">${esc(t.noMatchQ(C.q.trim()))}</p>` : '';
    else L.innerHTML = `<p class="ot-quiet">${esc(t.custEmpty)}</p>`;
  }

  /* ---------- one customer (in the Order screen's style) ---------- */
  let customerPhone = null;
  const custOf = (phone = customerPhone) => app.customers().find((x) => x.phone === phone) ?? null;
  // The customer's latest sizes as a card the sizes sheet can show (one item per garment).
  function lastSizesRec(c) {
    const list = Object.entries(c.lastByGarment || {}).sort((a, b) => String(b[1].date).localeCompare(String(a[1].date)));
    return { customer: { phone: c.phone, name: c.name }, items: list.map(([g, x]) => ({ garment: g, qty: 1, unit: x.unit, measurements: x.measurements })) };
  }
  function custLine(recs) {
    const t = T();
    if (!recs.length) return '';
    const first = dateOf(recs.at(-1).createdAt);
    if (recs.length === 1) {
      if (!first) return t.firstToday;
      const n = daysBetween(first, new Date());
      return n <= 0 ? t.firstToday : n === 1 ? t.firstYesterday : t.firstOn(`${first.getDate()} ${(app.isHi() ? t.months : t.mshort)[first.getMonth()]}`);
    }
    if (!first) return t.custSince(recs.length, '');
    const m = (app.isHi() ? t.months : t.mshort)[first.getMonth()];
    return t.custSince(recs.length, first.getFullYear() === new Date().getFullYear() ? m : `${m} ${first.getFullYear()}`);
  }
  function statusShort(r) {
    const t = T();
    const due = core.dueOf(r);
    if (r.status === 'ready') return { text: t.stReady, cls: '' };
    if (r.status === 'delivered') return due > 0 ? { text: t.stDeliveredDue(rupees(due)), cls: 'due' } : { text: due === 0 ? t.stPaid : t.stDelivered, cls: '' };
    const d = parseYmd(r.promisedDate);
    if (!d) return { text: t.stNoDate, cls: '' };
    return { text: t.stDue(dText(d)), cls: daysBetween(dayStart(), d) < 0 ? 'late' : '' };
  }
  function customer(phone = customerPhone) {
    const root = $('#scr-customer');
    if (!root.dataset.built) {
      root.dataset.built = '1';
      root.innerHTML = '<div class="od-page"></div><div class="od-layer"></div>';
      root.addEventListener('click', onCustomerClick);
      new ResizeObserver(() => { const b = $('.od-bot', root); if (b?.offsetHeight) root.style.setProperty('--bot', `${b.offsetHeight}px`); }).observe(root);
    }
    if (phone !== customerPhone) closeLayer(true);
    const same = phone === customerPhone;
    customerPhone = phone;
    const t = T();
    const c = custOf(phone);
    if (!c) return;
    const name = c.name || `+91 ${prettyPhone(c.phone)}`;
    const first = (c.name || '').replace(/\([^)]*\)/g, ' ').trim().split(/\s+/)[0] || name;
    const recs = cardsOfPhone(phone);
    const sz = lastSizesRec(c);
    const sizeRows = sz.items.map((it, i) => {
      const g = app.garmentLabel(it.garment);
      const n = Object.values(it.measurements).filter((v) => typeof v === 'number').length;
      const when = dateOf(c.lastByGarment[it.garment]?.date);
      const sub = t.measuredOn(n, when ? `${when.getDate()} ${(app.isHi() ? t.months : t.mshort)[when.getMonth()]}` : '');
      return `<button class="od-grow" type="button" data-csizes="${i}" aria-haspopup="dialog" aria-label="${esc(`${g}, ${sub}. ${t.od.showSizes(g)}`)}">${miniHTML([it.garment])}<span class="od-gt"><span class="od-gn">${esc(g)}</span><span class="od-gsz">${esc(sub)}</span></span>${IC.chev}</button>`;
    }).join('');
    const orderRows = recs.map((r) => {
      const st = statusShort(r);
      const g = garmentNamesOf(r);
      return `<button class="od-grow cu-orow" type="button" data-order="${esc(r.id)}" aria-label="${esc(t.orderRow(pad(r.serial), g, st.text))}">${miniHTML(garmentsOf(r))}<span class="od-gt"><span class="od-gn cu-og">${esc(g)}</span><span class="od-gsz"><span class="cu-no">${esc(pad(r.serial))}</span> · <span class="cu-st ${st.cls}">${esc(st.text)}</span></span></span>${IC.chev}</button>`;
    }).join('');
    const page = $('.od-page', root);
    const keep = same ? ($('.od-scroll', page)?.scrollTop ?? 0) : 0;
    page.innerHTML = `<div class="od-scroll">
        <h1 class="od-hl"><span>${esc(name)}</span><em>${esc(custLine(recs))}</em></h1>
        ${sizeRows ? `<section class="od-sec" aria-labelledby="cu-lb-s"><h2 class="od-lbl" id="cu-lb-s">${esc(t.sizesLbl)}</h2><div class="od-gcard">${sizeRows}</div></section>` : ''}
        ${orderRows ? `<section class="od-sec" aria-labelledby="cu-lb-o"><h2 class="od-lbl" id="cu-lb-o">${esc(t.ordersLbl)}</h2><div class="od-gcard">${orderRows}</div></section>` : ''}
        <p class="cu-edit"><button type="button" data-cact="edit">${esc(t.editCust)}</button></p>
      </div>
      <header class="od-top"><button class="od-rb" type="button" data-back aria-label="${esc(t.back)}">${IC.back}</button><span class="sp"></span>
        <button class="od-rb" type="button" data-cact="phone" aria-haspopup="dialog" aria-label="${esc(t.od.phoneBtn(first))}">${IC.phone}</button><a class="od-rb" href="https://wa.me/91${esc(c.phone)}" target="_blank" rel="noopener" aria-label="${esc(t.chatCust(first))}">${IC.chat}</a></header>
      <div class="od-fade" aria-hidden="true"></div>
      <div class="od-bot"><div class="od-bin"><button class="od-btn" type="button" data-cact="measure">${esc(t.measureAgain)}</button></div></div>`;
    if (keep) $('.od-scroll', page).scrollTop = keep;
    const bot = $('.od-bot', page);
    root.style.setProperty('--bot', `${bot.offsetHeight || 80}px`);
    if (layerKind === 'sizes' && layerRoot === root) { sizesRec = sz; drawSizesSheet(); }
  }
  function onCustomerClick(e) {
    const root = $('#scr-customer');
    const c = custOf();
    if (!c) return;
    const layer = e.target.closest('.od-layer');
    if (layer) {
      if (e.target.closest('.od-dim')) { closeLayer(); return; }
      const tab = e.target.closest('[data-tab]');
      if (tab) { const k = Number(tab.dataset.tab); if (k !== sizesAt) { sizesAt = k; drawSizesSheet(); } return; }
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const a = b.dataset.a;
      if (a === 'close') closeLayer();
      else if (a === 'call') setTimeout(() => closeLayer(true), 300);
      else if (a === 'copy') {
        try { navigator.clipboard?.writeText(`+91 ${prettyPhone(c.phone)}`).catch(() => {}); } catch { /* no clipboard */ }
        closeLayer(); toast(T().od.copied);
      } else if (a === 'measure') { const g = sizesRec?.items?.[sizesAt]?.garment ?? null; closeLayer(true); app.measureFor(c, g); }
      return;
    }
    const sz = e.target.closest('[data-csizes]');
    if (sz) { sizesSheet(lastSizesRec(c), Number(sz.dataset.csizes), root); return; }
    const a = e.target.closest('[data-cact]')?.dataset.cact;
    if (a === 'measure') app.measureFor(c);
    else if (a === 'phone') phoneSheet({ customer: { phone: c.phone, name: c.name } }, root);
    else if (a === 'edit') editCustomerSheet(c);
  }
  function editCustomerSheet(c) {
    const t = T();
    editSheet({
      title: t.editCust,
      fields: `<label class="field"><span class="fl">${esc(t.custNameL)}</span><input name="name" maxlength="100" autocomplete="off" value="${esc(c.name || '')}"></label>
        <label class="field"><span class="fl">${esc(t.custPhoneL)}</span><span class="fph"><span>+91</span><input name="phone" type="tel" inputmode="numeric" maxlength="17" autocomplete="off" value="${esc(prettyPhone(c.phone))}"></span><span class="hint" hidden></span></label>`,
      async onSave(f) {
        const phone = digitsOf(f.phone.value);
        if (phone.length !== 10) { const fl = f.phone.closest('.field'); fl.classList.add('bad'); const h = $('.hint', fl); h.hidden = false; h.textContent = t.badPhone10; return false; }
        await app.editCustomer(c.phone, { name: f.name.value.trim(), phone });
        customerPhone = phone;
        customer(phone);
        toast(t.savedCust);
        return true;
      },
    });
  }

  /* ---------- a small edit sheet (My shop, the customer page) ---------- */
  function editSheet({ title, fields, note = '', onSave }) {
    const t = T();
    const host = $('#app');
    const veil = document.createElement('div');
    veil.className = 'veil';
    const ask = document.createElement('form');
    ask.className = 'ask ed-sheet';
    ask.noValidate = true;
    ask.setAttribute('role', 'dialog');
    ask.setAttribute('aria-modal', 'true');
    ask.setAttribute('aria-labelledby', 'ask-h');
    ask.innerHTML = `<h2 id="ask-h">${esc(title)}</h2><div class="ed-fields">${fields}</div>${note ? `<p class="ed-note">${esc(note)}</p>` : ''}
      <div class="stack two"><button class="btn ghost" type="button" data-a="no">${esc(t.cancel)}</button><button class="btn" type="submit">${esc(t.save)}</button></div>`;
    const bg = [...$$('#app > .scr:not([hidden])'), $('#nav')];
    const close = () => { veil.remove(); ask.remove(); bg.forEach((el) => { el.inert = false; }); };
    veil.addEventListener('click', close);
    $('[data-a="no"]', ask).addEventListener('click', close);
    ask.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    ask.addEventListener('input', (e) => {
      const fl = e.target.closest('.field');
      if (fl?.classList.contains('bad')) { fl.classList.remove('bad'); const h = $('.hint[data-err]', fl) || $('.hint:not([data-keep])', fl); if (h && !h.dataset.keep) h.hidden = true; }
      if (e.target.type === 'tel') e.target.value = prettyPhone(phoneTen(e.target.value));
    });
    ask.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('button[type="submit"]', ask);
      btn.disabled = true;
      try { if (await onSave(ask)) close(); } catch (err) { toast(err.offline ? t.offline : (err.message || t.wrong)); } finally { btn.disabled = false; }
    });
    host.append(veil, ask);
    bg.forEach((el) => { el.inert = true; });
    setTimeout(() => $('input', ask)?.focus({ preventScroll: true }), 60);
  }

  /* ---------- My shop (approved S3, with the S2 figures) ---------- */
  const NS2 = 'http://www.w3.org/2000/svg';
  // The shop front, drawn in the app's line style. The sign carries the shop's real name.
  function shopArtSVG() {
    const stripes = 12; const tx0 = 58; const tx1 = 262; const bx0 = 46; const bx1 = 274; const ty = 46; const by = 80;
    let aw = '';
    for (let i = 0; i < stripes; i += 1) {
      const a = tx0 + ((tx1 - tx0) * i) / stripes; const b = tx0 + ((tx1 - tx0) * (i + 1)) / stripes;
      const c = bx0 + ((bx1 - bx0) * i) / stripes; const d = bx0 + ((bx1 - bx0) * (i + 1)) / stripes;
      const r = (d - c) / 2;
      const fill = i % 2 ? 'sa-c' : 'sa-o';
      aw += `<path class="${fill}" d="M${a.toFixed(1)} ${ty}L${b.toFixed(1)} ${ty}L${d.toFixed(1)} ${by}A${r.toFixed(2)} ${(r * 0.8).toFixed(2)} 0 0 1 ${c.toFixed(1)} ${by}Z"/>`;
    }
    return `<svg class="sh-art" viewBox="0 0 320 248" role="img" aria-hidden="false">
      <g class="sa">
        <path class="sa-g" d="M18 233H302M30 238H76M248 238H292"/>
        <path class="sa-p" d="M66 22V38M254 22V38"/>
        <rect class="sa-w" x="58" y="62" width="204" height="166"/>
        <rect class="sa-w" x="52" y="36" width="216" height="10" rx="2"/>
        ${aw}
        <rect class="sa-w" x="84" y="96" width="152" height="32" rx="2"/><rect class="sa-in" x="88.5" y="100.5" width="143" height="23" rx="1"/>
        <text class="sh-sign" x="160" y="113" text-anchor="middle" dominant-baseline="central"></text>
        <rect class="sa-w" x="72" y="140" width="80" height="54" rx="1.5"/><path class="sa-l" d="M76 144H148V190H76Z"/>
        <rect class="sa-w" x="72" y="200" width="80" height="28" rx="1.5"/><rect class="sa-in" x="78" y="206" width="68" height="16" rx="1"/>
        <path class="sa-l" d="M94 146v3M90.5 149h7M88 151.5c-3 1-4.4 4-3.8 8 .5 3.6 2.6 5.4 3 8.6.3 2.5-1.2 4.6-1.8 7.4-.3 1.6.4 2.5 2 2.5h13.2c1.6 0 2.3-.9 2-2.5-.6-2.8-2.1-4.9-1.8-7.4.4-3.2 2.5-5 3-8.6.6-4-.8-7-3.8-8-2.5 1.4-9.5 1.4-12 0zM94 178.5v9M88.5 188h11"/>
        <path class="sa-l" d="M127 145.5c0-1.6 2.6-1.6 2.6 0 0 1.3-1.3 1.6-1.3 3M128.3 148.5l-11.5 5.5h23zM118 154.5l-5.5 3.5 1.8 17h4l.4-12v22h19.2v-22l.4 12h4l1.8-17-5.5-3.5M124.5 154.5l3.8 6 3.8-6M128.3 160.5v24"/>
        <rect class="sa-dark" x="166" y="140" width="60" height="88"/>
        <path class="sa-w" d="M226 140L226 228L184 232L184 137Z"/>
        <path class="sa-in" d="M190 146.5L220 144.5V176.5L190 177.5Z"/><path class="sa-in" d="M190 190L220 189V218L190 220.5Z"/>
        <circle class="sa-k" cx="196" cy="186" r="1.8"/>
        <path class="sa-l" d="M166 140H226V228"/>
        <path class="sa-w" d="M158 228H234V234H158Z"/>
        <path class="sa-w" d="M238.5 212H255.5L253 228H241Z"/>
        <path class="sa-l" d="M247 212C246.5 204 245 199 241 194.5M247 212C247.5 203 249.5 198 253.5 193.5M247 212V190.5M241 194.5C239 198 240 201.5 243.5 202.5C244.5 199 243.5 196.5 241 194.5ZM253.5 193.5C256 197 255 200.5 251.5 201.5C250.5 198 251.5 195.5 253.5 193.5ZM247 190.5C244.5 193.5 245 197 247 198.5C249 197 249.5 193.5 247 190.5Z"/>
      </g></svg>`;
  }
  // The sign's text shrinks to fit the board, then ends in "…" for a very long name.
  function fitSign(svg, name) {
    const el = $('.sh-sign', svg);
    if (!el) return;
    name = shown(name, L()); // in the app's script when a form is known (../forms.js)
    const MAX = 136; const BIG = 18; const SMALL = 12;
    el.textContent = name;
    el.style.fontSize = `${BIG}px`;
    let w = el.getComputedTextLength();
    if (w > MAX) {
      const fs = Math.max(SMALL, Math.floor((BIG * MAX * 2) / w) / 2);
      el.style.fontSize = `${fs}px`;
      w = el.getComputedTextLength();
    }
    if (w > MAX) {
      const g = graphemes(name);
      let n = g.length;
      while (n > 1 && el.getComputedTextLength() > MAX) { n -= 1; el.textContent = `${g.slice(0, n).join('').trimEnd()}…`; }
    }
  }
  function shopStats() {
    const s = app.shopInfo()?.stats;
    const rated = app.cards().filter((r) => r.rating?.stars);
    // Every rating a customer gave shows here (as on each Order screen); on time comes from the
    // server's own count of delivered orders, or from what the customers said.
    // Once the server's figures are known they are shown, the same numbers as Find a tailor.
    const ratings = Math.max(rated.length, 0);
    const rating = s ? (s.ratings ? s.rating : null) : ratings ? Math.round((rated.reduce((a, r) => a + r.rating.stars, 0) / ratings) * 10) / 10 : null;
    const count = s ? s.ratings || 0 : ratings;
    // Until the server's figures are known, on time shows a dash, so it never shows the phone's
    // figure first and then jumps to the server's.
    if (!s) return { rating, count, onTime: rated.length ? '' : null };
    let onTime = s.onTimePct ?? null;
    if (onTime == null && rated.length) onTime = Math.round((rated.filter((r) => r.rating.onTime).length / rated.length) * 100);
    return { rating, count, onTime };
  }
  function shop() {
    const root = $('#scr-shop');
    const t = T();
    const s = app.shopInfo() || {};
    const recs = app.cards();
    const name = s.name || app.shopName();
    const area = s.listing?.areaName || '';
    const waiting = recs.filter((r) => (r.rev ?? 0) > (r.backedUpRev ?? 0)).length;
    const failed = recs.filter((r) => r.syncError && r.syncErrorRev === r.rev).length;
    const st = shopStats();
    const fig = (n, label, extra = '') => `<div class="sh-fig"><span class="sh-n">${esc(n)}${extra}</span><span class="sh-l">${esc(label)}</span></div>`;
    const figs = st.count && st.rating != null
      ? `<div class="sh-stats" role="group" aria-label="${esc(`${t.statRating} ${st.rating}, ${st.onTime != null && st.onTime !== '' ? `${t.statOnTime} ${st.onTime}%, ` : ''}${t.statRatings(st.count)} ${st.count}`)}">${fig(st.rating.toFixed(1), t.statRating, IC.star.replace('<svg ', '<svg class="sh-star" '))}${st.onTime != null ? `<span class="sh-sep" aria-hidden="true"></span>${fig(st.onTime === '' ? '–' : `${st.onTime}%`, t.statOnTime)}` : ''}<span class="sh-sep" aria-hidden="true"></span>${fig(String(st.count), t.statRatings(st.count))}</div>`
      : `<p class="sh-none">${esc(t.noRatings)}</p>`;
    const row = (act, icon, label, value, extra = '') => `<button class="sh-row" type="button" data-sact="${act}"${extra}>${icon}<span class="sh-rl">${esc(label)}</span><span class="sh-rv">${esc(value)}</span>${IC.chev}</button>`;
    const nextLang = app.isHi() ? 'English' : 'हिंदी';
    const scroll = $('.scroll', root);
    scroll.innerHTML = `<header class="ot-head"><div class="ot-trow"><h1 class="ot-ttl">${esc(t.shopTitle)}</h1></div></header>
      <figure class="sh-hero"><div class="sh-artw" role="img" aria-label="${esc(t.shopArtLabel(name))}">${shopArtSVG()}</div>${area ? `<figcaption class="sh-area">${esc(area)}</figcaption>` : ''}</figure>
      ${figs}
      <div class="sh-card">
        ${row('details', IC.shopLine, t.rowDetails, t.rowDetailsV, ' aria-haspopup="dialog"')}
        ${row('upi', IC.rupee, t.rowUpi, s.upiId || t.addV, ' aria-haspopup="dialog"')}
        ${row('lang', IC.globe, t.rowLang, app.isHi() ? 'हिंदी' : 'English', ` aria-label="${esc(`${t.rowLang}: ${app.isHi() ? 'हिंदी' : 'English'}. ${nextLang}`)}"`)}
        ${row('read', IC.speaker, t.rowRead, app.readBack() ? t.onV : t.offV, ` role="switch" aria-checked="${app.readBack()}" aria-label="${esc(t.readBackLabel)}"`)}
        ${app.brain?.() ? row('brain', '<svg class="ri" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h2.6l2.2-4.6 3 9.6 3.2-12 2.8 10.4 1.8-3.4H21"/></svg>', t.rowBrain, t.brainV[app.brain()], ` aria-label="${esc(`${t.brainLabel}: ${t.brainV[app.brain()]}`)}"`) : ''}
      </div>
      ${failed ? `<p class="sh-sync">${esc(t.backupFailed(failed))}</p>` : ''}
      <p class="sh-outw"><button class="sh-out" type="button" data-sact="out">${esc(t.signOut)}</button></p>`;
    $('.sh-rv', $('[data-sact="lang"]', scroll)).lang = app.isHi() ? 'hi' : 'en';
    fitSign($('.sh-art', scroll), name);
    scroll.onclick = (e) => {
      const a = e.target.closest('[data-sact]')?.dataset.sact;
      if (a === 'details') shopDetailsSheet();
      else if (a === 'upi') upiSheet();
      else if (a === 'lang') app.cycleLang();
      else if (a === 'read') { app.setReadBack(!app.readBack()); shop(); $('[data-sact="read"]', scroll)?.focus({ preventScroll: true }); }
      else if (a === 'brain') { app.cycleBrain(); shop(); $('[data-sact="brain"]', scroll)?.focus({ preventScroll: true }); }
      else if (a === 'out') askSignOut(waiting);
    };
    app.refreshShop?.();
  }
  function shopDetailsSheet() {
    const t = T();
    const s = app.shopInfo() || {};
    editSheet({
      title: t.rowDetails,
      fields: `<label class="field"><span class="fl">${esc(t.shopName)}</span><input name="name" maxlength="60" autocomplete="organization" value="${esc(s.name || app.shopName())}"></label>
        <label class="field"><span class="fl">${esc(t.shopArea)}</span><input name="area" maxlength="60" value="${esc(s.listing?.areaName || '')}"></label>
        ${s.phone ? `<div class="field"><span class="fl">${esc(t.phoneLine)}</span><span class="ro">+91 ${esc(prettyPhone(s.phone))}</span><span class="hint" data-keep="1">${esc(t.phoneFixed)}</span></div>` : ''}`,
      async onSave(f) {
        const nm = f.name.value.trim();
        if (!nm) { f.name.closest('.field').classList.add('bad'); f.name.focus(); return false; }
        await app.saveShop({ name: nm, areaName: f.area.value.trim() });
        toast(t.savedShop);
        return true;
      },
    });
  }
  function upiSheet() {
    const t = T();
    const s = app.shopInfo() || {};
    editSheet({
      title: t.rowUpi,
      fields: `<label class="field"><span class="fl">${esc(t.upi)}</span><input name="upi" maxlength="100" autocomplete="off" autocapitalize="none" spellcheck="false" inputmode="email" placeholder="${esc(t.upiPh)}" value="${esc(s.upiId || '')}"><span class="hint" data-keep="1">${esc(t.upiHint)}</span><span class="hint" data-err="1" hidden></span></label>`,
      async onSave(f) {
        const upi = f.upi.value.trim();
        if (upi && !/^[\w.-]{2,64}@[A-Za-z][\w.-]{1,32}$/.test(upi)) {
          const fl = f.upi.closest('.field'); fl.classList.add('bad');
          const h = $('.hint[data-err]', fl); h.hidden = false; h.textContent = t.upiBad;
          return false;
        }
        await app.saveShop({ upiId: upi || null });
        toast(t.savedShop);
        return true;
      },
    });
  }
  function askSignOut(waiting) {
    const t = T();
    const host = $('#app');
    const veil = document.createElement('div');
    veil.className = 'veil';
    const ask = document.createElement('div');
    ask.className = 'ask';
    ask.setAttribute('role', 'alertdialog');
    ask.setAttribute('aria-modal', 'true');
    ask.setAttribute('aria-labelledby', 'ask-h');
    ask.innerHTML = `<h2 id="ask-h">${esc(t.signOutQ(app.shopName()))}</h2>
      <p>${esc(t.signOutBody)}</p>${waiting ? `<p style="color:var(--crimson)">${esc(t.signOutUnsaved(waiting))}</p>` : ''}
      <div class="stack"><button class="btn danger" type="button" data-a="yes">${esc(t.signOut)}</button><button class="btn ghost" type="button" data-a="no">${esc(t.stay)}</button></div>`;
    const close = () => { veil.remove(); ask.remove(); };
    veil.addEventListener('click', close);
    ask.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'no') close();
      if (a === 'yes') { close(); app.signOut(); }
    });
    ask.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    host.append(veil, ask);
    $('[data-a="no"]', ask).focus();
  }

  /* ---------- one order (prototype finale/design/order) ---------- */
  let orderId = null;
  const firstOf = (rec) => core.firstNameOf(rec) || '';
  const hasPhoneOf = (rec) => /^\d{10}$/.test(rec.customer?.phone ?? '');
  const msgOf = (rec, kind) => (rec.messages || []).find((m) => m.kind === kind) || null;
  // "Fri 18 Dec" / "शुक्र 18 दिसंबर"
  function dText(d) {
    const t = T();
    return `${t.dshort[d.getDay()]} ${d.getDate()} ${(app.isHi() ? t.months : t.mshort)[d.getMonth()]}`;
  }
  function dateOf(iso) {
    if (!iso) return null;
    const d = parseYmd(iso) ?? new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const starsN = (s) => (Number.isInteger(s) ? String(s) : s.toFixed(1));
  const TICK = '<svg class="tk" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.8 12.6l4.4 4.4L19.4 6.8"/></svg>';

  // "due Friday." up to a week out, "due today.", "was due Wed 9." (crimson), "ready for pickup.", "delivered."
  function headline(rec) {
    const t = T();
    if (rec.status === 'delivered') return { text: t.hDelivered, cls: '' };
    if (rec.status === 'ready') return { text: t.hReady, cls: '' };
    const d = parseYmd(rec.promisedDate);
    if (!d) return { text: t.hNoDate, cls: 'quiet' };
    const n = daysBetween(dayStart(), d);
    if (n < 0) return { text: t.hLate(dayLabel(d)), cls: 'late' };
    if (n === 0) return { text: t.hDueToday, cls: '' };
    if (n === 1) return { text: t.hDueTomorrow, cls: '' };
    if (n <= 7) return { text: t.hDueDay(t.days[d.getDay()]), cls: '' };
    return { text: t.hDueDay(`${d.getDate()} ${(app.isHi() ? t.months : t.mshort)[d.getMonth()]}`), cls: '' };
  }
  function odTrack(rec) {
    const t = T();
    const step = rec.status === 'ready' ? 1 : rec.status === 'delivered' ? 2 : 0;
    const dots = [0, 1, 2].map((k) => `<span class="od-dt d${k + 1}${k <= step ? ' on' : ''}"></span>`).join('');
    const labs = t.steps.map((s, k) => `<span class="l${k + 1}${k === step ? ' cur' : ''}">${esc(s)}</span>`).join('');
    return `<div class="od-track"><div class="od-tline" role="img" aria-label="${esc(t.steps[step])}" style="--f:${[0.12, 0.5, 1][step]}"><span class="od-rl"></span><span class="od-fl"></span>${dots}</div>
      <div class="od-tlab" aria-hidden="true">${labs}</div></div>`;
  }
  // Total | Advance | Balance (or "Paid in full") on one line with thin dividers.
  function moneyHTML(rec) {
    const t = T();
    const m = core.moneyOf(rec);
    const due = core.dueOf(rec);
    const paidFull = m.total != null && m.total > 0 && due === 0;
    const cell = (label, v, cls = '') => `<span class="mc"><span class="ml">${esc(label)}</span>${v == null ? '<span class="ma dash">—</span>' : `<span class="ma${cls}">${esc(rupees(v))}</span>`}</span>`;
    const sep = '<span class="msep" aria-hidden="true"></span>';
    return `<p class="od-money">${cell(t.total, m.total)}${sep}${cell(t.advance, m.advance)}${sep}${paidFull ? `<span class="mc"><span class="ma paid">${esc(t.paidFull)}</span></span>` : cell(t.balance, due, ' bal')}</p>`;
  }
  // What came in from the customer: paid (by link or at the counter), and the rating.
  function billRows(rec) {
    const t = T();
    const first = firstOf(rec);
    const out = [];
    if (rec.paid?.amount) {
      const d = dateOf(rec.paid.reportedAt);
      out.push(`<p class="od-q">${TICK}<span>${esc(t.od.paid(first, rupees(rec.paid.amount), d ? dText(d) : ''))}</span></p>`);
    }
    if (rec.collected) {
      const d = rec.status === 'delivered' ? dateOf(rec.statusAt) : null;
      out.push(`<p class="od-q">${TICK}<span>${esc(t.od.paid(first, rupees(rec.collected), d ? dText(d) : ''))}</span></p>`);
    }
    if (rec.rating?.stars) {
      const s = rec.rating.stars;
      const n = Math.round(s);
      const stars = [1, 2, 3, 4, 5].map((k) => IC.star.replace('<svg ', `<svg class="${k <= n ? 'f' : ''}" `)).join('');
      const said = String(rec.rating.comment ?? '').trim();
      out.push(`<div class="od-q od-rate"><span class="rr"><span class="od-stars" role="img" aria-label="${esc(t.od.stars(starsN(s)))}">${stars}</span><span>${esc(Number.isInteger(rec.rating.fit) && Number.isInteger(rec.rating.service) ? t.od.parts(rec.rating) : t.od.rated(first, starsN(s)))}</span></span>${said ? `<q>${esc(said)}</q>` : ''}</div>`);
    }
    return out.join('');
  }
  // The pinned bottom: one main button (or the delivered line), at most one quiet outlined
  // button above it, and one small helper line.
  function bottomHTML(rec) {
    const t = T();
    const first = firstOf(rec) || t.theCustomer;
    const hasPhone = hasPhoneOf(rec);
    const due = core.dueOf(rec);
    // The app could not send this one by itself and the tailor has not opened it yet.
    const unsent = (kind) => {
      const m = msgOf(rec, kind);
      return hasPhone && m && m.state !== 'sent' && m.state !== 'waiting_hi' && !m.openedAt;
    };
    const ghost = (label, kind, act = 'ask-msg') => {
      const m = msgOf(rec, kind);
      return m?.waLink && m.state === 'manual'
        ? `<a class="od-btn ghost" href="${esc(m.waLink)}" target="_blank" rel="noopener" data-opened="${kind}">${esc(label)}</a>`
        : `<button class="od-btn ghost" type="button" data-act="${act}" data-kind="${kind}">${esc(label)}</button>`;
    };
    const hint = (s) => `<p class="od-hint">${esc(s)}</p>`;
    let html;
    if (rec.status === 'taken') {
      const slip = hasPhone && !msgOf(rec, 'receipt') ? `<button class="od-btn ghost" type="button" data-act="edit-bill">${esc(t.od.sendSlip)}</button>` : '';
      html = `${slip}<button class="od-btn" type="button" data-act="ready">${esc(t.markReady)}</button>${hasPhone ? hint(app.botOn() ? t.getsMsg(first) : t.getsMsgManual(first)) : ''}`;
    } else if (rec.status === 'ready') {
      let more = '';
      if (unsent('ready')) more = ghost(t.sendReadyMsg, 'ready');
      else if (hasPhone && due > 0) more = ghost(t.remind(rupees(due)), 'ready', 'remind');
      const waitHi = hasPhone && msgOf(rec, 'ready')?.state === 'waiting_hi';
      html = `${more}<button class="od-btn" type="button" data-act="delivered">${esc(t.markDelivered)}</button>${hint(waitHi ? t.waitingHi : t.od.deliveredHint(first))}`;
    } else {
      const d = dateOf(rec.statusAt || rec.updatedAt);
      const on = d ? t.deliveredOn(dText(d)) : '';
      html = unsent('delivered') ? `${ghost(t.sendThanksMsg, 'delivered')}${on ? hint(on) : ''}` : `<p class="od-dline">${esc(on)}</p>`;
      // Delivered with money still owed ("Not yet"): the counter question can be asked again.
      if (due > 0) html = `<button class="od-btn ghost" type="button" data-act="collect">${esc(t.toCollect(rupees(due)))}</button>${html}`;
    }
    // Backups live in My shop; here only a backup that failed gets one quiet line.
    if (rec.syncError && rec.syncErrorRev === rec.rev) html += `<p class="od-sync">${esc(app.syncWords(rec))}</p>`;
    return html;
  }

  let botObs = null;
  function setBot() {
    const root = $('#scr-order');
    const bot = $('.od-bot', root);
    if (!bot || root.hidden) return;
    const h = `${bot.offsetHeight}px`;
    root.style.setProperty('--bot', h);
    $('#app').style.setProperty('--odbot', h);
  }
  function fitMoney() {
    const el = $('#scr-order .od-money');
    if (!el) return;
    el.classList.remove('tight');
    if (el.scrollWidth > el.clientWidth + 1) el.classList.add('tight');
  }

  // A toast sits just above the button area. When the screen is short and it would cover the
  // bill or the rows under it (paid, rating), the content scrolls up out of its way.
  // When the toast goes, the content slides back to where it was (unless the tailor scrolled).
  let nudged = null;
  function keepClear() {
    const root = $('#scr-order');
    const tst = $('#toast');
    const sc = $('.od-scroll', root);
    const on = Boolean(!root.hidden && tst?.classList.contains('show') && !layerKind);
    const behavior = reduced() ? 'auto' : 'smooth';
    if (!on) {
      if (root.classList.contains('toasting') && nudged && sc && Math.abs(sc.scrollTop - nudged.to) < 4) sc.scrollTo({ top: nudged.from, behavior });
      nudged = null;
      root.classList.remove('toasting');
      return;
    }
    root.classList.add('toasting');
    requestAnimationFrame(() => {
      if (!sc?.isConnected) return;
      const top = tst.getBoundingClientRect().top - 8;
      const low = Math.max(0, ...$$('.od-money, .od-q', root).map((r) => r.getBoundingClientRect().bottom));
      if (low <= top) return;
      const from = nudged?.from ?? sc.scrollTop;
      const to = Math.min(sc.scrollTop + low - top + 6, sc.scrollHeight - sc.clientHeight);
      nudged = { from, to };
      sc.scrollTo({ top: to, behavior });
    });
  }
  new MutationObserver(keepClear).observe($('#toast'), { attributes: true, attributeFilter: ['class'] });

  function order(id = orderId) {
    const root = $('#scr-order');
    if (!root.dataset.built) {
      root.dataset.built = '1';
      root.innerHTML = '<div class="od-page"></div><div class="od-layer"></div>';
      new ResizeObserver(() => { setBot(); fitMoney(); }).observe(root);
    }
    if (id !== orderId || layerRoot !== root) closeLayer(true);
    const same = id === orderId;
    orderId = id;
    const t = T();
    const rec = app.cards().find((c) => c.id === id);
    if (!rec) return;
    const name = nameOf(rec);
    const first = firstOf(rec) || name;
    const phone = hasPhoneOf(rec) ? rec.customer.phone : '';
    const h = headline(rec);
    const rows = core.itemsOf(rec).map((it, i) => {
      const n = Object.values(it.measurements).filter((v) => typeof v === 'number').length;
      const gs = `${t.nSizes(n)}${it.qty > 1 ? ` · ${t.od.pieces(it.qty)}` : ''}`;
      const g = app.garmentLabel(it.garment);
      return `<button class="od-grow" type="button" data-sizes="${i}" aria-haspopup="dialog" aria-label="${esc(`${g}, ${gs}. ${t.od.showSizes(g)}`)}">${miniHTML([it.garment])}<span class="od-gt"><span class="od-gn">${esc(g)}</span><span class="od-gsz">${esc(gs)}</span></span>${IC.chev}</button>`;
    }).join('');
    const photos = app.photosOf(rec);
    const notes = (rec.notes || []).join(', ');
    const nrow = photos.length || notes
      ? `<div class="od-nrow">${photos.map((p, i) => `<button class="od-th" type="button" data-photo="${i}" aria-haspopup="dialog" aria-label="${esc(t.od.openPhoto)}">${p.src ? `<img src="${esc(p.src)}" alt="">` : '<i class="ld"></i>'}</button>`).join('')}${notes ? `<p class="od-note">${esc(notes)}</p>` : ''}</div>`
      : '';
    const page = $('.od-page', root);
    const keep = same ? ($('.od-scroll', page)?.scrollTop ?? 0) : 0;
    page.innerHTML = `<div class="od-scroll">
        <h1 class="od-hl"><span>${esc(name)}</span><em class="${h.cls}">${esc(h.text)}</em></h1>
        ${odTrack(rec)}
        <section class="od-sec" aria-labelledby="od-lb-g"><h2 class="od-lbl" id="od-lb-g">${esc(t.garmentsLbl)}</h2><div class="od-gcard">${rows}</div></section>
        <section class="od-sec" aria-labelledby="od-lb-b"><div class="od-lbl"><h2 id="od-lb-b">${esc(t.billLbl)}</h2>${rec.status === 'taken' ? `<button class="od-edit" type="button" data-act="edit-bill" aria-label="${esc(t.od.editLabel)}">${esc(t.editBill)}</button>` : ''}</div>
          <div class="od-bill${nrow ? ' rule' : ''}">${moneyHTML(rec)}${billRows(rec)}</div>${nrow}</section>
      </div>
      <header class="od-top"><button class="od-rb" type="button" data-back aria-label="${esc(t.back)}">${IC.back}</button><span class="sp"></span>
        ${phone ? `<button class="od-rb" type="button" data-act="phone" aria-haspopup="dialog" aria-label="${esc(t.od.phoneBtn(first))}">${IC.phone}</button><button class="od-rb" type="button" data-act="chat" aria-haspopup="dialog" aria-label="${esc(t.od.chatBtn(first))}">${IC.chat}</button>` : ''}
        <span class="od-no">${esc(t.cardOrder(pad(rec.serial)))}</span></header>
      <div class="od-fade" aria-hidden="true"></div>
      <div class="od-bot"><div class="od-bin">${bottomHTML(rec)}</div></div>`;
    if (keep) $('.od-scroll', page).scrollTop = keep;
    if (botObs) botObs.disconnect();
    botObs = new ResizeObserver(setBot);
    botObs.observe($('.od-bot', page));
    setBot();
    fitMoney();
    if (root.classList.contains('toasting')) keepClear();
    if (layerKind === 'chat') drawChat(rec);
  }

  /* ---------- sheets and the photo viewer on the Order screen ---------- */
  let layerKind = null;
  let layerRoot = null; // the screen the open sheet belongs to (Order or Customer)
  let opener = null;
  let closeT = null;
  function openLayer(kind, html, { cls = '', label = '', root = $('#scr-order') } = {}) {
    closeLayer(true);
    layerRoot = root;
    const host = $('.od-layer', root);
    const viewer = kind === 'viewer';
    host.innerHTML = viewer
      ? `<div class="od-viewer" role="dialog" aria-modal="true" tabindex="-1" aria-label="${esc(label)}">${html}</div>`
      : `<div class="od-dim" aria-hidden="true"></div><div class="od-sheet ${cls}" role="dialog" aria-modal="true" tabindex="-1"${label ? ` aria-label="${esc(label)}"` : ''}>${html}</div>`;
    const el = host.lastElementChild;
    opener = document.activeElement && root.contains(document.activeElement) ? document.activeElement : null;
    $('#toast')?.classList.remove('show');
    layerKind = kind;
    void el.offsetWidth;
    root.classList.add(viewer ? 'viewer-on' : 'sheet-on');
    $('.od-page', root).inert = true;
    const grab = $('.od-grab', el);
    if (grab) dragToClose(el, grab);
    setTimeout(() => el.focus({ preventScroll: true }), 60);
    return el;
  }
  function closeLayer(quick = false) {
    const root = layerRoot;
    if (!layerKind || !root) return;
    layerKind = null;
    root.classList.remove('sheet-on', 'viewer-on');
    $('.od-page', root).inert = false;
    const host = $('.od-layer', root);
    clearTimeout(closeT);
    if (quick) host.innerHTML = '';
    else closeT = setTimeout(() => { if (!layerKind) host.innerHTML = ''; }, 340);
    if (!quick && opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }
  function dragToClose(sh, g) {
    let y0 = null; let t0 = 0; let dy = 0;
    g.addEventListener('pointerdown', (e) => { y0 = e.clientY; t0 = performance.now(); dy = 0; sh.classList.add('drag'); g.setPointerCapture(e.pointerId); });
    g.addEventListener('pointermove', (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); sh.style.setProperty('--dy', `${dy}px`); });
    const end = () => {
      if (y0 === null) return;
      const v = dy / Math.max(1, performance.now() - t0);
      y0 = null; sh.classList.remove('drag');
      if (dy > 70 || v > 0.5) closeLayer(); else sh.style.removeProperty('--dy');
    };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  }
  const GRAB = '<div class="od-grab" aria-hidden="true"><span></span></div>';

  function phoneSheet(rec, root = $('#scr-order')) {
    const t = T();
    const first = firstOf(rec) || nameOf(rec);
    openLayer('phone', `${GRAB}<h2 id="od-ph-h">+91 ${esc(prettyPhone(rec.customer.phone))}</h2>${rec.customer?.name ? `<p class="sub">${esc(rec.customer.name)}</p>` : ''}
      <div class="od-acts"><a class="od-btn" href="tel:+91${esc(rec.customer.phone)}" data-a="call">${esc(t.od.call(first))}</a><button class="od-btn ghost" type="button" data-a="copy">${esc(t.od.copy)}</button></div>`,
    { label: `+91 ${prettyPhone(rec.customer.phone)}`, root });
  }
  function drawChat(rec) {
    const sh = $('#scr-order .od-sheet');
    if (!sh) return;
    const off = rec.status === 'taken';
    const b = $('[data-a="ready"]', sh);
    b.setAttribute('aria-disabled', String(off));
    if (off) b.setAttribute('aria-describedby', 'od-offn'); else b.removeAttribute('aria-describedby');
    $('.od-off', sh).hidden = !off;
  }
  function chatSheet(rec) {
    const t = T();
    openLayer('chat', `${GRAB}<h2>${esc(t.od.sendAgain)}</h2>
      <div class="od-acts"><button class="od-btn ghost" type="button" data-a="receipt">${esc(t.od.slip)}</button><button class="od-btn ghost" type="button" data-a="ready">${esc(t.od.readyMsg)}</button><p class="od-off" id="od-offn">${esc(t.od.readyOff)}</p></div>`,
    { label: t.od.sendAgain });
    drawChat(rec);
  }
  // Send a message again from the WhatsApp sheet (or Remind): the bot sends it, or WhatsApp
  // opens with the text.
  async function sendAgain(rec, kind, { remind = false } = {}) {
    const t = T();
    const first = firstOf(rec) || t.theCustomer;
    await app.sendReceipt(rec.id, kind);
    const m = msgOf(app.cards().find((c) => c.id === rec.id) ?? rec, kind);
    if (m?.state === 'sent') toast(remind ? t.od.reminded(first) : t.od.sentTo(first));
    else if (m?.state === 'waiting_hi') toast(t.waitingHi);
    else if (m?.state === 'manual' && m.waLink) {
      window.open(m.waLink, '_blank', 'noopener');
      app.markOpened(rec.id, kind).then(() => order(rec.id));
    } else toast(t.offline);
  }

  function paySheet(rec, due) {
    const t = T();
    const first = firstOf(rec) || t.theCustomer;
    openLayer('pay', `${GRAB}<h2 id="od-py-h">${esc(t.payQ(first, rupees(due)))}</h2>
      <div class="od-acts row"><button class="od-btn ghost" type="button" data-a="no">${esc(t.payNo)}</button><button class="od-btn" type="button" data-a="yes">${esc(t.payYes)}</button></div>`,
    { label: t.payQ(first, rupees(due)) });
  }

  function viewerOpen(rec, i) {
    const t = T();
    const p = app.photosOf(rec)[i];
    if (!p?.src) return;
    openLayer('viewer', `<button class="od-xb" type="button" data-a="close" aria-label="${esc(t.close)}">${IC.sx}</button><img src="${esc(p.src)}" alt="${esc(t.od.photo)}">`, { label: t.od.photo });
  }

  // The sizes of the order's garments: a tab per garment, the drawing with each size on its
  // line (the Measure screen's calm "measured" look), the list, and "Measure again".
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (n, a = {}, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  function fitOf(W, H, vb) {
    const gap = 8; const bot = 10; const side = 12; const vw = vb[2] - vb[0]; const vh = vb[3] - vb[1];
    const s = Math.min((W - 2 * side) / vw, (H - gap - bot - 30) / vh, 0.56);
    return { s, gap, W, H, vx: vb[0], vy: vb[1], ox: (W - vw * s) / 2, oy: gap + 18 + Math.max(0, (H - gap - bot - 30 - vh * s) / 2) };
  }
  function geom(m, F) {
    const P = (x, y) => [F.ox + (x - F.vx) * F.s, F.oy + (y - F.vy) * F.s];
    const nrm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
    if (m.p) {
      const a = P(m.p[0], m.p[1]); const b = P(m.p[2], m.p[3]); const u = nrm([b[0] - a[0], b[1] - a[1]]);
      return { a, b, ua: u, ub: u, L: Math.hypot(b[0] - a[0], b[1] - a[1]), d: `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`,
        at: (k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], nAt: () => [-u[1], u[0]] };
    }
    const q = m.q; const a = P(q[0], q[1]); const c = P(q[2], q[3]); const b = P(q[4], q[5]);
    const at = (k) => { const r = 1 - k; return [r * r * a[0] + 2 * r * k * c[0] + k * k * b[0], r * r * a[1] + 2 * r * k * c[1] + k * k * b[1]]; };
    let L = 0; let pr = a;
    for (let i = 1; i <= 24; i += 1) { const p = at(i / 24); L += Math.hypot(p[0] - pr[0], p[1] - pr[1]); pr = p; }
    return { a, b, ua: nrm([c[0] - a[0], c[1] - a[1]]), ub: nrm([b[0] - c[0], b[1] - c[1]]), L, d: `M${a[0]} ${a[1]}Q${c[0]} ${c[1]} ${b[0]} ${b[1]}`, at,
      nAt: (k) => { const r = 1 - k; const tg = nrm([2 * r * (c[0] - a[0]) + 2 * k * (b[0] - c[0]), 2 * r * (c[1] - a[1]) + 2 * k * (b[1] - c[1])]); return [-tg[1], tg[0]]; } };
  }
  function ticks(G, h) {
    const n1 = [-G.ua[1], G.ua[0]]; const n2 = [-G.ub[1], G.ub[0]]; const a = G.a; const b = G.b;
    return `M${a[0] + n1[0] * h} ${a[1] + n1[1] * h}L${a[0] - n1[0] * h} ${a[1] - n1[1] * h}M${b[0] + n2[0] * h} ${b[1] + n2[1] * h}L${b[0] - n2[0] * h} ${b[1] - n2[1] * h}`;
  }
  function drawSizes(stage, it) {
    const W = stage.clientWidth; const H = stage.clientHeight;
    if (!W || !H) return;
    const a = artOf(it.garment);
    const F = fitOf(W, H, a.vb);
    const pg = document.createElement('div');
    pg.className = 'pg';
    pg.setAttribute('aria-hidden', 'true');
    const art = sv('svg', { class: 'art', width: W, height: H, viewBox: `${F.vx - F.ox / F.s} ${F.vy - F.oy / F.s} ${W / F.s} ${H / F.s}` }, pg);
    const grp = sv('g', {}, art);
    for (const p of a.parts) { const el = sv('path', { d: p.d, class: p.k }, grp); if (p.k === 's') el.setAttribute('stroke-dasharray', '3.4 3'); }
    for (const [x, y, r] of a.buttons || []) {
      sv('circle', { cx: x, cy: y, r, class: 'bt' }, grp);
      sv('circle', { cx: x - r * 0.33, cy: y, r: r * 0.16, class: 'bh' }, grp);
      sv('circle', { cx: x + r * 0.33, cy: y, r: r * 0.16, class: 'bh' }, grp);
    }
    const ov = sv('svg', { class: 'ov', width: W, height: H, viewBox: `0 0 ${W} ${H}` }, pg);
    const labs = document.createElement('div');
    labs.className = 'od-labs';
    pg.appendChild(labs);
    const fields = app.rowsOf(it.garment, it.measurements).filter((f) => typeof it.measurements[f] === 'number' && a.m[f]).map((f) => {
      const G = geom(a.m[f], F);
      sv('path', { class: 'ln', d: G.d }, ov); sv('path', { class: 'tk', d: ticks(G, 6.5) }, ov);
      const lab = document.createElement('span');
      lab.className = 'od-lab';
      lab.textContent = `${app.fieldLabel(it.garment, f)} ${app.fmt(it.measurements[f], it.unit)}`;
      labs.appendChild(lab);
      return { G, lab, m: a.m[f] };
    });
    stage.replaceChildren(pg);
    // Labels sit on their lines where they fit, otherwise beside them (same rules as Measure).
    const placed = []; const M = 4;
    const over = (r) => placed.reduce((s, q) => s + Math.max(0, Math.min(r.x + r.w, q.x + q.w) + M - Math.max(r.x, q.x)) * Math.max(0, Math.min(r.y + r.h, q.y + q.h) + M - Math.max(r.y, q.y)), 0);
    for (const { G, lab, m } of fields) {
      const w = lab.offsetWidth; const h = lab.offsetHeight;
      const ts = [...new Set([...(m.t || []), 0.5, 0.36, 0.64, 0.22, 0.78])];
      const on = ts.map((k) => G.at(k)); const beside = [];
      for (const k of [m.t ? m.t[0] : 0.5, 0.32, 0.68]) {
        for (const sg of [1, -1]) {
          const n = G.nAt(k); const c = G.at(k); const off = Math.abs(n[0]) * (w / 2 + 9) + Math.abs(n[1]) * (h / 2 + 9);
          beside.push([c[0] + n[0] * off * sg, c[1] + n[1] * off * sg]);
        }
      }
      const across = Math.abs(G.b[0] - G.a[0]) >= Math.abs(G.b[1] - G.a[1]) ? w : h;
      const cands = across > G.L * 0.72 ? [...beside, ...on] : [...on, ...beside];
      let best = null; let bestScore = Infinity;
      for (let i = 0; i < cands.length; i += 1) {
        const c = cands[i];
        const x = clampN(c[0] - w / 2, 6, F.W - 6 - w); const y = clampN(c[1] - h / 2, F.gap, F.H - 4 - h);
        const r = { x, y, w, h }; const o2 = over(r); const disp = Math.hypot(x + w / 2 - c[0], y + h / 2 - c[1]);
        const score = o2 * 10 + disp * 1.5 + i * 2;
        if (o2 === 0 && disp < w * 0.55) { best = r; break; }
        if (score < bestScore) { bestScore = score; best = r; }
      }
      placed.push(best);
      lab.style.left = `${best.x.toFixed(1)}px`; lab.style.top = `${best.y.toFixed(1)}px`;
    }
  }
  let sizesAt = 0;
  let sizesRec = null; // the order (or the customer's last sizes) the sizes sheet shows
  function drawSizesSheet(rec = sizesRec) {
    const sh = layerRoot && $('.od-sheet.full', layerRoot);
    if (!sh) return;
    const t = T();
    const items = core.itemsOf(rec);
    const it = items[sizesAt] ?? items[0];
    if (!it) return;
    const g = app.garmentLabel(it.garment);
    $('h2', sh).textContent = g;
    sh.setAttribute('aria-label', g);
    const tabs = $('.od-tabs', sh);
    $('.od-railw', sh).hidden = items.length < 2;
    tabs.innerHTML = items.map((x, i) => `<button class="od-tab${i === sizesAt ? ' cur' : ''}" type="button" role="tab" aria-selected="${i === sizesAt}" tabindex="${i === sizesAt ? 0 : -1}" data-tab="${i}">${railIconSVG(x.garment)}<span class="tn">${esc(app.garmentLabel(x.garment))}</span></button>`).join('');
    const rowsF = app.rowsOf(it.garment, it.measurements).filter((f) => typeof it.measurements[f] === 'number');
    $('.od-szl', sh).innerHTML = rowsF.length
      ? rowsF.map((f) => `<div><dt>${esc(app.fieldLabel(it.garment, f))}</dt><dd>${esc(app.fmt(it.measurements[f], it.unit))}</dd></div>`).join('')
      : `<p class="od-none">${esc(t.noSizes)}</p>`;
    drawSizes($('.od-stage', sh), it);
  }
  function sizesSheet(rec, i, root = $('#scr-order')) {
    const t = T();
    sizesAt = i;
    sizesRec = rec;
    openLayer('sizes', `${GRAB}<div class="od-szhead"><h2></h2><button class="od-xb" type="button" data-a="close" aria-label="${esc(t.close)}">${IC.sx}</button></div>
      <div class="od-railw"><div class="od-tabs" role="tablist" aria-label="${esc(t.od.tabs)}"></div></div>
      <div class="od-szbody"><div class="od-stage"></div><dl class="od-szl"></dl><button class="od-btn ghost" type="button" data-a="measure">${esc(t.od.measureAgain)}</button></div>`,
    { cls: 'full', root });
    drawSizesSheet(rec);
  }

  async function markReady(rec) {
    const t = T();
    const first = firstOf(rec) || t.theCustomer;
    const sent = app.changeStatus(rec.id, 'ready');
    // Say what happened to the message once the app knows (or after a few seconds).
    await Promise.race([sent, new Promise((r) => setTimeout(r, 4000))]);
    const now = app.cards().find((c) => c.id === rec.id) ?? rec;
    const told = hasPhoneOf(now) && msgOf(now, 'ready')?.state === 'sent';
    toastAction(told ? t.od.toldReady(first) : t.markedReady, t.undo, () => app.changeStatus(rec.id, 'taken', { send: false }).then(() => toast(T().od.undone)));
  }
  // A delivered order's balance paid later at the counter.
  async function collectLater(rec) {
    const t = T();
    const before = rec.collected ?? null;
    const due = core.dueOf(rec);
    await app.changeStatus(rec.id, 'delivered', { collected: (rec.collected ?? 0) + due, send: false });
    toastAction(t.od.paid(firstOf(rec) || t.theCustomer, rupees(due), dText(new Date())), t.undo, () => app.changeStatus(rec.id, 'delivered', { collected: before, send: false }).then(() => toast(T().od.undone)));
  }
  async function deliver(rec, collected) {
    const t = T();
    const before = rec.collected ?? null;
    await app.changeStatus(rec.id, 'delivered', collected === undefined ? {} : { collected });
    toastAction(t.od.wasDelivered(firstOf(rec) || t.theCustomer), t.undo, () => app.changeStatus(rec.id, 'ready', { collected: before, send: false }).then(() => toast(T().od.undone)));
  }

  $('#scr-order').addEventListener('click', (e) => {
    const rec = app.cards().find((c) => c.id === orderId);
    if (!rec) return;
    const t = T();
    // inside a sheet or the viewer
    const layer = e.target.closest('.od-layer');
    if (layer) {
      if (e.target.closest('.od-dim') || e.target.classList.contains('od-viewer')) { closeLayer(); return; }
      const tab = e.target.closest('[data-tab]');
      if (tab) { const k = Number(tab.dataset.tab); if (k !== sizesAt) { sizesAt = k; drawSizesSheet(); } return; }
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const a = b.dataset.a;
      if (b.getAttribute('aria-disabled') === 'true') return;
      if (a === 'close') closeLayer();
      else if (a === 'call') setTimeout(() => closeLayer(true), 300);
      else if (a === 'copy') {
        const num = `+91 ${prettyPhone(rec.customer.phone)}`;
        try { navigator.clipboard?.writeText(num).catch(() => {}); } catch { /* no clipboard */ }
        closeLayer(); toast(t.od.copied);
      } else if (a === 'receipt' || a === 'ready') { closeLayer(); sendAgain(rec, a); }
      else if ((a === 'yes' || a === 'no') && rec.status === 'delivered') {
        // Asked again after delivery: "Yes" records the counter payment; nothing else changes.
        closeLayer(true);
        if (a === 'yes') collectLater(rec);
      } else if (a === 'yes' || a === 'no') {
        const due = core.dueOf(rec);
        closeLayer(true);
        deliver(rec, a === 'yes' ? (rec.collected ?? 0) + due : undefined);
      } else if (a === 'measure') {
        const i = sizesAt;
        closeLayer(true);
        // Only an order still being made is changed in place; a ready or delivered one stays as
        // it was and a new order starts for the same customer (as from the Customer page).
        if (measuresInPlace(rec)) app.editCard(rec.id, i);
        else app.measureFor({ phone: hasPhoneOf(rec) ? rec.customer.phone : '', name: rec.customer?.name || '' }, core.itemsOf(rec)[i]?.garment ?? null, 'order');
      }
      return;
    }
    const s = e.target.closest('[data-sizes]');
    if (s) { sizesSheet(rec, Number(s.dataset.sizes)); return; }
    const ph = e.target.closest('[data-photo]');
    if (ph) { viewerOpen(rec, Number(ph.dataset.photo)); return; }
    const opened = e.target.closest('[data-opened]');
    if (opened) { app.markOpened(rec.id, opened.dataset.opened).then(() => order(rec.id)); return; }
    const btn = e.target.closest('[data-act]');
    const a = btn?.dataset.act;
    if (a === 'ready') markReady(rec);
    else if (a === 'delivered') {
      // Ask about the balance only once the server's latest is in: the customer may have paid by link.
      if (btn.dataset.wait) return;
      btn.dataset.wait = '1';
      app.freshen().finally(() => {
        delete btn.dataset.wait;
        const now = app.cards().find((c) => c.id === rec.id) ?? rec;
        const due = core.dueOf(now);
        if (due > 0) paySheet(now, due); else deliver(now);
      });
    } else if (a === 'collect') {
      if (btn.dataset.wait) return;
      btn.dataset.wait = '1';
      app.freshen().finally(() => {
        delete btn.dataset.wait;
        const now = app.cards().find((c) => c.id === rec.id) ?? rec;
        if (canCollect(now, core.dueOf)) paySheet(now, core.dueOf(now)); else order(rec.id);
      });
    } else if (a === 'edit-bill') app.editBill(rec.id);
    else if (a === 'ask-msg') sendAgain(rec, btn.dataset.kind);
    else if (a === 'remind') sendAgain(rec, 'ready', { remind: true });
    else if (a === 'phone') phoneSheet(rec);
    else if (a === 'chat') chatSheet(rec);
  });
  function layerKeys(e) {
    if (!layerKind || !layerRoot) return;
    const el = $('.od-layer', layerRoot).lastElementChild;
    if (e.key === 'Escape') { e.preventDefault(); closeLayer(); return; }
    if (e.key === 'Tab' && el) {
      const f = $$('a[href],button', el).filter((b) => b.offsetParent !== null && b.tabIndex >= 0);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (i === f.length - 1 || i === -1)) { e.preventDefault(); f[0].focus(); }
    }
    const tab = e.target.closest?.('.od-tab');
    if (tab && sizesRec && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const n = core.itemsOf(sizesRec).length;
      sizesAt = (sizesAt + (e.key === 'ArrowRight' ? 1 : n - 1)) % n;
      drawSizesSheet();
      $(`.od-tab[data-tab="${sizesAt}"]`, layerRoot)?.focus();
    }
  }
  $('#scr-order').addEventListener('keydown', layerKeys);
  $('#scr-customer').addEventListener('keydown', layerKeys);
  addEventListener('resize', () => { if (layerKind === 'sizes' && sizesRec) drawSizesSheet(); });

  // Tapping a card anywhere opens its Order screen; a customer row opens that customer.
  $('#app').addEventListener('click', (e) => {
    const o = e.target.closest('[data-order]');
    if (o) { app.openOrder(o.dataset.order); return; }
    const c = e.target.closest('[data-customer]');
    if (c) { app.openCustomer(c.dataset.customer); return; }
    const g = e.target.closest('[data-go]');
    if (g) app.goTab(g.dataset.go);
  });

  // Browser Back: an open sheet, the photo viewer, the Orders filter or a small ask closes first.
  function closeTop() {
    if (layerKind && layerRoot && !layerRoot.hidden) { closeLayer(); return true; }
    if ($('#scr-orders').classList.contains('open')) { closeOrdersSheet?.(); return true; }
    const veil = $('#app > .veil');
    if (veil) { veil.click(); return true; }
    return false;
  }
  // Sign out: the next shop starts with no search text and no filters.
  function resetLists() {
    Object.assign(O, { stage: 'all', pay: 'any', search: false, q: '', sheet: { stage: 'all', pay: 'any' } });
    Object.assign(C, { search: false, q: '', keep: null });
    for (const id of ['#scr-orders', '#scr-customers']) {
      const input = $(`${id} .ot-sfield input`);
      if (input) input.value = '';
      $(id)?.classList.remove('searching');
    }
  }

  return { home, orders, customers, customer, shop, order, drawArrow, lastWords, closeOrdersSheet: () => closeOrdersSheet?.(), closeTop, resetLists };
}
