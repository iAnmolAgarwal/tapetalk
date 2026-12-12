// Orders (tab 1): every order on this server whose customer phone is the signed-in phone, in
// any shop. Approved prototype: finale/design/customer-orders (concept round-17/L1).
// Orders that need the customer come first (ready, then booked, then delivered), newest
// activity first within each. Filters: "All tailors" / "All garments" (kept in the address:
// ?tailor=<shop id>&garment=<id>). Sign out is a small grey line at the end of the list.
import { esc } from '/tailor/ui.js';
import { WORDS, ymdText, isoText, rupees, gName } from './words.js';
import { createSheets } from './sheet.js';

const IC = {
  chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5"/></svg>',
  dn: '<svg class="dn" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  tick: '<svg class="ck" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.8 12.6l4.4 4.4L19.4 6.8"/></svg>',
};
const RANK = { ready: 0, taken: 1, delivered: 2 };
const STAGE = { taken: 0, ready: 1, delivered: 2 };
const GORDER = ['shirt', 'kurta', 'pant', 'blouse', 'salwar', 'kameez', 'churidar', 'petticoat', 'lehenga', 'sherwani', 'coat', 'waistcoat'];
const when = (o) => String(o.statusAt || o.updatedAt || o.createdAt || '');

/** Ready first, then booked, then delivered; newest activity first within each. */
export function sortForCustomer(list) {
  return [...list].sort((a, b) => (RANK[a.status] ?? 1) - (RANK[b.status] ?? 1) || when(b).localeCompare(when(a)));
}

export function mount(container, ctx) {
  const T = () => WORDS[ctx.lang];
  const q = ctx.query;
  const S = { orders: null, error: false, tailor: q.get('tailor') || null, garment: q.get('garment') === 'trousers' ? 'pant' : q.get('garment') || null, open: null, first: true };

  container.innerHTML = `<div class="v-orders">
    <main class="scroll">
      <div class="trow rise"><h1 class="ttl"></h1><span data-lang-slot></span></div>
      <p class="cnt rise" style="--i:1" aria-live="polite"></p>
      <div class="frow rise" style="--i:2" role="group"></div>
      <div class="quiet rise" style="--i:2" hidden></div>
      <div class="list"></div>
      <p class="signout" hidden><button type="button" data-act="out"></button></p>
    </main>
    <div class="topfade" aria-hidden="true"></div>
    <div class="fade" aria-hidden="true"></div>
    <div class="dim" aria-hidden="true"></div>
    <div class="sheet" id="o-sheet" role="dialog" aria-modal="true" aria-labelledby="osh-h" tabindex="-1" hidden>
      <div class="grab" aria-hidden="true"><span></span></div>
      <div class="shd"><h2 id="osh-h"></h2><button class="xb" type="button" data-act="close">${IC.x}</button></div>
      <div class="opts" role="radiogroup" aria-labelledby="osh-h"></div>
    </div>
  </div>`;
  const root = container.firstElementChild;
  const $ = (s) => root.querySelector(s);
  const sheets = createSheets(root, { bg: () => [$('.scroll'), ctx.nav] });

  const all = () => sortForCustomer(S.orders ?? []);
  const shown = () => all().filter((o) => (!S.tailor || o.shop.id === S.tailor) && (!S.garment || o.garments.includes(S.garment)));
  const tailors = () => {
    const seen = new Map();
    for (const o of all()) if (!seen.has(o.shop.id)) seen.set(o.shop.id, o.shop.name);
    return [...seen];
  };
  const garments = () => {
    const seen = new Set();
    all().filter((o) => !S.tailor || o.shop.id === S.tailor).forEach((o) => o.garments.forEach((g) => seen.add(g)));
    const at = (g) => (GORDER.includes(g) ? GORDER.indexOf(g) : 99);
    return [...seen].sort((a, b) => at(a) - at(b));
  };
  const tailorName = (id) => (S.orders ?? []).find((o) => o.shop.id === id)?.shop.name ?? '';

  function pillHTML(kind) {
    const t = T();
    const val = kind === 'tailors' ? S.tailor : S.garment;
    if (!val) return `<button class="pill" type="button" data-pick="${kind}" aria-haspopup="dialog"><span class="pl">${esc(kind === 'tailors' ? t.allT : t.allG)}</span>${IC.dn}</button>`;
    const name = kind === 'tailors' ? tailorName(val) : gName(val, ctx.lang);
    return `<span class="pw"><button class="pill" type="button" data-pick="${kind}" aria-haspopup="dialog"><span class="pl">${esc(name)}</span></button><button class="px" type="button" data-clear="${kind}" aria-label="${esc(kind === 'tailors' ? t.clearT : t.clearG)}">${IC.x}</button></span>`;
  }

  function cardHTML(o, i) {
    const t = T();
    const st = STAGE[o.status] ?? 0;
    const gl = o.garments.map((g) => gName(g, ctx.lang)).join(', ');
    let status; let hot = false;
    if (o.status === 'ready') { status = t.readyC; hot = true; } else if (o.status === 'taken') status = o.promisedDate ? t.readyBy(ymdText(o.promisedDate, ctx.lang)) : t.stage[0];
    else status = o.deliveredAt ? t.deliveredOn(isoText(o.deliveredAt, ctx.lang, false)) : t.stage[2];
    const money = o.balance > 0 ? t.due(rupees(o.balance)) : o.balance === 0 ? t.paidW : '';
    const dots = [0, 1, 2].map((k) => `<span class="dot d${k + 1}${k <= st ? ' on' : ''}"></span>`).join('');
    return `<a class="card rise" style="--i:${Math.min(i + 3, 12)}" href="/me/order/${esc(o.id)}" aria-label="${esc(t.open(o.shop.name, gl, status, money))}">
      <span class="chd"><span><span class="tn">${esc(o.shop.name)}</span><span class="gl">${esc(gl)}</span></span>${IC.chev}</span>
      <span class="trk${o.status === 'delivered' ? ' done' : ''}" style="--f:${[0, 0.5, 1][st]}" aria-hidden="true"><span class="rail"></span><span class="fill"></span>${dots}</span>
      <span class="cft"><span class="st${hot ? ' hot' : ''}">${esc(status)}</span><span class="mn${o.balance > 0 ? ' due' : ''}">${esc(money)}</span></span></a>`;
  }

  function render() {
    const t = T();
    $('.ttl').textContent = t['o.title'];
    const so = $('.signout');
    so.hidden = !S.orders;
    so.querySelector('button').textContent = t.signOut;
    if (!S.orders) {
      $('.cnt').hidden = false;
      $('.cnt').textContent = S.error ? T().offline[0] : t.loading;
      $('.frow').hidden = true;
      return;
    }
    const A = all(); const L = shown();
    const filtered = Boolean(S.tailor || S.garment);
    $('.cnt').hidden = !A.length;
    $('.cnt').textContent = filtered ? t.countOf(L.length, A.length) : t.count(A.length);
    const fr = $('.frow');
    fr.hidden = !A.length;
    fr.setAttribute('aria-label', t.filters);
    fr.innerHTML = pillHTML('tailors') + pillHTML('garments');
    const qd = $('.quiet');
    if (!A.length) { qd.hidden = false; qd.innerHTML = `<p>${esc(t.empty)}</p><a class="qlink" href="/me/tailors">${esc(t.find)}</a>`; } else if (!L.length) { qd.hidden = false; qd.innerHTML = `<p>${esc(t.none)}</p><button class="qlink" type="button" data-act="clearall">${esc(t.clearAll)}</button>`; } else qd.hidden = true;
    $('.list').innerHTML = L.map(cardHTML).join('');
    $('.list').hidden = !L.length;
    if (S.open) renderSheet();
  }
  function enter() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    root.classList.remove('enter'); void root.offsetWidth; root.classList.add('enter');
    setTimeout(() => root.classList.remove('enter'), 1000);
  }

  function renderSheet() {
    const t = T(); const k = S.open;
    $('#osh-h').textContent = k === 'tailors' ? t.pickT : t.pickG;
    const cur = k === 'tailors' ? S.tailor : S.garment;
    const opts = k === 'tailors' ? [[null, t.allT], ...tailors()] : [[null, t.allG], ...garments().map((g) => [g, gName(g, ctx.lang)])];
    $('.opts').innerHTML = opts.map(([v, n]) => `<button class="opt" type="button" role="radio" data-val="${esc(v || '')}" aria-checked="${v === cur}"><span>${esc(n)}</span>${IC.tick}</button>`).join('');
    $('[data-act=close]').setAttribute('aria-label', t.close);
  }
  function openSheet(kind) { S.open = kind; renderSheet(); sheets.open($('#o-sheet')); }
  function closeSheet() { S.open = null; sheets.close(); }

  // The address keeps the filters, so a reload or the back button shows the same list.
  function syncURL() {
    const p = new URLSearchParams();
    if (S.tailor) p.set('tailor', S.tailor);
    if (S.garment) p.set('garment', S.garment === 'pant' ? 'trousers' : S.garment);
    const s = p.toString();
    history.replaceState(history.state, '', `/me/orders${s ? `?${s}` : ''}`);
  }

  root.addEventListener('click', (e) => {
    const opt = e.target.closest('.opt');
    if (opt) {
      const v = opt.dataset.val || null;
      if (S.open === 'tailors') { S.tailor = v; if (S.garment && !garments().includes(S.garment)) S.garment = null; } else S.garment = v;
      closeSheet(); render(); syncURL();
      return;
    }
    const pk = e.target.closest('[data-pick]');
    if (pk) { openSheet(pk.dataset.pick); return; }
    const cl = e.target.closest('[data-clear]');
    if (cl) {
      if (cl.dataset.clear === 'tailors') S.tailor = null; else S.garment = null;
      render(); syncURL();
      root.querySelector(`[data-pick="${cl.dataset.clear}"]`)?.focus({ preventScroll: true });
      return;
    }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'close') closeSheet();
    else if (b.dataset.act === 'clearall') { S.tailor = null; S.garment = null; render(); syncURL(); }
    else if (b.dataset.act === 'out') ctx.signOut();
  });
  sheets.onClose = () => { S.open = null; };

  const offLang = ctx.onLang(render);
  render();
  (async () => {
    try {
      S.orders = (await ctx.api('/api/me/orders')).orders;
      if (S.tailor && !S.orders.some((o) => o.shop.id === S.tailor)) S.tailor = null;
    } catch (err) {
      if (err.status === 401) { ctx.signInAgain(); return; }
      S.error = true;
    }
    render();
    enter();
  })();

  return { unmount() { offLang(); sheets.destroy(); } };
}
