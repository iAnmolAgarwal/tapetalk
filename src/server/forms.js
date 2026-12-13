// Display forms of text people typed or said: customer names, shop names, areas, addresses
// and order notes. The original is never changed; next to it the server keeps an English
// (Latin script) and a Hindi (Devanagari) form, so each screen can show the text in the
// app's language. Names are transliterated ("गीता" -> "Geeta"), notes are translated.
//
// - One batched model call per up to BATCH strings, strict JSON back, a tight timeout, and
//   every answer checked (validForms). Anything that fails keeps the original text.
// - The cache is the text_forms table. Like card bodies, nothing readable is stored: the key
//   is an HMAC of the text and both forms are encrypted with the vault.
// - Nothing waits for the model: saves queue their strings (want), the start-up backfill
//   queues every existing string, and API answers carry only what is already cached.
// - With no model key the whole module does nothing.
import { complete, DEFAULT_MODELS } from './llm.js';

const DEVA = /[ऀ-ॿ]/;
const LATIN = /[A-Za-z]/;
export const hasDeva = (s) => DEVA.test(String(s));
export const hasLatin = (s) => LATIN.test(String(s));
const BRAND = /\b(?:tapetalk|WhatsApp|UPI|GPay|PhonePe|Paytm)\b/gi;
const digitsOf = (s) => String(s).replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/\D/g, '');

export const BATCH = 12;
const MAX_LEN = 300;
const MAX_TRIES = 2;

/** The text as it is used as a key: trimmed; null when there is nothing to convert. */
export function keyText(s) {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  if (!t || t.length > MAX_LEN) return null;
  if (!hasDeva(t) && !hasLatin(t)) return null; // numbers only: nothing to do
  return t;
}

/**
 * Checks one model answer for one source text. Returns { en, hi } or null.
 * en: no Devanagari, has Latin letters. hi: has Devanagari; a name has no Latin letters,
 * a note none outside brand words. Both keep every digit of the source, and stay a sane length.
 */
export function validForms(src, kind, en, hi) {
  if (typeof en !== 'string' || typeof hi !== 'string') return null;
  en = en.trim().replace(/\s+/g, ' ');
  hi = hi.trim().replace(/\s+/g, ' ');
  if (!en || !hi) return null;
  const max = src.length * 4 + 20;
  if (en.length > max || hi.length > max) return null;
  if (hasDeva(en) || !hasLatin(en)) return null;
  if (!hasDeva(hi)) return null;
  if (kind === 'name' ? hasLatin(hi) : hasLatin(hi.replace(BRAND, ''))) return null;
  const d = digitsOf(src);
  if (digitsOf(en) !== d || digitsOf(hi) !== d) return null;
  // Text already in a script keeps that form exactly.
  if (!hasDeva(src)) en = src;
  if (!hasLatin(src)) hi = src;
  return { en, hi };
}

export const SYSTEM = `You convert short texts from an Indian tailoring app between English (Latin script) and Hindi (Devanagari script).
For every item give two forms: "en" in Latin script only, "hi" in Devanagari script only.
kind "name" is a person, shop or place name: TRANSLITERATE it (same sounds, other script), never translate its words.
Examples: "गीता" -> en "Geeta"; "अमित" -> en "Amit"; "Sunita Hegde" -> hi "सुनीता हेगड़े"; "Sharma Tailors" -> hi "शर्मा टेलर्स"; "Koramangala" -> hi "कोरमंगला"; "HSR Layout" -> hi "एचएसआर लेआउट".
Use the usual Indian spelling of the name.
kind "note" is a tailor's note about an order: TRANSLATE the meaning naturally, in the everyday words a tailor uses (Hindi may keep common English loan words, written in Devanagari, like "बटन", "ज़िप").
Example: "high neck, lining from shop" -> hi "ऊँचा गला, अस्तर दुकान से"; "बटन पीतल के" -> en "brass buttons".
Keep every number exactly, written with 0-9 digits. If the text is already in a script, return it unchanged for that form.
Reply with JSON only, no other words: {"items":[{"i":0,"en":"...","hi":"..."}]}`;

function parseReply(text) {
  const s = String(text);
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('no JSON in the reply');
  const j = JSON.parse(s.slice(a, b + 1));
  if (!Array.isArray(j.items)) throw new Error('no items in the reply');
  return j.items;
}

/**
 * settings: { provider, model, keys } (the voice agent's settings; Anthropic is used when it
 * has a key). fetch / complete may be passed by tests. log: where failures are noted.
 */
export function createForms(db, vault, { settings = {}, fetch, completeFn = complete, now = Date.now, timeoutMs = 15000, gapMs = 400, log = () => {} } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS text_forms (
    src_idx TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    en_enc TEXT,
    hi_enc TEXT,
    tries INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`);
  const q = {
    get: db.prepare('SELECT * FROM text_forms WHERE src_idx = ?'),
    put: db.prepare(`INSERT INTO text_forms (src_idx, kind, en_enc, hi_enc, tries, updated_at) VALUES (?, ?, ?, ?, 0, ?)
      ON CONFLICT(src_idx) DO UPDATE SET kind = excluded.kind, en_enc = excluded.en_enc, hi_enc = excluded.hi_enc, updated_at = excluded.updated_at`),
    fail: db.prepare(`INSERT INTO text_forms (src_idx, kind, tries, updated_at) VALUES (?, ?, 1, ?)
      ON CONFLICT(src_idx) DO UPDATE SET tries = tries + 1, updated_at = excluded.updated_at`),
  };
  const keys = settings.keys || {};
  const provider = keys.anthropic ? 'anthropic' : (settings.provider && keys[settings.provider] ? settings.provider : null);
  const model = provider === 'anthropic' ? DEFAULT_MODELS.anthropic : (settings.model || DEFAULT_MODELS[provider]);
  const on = Boolean(provider);

  const idx = (src) => vault.hmac(`form:${src}`);
  const memo = new Map(); // src -> { en, hi } | 'failed'

  function cached(src) {
    if (memo.has(src)) return memo.get(src);
    const row = q.get.get(idx(src));
    if (!row) return null;
    if (!row.en_enc) {
      if (row.tries >= MAX_TRIES) { memo.set(src, 'failed'); return 'failed'; }
      return null;
    }
    try {
      const f = { en: vault.decrypt(row.en_enc, row.src_idx), hi: vault.decrypt(row.hi_enc, row.src_idx) };
      memo.set(src, f);
      return f;
    } catch { return null; }
  }

  function store(src, kind, f) {
    const k = idx(src);
    q.put.run(k, kind, vault.encrypt(f.en, k), vault.encrypt(f.hi, k), new Date(now()).toISOString());
    memo.set(src, f);
  }

  /** One model call for up to BATCH items [{ text, kind }]. Returns Map text -> { en, hi } of the valid answers. */
  async function convert(items) {
    const out = new Map();
    if (!on || !items.length) return out;
    const user = JSON.stringify({ items: items.map((it, i) => ({ i, kind: it.kind, text: it.text })) });
    const reply = await completeFn({
      provider, model, key: keys[provider], system: SYSTEM, user, timeoutMs, maxTokens: 2000, ...(fetch ? { fetch } : {}),
    });
    for (const r of parseReply(reply)) {
      const it = items[r?.i];
      if (!it) continue;
      const f = validForms(it.text, it.kind, r.en, r.hi);
      if (f) out.set(it.text, f);
    }
    return out;
  }

  // ---- the queue: strings waiting for a model call, worked one batch at a time ----
  const queue = new Map(); // text -> kind
  let running = null;
  const stats = { calls: 0, made: 0, failed: 0 };

  async function drain() {
    while (queue.size) {
      const batch = [];
      for (const [text, kind] of queue) {
        queue.delete(text);
        if (cached(text)) continue;
        batch.push({ text, kind });
        if (batch.length >= BATCH) break;
      }
      if (!batch.length) continue;
      let got = new Map();
      try {
        stats.calls += 1;
        got = await convert(batch);
      } catch (err) {
        log(`forms: model call failed (${err.message})`);
      }
      const t = new Date(now()).toISOString();
      for (const it of batch) {
        const f = got.get(it.text);
        if (f) { store(it.text, it.kind, f); stats.made += 1; } else { q.fail.run(idx(it.text), it.kind, t); memo.delete(it.text); stats.failed += 1; }
      }
      if (gapMs) await new Promise((r) => setTimeout(r, gapMs).unref?.());
    }
  }

  /** Queues strings that have no forms yet. Never throws, never waits. items: [{ text, kind }]. */
  function want(items) {
    if (!on) return;
    try {
      for (const it of items) {
        const text = keyText(it?.text);
        if (!text || cached(text) || queue.has(text)) continue;
        queue.set(text, it.kind === 'note' ? 'note' : 'name');
      }
      if (queue.size && !running) {
        running = drain().catch((err) => log(`forms: ${err.message}`)).finally(() => { running = null; });
      }
    } catch (err) {
      log(`forms: ${err.message}`);
    }
  }

  /** The cached forms of these strings: { text: { en, hi } }. Texts with none are left out. */
  function lookup(texts) {
    const out = {};
    for (const raw of texts) {
      const text = keyText(raw);
      if (!text || out[text]) continue;
      const f = cached(text);
      if (f && f !== 'failed') out[text] = f;
    }
    return out;
  }

  /** The user-entered strings in a card: the customer's name and every note. */
  function ofCard(card) {
    const items = [];
    if (card?.customer?.name) items.push({ text: card.customer.name, kind: 'name' });
    const notes = (list) => { if (Array.isArray(list)) for (const n of list) items.push({ text: n, kind: 'note' }); };
    notes(card?.notes);
    if (Array.isArray(card?.items)) for (const it of card.items) notes(it?.notes);
    return items;
  }

  // Keys of API answers that hold user-entered text.
  const NAME_KEYS = new Set(['name', 'shopName', 'areaName', 'area', 'address', 'customerName', 'displayName', 'firstName']);
  const NOTE_KEYS = new Set(['note', 'notes']);
  function collect(value, items = [], depth = 0) {
    if (depth > 8 || value === null || typeof value !== 'object') return items;
    if (Array.isArray(value)) { for (const v of value) collect(v, items, depth + 1); return items; }
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string' && NAME_KEYS.has(k)) items.push({ text: v, kind: 'name' });
      else if (NOTE_KEYS.has(k) && typeof v === 'string') items.push({ text: v, kind: 'note' });
      else if (NOTE_KEYS.has(k) && Array.isArray(v) && v.every((n) => typeof n === 'string')) for (const n of v) items.push({ text: n, kind: 'note' });
      else if (v && typeof v === 'object') collect(v, items, depth + 1);
    }
    return items;
  }

  /** Adds `forms` to an API answer (only when some are cached) and queues the rest. Never throws. */
  function attach(payload) {
    if (!on || !payload || typeof payload !== 'object') return payload;
    try {
      const items = collect(payload);
      want(items);
      const forms = lookup(items.map((it) => it.text));
      if (Object.keys(forms).length) return { ...payload, forms };
    } catch (err) {
      log(`forms: ${err.message}`);
    }
    return payload;
  }

  /** Queues every name, area and note already in the database. Safe to run again. */
  function backfill({ cards, db: d = db } = {}) {
    if (!on) return 0;
    const items = [];
    try {
      for (const r of d.prepare('SELECT name FROM shops').iterate()) items.push({ text: r.name, kind: 'name' });
      for (const r of d.prepare('SELECT display_name, area_name, address FROM listings').iterate()) {
        items.push({ text: r.display_name, kind: 'name' }, { text: r.area_name, kind: 'name' }, { text: r.address, kind: 'name' });
      }
      if (cards) for (const { card } of cards.all()) items.push(...ofCard(card));
    } catch (err) {
      log(`forms: backfill read failed (${err.message})`);
    }
    want(items);
    return items.length;
  }

  /**
   * The voice agent's state with known names, places and notes in the reply language, so a
   * spoken reply reads "Geeta" in English and "गीता" in Hindi. Unknown text is left as it is.
   */
  function localize(state, lang) {
    if (!on || (lang !== 'hi' && lang !== 'en') || !state || typeof state !== 'object') return state;
    try {
      const wrong = (t) => (lang === 'hi' ? hasLatin(t) : hasDeva(t));
      const strings = [];
      const walk = (v, depth) => {
        if (strings.length > 400 || depth > 8) return;
        if (typeof v === 'string') strings.push(v);
        else if (Array.isArray(v)) v.forEach((x) => walk(x, depth + 1));
        else if (v && typeof v === 'object') Object.values(v).forEach((x) => walk(x, depth + 1));
      };
      walk(state, 0);
      const pairs = new Map();
      for (const raw of strings) {
        const t = keyText(raw);
        if (!t || !wrong(t) || pairs.has(t)) continue;
        const f = cached(t);
        if (f && f !== 'failed' && f[lang] !== t) pairs.set(t, f[lang]);
      }
      if (!pairs.size) return state;
      const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?<![\\p{L}\\p{M}])(?:${[...pairs.keys()].sort((a, b) => b.length - a.length).map(esc).join('|')})(?![\\p{L}\\p{M}])`, 'gu');
      const swap = (v, depth) => {
        if (typeof v === 'string') return wrong(v) ? v.replace(re, (m) => pairs.get(m) ?? m) : v;
        if (depth > 8) return v;
        if (Array.isArray(v)) return v.map((x) => swap(x, depth + 1));
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x, depth + 1)]));
        return v;
      };
      return swap(state, 0);
    } catch (err) {
      log(`forms: ${err.message}`);
      return state;
    }
  }

  return {
    on,
    localize,
    want,
    lookup,
    attach,
    collect,
    ofCard,
    backfill,
    convert,
    stats,
    /** Resolves when the queue is empty (tests, and the timing check). */
    idle: async () => { while (running) await running; },
    pending: () => queue.size + (running ? 1 : 0),
  };
}
