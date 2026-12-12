// Find a tailor (customer app): the list of tailors near you, and one tailor's page.
// Ported from the approved prototype finale/design/customer-tailors/index.html.
//
//   mount(container, ctx) -> { unmount() }
//   ctx = { lang: 'en'|'hi', onLang(cb), go(path), api(path, opts) -> Promise<json>, signedIn, phone, params, back? }
//   ctx.params.shopId set: the tailor's page; otherwise the list.
//
// Data: GET /api/tailors?lat=&lng=&area=&all=1 and GET /api/tailors/<id>?lat=&lng=&area=
// (src/server/directory.js). Location: the browser's position on the first open of the
// list (9 s, then a calm fall back to Indiranagar), or an area the customer picks. A found
// or picked place is kept for the session (sessionStorage "tt-where", as the prototype).
// The shell draws the language pill; the list leaves the top-right space free for it, and
// on the tailor's page the phone and chat buttons take that place (the shell hides its pill).
import { AREAS, areaByKey, areaName, nearestArea, formatDistance, DEFAULT_AREA_KEY } from '/core/areas.js';
import { shopSVG, fitSign } from './shop-art.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WHERE_KEY = 'tt-where';
const GEO_WAIT_MS = 9000;

/* ---------- every on-screen string, English and Hindi ---------- */
const STR = {
  en: {
    back: 'Back', h1: 'Tailors', h2: 'near you.', inArea: 'In your area',
    finding: 'Finding you…', pickArea: 'Choose your area', useMe: 'Use my location', close: 'Close',
    locLabel: (a) => `Area: ${a}. Change area`,
    notFound: 'Couldn’t find your location. Pick your area.',
    onTime: (p) => `${p}% on time`, ratings: (n) => (n === 1 ? '1 rating' : `${n} ratings`), newOn: 'New on tapetalk',
    none: (a) => `No tailors on tapetalk near ${a} yet.`, showAll: 'Show all of Bengaluru', city: 'Bengaluru',
    open: (n, a, d, r) => `${n}, ${a}${d ? `, ${d}` : ''}. ${r}`,
    rated: (r, p, n) => `Rating ${r}${p != null ? `, ${p}% on time` : ''}, ${n === 1 ? '1 rating' : `${n} ratings`}`,
    away: (d) => `${d} away`, since: (y) => `on tapetalk since ${y}`,
    say: 'What customers say', fit: 'Fit', onT: 'On time', service: 'Service',
    from: (n) => (n === 1 ? '1 rating from tapetalk orders' : `${n} ratings from tapetalk orders`),
    noRatings: 'No ratings yet. Be one of the first customers.',
    mine: (n) => (n === 1 ? '1 order with this tailor' : `${n} orders with this tailor`),
    stitches: 'Stitches', dir: 'Get directions',
    call: (n) => `Call ${n}`, chat: (n) => `Chat with ${n} on WhatsApp`, of5: (r) => `${r} out of 5`,
    shopArt: (n) => `Shop front of ${n}`,
    loadFail: 'Couldn’t load the tailors just now.', pageFail: 'Couldn’t load this tailor just now.', retry: 'Try again',
    gone: 'This tailor is not on tapetalk any more.', toList: 'See tailors near you',
    g: {
      shirt: 'Shirt', pant: 'Trousers', kurta: 'Kurta', blouse: 'Blouse', salwar: 'Salwar', kameez: 'Kameez', churidar: 'Churidar',
      petticoat: 'Petticoat', lehenga: 'Lehenga', sherwani: 'Sherwani', coat: 'Coat', waistcoat: 'Waistcoat',
    },
  },
  hi: {
    back: 'वापस', h1: 'आपके पास के', h2: 'दर्ज़ी।', inArea: 'आपके इलाके में',
    finding: 'आपको खोज रहे हैं…', pickArea: 'अपना इलाका चुनें', useMe: 'मेरी जगह इस्तेमाल करें', close: 'बंद करें',
    locLabel: (a) => `इलाका: ${a}। इलाका बदलें`,
    notFound: 'आपकी जगह नहीं मिली। अपना इलाका चुनें।',
    onTime: (p) => `${p}% समय पर`, ratings: (n) => `${n} रेटिंग`, newOn: 'tapetalk पर नए',
    none: (a) => `${a} के पास अभी tapetalk पर कोई दर्ज़ी नहीं है।`, showAll: 'पूरे बेंगलुरु के दर्ज़ी देखें', city: 'बेंगलुरु',
    open: (n, a, d, r) => `${n}, ${a}${d ? `, ${d}` : ''}। ${r}`,
    rated: (r, p, n) => `रेटिंग ${r}${p != null ? `, ${p}% समय पर` : ''}, ${n} रेटिंग`,
    away: (d) => `${d} दूर`, since: (y) => `${y} से tapetalk पर`,
    say: 'ग्राहक क्या कहते हैं', fit: 'फ़िटिंग', onT: 'समय पर', service: 'सेवा',
    from: (n) => `tapetalk ऑर्डर से ${n} रेटिंग`,
    noRatings: 'अभी कोई रेटिंग नहीं। पहले ग्राहकों में से एक बनिए।',
    mine: (n) => `इस दर्ज़ी के पास आपके ${n} ऑर्डर`,
    stitches: 'क्या सिलते हैं', dir: 'रास्ता देखें',
    call: (n) => `${n} को कॉल करें`, chat: (n) => `${n} से WhatsApp पर बात करें`, of5: (r) => `5 में से ${r}`,
    shopArt: (n) => `${n} की दुकान`,
    loadFail: 'अभी दर्ज़ी नहीं दिख पाए।', pageFail: 'अभी यह दर्ज़ी नहीं दिख पाया।', retry: 'फिर कोशिश करें',
    gone: 'यह दर्ज़ी अब tapetalk पर नहीं है।', toList: 'पास के दर्ज़ी देखें',
    g: {
      shirt: 'शर्ट', pant: 'पैंट', kurta: 'कुर्ता', blouse: 'ब्लाउज़', salwar: 'सलवार', kameez: 'कमीज़', churidar: 'चूड़ीदार',
      petticoat: 'पेटीकोट', lehenga: 'लहंगा', sherwani: 'शेरवानी', coat: 'कोट', waistcoat: 'वेस्टकोट',
    },
  },
};

/* ---------- icons ---------- */
const STAR = '<path d="M12 2.6l2.75 5.9 6.45.75-4.78 4.4 1.27 6.38L12 16.85l-5.69 3.18 1.27-6.38L2.8 9.25l6.45-.75z"/>';
const STAR_D = 'M12 2.6l2.75 5.9 6.45.75-4.78 4.4 1.27 6.38L12 16.85l-5.69 3.18 1.27-6.38L2.8 9.25l6.45-.75z';
const IC = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5.5M11 6l-6 6 6 6"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 3.6h2.6l1.5 4-2 1.3a11.5 11.5 0 0 0 6.4 6.4l1.3-2 4 1.5v2.6a2 2 0 0 1-2.2 2A16.4 16.4 0 0 1 4.6 5.8a2 2 0 0 1 2-2.2z"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.8c4.8 0 8.4 3.4 8.4 7.7s-3.6 7.7-8.4 7.7c-1.2 0-2.3-.2-3.3-.6L4.4 20l1.2-3.7a7.4 7.4 0 0 1-2-4.8c0-4.3 3.6-7.7 8.4-7.7z"/></svg>',
  pin: '<svg class="tl-pin" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.2s-6.6-6.1-6.6-11.2a6.6 6.6 0 0 1 13.2 0c0 5.1-6.6 11.2-6.6 11.2z"/><circle cx="12" cy="10" r="2.4"/></svg>',
  dn: '<svg class="tl-dn" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  tick: '<svg class="tl-ck" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.8 12.6l4.4 4.4L19.4 6.8"/></svg>',
  me: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><path d="M12 2.5v3.3M12 18.2v3.3M2.5 12h3.3M18.2 12h3.3"/></svg>',
  star: `<svg class="tl-st" viewBox="0 0 24 24" aria-hidden="true">${STAR}</svg>`,
};

/* ---------- session memory of the place ---------- */
function readWhere() {
  try {
    const w = JSON.parse(sessionStorage.getItem(WHERE_KEY) || 'null');
    if (!w || !areaByKey(w.area)) return null;
    const pos = Array.isArray(w.pos) && w.pos.length === 2 && w.pos.every(Number.isFinite) ? w.pos : null;
    return { area: w.area, pos, how: w.how || 'pick' };
  } catch { return null; }
}
function saveWhere(w) {
  try { sessionStorage.setItem(WHERE_KEY, JSON.stringify({ area: w.area, pos: w.pos, how: w.how })); } catch { /* private mode */ }
}

// The stylesheet, once, next to this file (the shell may also load it itself).
function ensureCss() {
  try {
    const href = new URL('./tailors.css', import.meta.url).href;
    if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === href)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.append(link);
  } catch { /* the shell loads it */ }
}

const one = (v) => Number(v).toFixed(1);
const fmtRating = (v) => (typeof v === 'number' ? one(v) : '');

export function mount(container, ctx = {}) {
  ensureCss();
  const REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const STILL = Boolean(ctx.still);
  const CALM = REDUCED || STILL;
  // The shell passes the route's captures as an array (params[0] on the 'tailor' route); a plain { shopId } works too.
  const rawId = ctx.params?.shopId ?? (ctx.route === 'tailor' && Array.isArray(ctx.params) ? ctx.params[0] : null);
  const shopId = rawId ? String(rawId) : null;
  // Sheets go into the shell's phone screen when it offers one (they then stay inside the frame on a desktop).
  const host = ctx.sheetHost && ctx.sheetHost.nodeType === 1 ? ctx.sheetHost : null;
  const saved = readWhere();
  const S = {
    lang: ctx.lang === 'hi' ? 'hi' : 'en',
    area: saved?.area ?? DEFAULT_AREA_KEY,
    pos: saved?.pos ?? null,
    how: saved?.how ?? 'default',
    finding: false,
    hint: false,
    all: false,
    list: null, // the /api/tailors payload
    page: null, // the /api/tailors/<id> payload
    failed: false,
    gone: false,
    open: false,
  };
  const T = () => STR[S.lang];
  let alive = true;
  let geoTurn = 0;
  let fetchTurn = 0;
  let watchdog = null;

  const root = document.createElement('div');
  root.className = `tl ${shopId ? 'tl-page' : 'tl-listv'}`;
  if (STILL) root.classList.add('tl-still');
  container.append(root);
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => [...root.querySelectorAll(s)];

  /* ---------- names ---------- */
  const areaLabel = (key) => areaName(areaByKey(key) ?? areaByKey(DEFAULT_AREA_KEY), S.lang);
  // A shop's area: the table name in the customer's language when the tailor's text matched one, else the text as typed.
  const shopArea = (s) => (s.areaKey && areaByKey(s.areaKey) ? areaName(areaByKey(s.areaKey), S.lang) : s.area);
  // "In your area" only for a place the customer gave (found or picked), not the fallback area.
  const sameAreaText = () => (S.how === 'default' ? '' : T().inArea);
  const artHTML = (s) => `<span class="tl-art" data-sign="${esc(s.name)}">${shopSVG(s.awning)}</span>`;
  const fitSigns = () => $$('.tl-art').forEach((a) => fitSign(a.querySelector('svg'), a.dataset.sign));

  function query(extra = {}) {
    const p = new URLSearchParams();
    if (S.pos) { p.set('lat', S.pos[0].toFixed(5)); p.set('lng', S.pos[1].toFixed(5)); }
    p.set('area', S.area);
    for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
    return p.toString();
  }

  /* ---------- list ---------- */
  function figsHTML(s) {
    const t = T();
    if (!s.ratings || s.rating == null) return `<span class="tl-figs"><span class="tl-f tl-new">${esc(t.newOn)}</span></span>`;
    const sep = '<span class="tl-sep" aria-hidden="true"></span>';
    return `<span class="tl-figs"><span class="tl-f">${IC.star}<span>${fmtRating(s.rating)}</span></span>${sep}`
      + `${s.onTimePct != null ? `<span class="tl-f">${esc(t.onTime(s.onTimePct))}</span>${sep}` : ''}<span class="tl-f">${esc(t.ratings(s.ratings))}</span></span>`;
  }
  function cardHTML(s, i) {
    const t = T();
    const dist = S.finding ? '' : s.sameArea ? sameAreaText() : formatDistance(s.distanceM, S.lang);
    const label = t.open(s.name, shopArea(s), dist, s.ratings && s.rating != null ? t.rated(fmtRating(s.rating), s.onTimePct, s.ratings) : t.newOn);
    return `<button class="tl-card tl-rise" type="button" style="--tl-i:${i + 3}" data-shop="${esc(s.id)}" aria-label="${esc(label)}">${artHTML(s)}
      <span class="tl-ct"><span class="tl-tn">${esc(s.name)}</span><span class="tl-gl">${esc(shopArea(s))}${dist ? ` · ${esc(dist)}` : ''}</span>${figsHTML(s)}</span></button>`;
  }
  function listShell() {
    root.innerHTML = `<main class="tl-scroll">
        <header class="tl-top tl-rise"><button class="tl-ib" type="button" data-act="home">${IC.back}</button><div class="tl-langspace"><span data-lang-slot></span></div></header>
        <h1 class="tl-hl tl-one tl-rise" style="--tl-i:1"><span></span> <em></em></h1>
        <div class="tl-locrow tl-rise" style="--tl-i:2"><button class="tl-pill" type="button" data-act="areas" aria-haspopup="dialog">${IC.pin}<span class="tl-pl" aria-live="polite"></span>${IC.dn}</button></div>
        <p class="tl-hint" hidden></p>
        <div class="tl-quiet" hidden></div>
        <div class="tl-list"></div>
      </main><div class="tl-topfade" aria-hidden="true"></div>`;
  }
  function renderList() {
    const t = T();
    $('[data-act=home]').setAttribute('aria-label', t.back);
    $('.tl-hl.tl-one span').textContent = t.h1;
    $('.tl-hl.tl-one em').textContent = t.h2;
    const p = $('.tl-pill');
    p.classList.toggle('tl-finding', S.finding);
    $('.tl-pl').textContent = S.finding ? t.finding : areaLabel(S.area);
    p.setAttribute('aria-label', S.finding ? t.finding : t.locLabel(areaLabel(S.area)));
    const h = $('.tl-hint');
    h.hidden = !S.hint || S.finding;
    h.textContent = t.notFound;
    const q = $('.tl-quiet');
    const L = S.list?.shops ?? [];
    if (S.failed && !S.list) {
      q.hidden = false;
      q.innerHTML = `<p>${esc(t.loadFail)}</p><button class="tl-qlink" type="button" data-act="retry">${esc(t.retry)}</button>`;
    } else if (S.list && !L.length && !S.all) {
      q.hidden = false;
      q.innerHTML = `<p>${esc(t.none(areaLabel(S.area)))}</p><button class="tl-qlink" type="button" data-act="all">${esc(t.showAll)}</button>`;
    } else if (S.list && !L.length) {
      q.hidden = false; // no tailor anywhere yet
      q.innerHTML = `<p>${esc(t.none(t.city))}</p>`;
    } else q.hidden = true;
    const list = $('.tl-list');
    list.hidden = !L.length;
    list.innerHTML = L.map(cardHTML).join('');
  }
  function fitFigs() {
    $$('.tl-figs').forEach((el) => {
      el.classList.remove('tl-compact', 'tl-tight');
      const over = () => el.scrollWidth > el.clientWidth + 1;
      if (over()) el.classList.add('tl-compact');
      if (over()) el.classList.add('tl-tight');
    });
  }
  function fitHeadline() { // the list headline stays on one line: a touch smaller if a narrow phone needs it
    const h = $('.tl-hl.tl-one');
    if (!h) return;
    h.style.fontSize = '';
    let fs = parseFloat(getComputedStyle(h).fontSize);
    while (h.scrollWidth > h.clientWidth + 1 && fs > 22) { fs -= 1; h.style.fontSize = `${fs}px`; }
  }

  async function loadList() {
    const turn = ++fetchTurn;
    try {
      const data = await ctx.api(`/api/tailors?${query({ all: S.all ? '1' : '' })}`);
      if (!alive || turn !== fetchTurn) return;
      S.list = data && Array.isArray(data.shops) ? data : { shops: [] };
      S.failed = false;
    } catch {
      if (!alive || turn !== fetchTurn) return;
      S.failed = true;
      S.list = null; // the list shown was for the place before: say it did not load instead
    }
    render();
  }

  /* ---------- location ---------- */
  function settle(user) { // after any change of place: redraw, the nearest first
    S.all = false;
    if (user) saveWhere(S);
    render();
    loadList();
  }
  function locate(user) {
    const turn = ++geoTurn;
    S.finding = true;
    S.hint = false;
    render();
    const fail = () => {
      if (!alive || turn !== geoTurn) return;
      clearTimeout(watchdog);
      S.finding = false;
      S.hint = true; // denied, no answer or no location: say so, calmly, and invite a pick
      if (!user) { S.area = DEFAULT_AREA_KEY; S.pos = null; S.how = 'default'; }
      settle(false);
    };
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : null;
    if (!geo || (typeof isSecureContext !== 'undefined' && !isSecureContext)) { fail(); return; }
    clearTimeout(watchdog);
    watchdog = setTimeout(fail, GEO_WAIT_MS); // no answer (a prompt nobody answers): fall back, still take a late answer
    const ok = (p) => {
      clearTimeout(watchdog);
      if (!alive) return;
      if (S.how === 'pick' && turn !== geoTurn) return; // the customer chose an area meanwhile
      const lat = p.coords.latitude; const lng = p.coords.longitude;
      const near = nearestArea(lat, lng);
      if (!near) { if (turn === geoTurn) fail(); return; } // outside Bengaluru: treat as not found
      geoTurn += 1;
      Object.assign(S, { finding: false, hint: false, area: near.key, pos: [lat, lng], how: 'gps' });
      settle(true);
    };
    try {
      geo.getCurrentPosition(ok, () => fail(), { enableHighAccuracy: false, timeout: GEO_WAIT_MS - 1000, maximumAge: 600000 });
    } catch { fail(); }
  }
  function pickArea(key) {
    geoTurn += 1;
    clearTimeout(watchdog);
    Object.assign(S, { finding: false, hint: false, area: key, pos: null, how: 'pick' });
    settle(true);
  }

  /* ---------- area sheet (appended to document.body) ---------- */
  let dim = null;
  let sheet = null;
  let opener = null;
  function renderSheet() {
    if (!sheet) return;
    const t = T();
    sheet.classList.toggle('tl-hi', S.lang === 'hi');
    sheet.querySelector('h2').textContent = t.pickArea;
    sheet.querySelector('[data-act=close]').setAttribute('aria-label', t.close);
    const cur = S.finding ? null : S.area;
    sheet.querySelector('.tl-opts').innerHTML = `<button class="tl-opt tl-me" type="button" data-me="1">${IC.me}<span>${esc(t.useMe)}</span></button>`
      + AREAS.map((a) => `<button class="tl-opt" type="button" role="radio" data-area="${esc(a.key)}" aria-checked="${a.key === cur}"><span${S.lang === 'hi' && !a.hi ? ' lang="en"' : ''}>${esc(areaName(a, S.lang))}</span>${IC.tick}</button>`).join('');
  }
  function placeSheet() { // on document.body: as wide as this screen (the shell may frame the phone on a desktop)
    if (!sheet || host) return;
    const r = root.getBoundingClientRect();
    sheet.style.left = `${Math.max(0, r.left)}px`;
    sheet.style.width = `${r.width}px`;
    sheet.style.right = 'auto';
    sheet.style.bottom = `${Math.max(0, innerHeight - r.bottom)}px`;
    sheet.style.maxHeight = `${Math.max(240, r.height - 24)}px`;
  }
  function buildSheet() {
    dim = document.createElement('div');
    dim.className = 'tl-dim';
    dim.setAttribute('aria-hidden', 'true');
    sheet = document.createElement('div');
    sheet.className = 'tl-sheet';
    if (host) { sheet.classList.add('tl-hosted'); dim.classList.add('tl-hosted'); }
    if (STILL) { sheet.classList.add('tl-still'); dim.classList.add('tl-still'); }
    sheet.id = 'tl-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'tl-sh-h');
    sheet.tabIndex = -1;
    sheet.hidden = true;
    sheet.innerHTML = `<div class="tl-shtop"><div class="tl-grab" aria-hidden="true"><span></span></div>
      <div class="tl-sht"><h2 id="tl-sh-h"></h2><button class="tl-xb" type="button" data-act="close">${IC.x}</button></div></div>
      <div class="tl-opts" role="radiogroup" aria-labelledby="tl-sh-h"></div>`;
    (host || document.body).append(dim, sheet);
    dim.addEventListener('click', closeSheet);
    sheet.addEventListener('click', (e) => {
      const opt = e.target.closest('.tl-opt');
      if (opt) { closeSheet(); if (opt.dataset.me) locate(true); else pickArea(opt.dataset.area); return; }
      if (e.target.closest('[data-act=close]')) closeSheet();
    });
    // drag the handle down to close
    const g = sheet.querySelector('.tl-grab');
    let y0 = null; let t0 = 0; let dy = 0;
    g.addEventListener('pointerdown', (e) => { y0 = e.clientY; t0 = performance.now(); dy = 0; sheet.classList.add('tl-drag'); g.setPointerCapture(e.pointerId); });
    g.addEventListener('pointermove', (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); sheet.style.setProperty('--tl-dy', `${dy}px`); });
    const end = () => {
      if (y0 === null) return;
      const v = dy / Math.max(1, performance.now() - t0);
      y0 = null;
      sheet.classList.remove('tl-drag');
      if (dy > 70 || v > 0.5) closeSheet(); else sheet.style.removeProperty('--tl-dy');
    };
    g.addEventListener('pointerup', end);
    g.addEventListener('pointercancel', end);
  }
  function openSheet() {
    if (!sheet) buildSheet();
    S.open = true;
    opener = document.activeElement && root.contains(document.activeElement) ? document.activeElement : null;
    sheet.hidden = false;
    placeSheet();
    renderSheet();
    void sheet.offsetWidth;
    sheet.scrollTop = 0; // "Use my location" first, then A to Z
    dim.classList.add('tl-on');
    sheet.classList.add('tl-on');
    root.inert = true;
    setTimeout(() => sheet && sheet.focus({ preventScroll: true }), CALM ? 0 : 60);
  }
  function closeSheet() {
    if (!S.open || !sheet) return;
    S.open = false;
    sheet.classList.remove('tl-on');
    sheet.style.removeProperty('--tl-dy');
    dim.classList.remove('tl-on');
    root.inert = false;
    const el = sheet;
    setTimeout(() => { if (!S.open && el) el.hidden = true; }, CALM ? 0 : 340);
    const back = opener && opener.isConnected ? opener : $('.tl-pill');
    if (back) back.focus({ preventScroll: true });
  }

  /* ---------- one tailor's page ---------- */
  function starsHTML(r) {
    const half = Math.floor(r * 2) / 2; // whole and half stars, never more than the score
    return `<span class="tl-stars" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => {
      const f = Math.max(0, Math.min(1, half - (i - 1)));
      return `<span class="tl-star"><svg viewBox="0 0 24 24"><path class="tl-o" d="${STAR_D}"/></svg><span class="tl-fl" style="width:${f * 100}%"><svg viewBox="0 0 24 24">${STAR}</svg></span></span>`;
    }).join('')}</span>`;
  }
  function mapsHref(s) {
    return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: [s.name, s.area, 'Bengaluru'].filter(Boolean).join(' ') })}`;
  }
  function pageShell() {
    root.innerHTML = `<main class="tl-scroll">
        <header class="tl-top"><button class="tl-ib" type="button" data-act="back">${IC.back}</button>
          <div class="tl-ibs" hidden><a class="tl-ib" data-k="tel">${IC.phone}</a><a class="tl-ib" data-k="wa" target="_blank" rel="noopener">${IC.chat}</a></div></header>
        <div class="tl-body"></div>
      </main>
      <div class="tl-bot" hidden><a class="tl-btn" data-k="dir" target="_blank" rel="noopener"></a></div>
      <div class="tl-topfade" aria-hidden="true"></div>`;
  }
  function renderPage() {
    const t = T();
    $('[data-act=back]').setAttribute('aria-label', t.back);
    const body = $('.tl-body');
    const s = S.page;
    const ibs = $('.tl-ibs');
    const bot = $('.tl-bot');
    if (!s) {
      ibs.hidden = true;
      bot.hidden = true;
      if (S.gone) body.innerHTML = `<p class="tl-quiet">${esc(t.gone)}</p><button class="tl-qlink" type="button" data-act="back">${esc(t.toList)}</button>`;
      else if (S.failed) body.innerHTML = `<p class="tl-quiet">${esc(t.pageFail)}</p><button class="tl-qlink" type="button" data-act="retry">${esc(t.retry)}</button>`;
      else body.innerHTML = '';
      return;
    }
    const name = s.name;
    const digits = String(s.phone ?? '').replace(/\D/g, '').slice(-10);
    ibs.hidden = digits.length !== 10;
    if (digits.length === 10) {
      const tel = $('[data-k=tel]'); tel.href = `tel:+91${digits}`; tel.setAttribute('aria-label', t.call(name));
      const wa = $('[data-k=wa]'); wa.href = `https://wa.me/91${digits}`; wa.setAttribute('aria-label', t.chat(name));
    }
    const dist = S.finding ? '' : s.sameArea ? sameAreaText() : formatDistance(s.distanceM, S.lang);
    const meta = [dist ? (s.sameArea ? dist : t.away(dist)) : '', s.since ? t.since(s.since) : ''].filter(Boolean).join(' · ');
    const rated = s.ratings > 0;
    const rows = [];
    if (rated && s.fit != null) rows.push(`<div class="tl-row"><span class="tl-rl">${esc(t.fit)}</span>${starsHTML(s.fit)}<span class="tl-rv" aria-label="${esc(t.of5(one(s.fit)))}">${one(s.fit)}</span></div>`);
    if (rated && s.onTimePct != null) rows.push(`<div class="tl-row"><span class="tl-rl">${esc(t.onT)}</span><span class="tl-bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, s.onTimePct))}%"></i></span><span class="tl-rv">${s.onTimePct}%</span></div>`);
    if (rated && s.service != null) rows.push(`<div class="tl-row"><span class="tl-rl">${esc(t.service)}</span>${starsHTML(s.service)}<span class="tl-rv" aria-label="${esc(t.of5(one(s.service)))}">${one(s.service)}</span></div>`);
    const garments = (s.garments ?? []).filter((g) => t.g[g]);
    body.innerHTML = `<div class="tl-shd"><h1 class="tl-hl"><span class="tl-nm"></span><em></em></h1><div class="tl-sart" role="img"></div></div>
      <p class="tl-meta"></p>
      <section class="tl-say" aria-labelledby="tl-say-h"><h2 id="tl-say-h"></h2><div class="tl-rows">${rows.length ? rows.join('') : `<p class="tl-none">${esc(t.noRatings)}</p>`}</div></section>
      ${rows.length ? `<p class="tl-cnt">${esc(t.from(s.ratings))}</p>` : ''}
      ${s.ordersWithYou > 0 ? `<button class="tl-mine" type="button" data-act="mine">${esc(t.mine(s.ordersWithYou))}</button>` : ''}
      ${garments.length ? `<section class="tl-sec" aria-labelledby="tl-st-h"><h2 class="tl-lbl" id="tl-st-h"></h2><div class="tl-chips">${garments.map((g) => `<span class="tl-chip">${esc(t.g[g])}</span>`).join('')}</div></section>` : ''}`;
    $('.tl-shd .tl-nm').textContent = name;
    const em = $('.tl-shd em');
    em.textContent = shopArea(s) ? shopArea(s) + (S.lang === 'hi' ? '।' : '.') : '';
    em.hidden = !shopArea(s);
    const art = $('.tl-sart');
    art.innerHTML = artHTML(s);
    art.setAttribute('aria-label', t.shopArt(name));
    $('.tl-meta').textContent = meta;
    $('.tl-meta').hidden = !meta;
    $('#tl-say-h').textContent = t.say;
    if (garments.length) $('#tl-st-h').textContent = t.stitches;
    bot.hidden = false;
    const d = $('[data-k=dir]');
    d.textContent = t.dir;
    d.href = mapsHref(s);
  }
  function fitShopName() { // a long name wraps to two lines at most: a touch smaller if it would need three
    const h = $('.tl-shd .tl-hl');
    if (!h) return;
    const sp = h.querySelector('.tl-nm');
    h.style.removeProperty('--tl-fs');
    let fs = parseFloat(getComputedStyle(h).fontSize);
    const lines = () => Math.round(sp.getBoundingClientRect().height / parseFloat(getComputedStyle(sp).lineHeight));
    const fs0 = fs;
    if (lines() === 2) { // a name that only just wraps goes a little smaller to stay on one line
      while (lines() > 1 && fs > fs0 * 0.86) { fs -= 1; h.style.setProperty('--tl-fs', `${fs}px`); }
      if (lines() > 1) { fs = fs0; h.style.removeProperty('--tl-fs'); }
    }
    while (lines() > 2 && fs > 22) { fs -= 1; h.style.setProperty('--tl-fs', `${fs}px`); }
  }
  async function loadPage() {
    const turn = ++fetchTurn;
    try {
      const data = await ctx.api(`/api/tailors/${encodeURIComponent(shopId)}?${query()}`);
      if (!alive || turn !== fetchTurn) return;
      if (data && data.id) { S.page = data; S.failed = false; S.gone = false; } else S.gone = true;
    } catch (err) {
      if (!alive || turn !== fetchTurn) return;
      if (err && (err.status === 404 || /404|not found/i.test(String(err.message ?? '')))) S.gone = true;
      else S.failed = true;
    }
    render();
  }

  /* ---------- render ---------- */
  function fitAll() {
    if (!alive) return;
    if (shopId) fitShopName(); else { fitHeadline(); fitFigs(); }
    fitSigns();
  }
  function render() {
    if (!alive) return;
    root.classList.toggle('tl-hi', S.lang === 'hi');
    root.lang = S.lang;
    if (shopId) renderPage(); else renderList();
    if (S.open) renderSheet();
    fitAll();
  }

  /* ---------- taps and keys ---------- */
  root.addEventListener('click', (e) => {
    const card = e.target.closest('.tl-card[data-shop]');
    if (card) { ctx.go(`/me/tailor/${encodeURIComponent(card.dataset.shop)}`); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'home') { if (typeof ctx.back === 'function') ctx.back(); else ctx.go('/me'); }
    else if (a === 'back') { if (typeof ctx.back === 'function') ctx.back('/me/tailors'); else ctx.go('/me/tailors'); }
    else if (a === 'areas') openSheet();
    else if (a === 'all') { S.all = true; render(); loadList(); }
    else if (a === 'retry') { S.failed = false; render(); if (shopId) loadPage(); else loadList(); }
    else if (a === 'mine') ctx.go(`/me/orders?tailor=${encodeURIComponent(shopId)}`);
  });
  const onKey = (e) => {
    if (!S.open) return;
    if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
    if (e.key === 'Tab' && sheet) {
      const f = [...sheet.querySelectorAll('button')].filter((x) => x.offsetParent !== null);
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === f.length - 1 || i === -1)) { e.preventDefault(); f[0].focus(); }
    }
  };
  document.addEventListener('keydown', onKey);
  const onResize = () => { fitAll(); if (S.open) placeSheet(); };
  addEventListener('resize', onResize);
  const offLang = typeof ctx.onLang === 'function' ? ctx.onLang((lang) => { S.lang = lang === 'hi' ? 'hi' : 'en'; render(); }) : null;

  /* ---------- start ---------- */
  if (shopId) {
    pageShell();
    render();
    loadPage();
  } else {
    listShell();
    if (!CALM) {
      root.classList.add('tl-enter');
      setTimeout(() => root.classList.remove('tl-enter'), 1000);
    }
    if (saved) { render(); loadList(); }
    else { loadList(); locate(false); } // the default area's tailors show (without distances) while we look
    if (ctx.params?.open === 'areas') requestAnimationFrame(() => alive && openSheet());
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAll);

  return {
    /** On the list: the empty <span data-lang-slot> at the top right, where the shell puts its language
     * pill (it scrolls with the page, as in the prototype). Null on a tailor's page (no pill there). */
    langSlot: shopId ? null : $('[data-lang-slot]'),
    unmount() {
      alive = false;
      geoTurn += 1;
      clearTimeout(watchdog);
      document.removeEventListener('keydown', onKey);
      removeEventListener('resize', onResize);
      if (typeof offLang === 'function') offLang();
      dim?.remove();
      sheet?.remove();
      dim = null;
      sheet = null;
      root.remove();
    },
  };
}
