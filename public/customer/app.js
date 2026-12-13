// tapetalk for customers: the shell. One page for every customer address:
//   /  (on the customer host) and /me     Welcome
//   /me/sign-in                           phone number, then the one-time code
//   /me/orders                            Orders (tab 1)           needs sign-in
//   /me/order/<id>                        one order, from Orders   needs sign-in
//   /r/<token>                            one order, from the WhatsApp receipt (no sign-in)
//   /me/sizes                             My sizes (tab 2)         needs sign-in
//   /me/tailors, /me/tailor/<id>          Find a tailor, a tailor's page
//
// The shell owns the phone frame, the language pill, the bottom tab bar, history (the phone's
// back button works between screens) and the signed-in state. Each screen is a module with
// mount(container, ctx) -> { unmount() }; ctx is described in ctxFor() below.
import { WORDS } from './words.js';
import { api } from './api.js';
import { watchDom, swapDom } from '../forms.js';

const local = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } },
};
// The same key as the tailor app, so one choice holds on both.
let lang = (local.get('tt.lang') || '').startsWith('hi') ? 'hi' : 'en';
const T = () => WORDS[lang];
const Q0 = new URLSearchParams(location.search);
if (Q0.get('lang') === 'hi' || Q0.get('lang') === 'en') lang = Q0.get('lang');

const IC = {
  sbar: '<svg viewBox="0 0 66 13" fill="currentColor"><rect x="0" y="8" width="3" height="5" rx="1"/><rect x="5" y="6" width="3" height="7" rx="1"/><rect x="10" y="3.5" width="3" height="9.5" rx="1"/><rect x="15" y="1" width="3" height="12" rx="1"/><path d="M31 3.2a9 9 0 0 1 11.6 0l-1.5 1.6a6.8 6.8 0 0 0-8.6 0zM33.6 6a5.3 5.3 0 0 1 6.4 0l-1.6 1.6a3 3 0 0 0-3.2 0zM36.8 9.5l1.6 1.7-1.6 1.6-1.6-1.6z"/><rect x="45.5" y=".8" width="18" height="11.4" rx="3.3" fill="none" stroke="currentColor" stroke-opacity=".4"/><rect x="47.5" y="2.8" width="14" height="7.4" rx="1.8"/><rect x="64.6" y="4.4" width="1.4" height="4.2" rx=".7" fill-opacity=".45"/></svg>',
  orders: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4.6" width="14" height="16.4" rx="2.6"/><rect x="9" y="2.8" width="6" height="3.6" rx="1.2"/><path d="M8.7 11h6.6M8.7 14.4h6.6M8.7 17.8h3.8"/></svg>',
  tape: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="9" cy="8" rx="6.5" ry="3.3"/><ellipse cx="9" cy="8" rx="2.3" ry="1.15"/><path d="M2.5 8v5.4c0 1.8 2.9 3.3 6.5 3.3H21.5v-4H15.5V8"/><path d="M17.6 16.7v-1.6M19.6 16.7v-1.6"/></svg>',
};

/* ---------- the routes ---------- */
const ROUTES = [
  { re: /^\/(?:me\/?)?$/, name: 'welcome', load: () => import('./welcome.js') },
  { re: /^\/me\/sign-in\/?$/, name: 'signin', load: () => import('./welcome.js') },
  { re: /^\/me\/orders\/?$/, name: 'orders', me: true, nav: 'orders', load: () => import('./orders.js') },
  { re: /^\/me\/order\/([0-9a-fA-F-]{36})\/?$/, name: 'order', me: true, load: () => import('./order.js') },
  { re: /^\/r\/([A-Za-z0-9_-]{32,64})\/?$/, name: 'receipt', load: () => import('./order.js') },
  { re: /^\/me\/sizes\/?$/, name: 'sizes', me: true, nav: 'sizes', load: () => import('./sizes.js') },
  { re: /^\/me\/tailors\/?$/, name: 'tailors', load: () => import('./tailors.js') },
  { re: /^\/me\/tailor\/([A-Za-z0-9_-]{1,80})\/?$/, name: 'tailor', load: () => import('./tailors.js') },
];
const routeOf = (path) => {
  for (const r of ROUTES) {
    const m = r.re.exec(path);
    if (m) return { ...r, params: m.slice(1) };
  }
  return null;
};

/* ---------- the shell ---------- */
document.getElementById('app').innerHTML = `<div class="fit"><div class="device"><div class="screen">
  <div class="sbar" aria-hidden="true"><span>9:41</span>${IC.sbar}</div>
  <div class="vhost"></div>
  <nav class="nav" hidden>
    <button class="nb" type="button" data-tab="orders">${IC.orders}<span></span></button>
    <button class="nb" type="button" data-tab="sizes">${IC.tape}<span></span></button>
  </nav>
  <div class="home" aria-hidden="true"></div>
</div></div></div>`;
const screen = document.querySelector('.screen');
const vhost = document.querySelector('.vhost');
const nav = document.querySelector('.nav');
const pill = document.createElement('button');
pill.type = 'button';
pill.className = 'lang';

// A framed phone on a desktop browser, the full screen on a phone (as the prototypes).
function frame() {
  const f = Q0.has('frame') ? Q0.get('frame') !== '0' : innerWidth >= 500;
  document.body.classList.toggle('framed', f);
  document.body.classList.toggle('only', !f);
  document.documentElement.style.setProperty('--s', Math.max(0.4, Math.min(1, (innerHeight - 32) / 872)).toFixed(3));
}
addEventListener('resize', frame);
frame();

/* ---------- language ---------- */
const langSubs = new Set();
function applyLang() {
  const t = T();
  document.documentElement.lang = lang;
  document.body.classList.toggle('hi', lang === 'hi');
  pill.textContent = t.other;
  pill.lang = lang === 'hi' ? 'en' : 'hi';
  pill.classList.toggle('latin', lang === 'hi');
  pill.setAttribute('aria-label', t.otherLabel);
  nav.setAttribute('aria-label', t.tabs);
  for (const b of nav.querySelectorAll('.nb')) b.querySelector('span').textContent = t.nav[b.dataset.tab];
}
function setLang(next) {
  lang = next === 'hi' ? 'hi' : 'en';
  local.set('tt.lang', lang);
  applyLang();
  for (const cb of [...langSubs]) { try { cb(lang); } catch (err) { console.error(err); } }
  try { swapDom(vhost.parentElement || vhost, lang); } catch { /* display only */ }
  voice?.langChanged(lang);
}
pill.addEventListener('click', () => {
  setLang(lang === 'en' ? 'hi' : 'en');
  if (pill.isConnected) pill.focus({ preventScroll: true });
});

// The pill goes where the screen left an empty <span data-lang-slot>; screens that redraw
// keep it, because it is put back whenever the slot appears again.
function placePill() {
  const slot = vhost.querySelector('[data-lang-slot]');
  if (!slot) { if (pill.isConnected) pill.remove(); return; }
  if (pill.parentNode !== slot) slot.append(pill);
}
new MutationObserver(placePill).observe(vhost, { childList: true, subtree: true });
// Names, places and notes people typed show in the app's language (../forms.js).
watchDom(vhost.parentElement || vhost, () => lang);

/* ---------- voice mode (public/customer/voice.js) ---------- */
// Loaded after the first screen, and only when the server has it on and the address has no
// ?agent=0; otherwise there is no button and the app is exactly as without it. The wave button
// sits bottom centre: in the middle of the tab bar, or in its own bar on screens without one.
// ?brain=off keeps voice mode but makes no calls to the server's agent.
let voice = null;
// The server says voiceAgent: true when the agent is on, and leaves the field out when it is off.
const agentOff = (c) => !c || c.voiceAgent !== true;
async function loadVoice() {
  if (Q0.get('agent') === '0') return;
  let cfg = null;
  try { cfg = await api('/api/config'); } catch { return; }
  if (agentOff(cfg)) return;
  try {
    const { createVoice } = await import('./voice.js');
    voice = createVoice({
      go, back, setLang, screen, vhost, nav,
      get lang() { return lang; },
      get signedIn() { return Boolean(me); },
    }, cfg, { brain: Q0.get('brain') !== 'off' });
  } catch (err) { console.error(err); }
}

/* ---------- signed in? ---------- */
let me = null; // { phone }
async function loadMe() {
  try { me = (await api('/api/me')).me; } catch { me = null; }
  if (me?.phone) local.set('tt.mePhone', me.phone);
}

/* ---------- moving between screens ---------- */
let current = null; // { route, view, container }
let idx = history.state?.idx ?? 0;
if (history.state?.idx === undefined) history.replaceState({ idx }, '', location.href);

function go(path, { replace = false } = {}) {
  if (replace) history.replaceState({ idx }, '', path);
  else { idx += 1; history.pushState({ idx }, '', path); }
  render(replace ? null : 'fwd');
}
function back(fallback = '/me') {
  if (idx > 0) history.back();
  else go(fallback, { replace: true });
}
addEventListener('popstate', (e) => {
  const to = e.state?.idx ?? 0;
  const dir = to < idx ? 'back' : 'fwd';
  idx = to;
  render(dir);
});
// Plain links inside the app move without a page load.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || !routeOf(url.pathname)) return;
  e.preventDefault();
  go(url.pathname + url.search);
});
nav.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b || b.classList.contains('on')) return;
  go(b.dataset.tab === 'orders' ? '/me/orders' : '/me/sizes', { replace: true });
});

function ctxFor(route) {
  return {
    get lang() { return lang; },
    onLang(cb) { langSubs.add(cb); return () => langSubs.delete(cb); },
    go,
    back,
    api,
    get signedIn() { return Boolean(me); },
    get phone() { return me?.phone ?? null; },
    get query() { return new URLSearchParams(location.search); },
    params: route.params,
    route: route.name,
    // Bottom sheets go inside the phone screen, so they stay in the frame on a desktop.
    sheetHost: screen,
    layer: screen,
    nav,
    /** After sign-in or sign-out. */
    setMe(next) { me = next; if (next?.phone) local.set('tt.mePhone', next.phone); },
    lastPhone: () => local.get('tt.mePhone'),
    /** The session ended (401): to sign-in, which comes back to this same page. */
    signInAgain() {
      if (current?.route !== route) return;
      me = null;
      go(`/me/sign-in?next=${encodeURIComponent(location.pathname + location.search)}&again=1`, { replace: true });
    },
    async signOut() {
      try { await api('/api/me/logout', { method: 'POST' }); } catch { /* signed out here anyway */ }
      me = null;
      go('/me', { replace: true });
    },
  };
}

let turn = 0;
async function render(dir) {
  const my = ++turn;
  let route = routeOf(location.pathname);
  if (!route) { history.replaceState({ idx }, '', '/me'); route = routeOf('/me'); }
  if (route.me && !me) {
    const next = location.pathname + location.search;
    history.replaceState({ idx }, '', `/me/sign-in?next=${encodeURIComponent(next)}`);
    route = routeOf('/me/sign-in');
  }
  let mod;
  try {
    mod = await route.load();
  } catch (err) {
    console.error(err);
    return;
  }
  if (my !== turn) return;
  if (current) {
    for (const cb of [...langSubs]) langSubs.delete(cb);
    try { current.view?.unmount?.(); } catch (err) { console.error(err); }
    // Sheets a screen put into the phone screen leave with it.
    for (const el of [...screen.children]) if (![vhost, nav].includes(el) && !el.matches('.sbar,.home,.vbar,.vstrip')) el.remove();
  }
  const container = document.createElement('div');
  container.className = 'vroot';
  container.style.cssText = 'position:absolute;inset:0';
  vhost.replaceChildren(container);
  nav.hidden = !route.nav;
  nav.inert = false;
  for (const b of nav.querySelectorAll('.nb')) {
    const on = b.dataset.tab === route.nav;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  vhost.classList.remove('fwd', 'back');
  if (dir && !matchMedia('(prefers-reduced-motion: reduce)').matches) { void vhost.offsetWidth; vhost.classList.add(dir); }
  const view = mod.mount(container, ctxFor(route));
  current = { route, view, container };
  placePill();
  voice?.routed();
  window.scrollTo(0, 0);
}

applyLang();
await loadMe();
render(null);
loadVoice();
