// Names, places and notes people typed or said, shown in the app's language.
//
// The server sends `forms`: { "<original text>": { en, hi } } (src/server/forms.js). The
// original is never changed, and an input box always keeps it. On screen, text in the wrong
// script for the language is swapped for its form: in English no Devanagari, in Hindi no
// Latin letters. Text with no form yet stays as it was.
//
//   addForms(map)            keep forms from an API answer (also kept in localStorage)
//   shown(text, lang)        the text to show in that language
//   variants(text)           [original, en, hi] for search
//   matches(text, q)         true when q is found in the original or either form
//   watchDom(root, getLang)  swaps text nodes and aria-labels under root as screens render
//   askForms(texts)          POST /api/forms for strings with no form yet; resolves true when new ones came

const KEY = 'tt.forms';
const MAX = 2000;
const DEVA = /[ऀ-ॿ]/;
const LATIN = /[A-Za-z]/;
const map = new Map();
const subs = new Set();

try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  for (const [k, v] of Object.entries(saved)) if (v && typeof v.en === 'string' && typeof v.hi === 'string') map.set(k, v);
} catch { /* private mode or nothing saved */ }

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const entries = [...map].slice(-MAX);
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch { /* full or private mode */ }
  }, 300);
}

let pattern = { en: null, hi: null };
function rebuild() { pattern = { en: null, hi: null }; }

/** Keeps the forms of an API answer. Returns true when something new arrived. */
export function addForms(forms) {
  if (!forms || typeof forms !== 'object') return false;
  let fresh = false;
  for (const [k, v] of Object.entries(forms)) {
    if (!v || typeof v.en !== 'string' || typeof v.hi !== 'string') continue;
    if (DEVA.test(v.en) || !DEVA.test(v.hi)) continue;
    const old = map.get(k);
    if (old && old.en === v.en && old.hi === v.hi) continue;
    map.set(k, { en: v.en, hi: v.hi });
    fresh = true;
  }
  if (fresh) {
    rebuild();
    save();
    for (const cb of [...subs]) { try { cb(); } catch (err) { console.error(err); } }
  }
  return fresh;
}

/** Called after new forms arrive (a screen may redraw). Returns an unsubscribe. */
export const onForms = (cb) => { subs.add(cb); return () => subs.delete(cb); };

const wrongScript = (text, lang) => (lang === 'hi' ? LATIN.test(text) : DEVA.test(text));

/** The text to show in this language: its form when it is in the other script and one is known. */
export function shown(text, lang) {
  if (typeof text !== 'string' || !text) return text;
  const t = text.trim();
  if (!wrongScript(t, lang)) return text;
  const f = map.get(t);
  return f ? f[lang === 'hi' ? 'hi' : 'en'] : text;
}

/** The original and both forms, for search. */
export function variants(text) {
  if (typeof text !== 'string' || !text) return [];
  const f = map.get(text.trim());
  return f ? [text, f.en, f.hi] : [text];
}

/** True when q (already lower case) is in the original text or either of its forms. */
export function matches(text, q) {
  if (!q) return true;
  return variants(text).some((v) => v.toLowerCase().includes(q));
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function patternFor(lang) {
  if (pattern[lang] !== null) return pattern[lang];
  // Every string in the wrong script that has a form: the original, and the other language's
  // form (so a screen that was not redrawn still flips back after a language change).
  const other = lang === 'hi' ? 'en' : 'hi';
  const tbl = new Map();
  for (const [k, f] of map) {
    if (wrongScript(k, lang) && f[lang] !== k) tbl.set(k, f[lang]);
    if (wrongScript(f[other], lang) && !tbl.has(f[other])) tbl.set(f[other], f[lang]);
  }
  // Each word of a name, for a first name used on its own ("send Sunita the message"): only
  // when every English word is capitalised and both forms have the same number of words.
  for (const f of map.values()) {
    const en = f.en.split(/\s+/);
    const hi = f.hi.split(/\s+/);
    if (en.length < 2 || en.length !== hi.length || !en.every((w) => /^[A-Z][a-z'-]+$/.test(w)) || hi.some((w) => LATIN.test(w))) continue;
    en.forEach((w, i) => {
      const [from, to] = lang === 'hi' ? [w, hi[i]] : [hi[i], w];
      if (!tbl.has(from)) tbl.set(from, to);
    });
  }
  const keys = [...tbl.keys()].sort((a, b) => b.length - a.length);
  // Whole words only: no letter (Latin or Devanagari, with its marks) just before or after.
  pattern[lang] = keys.length
    ? { re: new RegExp(`(?<![\\p{L}\\p{M}])(?:${keys.map(escRe).join('|')})(?![\\p{L}\\p{M}])`, 'gu'), tbl }
    : false;
  return pattern[lang];
}

/** The string with every known original in the wrong script swapped for its form. */
export function swapIn(str, lang) {
  if (typeof str !== 'string' || !str || !wrongScript(str, lang)) return str;
  const p = patternFor(lang);
  if (!p) return str;
  return str.replace(p.re, (m) => p.tbl.get(m) ?? m);
}

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION']);

/** Swaps the text under root once. */
export function swapDom(root, lang) {
  if (!root || !map.size) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(n) {
      if (n.nodeType === 1) {
        if (SKIP.has(n.nodeName) || n.isContentEditable || n.classList?.contains('lang') || n.classList?.contains('vstrip') || n.hasAttribute?.('data-forms-skip')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const next = swapIn(n.nodeValue, lang);
    if (next !== n.nodeValue) n.nodeValue = next;
  }
  for (const el of root.querySelectorAll?.('[aria-label]') ?? []) {
    if (el.classList.contains('lang')) continue;
    const a = el.getAttribute('aria-label');
    const next = swapIn(a, lang);
    if (next !== a) el.setAttribute('aria-label', next);
  }
}

/** Keeps root swapped as screens render, and after new forms or a language change. Returns stop(). */
export function watchDom(root, getLang) {
  if (!root || typeof MutationObserver === 'undefined') return () => {};
  let queued = false;
  const run = () => {
    queued = false;
    try { swapDom(root, getLang()); } catch (err) { console.error(err); }
  };
  const later = () => { if (!queued) { queued = true; queueMicrotask(run); } };
  const obs = new MutationObserver(later);
  obs.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-label'] });
  const off = onForms(later);
  later();
  return () => { obs.disconnect(); off(); };
}

/** Asks the server for forms of these strings ([text] or [{ text, kind }]). Never throws. */
export async function askForms(texts) {
  const list = [];
  const seen = new Set();
  for (const t of texts) {
    const text = typeof t === 'string' ? t : t?.text;
    if (typeof text !== 'string' || !text.trim() || seen.has(text.trim())) continue;
    const s = text.trim();
    if (!DEVA.test(s) && !LATIN.test(s)) continue;
    if (map.has(s)) continue;
    seen.add(s);
    list.push(typeof t === 'string' ? s : { text: s, kind: t.kind === 'note' ? 'note' : 'name' });
    if (list.length >= 400) break;
  }
  if (!list.length) return false;
  try {
    const res = await fetch('/api/forms', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: list }), credentials: 'same-origin',
    });
    if (!res.ok) return false;
    return addForms((await res.json())?.forms);
  } catch {
    return false;
  }
}
