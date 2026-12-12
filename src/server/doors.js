// Two front doors on one server, chosen by the web address the visitor typed.
//
// - The tailor app ("shop" door): any host whose first label ends in "-shop" or that starts
//   with "shop." (tapetalk-shop.duckdns.org, shop.example.in), and every host that is not a
//   customer host (localhost, a plain IP address, an unknown name). "/" is the tailor app.
// - The customer app ("customer" door): a host listed in CUSTOMER_HOST (comma-separated;
//   default "tapetalk.duckdns.org"). "/" is the customer app and the tailor app is at "/shop".
//
// On every host the customer app is also at /me (and /me/...), and /r/<token> receipt links
// open the customer order page.

export const DEFAULT_CUSTOMER_HOSTS = ['tapetalk.duckdns.org'];

/** "a.com, B.com:443" -> ['a.com', 'b.com']. Empty or unset -> the default list. */
export function parseHosts(value) {
  const list = String(value ?? '').split(',').map((h) => hostOnly(h)).filter(Boolean);
  return list.length ? list : [...DEFAULT_CUSTOMER_HOSTS];
}

/** The host name without port, lower case. "" for nothing usable. */
export function hostOnly(raw) {
  let h = String(raw ?? '').trim().toLowerCase();
  if (!h) return '';
  if (h.startsWith('[')) return h.slice(0, h.indexOf(']') + 1); // IPv6 literal
  const colon = h.lastIndexOf(':');
  if (colon > -1 && /^\d+$/.test(h.slice(colon + 1))) h = h.slice(0, colon);
  return h.replace(/\.$/, '');
}

/** 'shop' or 'customer' for a Host header value. */
export function doorFor(host, customerHosts = DEFAULT_CUSTOMER_HOSTS) {
  const h = hostOnly(host);
  if (!h) return 'shop';
  const first = h.split('.')[0];
  if (first.endsWith('-shop') || h.startsWith('shop.')) return 'shop';
  return customerHosts.includes(h) ? 'customer' : 'shop';
}

/**
 * Which page a GET for this path is on this door:
 *   'tailor'   the tailor app's page (public/index.html)
 *   'customer' the customer app's page (public/customer/index.html)
 *   null       not a page of either app (a file, an API route, something else)
 */
export function pageFor(pathname, door) {
  if (pathname === '/me' || pathname.startsWith('/me/')) return 'customer';
  if (pathname === '/' || pathname === '/index.html') return door === 'customer' ? 'customer' : 'tailor';
  if (pathname === '/shop' || pathname === '/shop/') return 'tailor';
  return null;
}
