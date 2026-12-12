// One-time sign-in codes: proof that the person creating or opening a shop holds
// (or, with no SMS service, is at least at the screen for) that phone number.
//
// - request(phone): a random 6-digit code, kept only as an HMAC with a vault secret.
//   It works for 5 minutes; a new request replaces the old code. At most 5 requests
//   per phone per 15 minutes (429 with Retry-After).
// - verify(phone, code): the right code is used up and swapped for a random token,
//   stored only hashed, bound to that phone and valid for 10 minutes. 5 wrong codes
//   burn the code.
// - checkToken / takeToken: the shop create and sign-in routes need a valid token for
//   the phone; it is taken (used up) only when they succeed, so a wrong PIN does not
//   cost the tailor a new code.
//
// Kept in memory only: a restart asks for a new code, which is fine for a 5-minute code.
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { HttpError } from './validate.js';
import { newToken, tokenHash } from './auth.js';

export const CODE_SECONDS = 5 * 60;
export const TOKEN_SECONDS = 10 * 60;
export const RESEND_SECONDS = 30;
export const MAX_CODE_TRIES = 5;
export const DEFAULT_CODE_LIMITS = { perPhone: [5, 15 * 60 * 1000] };

export function createCodes({ vault, now = Date.now, sender, limits = {} }) {
  const secret = vault.secret('signin-code');
  const [maxRequests, requestWindow] = limits.perPhone ?? DEFAULT_CODE_LIMITS.perPhone;
  const codes = new Map(); // phone -> { mac, expiresAt, tries, burned }
  const requests = new Map(); // phone -> [request times]
  const tokens = new Map(); // sha256(token) -> { phone, expiresAt }
  const mac = (phone, code) => createHmac('sha256', secret).update(`${phone}:${code}`).digest();

  function recentRequests(phone) {
    const t = now();
    const list = (requests.get(phone) ?? []).filter((at) => t - at < requestWindow);
    requests.set(phone, list);
    return list;
  }

  function liveToken(token, phone) {
    if (typeof token !== 'string' || !token || token.length > 100) return null;
    const key = tokenHash(token);
    const entry = tokens.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now()) {
      tokens.delete(key);
      return null;
    }
    return entry.phone === phone ? key : null;
  }

  return {
    sender,

    /** Makes and sends a code. Returns what the API answers. */
    async request(phone) {
      const list = recentRequests(phone);
      if (list.length >= maxRequests) {
        const retryAfter = Math.max(1, Math.ceil((requestWindow - (now() - list[0])) / 1000));
        const minutes = Math.ceil(retryAfter / 60);
        throw Object.assign(new HttpError(429, `Too many codes for this number. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}`),
          { retryAfter });
      }
      // Counted before sending, so a failing provider cannot be hammered either.
      list.push(now());
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      try {
        await sender.send(phone, code);
      } catch (err) {
        console.error(`code sender "${sender.name}": ${err.message}`);
        throw new HttpError(503, 'Could not send the code');
      }
      codes.set(phone, { mac: mac(phone, code), expiresAt: now() + CODE_SECONDS * 1000, tries: 0, burned: false });
      return {
        sent: true,
        provider: sender.name,
        expiresIn: CODE_SECONDS,
        resendIn: RESEND_SECONDS,
        // Only with no delivery service: the screen must show the code, and says why.
        ...(sender.showsCode ? { code } : {}),
      };
    },

    /** Checks a code. Returns { token, expiresIn } or throws 401 / 410 / 429. */
    verify(phone, code) {
      const entry = codes.get(phone);
      if (!entry || entry.expiresAt <= now()) {
        codes.delete(phone);
        throw new HttpError(410, 'This code has expired. Ask for a new one.');
      }
      if (entry.burned) throw new HttpError(429, 'Too many wrong codes. Ask for a new one.');
      const given = typeof code === 'string' ? code.replace(/\s/g, '') : String(code ?? '');
      const right = /^\d{6}$/.test(given) && timingSafeEqual(mac(phone, given), entry.mac);
      if (!right) {
        entry.tries += 1;
        if (entry.tries >= MAX_CODE_TRIES) {
          entry.burned = true;
          throw new HttpError(429, 'Too many wrong codes. Ask for a new one.');
        }
        throw new HttpError(401, "That code didn't match.", { attemptsLeft: MAX_CODE_TRIES - entry.tries });
      }
      codes.delete(phone);
      const token = newToken();
      tokens.set(tokenHash(token), { phone, expiresAt: now() + TOKEN_SECONDS * 1000 });
      return { token, expiresIn: TOKEN_SECONDS };
    },

    /** True when the token is live and was made for this phone. Does not use it up. */
    checkToken: (token, phone) => liveToken(token, phone) !== null,

    /** Uses the token up. True when it was live for this phone. */
    takeToken(token, phone) {
      const key = liveToken(token, phone);
      if (key === null) return false;
      tokens.delete(key);
      return true;
    },

    /** Drops expired codes, tokens and old request times. */
    sweep() {
      const t = now();
      for (const [k, c] of codes) if (c.expiresAt <= t) codes.delete(k);
      for (const [k, v] of tokens) if (v.expiresAt <= t) tokens.delete(k);
      for (const [k, list] of requests) if (!list.some((at) => t - at < requestWindow)) requests.delete(k);
    },
  };
}
