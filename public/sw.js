// The app shell for when the phone has no connection.
//
// Network first, always: every request goes to the server as usual, and the copy kept here is
// used only when the network fails. So a new deploy is what the phone gets on its next load,
// and a stale shell can never stand in for a live server. /api/ answers are never kept, and
// neither are customer pages, cross-site requests, non-GET requests or ranged (audio) requests.
//
// This worker belongs to the tailor app only. The tailor app's page is kept under the address it
// opens at: "/" on the shop host, "/shop" on the customer host (both are kept when both are the
// tailor app). The customer app (/me..., /r/..., and "/" on the customer host) is never answered
// from here: its addresses and files are left to the browser, and a page the server marks as the
// customer door (X-Tapetalk-Door: customer) is never kept, so it can never open half-loaded offline.
//
// VERSION names the cache; a new version deletes the old caches when it takes over.
const VERSION = 'tapetalk-shell-9';

// The tailor app's page addresses, and the key each is kept under.
const PAGES = { '/': '/', '/index.html': '/', '/shop': '/shop', '/shop/': '/shop' };
const isCustomerDoor = (res) => res.headers?.get?.('X-Tapetalk-Door') === 'customer';

// Files the shell needs to open with no connection, fetched once at install.
const SHELL = [
  '/', '/shop', '/styles.css', '/app.js', '/speech.js', '/flat.js', '/forms.js', '/pcm-worklet.js', '/manifest.webmanifest',
  '/favicon.svg', '/icon.svg', '/img/hero.webp', '/img/logo.svg', '/img/icon-192.png', '/img/icon-512.png',
  '/tailor/art.js', '/tailor/auth.js', '/tailor/clips.js', '/tailor/entry.js', '/tailor/measure-view.js',
  '/tailor/pages.js', '/tailor/slip.js', '/tailor/store.js', '/tailor/sync.js',
  '/tailor/ui.js', '/tailor/voice-pill.js', '/tailor/words.js', '/tailor/wrap-view.js', '/vendor/qr.js',
  '/voice/driver.js', '/voice/actions.js', '/voice/say.js', '/voice/noise.js',
  '/core/card.js', '/core/dates.js', '/core/echo.js', '/core/garments.js', '/core/message.js',
  '/core/mishear.js', '/core/numbers.js', '/core/order.js', '/core/parse.js', '/core/pcm.js',
  '/core/phonewords.js', '/core/session.js', '/core/settle.js', '/core/speakplan.js',
  '/core/transcript.js', '/core/wrapvoice.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // One missing file must not stop the rest (or the install).
    await Promise.all(SHELL.map(async (path) => {
      try {
        const res = await fetch(new Request(path, { cache: 'no-store' }));
        if (res.ok && !isCustomerDoor(res)) await cache.put(path, res);
      } catch { /* offline at install: picked up on the next load */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});

function keep(request) {
  if (request.method !== 'GET' || request.headers.has('range')) return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/r/') || url.pathname.startsWith('/c/')) return false;
  if (url.pathname === '/me' || url.pathname.startsWith('/me/') || url.pathname.startsWith('/customer/')) return false;
  if (url.pathname === '/customer.webmanifest' || url.pathname.startsWith('/img/me-icon')) return false;
  // The app is one page, at '/' or '/shop': other page addresses are left to the browser.
  if (request.mode === 'navigate') return Object.hasOwn(PAGES, url.pathname);
  return url.pathname !== '/sw.js';
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!keep(request)) return; // the browser handles it as if there were no worker
  event.respondWith((async () => {
    const url = new URL(request.url);
    // The page (with or without a query) is kept as '/' or '/shop'; files by their path.
    const key = request.mode === 'navigate' ? PAGES[url.pathname] : url.pathname;
    try {
      // The server marks every file no-cache, so this is a fresh copy whenever the network works.
      const res = await fetch(request);
      // "/" on the customer host is the customer app: hand it over, keep nothing, and drop a
      // tailor shell kept under "/" so it can never stand in for the customer page.
      if (request.mode === 'navigate' && isCustomerDoor(res)) {
        event.waitUntil(caches.open(VERSION).then((c) => c.delete?.(key)).catch(() => {}));
        return res;
      }
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        event.waitUntil(caches.open(VERSION).then((c) => c.put(key, copy)).catch(() => {}));
      }
      return res;
    } catch (err) {
      const hit = await caches.match(key, { cacheName: VERSION });
      if (hit) return hit;
      throw err;
    }
  })());
});
