import { HttpError, normalizePhone, parseOrder, GARMENTS } from './validate.js';

// Each route: [method, pattern, handler(ctx)] where ctx = { params, query, body, store, config }.
// A handler returns [status, payload].
const ok = (payload) => [200, payload];

function phoneParam(raw) {
  const phone = normalizePhone(decodeURIComponent(raw));
  if (!phone) throw new HttpError(400, 'Phone must be 10 digits');
  return phone;
}

const routes = [
  ['GET', '/api/health', () => ok({ ok: true })],

  ['GET', '/api/config', ({ config }) =>
    ok({
      shopName: config.shopName,
      speech: config.elevenLabsKey ? 'elevenlabs' : 'browser',
      optionalKeys: { ELEVENLABS_API_KEY: Boolean(config.elevenLabsKey) },
    })],

  ['POST', '/api/orders', ({ body, store }) => [201, store.createOrder(parseOrder(body))]],

  ['GET', '/api/orders', ({ query, store }) => {
    const limit = Math.min(Math.max(parseInt(query.get('limit') ?? '20', 10) || 20, 1), 200);
    return ok(store.recentOrders(limit));
  }],

  ['GET', '/api/orders/:id', ({ params, store }) => {
    const order = /^\d+$/.test(params.id) ? store.getOrder(Number(params.id)) : null;
    if (!order) throw new HttpError(404, 'Order not found');
    return ok(order);
  }],

  ['PUT', '/api/orders/:id', ({ params, body, store }) => {
    const id = /^\d+$/.test(params.id) ? Number(params.id) : null;
    if (!id || !store.getOrder(id)) throw new HttpError(404, 'Order not found');
    return ok(store.updateOrder(id, parseOrder(body)));
  }],

  ['GET', '/api/customers/:phone/last', ({ params, query, store }) => {
    const garment = query.get('garment');
    if (!GARMENTS.includes(garment)) throw new HttpError(400, `garment query must be one of: ${GARMENTS.join(', ')}`);
    const order = store.lastOrder(phoneParam(params.phone), garment);
    if (!order) throw new HttpError(404, 'No earlier order for this garment');
    return ok(order);
  }],

  ['GET', '/api/customers/:phone', ({ params, store }) => {
    const customer = store.getCustomer(phoneParam(params.phone));
    if (!customer) throw new HttpError(404, 'Customer not found');
    return ok(customer);
  }],
];

const compiled = routes.map(([method, pattern, handler]) => ({
  method,
  handler,
  regex: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`),
}));

export function matchRoute(method, pathname) {
  let pathMatched = false;
  for (const r of compiled) {
    const m = r.regex.exec(pathname);
    if (!m) continue;
    pathMatched = true;
    if (r.method === method) return { handler: r.handler, params: { ...m.groups } };
  }
  return pathMatched ? { methodNotAllowed: true } : null;
}
