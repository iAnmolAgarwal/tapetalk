// Rating and ranking maths (plan 7.3). Pure functions, no database, so the server and
// the tests (and later the directory pages) share one definition.
//
// Lives in src/server for now because src/core belongs to the tailor-app lane; it can
// move to src/core/rank.js unchanged.

export const WEIGHTS = { fit: 0.4, onTime: 0.4, experience: 0.2 };
/** A new tailor is sorted as if they already had five ratings of 4.0. */
export const PRIOR = { count: 5, stars: 4.0 };
/** "New" tag below this many ratings. */
export const NEW_BELOW = 3;
/** Price band ("Usually ₹450 to ₹700") needs this many priced, delivered orders. */
export const PRICE_MIN_ORDERS = 5;
/** On time is shown as "9 of 10" below this many orders, as a percentage from it. */
export const PERCENT_FROM = 20;

const IST_MS = 5.5 * 60 * 60 * 1000;

/** The calendar date (YYYY-MM-DD) in India for a server timestamp. */
export function istDate(iso) {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Date(t + IST_MS).toISOString().slice(0, 10);
}

const isStar = (v) => Number.isInteger(v) && v >= 1 && v <= 5;

/** Stars for one garment of one order: 0.4 fit + 0.4 on-time stars + 0.2 experience. */
export function stars({ fit, onTime, experience }) {
  if (!isStar(fit) || !isStar(experience) || typeof onTime !== 'boolean') throw new Error('fit and experience 1 to 5, onTime true or false');
  const onTimeStars = onTime ? 5 : 1;
  return Math.round((WEIGHTS.fit * fit + WEIGHTS.onTime * onTimeStars + WEIGHTS.experience * experience) * 1000) / 1000;
}

/** One order's score as shown: the average of its fit and service stars. */
export function orderStars(fit, service) {
  if (!isStar(fit) || !isStar(service)) throw new Error('fit and service 1 to 5');
  return (fit + service) / 2;
}

/** Sort key: (sum of stars + 5 x 4.0) / (count + 5). */
export function sortScore(starsSum, count) {
  return (starsSum + PRIOR.count * PRIOR.stars) / (count + PRIOR.count);
}

/** The plain average that is shown, or null with no ratings. */
export function shownRating(starsSum, count) {
  return count > 0 ? Math.round((starsSum / count) * 10) / 10 : null;
}

/**
 * On time, per order: the ready date (server clock at the Ready tap, Indian date) is on
 * or before the first promised date, and the customer did not answer no.
 * Returns null when there is no promised date (left out) or no ready time.
 */
export function onTime({ promisedDate, readyAt, customerSaid = null }) {
  if (!promisedDate || !readyAt) return null;
  const ready = istDate(readyAt);
  if (!ready) return null;
  if (customerSaid === false) return false;
  return ready <= promisedDate;
}

/** Linear-interpolated percentile of a sorted list (p from 0 to 1). */
export function percentile(sorted, p) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const round10 = (v) => Math.round(v / 10) * 10;

/** { p25, p75, count }: p25/p75 are null below PRICE_MIN_ORDERS priced orders. Rounded to ₹10. */
export function priceBand(prices) {
  const list = prices.filter((p) => typeof p === 'number' && Number.isFinite(p) && p > 0).sort((a, b) => a - b);
  if (list.length < PRICE_MIN_ORDERS) return { p25: null, p75: null, count: list.length };
  return { p25: round10(percentile(list, 0.25)), p75: round10(percentile(list, 0.75)), count: list.length };
}

/** "9 of 10" below 20 orders, "92%" from 20. Null with no counted orders. */
export function onTimeLabel(onTimeCount, total) {
  if (!total) return null;
  return total < PERCENT_FROM ? `${onTimeCount} of ${total}` : `${Math.round((onTimeCount / total) * 100)}%`;
}

/**
 * The listing_stats rows for one shop from its public order rows.
 * rows: [{ garment, price, on_time, counted, stars, fit, experience }]
 * Returns one entry per garment plus garment '' for all garments together.
 */
export function shopStats(rows) {
  const groups = new Map([['', []]]);
  for (const r of rows) {
    groups.get('').push(r);
    if (!groups.has(r.garment)) groups.set(r.garment, []);
    groups.get(r.garment).push(r);
  }
  const out = [];
  for (const [garment, list] of groups) {
    const rated = list.filter((r) => r.counted && typeof r.stars === 'number');
    const band = priceBand(list.map((r) => r.price));
    out.push({
      garment,
      delivered: list.length,
      onTime: list.filter((r) => r.on_time === 1 || r.on_time === true).length,
      late: list.filter((r) => r.on_time === 0 || r.on_time === false).length,
      ratingCount: rated.length,
      starsSum: rated.reduce((a, r) => a + r.stars, 0),
      fitSum: rated.reduce((a, r) => a + r.fit, 0),
      experienceSum: rated.reduce((a, r) => a + r.experience, 0),
      priceP25: band.p25,
      priceP75: band.p75,
      pricedCount: band.count,
    });
  }
  return out;
}
