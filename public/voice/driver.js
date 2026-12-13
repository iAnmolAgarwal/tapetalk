// Voice mode for the tailor app. The round wave button (the centre of the bottom bar, or the same
// button at the bottom of screens without the bar) turns it on; then the app is driven by voice.
// One listener (the app's own, public/speech.js) stays open across screens.
//
// Turn-taking: the app speaks first (on start and after every screen change); while it speaks,
// and for 300 ms after, the microphone is ignored. Tap while it speaks: it stops and listens.
// Tap while it listens: voice mode off. A line that has not finished in 8 s counts as finished.
//
// Each finished line is routed by the brain mode (shop settings, or ?brain=model|fast|off):
//   model: the server (POST /api/agent) first; the existing parser only when it cannot answer;
//   fast:  the existing parser first; the server for what it did not fully understand;
//   off:   the parser and the word table on the phone only.
// Always on the phone: PIN screens ignore the microphone; codes and phone numbers are read here;
// yes/no for a held action; skip/repeat/bill on Measure.
//
// Measure is guided: sizes are asked in the garment's own order; after each size the app says
// it back (when read-back is on) and asks the next missing one ("Chest forty. Shoulder?").
//
// startVoice(api) -> { on, take(text), interim(text), readback(text, lang, guided), tell(text, lang),
//                      screenChanged(), tap(), brain, setBrain(b), inject(text) }
import { localIntent, digitsOf, fitsLang, isJunk, echoOf, checkAction, createActions, brainOf, BRAINS, nextField, changedSizes, guideWord } from './actions.js';
import { markSVG } from '../tailor/ui.js';
import { say, unlock as unlockSay, stop as stopSay, preload as preloadSay } from './say.js';

const AGENT_MS = 4800;
const ECHO_TAIL_MS = 600;
const SAY_WATCHDOG_MS = 8000;
const MISSES_BEFORE_HELP = 3;
// Actions that move to another screen or step (their line goes out with the next question).
const MOVES = new Set(['navigate', 'start_measure', 'open_order', 'set_field', 'submit_step', 'back', 'pick_customer', 'edit_card', 'save', 'sign_out']);
const SOFT = new Set(['fallback', 'off', 'limited', 'denied', 'local']); // the server could not think


const SEND_RE = /\b(send|bhejo|bhej do|bhejiye|whatsapp)\b|भेज/;
const NOT_RE = /\b(no|nahi|nahin|mat|don'?t|cancel)\b|नहीं|मत/;
// A line that ends by asking for something without a "?" (a request).
const ASK_RE = /(बताइए|बताइये|बताएँ|बताएं|बताओ|बोलिए|बोलिये|बोलो|कहिए|\btell me\b|\blet me know\b|\bplease say\b|\bsay the\b)/i;
// On the wrap-up page, "measure trousers too" / "पैंट भी नापो": one more garment on the same order.
const ADD_GARMENT_RE = /\b(too|also|add|another|more|aur|bhi|measure|naap|napo|naapo)\b|भी|और|नाप|जोड़/;
const SKIP_WHO_RE =/^(skip|skip it|skip for now|abhi nahi|baad mein|later|no number|अभी नहीं|बाद में|छोड़ो)$/;
const CREATE_RE = /create|new shop|make (a |my )?shop|dukaan bana|dukan bana|दुकान बना|नई दुकान/;
const SIGNIN_RE = /sign ?in|log ?in|already|pehle se|साइन इन|लॉग इन/;
const NEXT_RE = /^(next|open|start|aage|chalo|continue|go|आगे|चलो|खोलो)$/;
// The shop-ready step: "open my shop", "go home", "नहीं, होम खोलो" all go on to Home.
const OPEN_SHOP_RE = /\b(home|shop|dukaan|dukan|later|baad mein)\b|होम|दुकान|बाद में/;

// "my shop is called Sharma Tailors" -> "Sharma Tailors"; "naam hai Ravi" -> "Ravi".
function valueOf(text) {
  let t = String(text || '').trim().replace(/[.!?।]+$/g, '').trim();
  t = t.replace(/^(my |the |our )?(shop|shop's|shop name|name|area|it|it's|its)( name)?( is| was|'s)?( called)?\s+/i, '');
  t = t.replace(/^(it is|this is|call it|called|naam|mera naam|dukaan ka naam|dukan ka naam|area|ilaka)\s+(hai\s+)?/i, '');
  t = t.replace(/\s+(hai|he|h|है)$/i, '');
  t = t.replace(/^(दुकान का नाम|नाम|इलाका)\s+(है\s+)?/, '');
  t = t.replace(/^(measurement for|measure for|for)\s+/i, '').replace(/('s|ka|ki|का|की)\s+(naap|नाप|measurement)$/i, '').trim();
  return t.replace(/\b\w/g, (c) => (/[a-z]/.test(c) ? c.toUpperCase() : c)).slice(0, 80);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const store = {
  get() { try { return localStorage.getItem('tt.brain') || ''; } catch { return ''; } },
  set(v) { try { localStorage.setItem('tt.brain', v); } catch { /* private mode */ } },
};

export function startVoice(api) {
  const actions = createActions(api);
  const T = api.T;
  const V = (lang) => api.words[lang === 'hi' ? 'hi' : 'en'].v;
  let on = false;
  let st = 'off';
  let brain = brainOf(location.search, store.get());
  if (new URLSearchParams(location.search).get('brain')) store.set(brain);
  let pending = null; // an action held for a spoken yes: { action, lang }
  let speakQ = Promise.resolve();
  let speakGen = 0; // bumped when speech is stopped: lines queued before it are dropped
  let speakingN = 0;
  let tappedAt = 0; // the last tap on the screen (not the voice button)
  let wantPhone = false; // a send was asked for with no phone number: the wrap-up page asks for it
  let heldSay = null; // the server's line waiting to go out in front of the next question
  let muteUntil = 0;
  let lastSpoken = '';
  let recentSpoken = []; // the last 4 lines said, to know the app's own voice heard back
  let heardWhileSpeaking = 0; // when words began coming in while the app was speaking (0: they did not)
  let sorrySaid = false; // "Sorry?" is said once; further misses stay quiet
  let turn = 0; // the line being handled
  let latest = 0; // the newest line heard (a reply for an older one is stale)
  let ctl = null;
  let stripTimer = null;
  let lastAsked = '';
  let askTimer = null;
  // The language voice mode speaks: always the app's own (the pill, or a spoken "Hindi" /
  // "speak English", which switches the app). What he happens to say never changes it.
  const curLang = () => (api.lang() === 'hi' ? 'hi' : 'en');
  let misses = 0;
  let skipped = new Set(); // sizes skipped on this garment
  let guideGarment = null;
  let history = []; // the conversation so far, for the server: [{ who: 'user' | 'app', text }], last 10
  const remember = (who, text) => { history.push({ who, text: String(text).slice(0, 200) }); if (history.length > 10) history = history.slice(-10); };
  let needGarment = false; // a fresh card: the next line may name the garment
  let garmentAsked = false;

  /* ---------- the wave button (bottom bar centre, or the same button at the bottom) and the strip ---------- */
  const navMid = document.querySelector('#nav [data-tab="voice"]');
  const float = document.createElement('button');
  float.type = 'button';
  float.className = 'mid vfloat';
  float.innerHTML = markSVG();
  const strip = document.createElement('div');
  strip.className = 'vstrip';
  strip.setAttribute('aria-live', 'polite');
  strip.hidden = true;
  const appEl = document.getElementById('app');
  appEl.append(float, strip);
  float.addEventListener('click', () => tap());
  document.addEventListener('click', (e) => { if (!e.target.closest?.('.vbtn')) tappedAt = Date.now(); }, true);
  const buttons = () => [navMid, float].filter(Boolean);
  for (const b of buttons()) b.classList.add('vbtn');

  function label() {
    const t = T();
    const name = { off: t.vOff, listening: t.vListen, thinking: t.vThink, speaking: t.vSpeak }[st] || t.vOff;
    for (const b of buttons()) {
      b.dataset.v = st;
      b.setAttribute('aria-label', on ? `${name}. ${t.vOn}` : t.vOff);
      b.setAttribute('aria-pressed', String(on));
    }
  }
  function setState(s) {
    st = on ? s : 'off';
    document.body.classList.toggle('voice-on', on);
    label();
  }
  // Where the button sits: the bottom bar's centre when the bar shows; else bottom centre, above the
  // screen's main button; on Measure and the wrap-up page, where the voice pill's own mic was.
  function place() {
    const nav = document.getElementById('nav');
    const scr = document.getElementById(`scr-${api.screen()}`);
    const box = appEl.getBoundingClientRect();
    float.hidden = !nav.hidden || !scr;
    let anchor = navMid;
    if (nav.hidden && scr) {
      float.style.left = ''; float.style.top = ''; float.style.bottom = '';
      float.classList.remove('at', 'dock');
      const mic = [...scr.querySelectorAll('.vmic')].find((m) => m.getClientRects().length);
      const btns = [...scr.querySelectorAll('.btn, .od-btn, .wu-dbtn')].filter((b) => b.offsetParent && b.getBoundingClientRect().bottom > box.bottom - 170);
      const k0 = scr.querySelector('[data-key="0"]');
      const k7 = scr.querySelector('[data-key="7"]');
      if (k0 && k7 && k0.getClientRects().length) {
        // The PIN pad: the empty place left of 0.
        const r0 = k0.getBoundingClientRect();
        const r7 = k7.getBoundingClientRect();
        const size = float.offsetWidth || 58;
        float.style.left = `${r7.left - box.left + r7.width / 2 - size / 2}px`;
        float.style.top = `${r0.top - box.top + r0.height / 2 - size / 2}px`;
        float.classList.add('at');
      } else if (mic) {
        const r = mic.getBoundingClientRect();
        const size = float.offsetWidth || 58;
        float.style.left = `${r.left - box.left + r.width / 2 - size / 2}px`;
        float.style.top = `${r.top - box.top + r.height / 2 - size / 2}px`;
        float.classList.add('at');
      } else if (btns.length) {
        const top = Math.min(...btns.map((b) => b.getBoundingClientRect().top));
        const main = dockTarget(btns, box);
        if (main) dockOn(main, box);
        else float.style.bottom = `${box.bottom - top + 14}px`;
      }
      anchor = float;
    }
    if (float.hidden || !float.classList.contains('dock')) undock();
    const a = anchor?.getBoundingClientRect();
    const dots = scr?.querySelector('.pdots');
    strip.style.top = '';
    if (dots && dots.getClientRects().length) {
      // The PIN pad: centred in the band between the dots (with their message) and the keypad.
      const above = (dots.closest('.p-pin') || dots).getBoundingClientRect().bottom;
      const below = scr.querySelector('.keypad')?.getBoundingClientRect().top ?? above + 60;
      strip.style.bottom = '';
      strip.style.top = `${above - box.top + Math.max(0, (below - above - strip.offsetHeight) / 2)}px`;
    } else if (a) strip.style.bottom = `${box.bottom - a.top + 10}px`;
  }
  // Docked: on a screen whose main action is one wide, solid button at the bottom, the circle sits on
  // that button's top edge. One geometry on every docked screen (both apps): a 72px circle, 16px of it
  // sunk into the button, the label centred as always, and the button's bottom FLOOR px above the
  // screen's bottom (the welcome button's height, with its link row under it): a screen whose button
  // sits lower gets that much more room under it, so the button and circle never jump between screens.
  // A label whose letters would run into the circle keeps the circle floating above the button instead.
  // The look is in public/styles.css (.vfloat.dock, .vdocked).
  const DOCK = { d: 72, sink: 16, floor: 67 };
  let docked = null;
  let lifted = null; // the element given extra room under the button, and its own padding
  function dockTarget(btns, box) {
    const wide = btns.filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width >= box.width * 0.7 && r.height >= 48 && !b.matches('.ghost, .small, .link');
    });
    if (!wide.length) return null;
    return wide.reduce((m, b) => (b.getBoundingClientRect().top < m.getBoundingClientRect().top ? b : m));
  }
  function lift(main, box) {
    const host = main.parentElement;
    if (lifted && lifted.el !== host) unlift();
    if (!lifted) lifted = { el: host, pad: host.style.paddingBottom, base: parseFloat(getComputedStyle(host).paddingBottom) || 0, add: 0 };
    const gap = box.bottom - main.getBoundingClientRect().bottom - lifted.add;
    const add = Math.max(0, Math.round(DOCK.floor - gap));
    if (add !== lifted.add) { lifted.add = add; host.style.paddingBottom = add ? `${lifted.base + add}px` : lifted.pad; }
  }
  function unlift() {
    if (lifted) { lifted.el.style.paddingBottom = lifted.pad; lifted = null; }
  }
  function dockOn(main, box) {
    if (docked && docked !== main) undock();
    docked = main;
    main.classList.add('vdocked'); // first: a docked button takes the one docked height (styles.css)
    lift(main, box);
    const { d, sink } = DOCK;
    // Where the label's letters start: they must stay below the part of the circle inside the button.
    let textTop = Infinity;
    const range = document.createRange();
    range.selectNodeContents(main);
    for (const rr of range.getClientRects()) if (rr.height) textTop = Math.min(textTop, rr.top);
    const r = main.getBoundingClientRect();
    // (the box of a line starts a few px above its letters)
    if (Number.isFinite(textTop) && textTop < r.top + sink - 3) { undock(); float.style.bottom = `${box.bottom - r.top + 14}px`; return; }
    appEl.style.setProperty('--vd', `${d}px`);
    appEl.style.setProperty('--vd-up', `${d - sink}px`);
    float.classList.add('dock', 'at');
    float.style.left = `${r.left - box.left + r.width / 2 - d / 2}px`;
    float.style.top = `${r.top - box.top - (d - sink)}px`;
  }
  function undock() {
    float.classList.remove('dock');
    unlift();
    if (docked) { docked.classList.remove('vdocked'); docked = null; }
    appEl.style.removeProperty('--vd-up');
  }
  addEventListener('resize', place);
  // The main button can move after a step change or an entrance animation: follow it.
  appEl.addEventListener('transitionend', (e) => { if (e.target.closest?.('.scr')) place(); });
  appEl.addEventListener('animationend', (e) => { if (e.target.closest?.('.scr')) place(); });

  // One thin strip: what the app said, what it heard, and who answered how fast.
  const shown = { said: '', heard: '', who: '' };
  function showStrip(part) {
    if (!on) return;
    Object.assign(shown, part);
    clearTimeout(stripTimer);
    strip.innerHTML = `${shown.said ? `<span class="vs-said">${esc(shown.said)}</span>` : ''}${shown.heard ? `<span class="vs-heard">“${esc(shown.heard)}”${shown.who ? ` <i>${esc(shown.who)}</i>` : ''}</span>` : ''}`;
    strip.hidden = !shown.said && !shown.heard;
    place();
    stripTimer = setTimeout(() => { strip.hidden = true; }, 12000);
  }
  // A line that was let go (noise, chatter): the strip goes back to what the app last said.
  function restoreStrip() {
    if (!on || (!shown.heard && !shown.who)) return;
    const wasHidden = strip.hidden;
    showStrip({ heard: '', who: '' });
    if (wasHidden) strip.hidden = true;
  }

  /* ---------- speaking ---------- */
  function speak(text, lang) {
    const line = String(text || '').trim();
    if (!line || !on) return speakQ;
    showStrip({ said: line });
    const g = speakGen;
    speakQ = speakQ.then(() => (g === speakGen ? sayOne(line, lang) : null)).catch(() => {});
    return speakQ;
  }
  async function sayOne(text, lang) {
    if (!on) return;
    speakingN += 1;
    lastSpoken = text;
    recentSpoken = [...recentSpoken, text].slice(-4);
    remember('app', text);
    (globalThis.__voiceSaid ??= []).push(text);
    api.listener?.pause();
    // Watchdog: the microphone is never left ignored.
    try {
      // The button shows "speaking" when the sound really starts (the mic is already ignored).
      await Promise.race([say(text, lang === 'hi' ? 'hi' : 'en', { onStart: () => { if (on && speakingN) setState('speaking'); } }), wait(SAY_WATCHDOG_MS)]);
    } catch { /* speaking never blocks the next listen */ }
    speakingN = Math.max(0, speakingN - 1);
    if (!speakingN) listenAgain();
  }
  function listenAgain() {
    muteUntil = Date.now() + ECHO_TAIL_MS;
    if (on) { api.listener?.resume(); setState('listening'); }
  }
  function stopSpeaking() {
    speakGen += 1;
    stopSay();
    speakQ = Promise.resolve();
    speakingN = 0;
    listenAgain();
  }
  // A turn that could not be used. The question is never repeated unprompted: the server's own
  // short line if it gave one, else one "Sorry?" and then quiet; after three in a row, one line of help.
  // A line from the server is an answer, never a miss (it is said, and nothing is counted).
  function missed(lang, text) {
    if (text) { speak(text, lang); return; }
    misses += 1;
    if (misses >= MISSES_BEFORE_HELP) { misses = 0; speak(lineOf('lost', lang), lang); return; }
    if (!sorrySaid) { sorrySaid = true; speak(lineOf('sorry', lang), lang); }
  }
  const hit = () => { misses = 0; sorrySaid = false; };
  // What a short answer on this step may look like (so it is not taken for filler).
  function expects() {
    const s = api.screen();
    if (s === 'measure' || s === 'wrap' || s === 's' || (s === 'c' && [3, 4].includes(cStep()))) return 'number';
    if (s === 'who' && api.who.step === 2 && api.who.kind === 'phone') return 'number';
    if (s === 'who' || (s === 'c' && [1, 2].includes(cStep()))) return 'name';
    return null;
  }
  // The app's last line asked something (or this step takes a yes or no): a bare "no" / "हाँ" is an answer.
  const YESNO_STEP = /^(c6|who2|wrap:)/;
  const askedNow = () => /[?？]/.test(recentSpoken[recentSpoken.length - 1] || shown.said || '') || YESNO_STEP.test(questionKey());
  // The app's own number reader: digits or number words ("नौ", "do", "दो सौ").
  const isNumberLine = (t) => api.bareNumber?.(t) != null || api.bareAmount?.(t) != null;

  /* ---------- the lines (tailor/words.js v): variants, and names when known ---------- */
  const lastPick = {};
  function pick(v, key) {
    if (!Array.isArray(v)) return v;
    let i = Math.floor(Math.random() * v.length);
    if (v.length > 1 && i === lastPick[key]) i = (i + 1) % v.length;
    lastPick[key] = i;
    return v[i];
  }
  function ctx(lang) {
    const c = api.card();
    // On the wrap-up page the garment named is the one still without a price.
    const gid = (api.screen() === 'wrap' && api.unpricedGarment?.()) || c?.garment;
    const g = gid ? gLabel(gid, lang) : '';
    const total = api.total();
    return {
      shop: api.shopJi(), name: api.entryName(),
      customer: String((api.screen() === 'who' ? api.who.typed : c?.customer?.name) || '').trim().split(/\s+/)[0] || '',
      garment: lang === 'hi' ? g : g.toLowerCase(),
      total: total != null ? total.toLocaleString('en-IN') : '', advance: c?.advance ? c.advance.toLocaleString('en-IN') : '',
      date: c?.deliveryDate ? api.dateWords(c.deliveryDate, lang) : '',
    };
  }
  function lineOf(key, lang) {
    let v = V(lang)[key];
    if (typeof v === 'function') v = v(ctx(lang));
    return pick(v, `${lang}:${key}`) || '';
  }

  /* ---------- what each screen asks ---------- */
  const cStep = () => api.entry.c.step;
  const isPinScreen = () => { const s = api.screen(); return s === 'p' || (s === 'c' && cStep() === 5); };
  function questionKey() {
    const s = api.screen();
    if (s === 'c') return `c${cStep()}`;
    if (s === 's') return api.entry.s.step === 'code' ? 'scode' : 's';
    if (s === 'p') return 'p';
    if (s === 'w') return 'w';
    if (s === 'who') return api.who.step === 1 ? 'who1' : `who2${api.who.kind}`;
    if (s === 'home') return 'home';
    if (s === 'orders') return 'orders';
    if (s === 'customers' || s === 'customer') return s;
    if (s === 'order') return 'order';
    if (s === 'shop') return 'shop';
    if (s === 'measure') return `measure:${api.card()?.garment}`;
    if (s === 'wrap') return `wrap:${wrapNext()}`;
    return '';
  }
  // The server's step and "asking" for this screen (src/server/agent.js).
  function stepFor(screen) {
    if (screen === 'c') return cStep();
    if (screen === 's') return api.entry.s.step === 'code' ? 2 : 1;
    if (screen === 'who') return api.who.step === 1 ? 1 : api.who.kind === 'phone' ? 3 : 2;
    if (screen === 'wrap') return wrapNext();
    return null;
  }
  function askingFor(screen) {
    if (screen === 'c') return ({ 1: 'shop_name', 2: 'area', 3: 'phone', 4: 'code', 6: 'next' })[cStep()] || '';
    if (screen === 's') return api.entry.s.step === 'code' ? 'code' : 'phone';
    if (screen === 'who') return api.who.step === 1 ? 'customer' : api.who.kind === 'phone' ? 'phone' : 'name';
    if (screen === 'measure') return asking() || 'garment';
    if (screen === 'wrap') return wrapNext();
    return '';
  }

  /* ---------- Measure, guided ---------- */
  const fieldsOf = (g) => api.garments[g]?.fields ?? [];
  function asking() {
    const c = api.card();
    return c ? nextField(fieldsOf(c.garment), c.measurements, skipped) : null;
  }
  function names(field, lang) {
    if (lang === 'hi') {
      const own = V('hi').f[field];
      const l = api.fieldLabel(field, 'hi');
      return own ? { short: own[0], obl: own[1] } : { short: l, obl: l };
    }
    const l = api.fieldLabel(field, 'en');
    return { short: l, obl: l.toLowerCase() };
  }
  const gLabel = (g, lang) => { const l = api.garmentLabel(g, lang); return lang === 'hi' ? l : l.toLowerCase(); };
  function askSize(lang, { full = true } = {}) {
    const f = asking();
    const c = api.card();
    if (!f) return speak(pick(V(lang).garmentDone(gLabel(c?.garment, lang)), `${lang}:done`), lang);
    const n = names(f, lang);
    return speak(full ? V(lang).ask(n.obl) : V(lang).short(n.short), lang);
  }
  // After a turn on Measure: say back what changed and ask the next missing size in one breath.
  // touched: sizes the turn set, even to the value already there ("no, chest 41" when it is 41):
  // they are said back too, so a turn is never met with silence.
  function afterMeasure(before, lang, touched = []) {
    const c = api.card();
    if (!c || api.screen() !== 'measure') return false;
    if (c.garment !== before.garment) { skipped = new Set(); guideGarment = c.garment; lastAsked = questionKey(); preload(); askSize(lang); return true; }
    let changed = changedSizes(before.sizes, c.measurements, fieldsOf(c.garment));
    if (!changed.length) changed = [...new Set(touched)].filter((f) => typeof c.measurements?.[f] === 'number');
    if (!changed.length) return false;
    const parts = api.readBackOn() ? changed.map((f) => `${names(f, lang).short} ${api.numberWords(c.measurements[f], lang)}`) : [];
    const next = asking();
    const stop = lang === 'hi' ? '।' : '.';
    if (next) parts.push(V(lang).short(names(next, lang).short));
    else parts.push(pick(V(lang).garmentDone(gLabel(c.garment, lang)), `${lang}:done`));
    speak(parts.map((p) => (/[.?।]$/.test(p) ? p : `${p}${stop}`)).join(' '), lang);
    return true;
  }
  const snap = () => { const c = api.card(); return { garment: c?.garment, sizes: { ...(c?.measurements || {}) }, wrap: wrapSnap() }; };

  /* ---------- the wrap-up page, guided: price, advance, date, then send ---------- */
  function wrapSnap() {
    const c = api.card();
    if (!c) return {};
    return { prices: (c.items || [c]).map((it) => it.price ?? null).join(','), advance: c.advance ?? null, date: c.deliveryDate || null, phone: api.cardPhone() };
  }
  function wrapNext() {
    const c = api.card();
    if (!c) return null;
    if ((c.items || [c]).some((it) => it.price == null)) return 'price';
    if (c.advance == null) return 'advance';
    if (!c.deliveryDate) return 'date';
    if (wantPhone && !api.cardPhone()) return 'phone';
    return 'send';
  }
  function wrapAsk(lang) {
    if (api.wrapSent?.()) return ''; // the "Sent" page: its own line was said
    const k = wrapNext();
    if (k === 'phone') return lineOf('w_phone', lang);
    if (k === 'send') { pending = { action: { type: 'send_receipt' }, lang }; return lineOf('wrapSend', lang); }
    return lineOf(k ? `w_${k}` : 'wrap', lang);
  }
  function afterWrap(before, lang) {
    const now = wrapSnap();
    const parts = [];
    const v = V(lang);
    const n = (x) => Number(x).toLocaleString('en-IN');
    if (now.prices !== before.prices && api.total() != null) parts.push(v.saidPrice(n(api.total())));
    if (now.advance !== before.advance && now.advance != null) parts.push(v.saidAdvance(n(now.advance)));
    if (now.date !== before.date && now.date) parts.push(v.saidDate(api.dateWords(now.date, lang)));
    if (now.phone !== before.phone && now.phone) parts.length = 0; // the number in: the send question says the rest
    if (!parts.length) return false;
    // The last piece in: the summary says it all, so it is not said twice.
    if (wrapNext() === 'send') parts.length = 0;
    parts.push(wrapAsk(lang));
    lastAsked = questionKey();
    speak(parts.join(' '), lang);
    return true;
  }

  /* ---------- asking after a move ---------- */
  // The one welcome of a voice-mode start: to tapetalk on the way in; on Home by name, with the
  // time of day and today's orders.
  function welcome(s, lang) {
    const v = V(lang);
    if (['w', 'c', 's'].includes(s)) return lineOf(s === 's' ? 'welcomeBack' : 'welcome', lang);
    const h = new Date().getHours();
    const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
    const parts = [v.hello(part, api.shopJi())];
    if (s === 'home') {
      const d = api.dayPicture();
      if (d.dueToday || d.ready) parts.push(v.today(d.dueToday, d.ready));
    }
    return parts.join(' ');
  }
  // greet: the one greeting of a voice-mode start goes in front of the question.
  function ask(lang, { force = false, greet = false } = {}) {
    if (!on) return;
    const k = questionKey();
    if (!k || (!force && k === lastAsked)) return;
    lastAsked = k;
    const s = api.screen();
    // The server's line held for this question: one breath, never two lines one after the other.
    const held = heldSay && heldSay.lang === lang ? heldSay.text : '';
    heldSay = null;
    const hello = [greet ? welcome(s, lang) : '', held].filter(Boolean).join(' ');
    const say2 = (q) => speak([hello, q].filter(Boolean).join(' '), lang);
    if (s === 'measure') {
      const c = api.card();
      if (c?.garment !== guideGarment) { skipped = new Set(); guideGarment = c?.garment; }
      // A fresh card: first what is being stitched; then the sizes, in order.
      if (c && !Object.keys(c.measurements || {}).length && !garmentAsked) { needGarment = true; garmentAsked = true; say2(lineOf('stitch', lang)); return; }
      const f = asking();
      if (!f) { say2(pick(V(lang).garmentDone(gLabel(c?.garment, lang)), `${lang}:done`)); return; }
      say2(V(lang).ask(names(f, lang).obl));
      return;
    }
    if (s === 'wrap') { say2(wrapAsk(lang)); return; }
    const q = greet && s === 'home' ? lineOf('offer', lang) : lineOf(k, lang);
    if (q || hello) say2(q);
  }
  // The server's line (not a question) waits a moment for the screen to move, so it goes out in
  // front of the new screen's question; if nothing moves it is said alone.
  function holdSay(text, lang) {
    const h = { text, lang };
    heldSay = h;
    setTimeout(() => { if (heldSay === h) { heldSay = null; speak(h.text, h.lang); } }, 700);
  }
  // Waits until the screen or its step has moved (or a short while), then asks.
  async function askAfterMove(lang, before, { quiet = false } = {}) {
    for (let i = 0; i < 30; i += 1) {
      await wait(100);
      if (questionKey() !== before) break;
    }
    await wait(200);
    if (questionKey() === before) {
      // The step did not move (the number already has a shop, a wrong code): say the screen's own line.
      const scr = document.getElementById(`scr-${api.screen()}`);
      const bad = [...(scr?.querySelectorAll('.help.bad, .omsg.bad, .bad .help') || [])].find((e) => e.getClientRects().length && e.textContent.trim());
      if (bad) { heldSay = null; speak(bad.textContent.trim(), api.lang()); return; }
    }
    if (quiet) { lastAsked = questionKey(); return; }
    ask(lang);
  }

  /* ---------- on / off, and the tap ---------- */
  function turnOn() {
    // Inside the tap, before anything waits: unlock the one audio path the replies use.
    try { unlockSay(); } catch { /* nothing to unlock */ }
    on = true;
    api.unlock();
    if (!api.listener?.supported) { on = false; setState('off'); api.toast(T()['c.noMic']); return; }
    if (!api.listener.on) api.listener.start();
    lastAsked = '';
    misses = 0;
    setState('listening');
    place();
    preload();
    ask(curLang(), { force: true, greet: true });
  }
  function turnOff() {
    on = false;
    pending = null;
    wantPhone = false;
    ctl?.abort();
    speakGen += 1;
    stopSay();
    speakQ = Promise.resolve();
    speakingN = 0;
    strip.hidden = true;
    history = [];
    api.listener?.resume();
    api.stopListening();
    setState('off');
  }
  function tap() {
    if (!on) { turnOn(); return; }
    if (st === 'speaking' || speakingN) { misses = 0; stopSpeaking(); return; }
    turnOff();
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && on) turnOff(); });
  // The fixed lines and the size questions, so they play at once; this screen's question last
  // (the newest lines are kept first). In the language in use now.
  function preload() {
    const lang = curLang();
    const v = V(lang);
    const lines = [];
    for (const [key, x] of Object.entries(v)) {
      if (typeof x === 'string') lines.push(x);
      else if (Array.isArray(x)) lines.push(...x);
      else if (typeof x === 'function' && x.length <= 1 && !['ask', 'short', 'garmentDone', 'saidPrice', 'saidAdvance', 'saidDate'].includes(key)) {
        try { const r = x(ctx(lang)); lines.push(...(Array.isArray(r) ? r : [r])); } catch { /* a line that needs more */ }
      }
    }
    for (const f of fieldsOf(api.card()?.garment || 'shirt')) {
      const n = names(f, lang);
      lines.push(v.short(n.short), v.ask(n.obl));
    }
    const k = questionKey();
    const own = v[k];
    if (own) { const r = typeof own === 'function' ? own(ctx(lang)) : own; lines.push(...(Array.isArray(r) ? r : [r])); }
    try { preloadSay(lines.map((text) => ({ text, lang }))); } catch { /* preloading is only a head start */ }
  }

  /* ---------- the server ---------- */
  function stateFor(screen) {
    const c = api.card();
    let out = {};
    if (screen === 'measure' && c) out = { garment: c.garment, sizes: c.measurements, customer: c.customer?.name || '' };
    else if (screen === 'wrap' && c) out = { items: (c.items || [c]).map((it) => ({ garment: it.garment, price: it.price ?? null })), advance: c.advance ?? null, date: c.deliveryDate || null };
    else if (screen === 'who') out = { step: api.who.step, kind: api.who.kind };
    let full = { ...(api.screenState?.(screen) || {}), ...out, asking: askingFor(screen) };
    if (JSON.stringify(full).length > 6000) full = { ...out, asking: askingFor(screen) };
    return full;
  }
  let stubbed = false;
  // One call at a time; a newer line aborts the older one. Resolves null for a reply that is stale
  // (a newer turn, or the screen moved on while it was out).
  async function askAgent(text, lang, parser) {
    ctl?.abort();
    const myTurn = turn;
    const c = new AbortController();
    ctl = c;
    const timer = setTimeout(() => c.abort(), AGENT_MS);
    setState('thinking');
    const screen = api.screen();
    const key = questionKey();
    const body = { app: 'tailor', screen, step: stepFor(screen), state: stateFor(screen), transcript: text, lang, parser, turn: myTurn, history: history.slice(0, -1) };
    const t0 = performance.now();
    let data;
    try {
      if (stubbed) data = { source: 'fallback', actions: [] };
      else {
        if (globalThis.__voiceDelay) await wait(globalThis.__voiceDelay); // test hook: a slow network
        const res = await fetch('/api/agent', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: c.signal });
        if (res.status === 404) { stubbed = true; data = { source: 'fallback', actions: [] }; } else data = await res.json();
      }
    } catch {
      data = { error: true, source: 'timeout' };
    } finally {
      clearTimeout(timer);
      if (ctl === c) ctl = null;
    }
    const stale = myTurn !== latest || (data?.turn != null && data.turn !== myTurn) || api.screen() !== screen || questionKey() !== key;
    (globalThis.__voiceLog ??= []).push({ turn: myTurn, text, stale, source: data?.source, ms: Math.round(performance.now() - t0) });
    if (on && !speakingN) setState('listening');
    if (stale) return null;
    if (!data || typeof data !== 'object') data = { error: true };
    if (SOFT.has(data.source) && !(data.actions || []).length) data.error = true;
    data.ms = Math.round(performance.now() - t0);
    return data;
  }

  // Applies a reply. Returns 'done' (something happened or was said), or 'soft' (the server could
  // not answer: the caller falls back to the phone's own reading).
  async function apply(data, lang, { measure = false, wrap = false } = {}) {
    if (data.error) return 'soft';
    // Not speech meant for the app (noise, chatter): nothing at all, keep listening.
    if (data.ignore === true) { restoreStrip(); return 'done'; }
    const screen = api.screen();
    const list = (Array.isArray(data.actions) ? data.actions : []).map((a) => checkAction(a, { screen, garments: api.garments, garmentIn: api.garmentIn })).filter(Boolean);
    // Always the app's language (or the new one this turn switches to); a line in the other is not said.
    const sayLang = list.find((a) => a.type === 'set_lang')?.lang ?? lang;
    if (!fitsLang(data.say, sayLang)) data = { ...data, say: '' };
    showStrip({ who: `${T().vModel} · ${(data.ms / 1000).toFixed(1)} s` });
    if (!list.length) {
      // The answer did not fit the question: the server's short line, and the step stays.
      missed(sayLang, data.say);
      return 'done';
    }
    hit();
    const before = questionKey();
    const snapBefore = snap();
    for (const a of list) {
      if (actions.needsConfirm(a)) {
        // Nothing to collect on this order: said so, nothing is held.
        if (a.type === 'collect_balance' && !(api.balanceDue?.() > 0)) { speak(lineOf('noBalance', sayLang), sayLang); return 'done'; }
        pending = { action: a, lang: sayLang };
        // Collect and status: the app's own question, so what "yes" does is exactly what was asked.
        speak(a.type === 'collect_balance' || a.type === 'set_status' ? confirmLine(a, sayLang) : data.say || confirmLine(a, sayLang), sayLang);
        return 'done';
      }
      if (a.type === 'repeat' && measure) { askSize(sayLang); return 'done'; }
      await actions.run(a);
      if (a.type === 'add_item') { garmentAsked = true; needGarment = false; } // the garment is named: its first size is asked
    }
    // Measure and the wrap-up page speak their own guided line (never twice).
    const touched = list.filter((a) => a.type === 'add_measurement' || a.type === 'correct').map((a) => a.field);
    if (measure && afterMeasure(snapBefore, sayLang, touched)) return 'done';
    if (wrap && api.screen() === 'wrap' && afterWrap(snapBefore.wrap, sayLang)) return 'done';
    // Done on Measure: the app says its own line ("4 more to go", or the wrap-up question).
    const ownLine = list.some((a) => a.type === 'finish_garment' || a.type === 'to_wrap');
    const say = ownLine ? '' : String(data.say || '').trim();
    // The server's line already asks the next thing: the screen's own question is not added.
    // A request ending in "." or "।" ("...पूरा पता बताइए।", "Tell me the number.") asks too.
    const lastBit = say.split(/(?<=[.।!?？])\s+/).pop() || '';
    if (/[?？]\s*$/.test(say) || ASK_RE.test(lastBit)) { speak(say, sayLang); askAfterMove(sayLang, before, { quiet: true }); return 'done'; }
    // A line with no move (an answer on Home) is said at once; one with a move waits for the new question.
    if (say && (questionKey() !== before || list.some((a) => MOVES.has(a.type)))) holdSay(say, sayLang);
    else if (say) speak(say, sayLang);
    askAfterMove(sayLang, before);
    return 'done';
  }
  function confirmLine(a, lang) {
    if (a.type === 'sign_out') return lineOf('signOut', lang);
    if (a.type === 'collect_balance') return V(lang).collectAsk(api.money(api.balanceDue()), '');
    if (a.type === 'set_status') return V(lang).statusAsk(a.status) || lineOf('status', lang);
    if (api.screen() === 'wrap') return lineOf('wrapSend', lang);
    return lineOf('receipt', lang);
  }
  const useModel = () => brain !== 'off';
  const instant = () => showStrip({ who: T().vInstant });

  // A held action, said yes to: done, then a short line that says so and what comes next.
  async function afterYes(action, lang) {
    const before = questionKey();
    const c = ctx(lang);
    const due = action.type === 'collect_balance' ? api.balanceDue?.() : null;
    const r = await actions.run(action);
    const v = V(lang);
    if (r.result === 'no-phone') {
      // No number to send to: nothing is sent; the page asks for the number.
      lastAsked = questionKey();
      if (api.screen() === 'wrap') { wantPhone = true; speak(v.noPhone(c), lang); } else speak(v.noPhoneOrder(c), lang);
      return;
    }
    if (action.type === 'send_receipt') {
      wantPhone = false;
      lastAsked = questionKey();
      if (api.screen() !== 'wrap') speak(v.sentOk(c), lang);
      else if (api.wrapSent()) { speak(v.sentWrap(c), lang); pending = { action: { type: 'start_measure' }, lang }; } else speak(lineOf('cancelled', lang), lang); // the share sheet was closed: nothing went
      return;
    }
    if (action.type === 'set_status') {
      lastAsked = questionKey();
      // Delivered with money still owed: a second, separate question; its "yes" records the payment.
      const left = action.status === 'delivered' ? api.balanceDue?.() : 0;
      if (left > 0 && v.dueAsk) { pending = { action: { type: 'collect_balance' }, lang }; speak(v.dueAsk(api.money(left)), lang); return; }
      speak(v.statusOk(action.status), lang);
      return;
    }
    if (action.type === 'collect_balance') { lastAsked = questionKey(); speak(r.ok ? v.collectOk(api.money(due)) : lineOf('noBalance', lang), lang); return; }
    if (action.type === 'start_measure') { askAfterMove(lang, before); return; }
    askAfterMove(lang, before);
  }

  /* ---------- a finished line ---------- */
  async function local(intent, lang) {
    const before = questionKey();
    if (intent.type === 'back') api.back();
    else if (intent.type === 'navigate') api.goTab(intent.to);
    else if (intent.type === 'start_measure') {
      if (api.screen() === 'c' && cStep() === 6) { api.fill('next'); await wait(400); }
      api.startMeasure({});
    } else return false;
    hit();
    instant();
    askAfterMove(lang, before);
    return true;
  }

  async function measureTurn(t, lang, intent) {
    const g = guideWord(t);
    if (g === 'skip') { const f = asking(); if (f) skipped.add(f); hit(); instant(); askSize(lang, { full: false }); return; }
    if (g === 'repeat') { hit(); instant(); askSize(lang); return; }
    if (g === 'bill') { hit(); instant(); await api.makeBill(); return; }
    if (needGarment) {
      // The answer to "what are we stitching?": a garment word sets it, then the first size is asked.
      needGarment = false;
      const gid = api.garmentIn(t);
      if (gid) {
        hit(); instant();
        if (gid !== api.card()?.garment) api.apply([{ type: 'garment', garment: gid }]);
        skipped = new Set(); guideGarment = gid; lastAsked = questionKey(); preload();
        askSize(lang);
        return;
      }
    }
    if (g === 'nextGarment') { hit(); instant(); speak(lineOf('whichGarment', lang), lang); return; }
    if (intent && intent.type !== 'yes' && intent.type !== 'no') { await local(intent, lang); return; }
    const before = snap();
    const viaParser = () => {
      // A bare number answers the size being asked (the parser would place it by its own order).
      const n = api.bareNumber(t);
      const f = asking();
      if (n != null && f) { api.apply([{ type: 'set', field: f, value: n }]); return { understood: true, lost: '' }; }
      // "no, chest 41": the new size is what counts (the parser would read "no" as undo).
      return api.measureHear(t.replace(/^(no|nope|nahi|nahin|नहीं|नही|ना)[\s,.।]+/i, ''));
    };
    // A bare number is the size being asked, in every mode: no guessing, no wait.
    if (api.bareNumber(t) != null && asking()) { viaParser(); afterMeasure(before, lang); hit(); instant(); return; }
    if (brain === 'model') {
      const data = await askAgent(t, lang, { understood: false, partial: [] });
      if (data === null) return;
      if (await apply(data, lang, { measure: true }) === 'done') return;
      const r = viaParser();
      if (afterMeasure(before, lang)) { hit(); instant(); return; }
      if (r.understood) { hit(); instant(); return; }
      missed(lang);
      return;
    }
    const r = viaParser();
    if (afterMeasure(before, lang)) { hit(); instant(); return; }
    if (r.understood) { hit(); instant(); return; } // a command the parser ran itself ("done")
    if (brain === 'off') { missed(lang); return; }
    const data = await askAgent(t, lang, { understood: false, partial: r.lost ? [r.lost] : [] });
    if (data === null) return;
    if (await apply(data, lang, { measure: true }) === 'soft') missed(lang);
  }

  async function wrapTurn(t, lang, intent) {
    const low = t.toLowerCase();
    // A phone number while the card has none (asked for or not): put in the field, said back
    // short, then what the page asks next. Never left to the server, which cannot set it.
    if (!api.cardPhone() && !api.wrapSent?.()) {
      const d = digitsOf(t, api.readPhoneWords, 10);
      if (d) {
        hit(); instant(); api.setCardPhone(d);
        const got = api.cardPhone() === d ? (V(lang).phoneSaved?.(`${d.slice(0, 5)} ${d.slice(5)}`) || '') : '';
        lastAsked = questionKey();
        speak([got, wrapAsk(lang)].filter(Boolean).join(' '), lang);
        return;
      }
    }
    // "measure trousers too": one more garment on this order, measured next (the shirt stays).
    const addG = !api.wrapSent?.() && !/\d/.test(t) && ADD_GARMENT_RE.test(low) && api.garmentIn(t);
    if (addG && !SEND_RE.test(low)) { hit(); instant(); await actions.run({ type: 'add_item', garment: addG }); garmentAsked = true; needGarment = false; return; }
    if (SEND_RE.test(low) && !NOT_RE.test(low)) {
      hit(); instant();
      pending = { action: { type: 'send_receipt' }, lang };
      speak(lineOf('wrapSend', lang), lang);
      return;
    }
    if (intent && intent.type !== 'yes' && intent.type !== 'no') { await local(intent, lang); return; }
    const before = wrapSnap();
    if (brain === 'model') {
      const data = await askAgent(t, lang, { understood: false, partial: [] });
      if (data === null) return;
      if (await apply(data, lang, { wrap: true }) === 'done') return;
    }
    // A bare amount answers what the page is asking: the price, then the advance.
    const amt = api.bareAmount(t);
    const k = wrapNext();
    if (amt != null && (k === 'price' || k === 'advance')) {
      api.apply([k === 'price' ? { type: 'price', index: api.unpricedIndex(), amount: amt } : { type: 'advance', amount: amt }]);
      hit(); instant();
      if (!afterWrap(before, lang)) speak(wrapAsk(lang), lang);
      return;
    }
    const ok = api.wrapHear(t);
    if (ok) { hit(); instant(); if (!afterWrap(before, lang)) speak(wrapAsk(lang), lang); return; }
    if (brain !== 'fast') { missed(lang); return; }
    const data = await askAgent(t, lang, { understood: false, partial: [] });
    if (data === null) return;
    if (await apply(data, lang, { wrap: true }) === 'soft') missed(lang);
  }

  async function handle(text, id) {
    const t = String(text || '').trim();
    if (!t || !on) return;
    turn = id;
    // Not a turn at all: filler and stray words ("Hello.", "हम्म", "okay"), or the app's own words
    // heard back. No answer, nothing counted, the strip stays.
    const junk = isJunk(t, { pending: Boolean(pending), asked: askedNow(), expects: expects(), number: isNumberLine });
    if (junk || echoOf(t, recentSpoken)) { restoreStrip(); return; }
    const lang = curLang(); // the app's language, whatever language this line was said in
    showStrip({ heard: t, who: '' });
    remember('user', t);
    const screen = api.screen();
    const intent = localIntent(t, screen);

    // An action waiting for yes or no: matched here, never sent anywhere.
    if (pending) {
      const p = pending;
      const low = t.toLowerCase();
      if (intent?.type === 'yes' || (p.action.type === 'send_receipt' && SEND_RE.test(low) && !NOT_RE.test(low))) {
        pending = null; hit(); instant();
        await afterYes(p.action, lang);
        return;
      }
      if (intent?.type === 'no' || /^(cancel|रद्द)/.test(low)) {
        pending = null; hit(); instant();
        speak(lineOf(['send_receipt', 'set_status'].includes(p.action.type) ? 'cancelled' : 'okay', lang), lang);
        return;
      }
      pending = null;
    }

    // Read-back on/off, from any screen.
    const g = guideWord(t);
    if (g === 'readOn' || g === 'readOff') { api.setReadBack(g === 'readOn'); hit(); instant(); speak(lineOf(g, lang), lang); return; }

    if (screen === 'w') {
      const low = t.toLowerCase();
      const before = questionKey();
      if (CREATE_RE.test(low) || intent?.type === 'yes') { hit(); instant(); api.entry.welcome('create'); askAfterMove(lang, before); return; }
      if (SIGNIN_RE.test(low)) { hit(); instant(); api.entry.welcome('signin'); askAfterMove(lang, before); return; }
      return; // anything else on the welcome screen is let go silently
    }

    if (screen === 'c') {
      const step = cStep();
      const before = questionKey();
      if (intent?.type === 'back') { hit(); api.entry.c.back(); askAfterMove(lang, before); return; }
      if (step === 1 || step === 2) {
        // The server checks the answer fits ("apple" is not an area); without it, it is taken as said.
        if (useModel()) {
          const data = await askAgent(t, lang, { understood: false, partial: [] });
          if (data === null) return;
          if (await apply(data, lang) === 'done') return;
        }
        const v = valueOf(t);
        if (!v) { missed(lang); return; }
        hit(); instant();
        api.fill(step === 1 ? 'name' : 'area', v);
        askAfterMove(lang, before);
        return;
      }
      if (step === 3) {
        const d = digitsOf(t, api.readPhoneWords, 10);
        if (d) { hit(); instant(); api.fill('phone', d); askAfterMove(lang, before); return; }
        if (!useModel()) { missed(lang); return; }
        const data = await askAgent(t, lang, { understood: false, partial: [] });
        if (data === null) return;
        if (await apply(data, lang) === 'soft') missed(lang);
        return;
      }
      if (step === 4) {
        const d = digitsOf(t, api.readPhoneWords, 6);
        if (!d) { missed(lang); return; }
        hit(); instant();
        api.fill('code', d);
        askAfterMove(lang, before);
        return;
      }
      if (step === 6) {
        // "Shall we take the first measurement?" - yes starts it.
        if (intent?.type === 'start_measure' || intent?.type === 'yes') { await local({ type: 'start_measure' }, lang); return; }
        const low6 = t.toLowerCase().replace(/[.!,।]/g, ' ').replace(/\s+/g, ' ').trim();
        if (intent?.type === 'no' || intent?.type === 'navigate' || NEXT_RE.test(low6) || OPEN_SHOP_RE.test(low6)) { hit(); instant(); api.fill('next'); askAfterMove(lang, before); return; }
        if (!useModel()) { missed(lang); return; }
        const data = await askAgent(t, lang, { understood: false, partial: [] });
        if (data === null) return;
        if (await apply(data, lang) === 'soft') missed(lang);
      }
      return;
    }

    if (screen === 's') {
      const before = questionKey();
      if (intent?.type === 'back') { hit(); api.back(); askAfterMove(lang, before); return; }
      const code = api.entry.s.step === 'code';
      const d = digitsOf(t, api.readPhoneWords, code ? 6 : 10);
      if (d) { hit(); instant(); api.fill(code ? 'code' : 'phone', d); askAfterMove(lang, before); return; }
      if (code || !useModel()) { missed(lang); return; }
      const data = await askAgent(t, lang, { understood: false, partial: [] });
      if (data === null) return;
      if (await apply(data, lang) === 'soft') missed(lang);
      return;
    }

    if (screen === 'who') {
      const before = questionKey();
      if (intent && intent.type !== 'yes' && intent.type !== 'no' && intent.type !== 'start_measure') { await local(intent, lang); return; }
      const low = t.toLowerCase().replace(/[.!]/g, '').trim();
      if (api.who.step === 2 && (SKIP_WHO_RE.test(low) || intent?.type === 'no')) { hit(); instant(); api.who.skip(); askAfterMove(lang, before); return; }
      const d = digitsOf(t, api.readPhoneWords, 10);
      // A name is taken as said, on the phone: a new customer is never refused.
      if (api.who.step === 2 && api.who.kind === 'phone') {
        if (!d) { missed(lang); return; }
        api.who.fill(d);
      } else if (d) api.who.fill(d);
      else {
        const v = valueOf(t);
        if (!v) { missed(lang); return; }
        api.who.fill(v);
      }
      hit(); instant();
      askAfterMove(lang, before);
      return;
    }

    if (screen === 'measure') { await measureTurn(t, lang, intent); return; }
    if (screen === 'wrap') { await wrapTurn(t, lang, intent); return; }

    // Home, the lists, an order, the shop page.
    if (intent && intent.type !== 'yes' && intent.type !== 'no') { await local(intent, lang); return; }
    if (!useModel()) { missed(lang); return; }
    const data = await askAgent(t, lang, { understood: false, partial: [] });
    if (data === null) return;
    if (await apply(data, lang) === 'soft') missed(lang);
  }

  let chain = Promise.resolve();
  function queue(t) {
    // A newer line aborts the call still out for an older one; that reply is then dropped.
    const id = ++latest;
    ctl?.abort();
    chain = chain.then(() => handle(t, id)).catch((err) => { console.error(err); missed(curLang()); });
    return chain;
  }
  function take(text) {
    if (!on) return false;
    // PIN screens: the microphone is ignored; nothing heard there is read or sent anywhere.
    if (isPinScreen()) return true;
    // While the app speaks (and a moment after), what the microphone hears is the app itself.
    if (speakingN || Date.now() < muteUntil) { heardWhileSpeaking = 0; return true; }
    // Words that began while the app was speaking are its own voice (or talk over it): dropped.
    const began = heardWhileSpeaking;
    heardWhileSpeaking = 0;
    if (began && Date.now() - began < 4000) return true;
    const t = String(text || '').trim();
    const flat = (s) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
    if (t && lastSpoken && flat(t) === flat(lastSpoken)) return true;
    queue(t);
    return true;
  }

  setState('off');
  place();
  setTimeout(preload, 0);

  return {
    get on() { return on; },
    take,
    tap,
    // Words still coming in: Measure and the wrap-up page show them themselves; elsewhere the strip does.
    interim(text) {
      if (!on) return false;
      if (speakingN) { if (String(text || '').trim() && !heardWhileSpeaking) heardWhileSpeaking = Date.now(); return true; }
      if (isPinScreen()) return true;
      const s = api.screen();
      if (s === 'measure') return false;
      if (s === 'wrap') { api.wrapInterim(text); return true; }
      if (String(text || '').trim()) showStrip({ heard: String(text).trim(), who: '' });
      return true;
    },
    // Measure's own read-back: a size (guided) is said by voice mode's line; the rest in the same voice.
    readback(text, lang, guided) { if (!on) return false; if (!guided && lang === curLang()) speak(text, lang); return true; },
    // A line the screen shows (a warning, "3 more to go"): said aloud too in voice mode.
    // Shown in the app's language; when he is speaking the other one, the screen alone shows it.
    // by(l): the same line in language l, so it is said in the language he is speaking now.
    tell(text, lang, by = null) {
      if (!on || !text) return;
      if (lang === curLang()) speak(text, lang);
      else if (by) speak(by(curLang()), curLang());
    },
    screenChanged() {
      if (api.screen() !== 'measure') { garmentAsked = false; needGarment = false; }
      if (api.screen() !== 'wrap') wantPhone = false;
      // He tapped to another screen: the reply still out and the lines still queued are for the
      // old one, so they are dropped; the new screen asks its own question.
      if (on && Date.now() - tappedAt < 1500) {
        tappedAt = 0;
        latest += 1;
        ctl?.abort();
        pending = null;
        heldSay = null;
        if (speakingN) stopSpeaking(); else speakGen += 1;
      }
      requestAnimationFrame(place);
      setTimeout(place, 350);
      // Every screen change in voice mode ends with the app saying what it needs next.
      if (on) { clearTimeout(askTimer); askTimer = setTimeout(() => ask(curLang()), 450); } else setTimeout(preload, 500);
    },
    // The language pill (or a spoken "Hindi" / "speak English"): voice lines switch with the app at once.
    langChanged() {
      label();
      preload();
      if (on) { if (speakingN) stopSpeaking(); lastAsked = ''; ask(curLang(), { force: true }); }
    },
    get brain() { return brain; },
    setBrain(b) { if (BRAINS.includes(b)) { brain = b; store.set(b); } },
    // The test hook: a line as if it had been spoken (PIN screens ignore it like the microphone).
    inject(text) {
      if (!on) turnOn();
      if (isPinScreen()) return Promise.resolve('ignored');
      muteUntil = 0;
      return queue(String(text || '').trim());
    },
    get pending() { return pending; },
  };
}
