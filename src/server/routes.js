import { HttpError, normalizePhone, parseOrder, GARMENTS } from './validate.js';
import { sessionCookie, clearCookie, clientAddress } from './auth.js';
import { cardId, parseCard } from './cards.js';
import { originOf, shopReply } from './messages.js';
import { meCookie, clearMeCookie } from './customer-auth.js';

// Each route: [method, pattern, handler(ctx), options] where
// ctx = { params, query, body, store, config, req, app } and app = { shops, cards, sessions, limiter }.
// A handler returns [status, payload] or [status, payload, headers], and may be async.
// options.legacy marks the Round 2 open routes; they answer only while
// config.legacyOpenRoutes is on (LEGACY_OPEN_ROUTES=on; default off).
// options.shop marks routes that need a signed-in shop; ctx.shop is then set from the session.
// options.link marks customer-link routes (/api/r/:token...): the token is the only key.
// options.bodyLimit raises the 100 KB body limit for one route.
// Every GET must be read only (test/server/get-safe.test.js runs all of them).
const ok = (payload) => [200, payload];
// An answer with user-entered text also carries its cached English and Hindi forms (forms.js).
const okF = (app, payload) => ok(app.forms ? app.forms.attach(payload) : payload);
// A save queues the new names and notes for their forms. Never fails or slows the save.
const wantForms = (app, items) => { try { app.forms?.want(items); } catch { /* display only */ } };
const LEGACY = { legacy: true };
const SHOP = { shop: true };
const LINK = { link: true };
const ME = { me: true };

// The helpers' modules (customer sizes, the tailor directory) load on first use.
async function lazy(name) {
  try {
    return await import(name);
  } catch (err) {
    console.error(err);
    throw new HttpError(503, 'This part is not ready on this server');
  }
}
const num = (v) => (v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const whereOf = (query) => ({ lat: num(query.get('lat')), lng: num(query.get('lng')), area: query.get('area') || null, all: query.get('all') === '1' });

function phoneParam(raw) {
  const phone = normalizePhone(raw);
  if (!phone) throw new HttpError(400, 'Phone must be 10 digits');
  return phone;
}

function cardParam(raw) {
  const id = cardId(raw);
  if (!id) throw new HttpError(404, 'Card not found');
  return id;
}

// Create and sign-in need a fresh sign-in code token for that phone (codes.js). Checked
// after the input is valid and before any PIN try is counted; used up only on success.
const VERIFY_FIRST = () => new HttpError(403, 'Verify your phone number first', { code: 'verify_phone' });

function codeGate(ctx, then = null) {
  return (phone) => {
    if (!ctx.app.codes.checkToken(ctx.body.codeToken, phone)) throw VERIFY_FIRST();
    then?.();
  };
}

function bodyPhone(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Body must be a JSON object');
  const phone = normalizePhone(body.phone);
  if (!phone) throw new HttpError(400, 'phone must be a 10-digit number');
  return phone;
}

function signedIn(shop, ctx, status, extra = {}) {
  const token = ctx.app.sessions.create(shop.id);
  return [status, { shop: ctx.app.shops.view(shop), ...extra },
    { 'Set-Cookie': sessionCookie(token, ctx.req, ctx.config.publicUrl) }];
}

const routes = [
  ['GET', '/api/health', () => ok({ ok: true })],

  ['GET', '/api/config', ({ config, app }) =>
    ok({
      shopName: config.shopName,
      speech: config.elevenLabsKey ? 'elevenlabs' : 'browser',
      bot: Boolean(config.whatsappEnabled),
      manualLinks: config.manualLinks,
      optionalKeys: { ELEVENLABS_API_KEY: Boolean(config.elevenLabsKey) },
      codeProvider: app.codes.sender.name,
      // The phone sends its trace lines to /api/client-log only when this is true (CLIENT_LOG=1).
      clientLog: Boolean(config.clientLog),
      // The voice agent (/api/agent) answers; the field is left out when it is off.
      ...(config.voiceAgent ? { voiceAgent: true } : {}),
    })],

  // ---- Shops and sign-in ----

  // A one-time code for this phone. With no delivery service (provider "none") the
  // answer carries the code itself, and the screen says that no SMS service is set up.
  // purpose 'signin' with no shop on the number (404 no_shop), or 'create' when the number
  // already has one (409 shop_exists), is refused before any code is made or sent.
  ['POST', '/api/auth/code', async (ctx) => {
    const addr = clientAddress(ctx.req);
    ctx.app.limiter.check('authCode', addr);
    const phone = bodyPhone(ctx.body);
    ctx.app.limiter.hit('authCode', addr);
    const purpose = ctx.body.purpose;
    if (purpose !== undefined && purpose !== 'signin' && purpose !== 'create') {
      throw new HttpError(400, 'purpose must be "signin" or "create"');
    }
    if (purpose === 'signin' && !ctx.app.shops.exists(phone)) {
      throw new HttpError(404, 'No shop found with this number', { code: 'no_shop' });
    }
    if (purpose === 'create' && ctx.app.shops.exists(phone)) {
      throw new HttpError(409, 'This number already has a shop', { code: 'shop_exists' });
    }
    return ok(await ctx.app.codes.request(phone));
  }],

  ['POST', '/api/auth/verify', (ctx) => {
    const phone = bodyPhone(ctx.body);
    // hasShop lets the screen say "no shop with this number" or "sign in instead". With
    // provider "none" the code proves little, so this is only as private as that.
    return ok({ ...ctx.app.codes.verify(phone, ctx.body.code), hasShop: ctx.app.shops.exists(phone) });
  }],

  ['POST', '/api/shops', async (ctx) => {
    const addr = clientAddress(ctx.req);
    ctx.app.limiter.check('createShop', addr);
    ctx.app.limiter.hit('createShop', addr);
    const shop = await ctx.app.shops.create(ctx.body, codeGate(ctx));
    ctx.app.codes.takeToken(ctx.body.codeToken, normalizePhone(ctx.body.phone));
    return signedIn(shop, ctx, 201);
  }],

  ['POST', '/api/shops/login', async (ctx) => {
    const addr = clientAddress(ctx.req);
    try {
      const shop = await ctx.app.shops.login(ctx.body, codeGate(ctx, () => ctx.app.limiter.check('loginFail', addr)));
      ctx.app.codes.takeToken(ctx.body.codeToken, normalizePhone(ctx.body.phone));
      return signedIn(shop, ctx, 200);
    } catch (err) {
      if (err.status === 401) ctx.app.limiter.hit('loginFail', addr);
      throw err;
    }
  }],

  // No session needed: an expired session still gets its cookie cleared.
  ['POST', '/api/shops/logout', (ctx) => {
    ctx.app.sessions.end(ctx.req);
    return [200, { ok: true }, { 'Set-Cookie': clearCookie(ctx.req, ctx.config.publicUrl) }];
  }],

  ['POST', '/api/demo/shop', async (ctx) => {
    const addr = clientAddress(ctx.req);
    ctx.app.limiter.check('demoShop', addr);
    ctx.app.limiter.hit('demoShop', addr);
    ctx.app.shops.removeExpired();
    const { shop, phone, pin } = await ctx.app.shops.createDemo();
    // The PIN is returned this once and never again.
    return signedIn(shop, ctx, 201, { phone, pin });
  }],

  ['GET', '/api/shop/me', ({ shop, app }) => okF(app, { shop: app.shops.view(shop) }), SHOP],

  ['PUT', '/api/shop/me', ({ shop, body, app }) => {
    const view = app.shops.update(shop, body);
    wantForms(app, app.forms?.collect(view) ?? []);
    return ok({ shop: view });
  }, SHOP],

  // ---- Card backups (shop id always from the session) ----

  ['GET', '/api/shop/cards', ({ shop, query, app }) => {
    const raw = query.get('since') ?? '0';
    if (!/^\d{1,15}$/.test(raw)) throw new HttpError(400, 'since must be a whole number');
    return okF(app, app.cards.pull(shop.id, Number(raw)));
  }, SHOP],

  ['PUT', '/api/shop/cards/:id', ({ shop, params, body, app }) => {
    const id = cardParam(params.id);
    const card = parseCard(id, body);
    const r = app.cards.put(shop.id, card);
    wantForms(app, app.forms?.ofCard(card) ?? []);
    return ok(r);
  }, SHOP],

  // ?rev=<n>: the rev the phone deletes. A card saved since with a higher rev is kept (409).
  ['DELETE', '/api/shop/cards/:id', ({ shop, params, query, app }) => {
    const id = cardParam(params.id);
    const raw = query.get('rev');
    if (raw !== null && !/^\d{1,10}$/.test(raw)) throw new HttpError(400, 'rev must be a whole number');
    const r = app.cards.remove(shop.id, id, raw === null ? null : Number(raw));
    if (!r) throw new HttpError(404, 'Card not found');
    if (!r.applied) return [409, { error: 'This card was changed on another phone', ...r }];
    app.photos.removeCard(shop.id, id);
    return ok({ ok: true, ...r });
  }, SHOP],

  // Cloth photos of a card (photos.js). The card must be this shop's and backed up first.
  ['PUT', '/api/shop/cards/:id/photos/:photo', ({ shop, params, body, app }) => {
    const id = cardParam(params.id);
    if (!app.cards.get(shop.id, id)) throw new HttpError(404, 'Card not found');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Body must be a JSON object');
    return ok(app.photos.put(shop.id, id, params.photo, body.image));
  }, { shop: true, bodyLimit: 3 * 1024 * 1024 }],

  ['GET', '/api/shop/cards/:id/photos/:photo', ({ shop, params, app }) => {
    const id = cardParam(params.id);
    const image = app.cards.get(shop.id, id) ? app.photos.get(shop.id, id, params.photo) : null;
    if (!image) throw new HttpError(404, 'Photo not found');
    return ok({ image });
  }, SHOP],

  ['DELETE', '/api/shop/cards/:id/photos/:photo', ({ shop, params, app }) => {
    const id = cardParam(params.id);
    if (!app.cards.get(shop.id, id)) throw new HttpError(404, 'Card not found');
    app.photos.remove(shop.id, id, params.photo);
    return ok({ ok: true });
  }, SHOP],

  // The receipt, Ready and Collected messages. Answers through shopReply() only.
  ['POST', '/api/shop/cards/:id/messages', async ({ shop, params, body, app, req, config }) => {
    const id = cardParam(params.id);
    return ok(shopReply(await app.messages.request(shop, id, body, originOf(req, config))));
  }, { shop: true, bodyLimit: 4 * 1024 * 1024 }],

  // ---- Customer links: the token in the path is the only key. GETs are read only. ----

  ['GET', '/api/r/:token', ({ params, app }) => okF(app, app.customerLinks.view(params.token)), LINK],
  ['GET', '/api/r/:token/state', ({ params, app }) => ok(app.customerLinks.state(params.token)), LINK],
  ['POST', '/api/r/:token/rating', ({ params, body, app }) => ok(app.customerLinks.rate(params.token, body)), LINK],
  ['POST', '/api/r/:token/paid', ({ params, app }) => ok(app.customerLinks.paid(params.token)), LINK],

  // ---- The customer app: sign in with a phone number and a code, then own orders. ----

  // Signed in? Answers { me: null } rather than 401, so the app can ask freely.
  ['GET', '/api/me', ({ app, req }) => {
    const me = app.customerSessions.customerFor(req);
    return ok({ me: me ? { phone: me.phone } : null });
  }],

  ['POST', '/api/me/code', async (ctx) => {
    const addr = clientAddress(ctx.req);
    ctx.app.limiter.check('authCode', addr);
    const phone = bodyPhone(ctx.body);
    ctx.app.limiter.hit('authCode', addr);
    return ok(await ctx.app.codes.request(phone));
  }],

  // The right code signs the customer in at once (no PIN for customers).
  ['POST', '/api/me/verify', (ctx) => {
    const phone = bodyPhone(ctx.body);
    const { token } = ctx.app.codes.verify(phone, ctx.body.code);
    ctx.app.codes.takeToken(token, phone);
    const me = ctx.app.customerSessions.ensure(phone);
    const session = ctx.app.customerSessions.create(me.id);
    return [200, { me: { phone } }, { 'Set-Cookie': meCookie(session, ctx.req, ctx.config.publicUrl) }];
  }],

  ['POST', '/api/me/logout', (ctx) => {
    ctx.app.customerSessions.end(ctx.req);
    return [200, { ok: true }, { 'Set-Cookie': clearMeCookie(ctx.req, ctx.config.publicUrl) }];
  }],

  ['GET', '/api/me/orders', ({ me, app }) => okF(app, app.customerLinks.listForPhone(me.phone)), ME],
  ['GET', '/api/me/orders/:id', ({ me, params, app }) => okF(app, app.customerLinks.viewOwn(me.phone, params.id)), ME],
  ['GET', '/api/me/orders/:id/state', ({ me, params, app }) => ok(app.customerLinks.stateOwn(me.phone, params.id)), ME],
  ['POST', '/api/me/orders/:id/rating', ({ me, params, body, app }) => ok(app.customerLinks.rateOwn(me.phone, params.id, body)), ME],
  ['POST', '/api/me/orders/:id/paid', ({ me, params, app }) => ok(app.customerLinks.paidOwn(me.phone, params.id)), ME],

  // My sizes (src/server/customer-sizes.js).
  ['GET', '/api/me/sizes', async ({ me, app }) => okF(app, (await lazy('./customer-sizes.js')).sizesForPhone(app, me.phone)), ME],
  ['PUT', '/api/me/best-fit', async ({ me, body, app }) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Body must be a JSON object');
    const mod = await lazy('./customer-sizes.js');
    return ok(await mod.setBestFit(app, me.phone, body.garment, body.setId ?? null) ?? { ok: true });
  }, ME],

  // Find a tailor (src/server/directory.js). Public: only what the pages show.
  ['GET', '/api/tailors', async ({ query, app }) => okF(app, (await lazy('./directory.js')).listShops(app, whereOf(query)))],
  ['GET', '/api/tailors/:id', async ({ params, query, app, req }) => {
    const me = app.customerSessions.customerFor(req);
    const page = (await lazy('./directory.js')).shopPage(app, params.id, { phone: me?.phone ?? null, ...whereOf(query) });
    if (!page) throw new HttpError(404, 'Tailor not found');
    return okF(app, page);
  }],

  // The English and Hindi forms of names and notes the phone shows (forms.js): what is cached
  // now; the rest is queued, so asking again later gets more. A shop or a customer session.
  ['POST', '/api/forms', ({ body, app, req }) => {
    if (!app.sessions.shopFor(req) && !app.customerSessions.customerFor(req)) throw new HttpError(401, 'Sign in first');
    const list = body?.texts;
    if (!Array.isArray(list) || list.length > 400) throw new HttpError(400, 'texts must be a list of up to 400');
    const items = list.map((t) => (typeof t === 'string' ? { text: t, kind: 'name' } : { text: t?.text, kind: t?.kind === 'note' ? 'note' : 'name' }))
      .filter((it) => typeof it.text === 'string' && it.text.length <= 300);
    if (!app.forms) return ok({ forms: {} });
    app.forms.want(items);
    return ok({ forms: app.forms.lookup(items.map((it) => it.text)) });
  }],

  // ---- LEGACY: Round 2 open routes, still used by the current tailor app. ----
  // Removed by turning LEGACY_OPEN_ROUTES off (and later deleted with the old tables).

  ['POST', '/api/orders', ({ body, store }) => [201, store.createOrder(parseOrder(body))], LEGACY],

  ['GET', '/api/orders', ({ query, store }) => {
    const limit = Math.min(Math.max(parseInt(query.get('limit') ?? '20', 10) || 20, 1), 200);
    return ok(store.recentOrders(limit));
  }, LEGACY],

  ['GET', '/api/orders/:id', ({ params, store }) => {
    const order = /^\d+$/.test(params.id) ? store.getOrder(Number(params.id)) : null;
    if (!order) throw new HttpError(404, 'Order not found');
    return ok(order);
  }, LEGACY],

  ['PUT', '/api/orders/:id', ({ params, body, store }) => {
    const id = /^\d+$/.test(params.id) ? Number(params.id) : null;
    if (!id || !store.getOrder(id)) throw new HttpError(404, 'Order not found');
    return ok(store.updateOrder(id, parseOrder(body)));
  }, LEGACY],

  ['GET', '/api/customers/:phone/last', ({ params, query, store }) => {
    const garment = query.get('garment');
    if (!GARMENTS.includes(garment)) throw new HttpError(400, `garment query must be one of: ${GARMENTS.join(', ')}`);
    const order = store.lastOrder(phoneParam(params.phone), garment);
    if (!order) throw new HttpError(404, 'No earlier order for this garment');
    return ok(order);
  }, LEGACY],

  ['GET', '/api/customers/:phone', ({ params, store }) => {
    const customer = store.getCustomer(phoneParam(params.phone));
    if (!customer) throw new HttpError(404, 'Customer not found');
    return ok(customer);
  }, LEGACY],
];

const compiled = routes.map(([method, pattern, handler, options = {}]) => ({
  method,
  pattern,
  handler,
  legacy: Boolean(options.legacy),
  shop: Boolean(options.shop),
  link: Boolean(options.link),
  me: Boolean(options.me),
  bodyLimit: options.bodyLimit ?? null,
  regex: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`),
}));

/** Every route that needs a shop session, as [method, pattern]. Used by tests. */
export const SHOP_ROUTES = compiled.filter((r) => r.shop).map((r) => [r.method, r.pattern]);

/** Every route with who may call it: 'shop', 'me' (a signed-in customer), 'link', 'legacy' or 'none' (public). Used by tests. */
export const ME_ROUTES = compiled.filter((r) => r.me).map((r) => [r.method, r.pattern]);
export const ROUTES = compiled.map((r) => ({
  method: r.method,
  pattern: r.pattern,
  access: r.shop ? 'shop' : r.me ? 'me' : r.link ? 'link' : r.legacy ? 'legacy' : 'none',
}));

function decodeParams(groups = {}) {
  const out = {};
  for (const [k, v] of Object.entries(groups)) {
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      throw new HttpError(400, 'Bad address');
    }
  }
  return out;
}

// With legacy off, legacy routes do not exist at all (404, not 405).
export function matchRoute(method, pathname, { legacy = true } = {}) {
  let pathMatched = false;
  for (const r of compiled) {
    if (r.legacy && !legacy) continue;
    const m = r.regex.exec(pathname);
    if (!m) continue;
    pathMatched = true;
    if (r.method === method) return { handler: r.handler, shop: r.shop, me: r.me, bodyLimit: r.bodyLimit, params: decodeParams(m.groups) };
  }
  return pathMatched ? { methodNotAllowed: true } : null;
}
