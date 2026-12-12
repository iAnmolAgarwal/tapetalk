// Two front doors by web address (src/server/doors.js): the tailor app on "-shop" / "shop."
// hosts and every unknown host, the customer app on CUSTOMER_HOST; /me everywhere, /shop on
// the customer host; and each door's own title, manifest and home-screen icon.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { doorFor, parseHosts, pageFor, hostOnly } from '../../src/server/doors.js';
import { startApp } from './helpers.js';

test('doorFor: shop hosts, customer hosts, everything else', () => {
  const C = ['tapetalk.duckdns.org'];
  assert.equal(doorFor('tapetalk.duckdns.org', C), 'customer');
  assert.equal(doorFor('TAPETALK.duckdns.org:443', C), 'customer');
  assert.equal(doorFor('tapetalk-shop.duckdns.org', C), 'shop');
  assert.equal(doorFor('shop.tapetalk.in', ['shop.tapetalk.in']), 'shop', 'a shop host wins even if listed');
  assert.equal(doorFor('tapetalk-shop.duckdns.org', ['tapetalk-shop.duckdns.org']), 'shop');
  assert.equal(doorFor('localhost:3000', C), 'shop');
  assert.equal(doorFor('192.168.1.20:3000', C), 'shop');
  assert.equal(doorFor('[::1]:3000', C), 'shop');
  assert.equal(doorFor('', C), 'shop');
  assert.equal(doorFor(undefined, C), 'shop');
  assert.equal(doorFor('example.com', C), 'shop', 'no customer host matches: the tailor app');
  assert.equal(doorFor('me.example.com', ['a.com', 'me.example.com']), 'customer');
});

test('parseHosts and hostOnly', () => {
  assert.deepEqual(parseHosts(''), ['tapetalk.duckdns.org']);
  assert.deepEqual(parseHosts(undefined), ['tapetalk.duckdns.org']);
  assert.deepEqual(parseHosts(' A.com , b.com:8443,,'), ['a.com', 'b.com']);
  assert.equal(hostOnly('Foo.COM.:80'), 'foo.com');
  assert.equal(hostOnly('[::1]:3000'), '[::1]');
});

test('pageFor: which app a path opens on each door', () => {
  assert.equal(pageFor('/', 'shop'), 'tailor');
  assert.equal(pageFor('/', 'customer'), 'customer');
  assert.equal(pageFor('/me', 'shop'), 'customer');
  assert.equal(pageFor('/me/orders', 'shop'), 'customer');
  assert.equal(pageFor('/me/order/abc', 'customer'), 'customer');
  assert.equal(pageFor('/shop', 'customer'), 'tailor');
  assert.equal(pageFor('/shop', 'shop'), 'tailor');
  assert.equal(pageFor('/meat', 'shop'), null);
  assert.equal(pageFor('/app.js', 'customer'), null);
});

let env;
before(async () => { env = await startApp({ customerHosts: ['tapetalk.duckdns.org', 'me.test'] }); });
after(() => env.close());

function get(path, host) {
  const u = new URL(env.base);
  return new Promise((resolve, reject) => {
    const r = request({ host: u.hostname, port: u.port, path, headers: { Host: host } }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    r.on('error', reject);
    r.end();
  });
}
const title = (html) => /<title>([^<]*)<\/title>/.exec(html)?.[1];
const meta = (html, name) => new RegExp(`<meta name="${name}" content="([^"]*)"`).exec(html)?.[1];
const link = (html, rel) => new RegExp(`<link rel="${rel}" href="([^"]*)"`).exec(html)?.[1];

test('the customer host opens the customer app at "/", with its own name, manifest and black icon', async () => {
  for (const host of ['tapetalk.duckdns.org', 'me.test:3000']) {
    const r = await get('/', host);
    assert.equal(r.status, 200);
    assert.equal(r.headers['x-tapetalk-door'], 'customer');
    assert.equal(title(r.body), 'tapetalk');
    assert.equal(meta(r.body, 'apple-mobile-web-app-title'), 'tapetalk');
    assert.equal(link(r.body, 'apple-touch-icon'), '/img/me-icon-180.png');
    assert.equal(link(r.body, 'manifest'), '/customer.webmanifest');
    assert.match(r.body, /\/customer\/app\.js/);
    assert.match(r.headers['content-security-policy'], /default-src 'self'/);
  }
  const m = JSON.parse((await get('/customer.webmanifest', 'tapetalk.duckdns.org')).body);
  assert.equal(m.name, 'tapetalk');
  assert.equal(m.start_url, '/');
  assert.equal(m.theme_color, '#FDF6EE');
  assert.ok(m.icons.some((i) => i.src === '/img/me-icon-512.png'));
  // The tailor app is still reachable there, at /shop, and installs to /shop.
  const shop = await get('/shop', 'tapetalk.duckdns.org');
  assert.equal(shop.headers['x-tapetalk-door'], 'shop');
  assert.equal(title(shop.body), 'tapetalk shop');
  assert.equal(JSON.parse((await get('/manifest.webmanifest', 'tapetalk.duckdns.org')).body).start_url, '/shop');
});

test('a shop host and an unknown host open the tailor app at "/" exactly as before', async () => {
  for (const host of ['tapetalk-shop.duckdns.org', 'localhost:3000', '10.0.0.5:3000', 'shop.example.in']) {
    const r = await get('/', host);
    assert.equal(r.headers['x-tapetalk-door'], 'shop', host);
    assert.equal(title(r.body), 'tapetalk shop');
    assert.equal(meta(r.body, 'apple-mobile-web-app-title'), 'tapetalk shop');
    assert.equal(link(r.body, 'apple-touch-icon'), '/img/icon-192.png');
    assert.equal(link(r.body, 'manifest'), '/manifest.webmanifest');
    assert.match(r.body, /src="\/app\.js"/);
  }
  const m = JSON.parse((await get('/manifest.webmanifest', 'tapetalk-shop.duckdns.org')).body);
  assert.equal(m.name, 'tapetalk shop');
  assert.equal(m.short_name, 'tapetalk shop');
  assert.equal(m.start_url, '/');
  // The customer app is at /me on every host, and installs to /me there.
  const me = await get('/me/orders', 'localhost:3000');
  assert.equal(me.headers['x-tapetalk-door'], 'customer');
  assert.equal(JSON.parse((await get('/customer.webmanifest', 'localhost:3000')).body).start_url, '/me');
});

test('both icons are real PNGs at the sizes the manifests name', async () => {
  for (const [file, size] of [['me-icon-180', 180], ['me-icon-192', 192], ['me-icon-512', 512], ['icon-192', 192], ['icon-512', 512]]) {
    const res = await fetch(`${env.base}/img/${file}.png`);
    assert.equal(res.status, 200, file);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.equal(buf.subarray(1, 4).toString(), 'PNG', file);
    assert.equal(buf.readUInt32BE(16), size, file);
  }
});
