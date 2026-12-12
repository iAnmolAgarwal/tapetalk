// Well-known Bengaluru areas and their approximate centres, for "Find a tailor".
//
// Pure functions, no imports: the server (src/server/directory.js) and the customer
// app (public/customer/tailors.js, served as /core/areas.js) share one table.
//
// A shop has no map position of its own: its distance is measured to the centre of the
// area the tailor typed (findArea), from the customer's exact position or from the
// centre of the area the customer chose.

/** key, English name, Hindi name, latitude, longitude, other spellings people type. */
const TABLE = [
  ['indiranagar', 'Indiranagar', 'इंदिरानगर', 12.9719, 77.6412, ['indira nagar', 'hal 2nd stage indiranagar']],
  ['domlur', 'Domlur', 'डोमलूर', 12.9609, 77.6387, []],
  ['hal-2nd-stage', 'HAL 2nd Stage', 'एचएएल सेकंड स्टेज', 12.9645, 77.6493, ['hal ii stage', 'hal stage 2', 'एचएएल 2nd स्टेज', 'एचएएल दूसरा स्टेज']],
  ['koramangala', 'Koramangala', 'कोरमंगला', 12.9352, 77.6245, ['koramangla', 'kormangala']],
  ['hsr-layout', 'HSR Layout', 'एचएसआर लेआउट', 12.9121, 77.6446, ['hsr']],
  ['jayanagar', 'Jayanagar', 'जयनगर', 12.9250, 77.5938, ['jaya nagar']],
  ['btm-layout', 'BTM Layout', 'बीटीएम लेआउट', 12.9166, 77.6101, ['btm']],
  ['jp-nagar', 'JP Nagar', 'जेपी नगर', 12.9063, 77.5857, ['j p nagar', 'jayaprakash nagar']],
  ['basavanagudi', 'Basavanagudi', 'बसवनगुडी', 12.9422, 77.5738, ['basavangudi']],
  ['malleshwaram', 'Malleshwaram', 'मल्लेश्वरम', 13.0035, 77.5710, ['malleswaram', 'malleshwaram west']],
  ['rajajinagar', 'Rajajinagar', 'राजाजीनगर', 12.9910, 77.5520, ['rajaji nagar']],
  ['yeshwanthpur', 'Yeshwanthpur', 'यशवंतपुर', 13.0285, 77.5400, ['yeshwantpur', 'yesvantpur', 'yeshwanthpura']],
  ['hebbal', 'Hebbal', 'हेब्बाल', 13.0358, 77.5970, []],
  ['rt-nagar', 'RT Nagar', 'आरटी नगर', 13.0210, 77.5950, ['r t nagar']],
  ['frazer-town', 'Frazer Town', 'फ्रेज़र टाउन', 12.9980, 77.6150, ['fraser town', 'pulikeshi nagar']],
  ['shivajinagar', 'Shivajinagar', 'शिवाजीनगर', 12.9857, 77.6057, ['shivaji nagar']],
  ['mg-road', 'MG Road', 'एमजी रोड', 12.9756, 77.6066, ['m g road', 'mahatma gandhi road']],
  ['ulsoor', 'Ulsoor', 'उल्सूर', 12.9817, 77.6286, ['halasuru', 'halsoor']],
  ['cv-raman-nagar', 'CV Raman Nagar', 'सीवी रमन नगर', 12.9850, 77.6630, ['c v raman nagar']],
  ['marathahalli', 'Marathahalli', 'मराठाहल्ली', 12.9569, 77.7011, ['marthahalli']],
  ['whitefield', 'Whitefield', 'व्हाइटफ़ील्ड', 12.9698, 77.7500, ['white field']],
  ['bellandur', 'Bellandur', 'बेलंदूर', 12.9260, 77.6762, []],
  ['sarjapur-road', 'Sarjapur Road', 'सरजापुर रोड', 12.9100, 77.6850, ['sarjapura road', 'sarjapur']],
  ['electronic-city', 'Electronic City', 'इलेक्ट्रॉनिक सिटी', 12.8452, 77.6602, ['electronics city', 'e city', 'ecity']],
  ['banashankari', 'Banashankari', 'बनशंकरी', 12.9255, 77.5468, []],
  ['vijayanagar', 'Vijayanagar', 'विजयनगर', 12.9719, 77.5350, ['vijaya nagar']],
  ['kengeri', 'Kengeri', 'केंगेरी', 12.9140, 77.4840, []],
  ['yelahanka', 'Yelahanka', 'येलहंका', 13.1007, 77.5963, []],
  ['banaswadi', 'Banaswadi', 'बाणसवाड़ी', 13.0104, 77.6482, []],
  ['kalyan-nagar', 'Kalyan Nagar', 'कल्याण नगर', 13.0280, 77.6400, ['kalyananagar']],
  ['kr-puram', 'KR Puram', 'केआर पुरम', 13.0075, 77.6950, ['k r puram', 'krishnarajapuram']],
  ['bommanahalli', 'Bommanahalli', 'बोम्मनहल्ली', 12.9020, 77.6230, []],
  ['richmond-town', 'Richmond Town', 'रिचमंड टाउन', 12.9620, 77.6010, []],
  ['shanti-nagar', 'Shanti Nagar', 'शांति नगर', 12.9560, 77.5990, ['shantinagar', 'shanthi nagar']],
  ['wilson-garden', 'Wilson Garden', 'विल्सन गार्डन', 12.9490, 77.5970, []],
  ['chamarajpet', 'Chamarajpet', 'चामराजपेट', 12.9600, 77.5650, ['chamrajpet']],
  ['sadashivanagar', 'Sadashivanagar', 'सदाशिवनगर', 13.0068, 77.5813, ['sadashiva nagar']],
  ['vasanth-nagar', 'Vasanth Nagar', 'वसंत नगर', 12.9900, 77.5940, ['vasantha nagar', 'vasanthnagar']],
  ['cooke-town', 'Cooke Town', 'कुक टाउन', 13.0010, 77.6230, ['cook town']],
  ['kammanahalli', 'Kammanahalli', 'कम्मनहल्ली', 13.0150, 77.6380, []],
];

/** The areas, A to Z by English name: { key, name, hi, lat, lng }. */
export const AREAS = Object.freeze(TABLE
  .map(([key, name, hi, lat, lng]) => Object.freeze({ key, name, hi, lat, lng }))
  .sort((a, b) => a.name.localeCompare(b.name, 'en')));

export const DEFAULT_AREA_KEY = 'indiranagar';
/** "Near": shops within this many metres of the customer. */
export const NEAR_M = 10_000;
/** A position farther than this from every area is outside Bengaluru. */
export const CITY_M = 25_000;

const BY_KEY = new Map(AREAS.map((a) => [a.key, a]));

/** The area with this key, or null. */
export function areaByKey(key) {
  return BY_KEY.get(String(key ?? '')) ?? null;
}

/** The area's name in a language: Hindi when the table has one, else the English name. */
export function areaName(area, lang = 'en') {
  if (!area) return '';
  return lang === 'hi' && area.hi ? area.hi : area.name;
}

// Forgiving match of what a tailor typed. Latin text: lower case, accents off, the city
// and pin code dropped, "second"/"ii" read as "2nd", then everything but letters and digits
// removed. Devanagari text: the city word dropped, spaces and marks of punctuation removed.
const CITY_WORDS = /\b(bengaluru|bengalooru|bangalore|bangaluru|blr|karnataka|india|urban)\b/g;
const CITY_HI = /(बेंगलुरु|बेंगलूरु|बैंगलोर|बंगलौर|बेंगलोर|कर्नाटक)/g;
const ORDINALS = [[/\bfirst\b|\b1st\b/g, '1st'], [/\bsecond\b|\bii\b|\b2nd\b/g, '2nd'], [/\bthird\b|\biii\b|\b3rd\b/g, '3rd']];

function latinKey(text) {
  let s = String(text ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  s = s.replace(/\b\d{6}\b/g, ' ').replace(CITY_WORDS, ' ');
  for (const [re, to] of ORDINALS) s = s.replace(re, to);
  return s.replace(/[^a-z0-9]/g, '');
}
function deva(text) {
  return String(text ?? '').replace(CITY_HI, '').replace(/[\s.,\-–—।/()]+/g, '');
}

// Every spelling of every area, longest first, so "hal 2nd stage" wins over "hal".
const SPELLINGS = (() => {
  const out = [];
  for (const [key, name, hi, , , also] of TABLE) {
    const area = BY_KEY.get(key);
    for (const s of [name, key.replace(/-/g, ' '), ...also]) out.push(/[ऀ-ॿ]/.test(s) ? { k: deva(s), area, hi: true } : { k: latinKey(s), area });
    if (hi) out.push({ k: deva(hi), area, hi: true });
  }
  const seen = new Set();
  return out.filter((x) => x.k && !seen.has(`${x.k}|${x.area.key}`) && seen.add(`${x.k}|${x.area.key}`))
    .sort((a, b) => b.k.length - a.k.length);
})();

function matchOne(part) {
  const lk = latinKey(part);
  const dk = deva(part);
  const keys = (x) => (x.hi ? dk : lk);
  // 1. the whole text is a spelling
  for (const x of SPELLINGS) if (x.k === keys(x)) return x.area;
  // 2. the text starts with a spelling ("JP Nagar 7th Phase", "Koramangala 5th Block")
  for (const x of SPELLINGS) if (x.k.length >= 3 && keys(x).startsWith(x.k)) return x.area;
  return null;
}

/**
 * The table area for what a tailor typed ("HAL second stage, Bengaluru", "koramangala 5th
 * block", "इंदिरानगर"), or null. Tries the whole text, then each comma-separated part, then
 * any longer spelling found inside the text ("100 Feet Road Indiranagar").
 */
export function findArea(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  const whole = matchOne(raw);
  if (whole) return whole;
  for (const part of raw.split(/[,;|\n]+/)) {
    const hit = part.trim() && matchOne(part);
    if (hit) return hit;
  }
  const lk = latinKey(raw);
  const dk = deva(raw);
  for (const x of SPELLINGS) if (x.k.length >= 6 && (x.hi ? dk : lk).includes(x.k)) return x.area;
  return null;
}

const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in metres between two { lat, lng } points (haversine). */
export function distanceM(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const isLat = (v) => typeof v === 'number' && Number.isFinite(v) && v >= -90 && v <= 90;
const isLng = (v) => typeof v === 'number' && Number.isFinite(v) && v >= -180 && v <= 180;

/** The area nearest to a position, or null when it is more than 25 km from every area. */
export function nearestArea(lat, lng) {
  if (!isLat(lat) || !isLng(lng)) return null;
  let best = null;
  let bestM = Infinity;
  for (const a of AREAS) {
    const m = distanceM({ lat, lng }, a);
    if (m < bestM) { bestM = m; best = a; }
  }
  return bestM <= CITY_M ? best : null;
}

/**
 * "400 m" (to the nearest 100 m, never below 200 m), "1.2 km" from 950 m, "14 km" from
 * 9.95 km. Hindi: "400 मी", "1.2 किमी". Empty for an unknown distance.
 */
export function formatDistance(m, lang = 'en') {
  if (typeof m !== 'number' || !Number.isFinite(m) || m < 0) return '';
  const hi = lang === 'hi';
  if (m < 950) return `${Math.max(200, Math.round(m / 100) * 100)} ${hi ? 'मी' : 'm'}`;
  const km = m / 1000;
  return `${km < 9.95 ? km.toFixed(1) : String(Math.round(km))} ${hi ? 'किमी' : 'km'}`;
}
