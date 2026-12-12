// Shop sign-in for the tailor app, and the PIN screen lock that works with no signal.
//
// Server calls (all send and receive the HttpOnly `tt_shop` cookie; the page never sees it):
//   requestCode(phone, purpose?) -> { sent, provider, expiresIn, resendIn, code? }  POST /api/auth/code
//       purpose 'signin' or 'create': the number is checked first and no code is made when
//       it has no shop (404, .code 'no_shop') or already has one (409, .code 'shop_exists').
//       A one-time 6-digit code for the phone. `code` is there only when the server has
//       no SMS service (provider "none"): show "No SMS service is set up on this server.
//       Your code is <code>." 429 (too many for this number), 503 (could not send).
//   verifyCode(phone, code) -> { token, expiresIn, hasShop }                  POST /api/auth/verify
//       401 wrong (.attemptsLeft), 410 expired or none, 429 too many wrong codes.
//       The token (10 minutes) is the codeToken for createShop / signIn below.
//   createShop({ name, phone, pin, area?, areaName?, codeToken }) -> { shop, pinCheck }   POST /api/shops
//   signIn({ phone, pin, codeToken })                  -> { shop, pinCheck }   POST /api/shops/login
//       Without a valid codeToken for that phone: 403 with .code 'verify_phone'.
//       Wrong PIN: 401 with .triesLeft.
//   startDemoShop()                                    -> { shop, phone, pin, pinCheck }  POST /api/demo/shop
//                                                         (the PIN is returned this once only)
//   signOut()                                          -> void                 POST /api/shops/logout
//   currentShop()                                      -> shop | null          GET /api/shop/me
//                                                         (null when not signed in)
//   Errors are AuthError: .status is the HTTP status (401 wrong PIN, 409 number taken,
//   429 locked or rate-limited, with .retryAfter in seconds), .offline is true when
//   there was no connection. Extra fields of the error answer are copied on too:
//   .triesLeft, .attemptsLeft, .code.
//
// Screen lock (no network needed). This is a lock on a shared phone, not encryption
// of what the phone stores:
//   makePinCheck(pin, iterations?) -> { salt, iterations, hash }   PBKDF2-SHA-256 via WebCrypto
//   checkPin(pin, pinCheck)        -> boolean
//   savePinCheck(shopId, pinCheck) / loadPinCheck(shopId) / clearPinCheck()
//       localStorage under "tapetalk.pinCheck". createShop, signIn and startDemoShop
//       save it for you; the app may copy it into IndexedDB `meta.pinCheck` instead.
//   needsPin(hiddenAt, now?, idleMs?) -> boolean   true after LOCK_AFTER_MS in the background
//   watchLock(onLock, { idleMs? })    -> stop()    calls onLock() when the app comes back to the
//                                                  front after LOCK_AFTER_MS (10 minutes) hidden
export const LOCK_AFTER_MS = 10 * 60 * 1000;
export const PIN_ITERATIONS = 150_000;
const STORE_KEY = 'tapetalk.pinCheck';

export class AuthError extends Error {
  constructor(message, { status = 0, offline = false, retryAfter = null, triesLeft = null, attemptsLeft = null, code = null } = {}) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
    this.offline = offline;
    this.retryAfter = retryAfter;
    this.triesLeft = triesLeft;
    this.attemptsLeft = attemptsLeft;
    this.code = code;
  }
}

async function call(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new AuthError('No connection', { offline: true });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const retry = Number(res.headers.get('Retry-After'));
    const num = (v) => (typeof v === 'number' ? v : null);
    throw new AuthError(data.error || `Request failed (${res.status})`, {
      status: res.status,
      retryAfter: Number.isFinite(retry) && retry > 0 ? retry : null,
      triesLeft: num(data.triesLeft),
      attemptsLeft: num(data.attemptsLeft),
      code: typeof data.code === 'string' ? data.code : null,
    });
  }
  return data;
}

async function withLock(data, pin) {
  const pinCheck = await makePinCheck(pin);
  savePinCheck(data.shop.id, pinCheck);
  return { ...data, pinCheck };
}

export function requestCode(phone, purpose) {
  return call('POST', '/api/auth/code', purpose ? { phone, purpose } : { phone });
}

export function verifyCode(phone, code) {
  return call('POST', '/api/auth/verify', { phone, code });
}

export async function createShop({ name, phone, pin, area, areaName, codeToken } = {}) {
  const data = await call('POST', '/api/shops', { name, phone, pin, area, areaName, codeToken });
  return withLock(data, pin);
}

export async function signIn({ phone, pin, codeToken } = {}) {
  const data = await call('POST', '/api/shops/login', { phone, pin, codeToken });
  return withLock(data, pin);
}

export async function startDemoShop() {
  const data = await call('POST', '/api/demo/shop');
  return withLock(data, data.pin);
}

export async function signOut() {
  try {
    await call('POST', '/api/shops/logout');
  } catch (err) {
    if (err.status !== 401) throw err; // already signed out is fine
  } finally {
    clearPinCheck();
  }
}

export async function currentShop() {
  try {
    return (await call('GET', '/api/shop/me')).shop;
  } catch (err) {
    if (err.status === 401) return null;
    throw err;
  }
}

// ---- Screen lock ----

const enc = new TextEncoder();
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => new Uint8Array(hex.match(/../g).map((h) => parseInt(h, 16)));

async function pbkdf2(pin, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

export async function makePinCheck(pin, iterations = PIN_ITERATIONS) {
  if (!/^\d{6}$/.test(String(pin))) throw new AuthError('PIN must be 6 digits', { status: 400 });
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toHex(salt), iterations, hash: toHex(await pbkdf2(String(pin), salt, iterations)) };
}

export async function checkPin(pin, pinCheck) {
  if (!pinCheck?.salt || !pinCheck?.hash || !/^\d{6}$/.test(String(pin))) return false;
  const got = toHex(await pbkdf2(String(pin), fromHex(pinCheck.salt), pinCheck.iterations || PIN_ITERATIONS));
  let diff = got.length ^ pinCheck.hash.length;
  for (let i = 0; i < got.length; i += 1) diff |= got.charCodeAt(i) ^ (pinCheck.hash.charCodeAt(i) || 0);
  return diff === 0;
}

const storage = () => (typeof localStorage === 'undefined' ? null : localStorage);

export function savePinCheck(shopId, pinCheck) {
  storage()?.setItem(STORE_KEY, JSON.stringify({ shopId, ...pinCheck }));
}

export function loadPinCheck(shopId) {
  try {
    const saved = JSON.parse(storage()?.getItem(STORE_KEY) ?? 'null');
    if (!saved || (shopId && saved.shopId !== shopId)) return null;
    const { shopId: _ignored, ...pinCheck } = saved;
    return pinCheck;
  } catch {
    return null;
  }
}

export function clearPinCheck() {
  storage()?.removeItem(STORE_KEY);
}

export function needsPin(hiddenAt, now = Date.now(), idleMs = LOCK_AFTER_MS) {
  return typeof hiddenAt === 'number' && now - hiddenAt >= idleMs;
}

export function watchLock(onLock, { idleMs = LOCK_AFTER_MS } = {}) {
  if (typeof document === 'undefined') return () => {};
  let hiddenAt = document.visibilityState === 'hidden' ? Date.now() : null;
  const onChange = () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt ??= Date.now();
    } else {
      if (needsPin(hiddenAt, Date.now(), idleMs)) onLock();
      hiddenAt = null;
    }
  };
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}
