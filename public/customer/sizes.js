// The customer's "My sizes" (approved prototype: finale/design/customer-sizes).
//
// mount(container, ctx) -> { unmount() }
//   ctx = { lang: 'en'|'hi', onLang(cb) -> unsubscribe, go(path), api(path, opts) -> Promise<json>, signedIn, phone,
//           sheetHost? (element for the bottom sheet; default document.body) }
// Draws everything inside `container` except the bottom tab bar and the language pill:
// the shell puts its pill into <span data-lang-slot> at the end of the title row, and
// its bar over the bottom --sz-bar pixels (the list scrolls under it with a cream fade).
// The detail sheet is appended to ctx.sheetHost or document.body (classes sz-*).
//
// Reads GET /api/me/sizes and writes PUT /api/me/best-fit { garment, setId|null }; both
// answer { garments: [{ garment, sets: [{ id, shopId, shopName, date, unit, sizes, bestFit }] }] }.
import { garmentSVG, esc } from '/tailor/ui.js';
import { fieldLabelFor } from '/core/garments.js';
import { gName as gNameOf } from './words.js';
import { showValue, dateText, copyText } from '/core/sizefmt.js';

/* ---------- every on-screen string, English and Hindi ---------- */
const STR = {
  en: {
    title: 'My sizes',
    count: (n) => (n === 1 ? '1 garment' : `${n} garments`),
    empty: 'Your sizes appear here after a tailor measures you.',
    loading: 'Getting your sizes…',
    error: 'Your sizes could not be loaded.',
    retry: 'Try again',
    best: 'Best fit', listBest: 'Best fit', copy: 'Copy sizes', copied: 'Copied',
    inch: 'in', cm: 'cm', unitLabel: 'Units', inWord: 'in inches', cmWord: 'in cm',
    open: (g, t, d, b) => `${g}, ${t}, ${d}${b ? ', best fit' : ''}. Show sizes`,
    close: 'Close',
    pinFailed: 'Could not save. Try again.',
  },
  hi: {
    title: 'मेरे नाप',
    count: (n) => (n === 1 ? '1 कपड़ा' : `${n} कपड़े`),
    empty: 'किसी टेलर के नाप लेने के बाद आपके नाप यहाँ दिखेंगे।',
    loading: 'आपके नाप आ रहे हैं…',
    error: 'आपके नाप नहीं खुल पाए।',
    retry: 'फिर से कोशिश करें',
    best: 'सबसे अच्छी फ़िटिंग', listBest: 'बेस्ट फ़िट', copy: 'नाप कॉपी करें', copied: 'कॉपी हो गया',
    inch: 'इंच', cm: 'सेमी', unitLabel: 'इकाई', inWord: 'इंच में', cmWord: 'सेमी में',
    open: (g, t, d, b) => `${g}, ${t}, ${d}${b ? ', बेस्ट फ़िट' : ''}। नाप देखें`,
    close: 'बंद करें',
    pinFailed: 'सेव नहीं हुआ। फिर से कोशिश करें।',
  },
};

const PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.2 2.6l7.2 7.2-1.5 1.2-1.6-.4-3.7 3.7.6 4.1-1.7 1.7-3.6-3.6-5.2 5.2-1.4-.1-.1-1.4 5.2-5.2-3.6-3.6 1.7-1.7 4.1.6 3.7-3.7-.4-1.6z"/></svg>';
const IC = {
  chev: '<svg class="sz-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  tick: '<svg class="sz-ck" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.8 12.6l4.4 4.4L19.4 6.8"/></svg>',
};

// Unit choice lasts for the visit (this page load), across mounts.
let unit = 'in';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('still');

function writeClip(text) {
  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;left:-999px;top:0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch { /* nothing more to try */ }
    ta.remove();
  };
  try {
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(fallback);
    else fallback();
  } catch {
    fallback();
  }
}

export function mount(container, ctx = {}) {
  let lang = ctx.lang === 'hi' ? 'hi' : 'en';
  let state = 'loading'; // loading | ready | error
  let data = { garments: [] };
  let openId = null;
  let copiedT = 0;
  let opener = null;
  let dead = false;
  let loadingT = 0;
  const T = () => STR[lang];

  /* ---------- page ---------- */
  const view = document.createElement('div');
  view.className = 'sz-view';
  view.innerHTML = `<main class="sz-scroll">
      <div class="sz-trow sz-rise"><h1 class="sz-ttl"></h1><span data-lang-slot></span></div>
      <p class="sz-cnt sz-rise" style="--i:1"></p>
      <p class="sz-empty sz-rise" style="--i:1" hidden></p>
      <p class="sz-note" hidden></p>
      <div class="sz-list"></div>
    </main>
    <div class="sz-topfade" aria-hidden="true"></div>
    <div class="sz-fade" aria-hidden="true"></div>`;
  container.appendChild(view);
  const $ = (s) => view.querySelector(s);
  const $$ = (s) => [...view.querySelectorAll(s)];

  /* ---------- sheet ---------- */
  const host = ctx.sheetHost || document.body;
  const layer = document.createElement('div');
  layer.className = `sz-layer${host === document.body ? '' : ' sz-in-host'}`;
  layer.innerHTML = `<div class="sz-dim" aria-hidden="true"></div>
    <div class="sz-sheet" role="dialog" aria-modal="true" aria-labelledby="sz-h" tabindex="-1" hidden>
      <div class="sz-grab" aria-hidden="true"><span></span></div>
      <div class="sz-head"><h2 id="sz-h"></h2>
        <div class="sz-unit" role="group"><button type="button" data-unit="in"></button><button type="button" data-unit="cm"></button></div>
        <button class="sz-xb" type="button" data-act="close">${IC.x}</button></div>
      <p class="sz-sub"></p>
      <dl class="sz-szl"></dl>
      <div class="sz-acts"><button class="sz-btn" type="button" data-act="copy"></button><button class="sz-btn sz-pin" type="button" data-act="pin"></button></div>
    </div>`;
  host.appendChild(layer);
  const sheet = layer.querySelector('.sz-sheet');
  const dim = layer.querySelector('.sz-dim');
  const q = (s) => sheet.querySelector(s);

  /* ---------- data helpers ---------- */
  const today = () => new Date();
  const gName = (g) => gNameOf(g, lang);
  const fName = (g, f) => { const l = fieldLabelFor(g, f); return (lang === 'hi' ? l.hi : l.en) || l.en || f; };
  const dText = (s) => dateText(s.date, lang, today());
  function find(id) {
    for (const G of data.garments) for (const s of G.sets) if (s.id === id) return { G, s };
    return null;
  }
  // Best fit first, then newest first (the server sends them so; kept after a local pin change).
  function reorder(G) {
    G.sets.sort((a, b) => (b.bestFit - a.bestFit) || String(b.date ?? '').localeCompare(String(a.date ?? '')));
  }

  /* ---------- list ---------- */
  function renderList() {
    const t = T();
    const gs = state === 'ready' ? data.garments : [];
    $('.sz-cnt').textContent = gs.length ? t.count(gs.length) : '';
    $('.sz-cnt').hidden = !gs.length;
    $('.sz-empty').textContent = t.empty;
    $('.sz-empty').hidden = !(state === 'ready' && !gs.length);
    const note = $('.sz-note');
    if (state === 'error') {
      note.hidden = false;
      note.innerHTML = `${esc(t.error)} <button class="sz-retry" type="button" data-act="retry">${esc(t.retry)}</button>`;
    } else if (state === 'loading' && loadingT === -1) {
      note.hidden = false;
      note.textContent = t.loading;
    } else {
      note.hidden = true;
      note.textContent = '';
    }
    $('.sz-list').innerHTML = gs.map((G, i) => {
      const rows = G.sets.map((s) => {
        const b = s.bestFit;
        return `<button class="sz-srow${b ? ' sz-pinned' : ''}" type="button" data-set="${esc(s.id)}" aria-haspopup="dialog" aria-label="${esc(t.open(gName(G.garment), s.shopName, dText(s), b))}">
          <span><span class="sz-tn">${esc(s.shopName)}</span><span class="sz-dt">${esc(dText(s))}${b ? `<span class="sz-best">${PIN}${esc(t.listBest)}</span>` : ''}</span></span>${IC.chev}</button>`;
      }).join('');
      return `<section class="sz-card sz-rise" style="--i:${i + 2}" data-g="${esc(G.garment)}"><h2 class="sz-ghead"><span class="sz-mini" aria-hidden="true">${garmentSVG(G.garment)}</span><span class="sz-gn">${esc(gName(G.garment))}</span></h2>${rows}</section>`;
    }).join('');
  }

  // Rows slide to their new place when "Best fit" moves a set to the top.
  function flip(change) {
    const before = new Map($$('.sz-srow').map((r) => [r.dataset.set, r.getBoundingClientRect().top]));
    change();
    if (calm()) return;
    $$('.sz-srow').forEach((r) => {
      const y0 = before.get(r.dataset.set);
      if (y0 == null) return;
      const dy = y0 - r.getBoundingClientRect().top;
      if (dy) r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.75,.25,1)' });
    });
  }

  /* ---------- sheet ---------- */
  function renderSheet() {
    const f = openId && find(openId);
    if (!f) return;
    const { G, s } = f;
    const t = T();
    q('#sz-h').textContent = gName(G.garment);
    q('.sz-sub').textContent = `${s.shopName} · ${dText(s)}`;
    q('.sz-unit').setAttribute('aria-label', t.unitLabel);
    sheet.querySelectorAll('[data-unit]').forEach((b) => {
      b.textContent = t[b.dataset.unit === 'in' ? 'inch' : 'cm'];
      b.setAttribute('aria-pressed', String(b.dataset.unit === unit));
    });
    q('.sz-szl').innerHTML = s.sizes.map((z) => `<div class="sz-szr"><dt>${esc(fName(G.garment, z.field))}</dt><dd>${esc(showValue(z.value, s.unit, unit))}</dd></div>`).join('');
    const pin = q('[data-act=pin]');
    pin.innerHTML = `${PIN}<span>${esc(t.best)}</span>`;
    pin.setAttribute('aria-pressed', String(Boolean(s.bestFit)));
    q('[data-act=copy]').innerHTML = copiedT ? `${IC.tick}<span>${esc(t.copied)}</span>` : `<span>${esc(t.copy)}</span>`;
    q('[data-act=close]').setAttribute('aria-label', t.close);
  }
  function textToCopy() {
    const f = openId && find(openId);
    if (!f) return '';
    const { G, s } = f;
    const t = T();
    return copyText({
      garment: gName(G.garment), shop: s.shopName, date: dText(s), unit,
      rows: s.sizes.map((z) => ({ label: fName(G.garment, z.field), value: showValue(z.value, s.unit, unit) })),
      unitWords: { in: t.inWord, cm: t.cmWord },
    });
  }

  function openSheet(id, instant = false) {
    if (!find(id)) return;
    openId = id;
    clearTimeout(copiedT);
    copiedT = 0;
    opener = document.activeElement && view.contains(document.activeElement) ? document.activeElement : null;
    sheet.hidden = false;
    const quick = instant || calm();
    if (quick) { sheet.style.transition = 'none'; dim.style.transition = 'none'; }
    renderSheet();
    sheet.scrollTop = 0;
    void sheet.offsetWidth;
    layer.classList.add('sz-open');
    sheet.classList.add('sz-on');
    view.inert = true;
    if (quick) requestAnimationFrame(() => { sheet.style.transition = ''; dim.style.transition = ''; });
    setTimeout(() => { if (openId === id) sheet.focus({ preventScroll: true }); }, quick ? 0 : 60);
  }
  function closeSheet() {
    if (!openId) return;
    openId = null;
    clearTimeout(copiedT);
    copiedT = 0;
    sheet.classList.remove('sz-on');
    sheet.style.removeProperty('--dy');
    layer.classList.remove('sz-open');
    view.inert = false;
    setTimeout(() => { if (!openId) sheet.hidden = true; }, calm() ? 0 : 340);
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }

  // Drag the handle down to close (as the Order screen's sheets).
  const grab = q('.sz-grab');
  let y0 = null;
  let t0 = 0;
  let dy = 0;
  grab.addEventListener('pointerdown', (e) => { y0 = e.clientY; t0 = performance.now(); dy = 0; sheet.classList.add('sz-drag'); grab.setPointerCapture(e.pointerId); });
  grab.addEventListener('pointermove', (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); sheet.style.setProperty('--dy', `${dy}px`); });
  const dragEnd = () => {
    if (y0 === null) return;
    const v = dy / Math.max(1, performance.now() - t0);
    y0 = null;
    sheet.classList.remove('sz-drag');
    if (dy > 70 || v > 0.5) closeSheet(); else sheet.style.removeProperty('--dy');
  };
  grab.addEventListener('pointerup', dragEnd);
  grab.addEventListener('pointercancel', dragEnd);
  dim.addEventListener('click', closeSheet);

  function onKey(e) {
    if (!openId) return;
    if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
    if (e.key === 'Tab') { // keep focus inside the open sheet
      const f = [...sheet.querySelectorAll('button')].filter((b) => b.offsetParent !== null);
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (i === f.length - 1 || i === -1)) { e.preventDefault(); f[0].focus(); }
    }
  }
  document.addEventListener('keydown', onKey);

  /* ---------- taps ---------- */
  async function togglePin() {
    const f = openId && find(openId);
    if (!f) return;
    const { G, s } = f;
    const was = G.sets.map((x) => [x.id, x.bestFit]);
    const on = !s.bestFit;
    flip(() => {
      G.sets.forEach((x) => { x.bestFit = on && x.id === s.id; });
      reorder(G);
      renderList();
    });
    renderSheet();
    try {
      const res = await ctx.api('/api/me/best-fit', { method: 'PUT', body: { garment: G.garment, setId: on ? s.id : null } });
      if (dead) return;
      if (res && Array.isArray(res.garments)) {
        data = res;
        renderList();
        renderSheet();
      }
    } catch {
      if (dead) return;
      const back = new Map(was);
      flip(() => { G.sets.forEach((x) => { x.bestFit = back.get(x.id) ?? false; }); reorder(G); renderList(); });
      renderSheet();
      const pin = q('[data-act=pin]');
      pin.setAttribute('title', T().pinFailed);
    }
  }

  view.addEventListener('click', (e) => {
    const row = e.target.closest('.sz-srow');
    if (row) { openSheet(row.dataset.set); return; }
    if (e.target.closest('[data-act=retry]')) load();
  });
  sheet.addEventListener('click', (e) => {
    const u = e.target.closest('[data-unit]');
    if (u) { unit = u.dataset.unit === 'cm' ? 'cm' : 'in'; renderSheet(); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'close') closeSheet();
    else if (a === 'copy') {
      writeClip(textToCopy());
      clearTimeout(copiedT);
      copiedT = setTimeout(() => { copiedT = 0; renderSheet(); }, 1600);
      renderSheet();
    } else if (a === 'pin') togglePin();
  });

  /* ---------- language ---------- */
  function render() {
    const hi = lang === 'hi';
    view.classList.toggle('sz-hi', hi);
    layer.classList.toggle('sz-hi', hi);
    view.lang = lang;
    layer.lang = lang;
    $('.sz-ttl').textContent = T().title;
    renderList();
    if (openId) renderSheet();
  }
  const offLang = typeof ctx.onLang === 'function' ? ctx.onLang((l) => { lang = l === 'hi' ? 'hi' : 'en'; render(); }) : null;

  /* ---------- load ---------- */
  function enter() {
    if (calm()) return;
    view.classList.remove('sz-enter');
    void view.offsetWidth;
    view.classList.add('sz-enter');
    setTimeout(() => view.classList.remove('sz-enter'), 900);
  }
  async function load() {
    state = 'loading';
    clearTimeout(loadingT);
    loadingT = setTimeout(() => { if (state === 'loading') { loadingT = -1; renderList(); } }, 450); // only a slow load says anything
    render();
    try {
      const res = await ctx.api('/api/me/sizes');
      if (dead) return;
      data = { garments: Array.isArray(res?.garments) ? res.garments : [] };
      state = 'ready';
    } catch (err) {
      if (dead) return;
      // The session ended: sign in again and come back here.
      if (err?.status === 401) { clearTimeout(loadingT); ctx.signInAgain?.(); return; }
      state = 'error';
    }
    clearTimeout(loadingT);
    loadingT = 0;
    render();
    enter();
  }
  load();

  return {
    unmount() {
      dead = true;
      clearTimeout(copiedT);
      clearTimeout(loadingT);
      document.removeEventListener('keydown', onKey);
      if (typeof offLang === 'function') offLang();
      view.inert = false;
      view.remove();
      layer.remove();
    },
    /** For checks and screenshots: open a set's sheet, read the copy text, reload. */
    open: (id) => openSheet(id, true),
    close: closeSheet,
    copyText: textToCopy,
    reload: load,
  };
}
