// Welcome ("Your tailor remembers you.") and signing in: the phone number (typed, or said
// with the mic: the app's own speech engine, public/speech.js, read by core/phonewords.js),
// then the six-box one-time code (the tailor app's code screen). Approved prototype:
// finale/design/customer-welcome. Routes: /me (Welcome), /me/sign-in (phone, then code).
import { WORDS as TW } from '/tailor/words.js';
import { esc, IC, markSVG, gradDef, MK, waveD, prettyPhone } from '/tailor/ui.js';
import { createListener, speechSupported, streamSupported } from '/speech.js';
import { readPhoneWords } from '/core/phonewords.js';
import { WORDS } from './words.js';
import { phoneDigits, phoneShown } from './phone.js';

let played = false; // the opening plays once per visit
let speechCfg = null;

const letters = (w) => [...w].map((c) => `<span class="l">${c}</span>`).join('');
const brandHTML = () => `<div class="brand" role="img" aria-label="tapetalk"><span class="mkw">${markSVG()}</span><span class="word" aria-hidden="true">${letters('tapetalk')}</span></div>`;
const subTop = () => `<header class="topbar c-top">
    <button class="icon-btn" type="button" data-act="back" data-tl="back">${IC.back}</button>
    <span class="mkw">${markSVG()}</span>
    <span class="lslot"></span>
  </header>`;

function splashHTML() {
  const id = `cs${Math.random().toString(36).slice(2, 7)}`;
  return `<div class="splash" aria-hidden="true"><div class="lockup brand">
    <span class="mkw"><svg viewBox="0 0 112 56"><defs>${gradDef(`${id}g`)}</defs>
      <g class="tapeg"><path class="tape" fill="none" stroke="#FFD022" stroke-linecap="round" stroke-linejoin="round"/>
        <path class="ticks" fill="none" stroke="#140C08" stroke-opacity=".5" stroke-dasharray=".55 3.4" stroke-width="3.6" transform="translate(0 -1.9)"/></g>
      <path class="grad" fill="none" stroke="url(#${id}g)" stroke-linecap="round" stroke-linejoin="round"/>
    </svg></span><span class="word">${letters('tapetalk')}</span></div></div>`;
}

export function mount(container, ctx) {
  const T = () => WORDS[ctx.lang];
  const TT = () => TW[ctx.lang];
  const startStep = ctx.route === 'signin' ? 'phone' : 'welcome';
  const opening = startStep === 'welcome' && !played && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  played = true;

  container.innerHTML = `<div class="vw${opening ? ' anim' : ''}">
    <section class="view v-welcome" data-view="welcome">
      <header class="topbar">${brandHTML()}<span class="lslot"></span></header>
      <div class="w-copy">
        <h1 class="hl"><span data-t="w.h1"></span><em data-t="w.h2"></em></h1>
        <p class="sub"><span data-t="w.s1"></span> <span data-t="w.s2"></span></p>
      </div>
      <div class="hero"><img src="/img/me-hero.webp" width="1530" height="1348" alt="" data-alt="w.alt" draggable="false"></div>
      <div class="sheet">
        <button class="btn" type="button" data-act="orders" data-t="w.orders"></button>
        <button class="link" type="button" data-act="find" data-t="w.find"></button>
      </div>
    </section>
    <section class="view v-phone" data-view="phone">
      ${subTop()}
      <div class="c-main">
        <h1 class="q" id="pq"><span data-t="p.q1"></span><em data-t="p.q2"></em></h1>
        <div class="entry"><label class="uline"><span class="prefix">+91</span><input class="big" id="cphone" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="98450 12345" maxlength="20" aria-labelledby="pq" aria-describedby="ph"></label>
          <button class="mic" id="cmic" type="button" data-tl="p.micLabel" hidden>${IC.mic}</button></div>
        <p class="help" id="ph" aria-live="polite"></p>
        <div class="grow"></div>
        <button class="btn" id="cont" type="button" data-act="send" data-t="p.go" disabled></button>
      </div>
    </section>
    <section class="view v-code" data-view="code">
      ${subTop()}
      <div class="c-main">
        <h1 class="q"><span data-tt="o.h1"></span><em data-tt="o.h2"></em></h1>
        <p class="sent"></p>
        <div class="otp" role="group">${Array.from({ length: 6 }, (_, i) => `<input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder=" " autocomplete="${i ? 'off' : 'one-time-code'}" data-digit="${i + 1}">`).join('')}</div>
        <p class="help omsg" aria-live="polite"></p>
        <p class="quiet-line nosms" hidden></p>
        <div class="resend"><span class="cd"></span><button class="inl rs" type="button" hidden data-tt="o.resend"></button></div>
        <div class="grow"></div>
        <button class="btn" id="ccheck" type="button" data-act="check" data-t="p.go"></button>
      </div>
    </section>
    ${opening ? splashHTML() : ''}
  </div>`;
  const root = container.firstElementChild;
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => [...root.querySelectorAll(s)];
  const slot = document.createElement('span');
  slot.setAttribute('data-lang-slot', '');

  /* ---------- words ---------- */
  let helpState = ctx.query?.get('again') === '1' ? 'again' : ''; // after the session ended
  function write() {
    const t = T();
    $$('[data-t]').forEach((e) => { e.textContent = t[e.dataset.t]; });
    $$('[data-tt]').forEach((e) => { e.textContent = TT()[e.dataset.tt]; });
    $$('[data-tl]').forEach((e) => e.setAttribute('aria-label', e.dataset.tl === 'back' ? t.back : t[e.dataset.tl]));
    $$('[data-alt]').forEach((e) => { e.alt = t[e.dataset.alt]; });
    setHelp(helpState);
    renderCode();
    if (L) L.setLang(ctx.lang === 'hi' ? 'hi-IN' : 'en-IN');
  }

  /* ---------- steps ---------- */
  let step = startStep;
  function show(id, dir) {
    step = id;
    for (const v of $$('.view')) {
      const on = v.dataset.view === id;
      v.classList.remove('fwd', 'back');
      v.classList.toggle('cur', on);
      if (on && dir) { void v.offsetWidth; v.classList.add(dir); }
    }
    $(`.view[data-view="${id}"] .lslot`).append(slot);
    if (id !== 'phone') stopListening();
  }

  /* ---------- phone number ---------- */
  const phone = $('#cphone');
  const cont = $('#cont');
  const mic = $('#cmic');
  const help = $('#ph');
  const digits = () => phone.value.replace(/\D/g, '');
  // Typed, pasted ("+91 55500 12345") or heard: always the same ten digits.
  function fmtPhone() {
    const d = phoneDigits(phone.value);
    phone.value = phoneShown(d);
    cont.disabled = d.length !== 10;
    $('.uline').classList.remove('bad');
  }
  phone.addEventListener('input', fmtPhone);
  phone.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !cont.disabled) { e.preventDefault(); sendCode(); } });

  const canDictate = () => Boolean(speechSupported || (speechCfg?.speech === 'elevenlabs' && streamSupported));
  let helpTimer = 0;
  function setHelp(state, extra = null) { // '' rest | live | noNum | noMic | bad | wait | error
    helpState = state;
    clearTimeout(helpTimer);
    const t = T();
    const key = { live: 'p.listen', noNum: 'p.noNum', noMic: 'p.noMic', bad: 'p.bad', wait: 'p.wait', again: 'p.again' }[state] ?? (canDictate() ? 'p.mic' : 'p.help');
    help.className = `help${state === 'live' ? ' live' : state && state !== 'wait' && state !== 'again' ? ' bad' : ''}`;
    help.textContent = state === 'error' ? extra : t[key];
    if (state === 'noNum' || state === 'noMic') helpTimer = setTimeout(() => { if (helpState === state) setHelp(''); }, 3000);
  }

  let L = null; // the listener while the mic is on
  function stopListening(state = '') {
    if (!L) return;
    const l = L;
    L = null;
    mic.classList.remove('on');
    try { l.stop(); } catch { /* already stopped */ }
    setHelp(state);
  }
  function startListening() {
    let said = '';
    const fill = (words) => {
      const h = readPhoneWords(words);
      if (h.digits && h.digits !== digits()) { phone.value = h.digits; fmtPhone(); }
      return h;
    };
    const l = createListener({
      onInterim: (text) => { if (L === l && fill(`${said} ${text}`).done) { stopListening(); cont.focus({ preventScroll: true }); } },
      onFinal: (text) => {
        if (L !== l) return;
        said = `${said} ${text || ''}`;
        const h = fill(said);
        if (h.digits.length === 10) { stopListening(); cont.focus({ preventScroll: true }); } else if (!h.digits) stopListening('noNum');
      },
      onState: (s) => { if (L === l && ['denied', 'nomic', 'error', 'unsupported'].includes(s)) stopListening('noMic'); },
    }, { stream: speechCfg?.speech === 'elevenlabs' });
    if (!l.supported) { setHelp('noMic'); return; }
    l.setLang(ctx.lang === 'hi' ? 'hi-IN' : 'en-IN');
    L = l;
    mic.classList.add('on');
    setHelp('live');
    l.start();
  }
  mic.addEventListener('click', () => (L ? stopListening() : startListening()));

  /* ---------- the code ---------- */
  const inputs = $$('.otp input');
  const box = $('.otp');
  let sentTo = '';
  let shown = null; // the code the server showed (no SMS service)
  let codeState = '';
  let codeExtra = null;
  let left = 0;
  let timer = null;
  let busy = false;
  function renderCode() {
    const tt = TT();
    const [before, after = ''] = tt['o.sent']('§').split('§');
    $('.sent').innerHTML = `${esc(before)}<b>+91 ${esc(prettyPhone(sentTo))}</b>${esc(after)} <button class="inl chg" type="button">${esc(tt['o.change'])}</button>`;
    const bad = ['wrong', 'short', 'expired', 'many', 'error'].includes(codeState);
    const msg = $('.omsg');
    msg.className = `help omsg${bad ? ' bad' : codeState === 'ok' ? ' good' : ''}`;
    const words = {
      wrong: codeExtra != null ? tt['o.wrongLeft'](codeExtra) : tt['o.wrong'], short: tt['o.short'], expired: tt['o.expired'],
      many: tt['o.tooMany'], resent: tt['o.resent'], error: codeExtra,
    };
    if (codeState === 'ok') msg.innerHTML = `<span class="chk">${IC.chk}</span><span>${esc(tt['o.ok'])}</span>`;
    else msg.textContent = words[codeState] || '';
    box.classList.toggle('err', bad && codeState !== 'short');
    box.classList.toggle('ok', codeState === 'ok');
    box.setAttribute('aria-label', tt['o.group']);
    inputs.forEach((inp, i) => inp.setAttribute('aria-label', tt['o.digit'](i + 1)));
    const nosms = $('.nosms');
    nosms.hidden = !shown;
    if (shown) nosms.textContent = tt['o.noSms'](shown);
    const cd = $('.cd');
    cd.textContent = left > 0 ? tt['o.resendIn'](`0:${String(left).padStart(2, '0')}`) : '';
    cd.hidden = left <= 0 || codeState === 'ok';
    $('.rs').hidden = left > 0 || codeState === 'ok';
  }
  const shake = (el) => { el.classList.remove('bad'); void el.offsetWidth; el.classList.add('bad'); };
  const errWords = (err) => {
    if (err?.offline) return TT().offline;
    if (err?.status === 429) return TT()['o.wait'](Math.max(1, Math.ceil((err.retryAfter || 60) / 60)));
    return err?.message || TT().offline;
  };
  async function askCode(p) {
    const r = await ctx.api('/api/me/code', { method: 'POST', body: { phone: p } });
    sentTo = p;
    shown = r.code || null;
    inputs.forEach((i) => { i.value = ''; });
    codeState = '';
    left = r.resendIn || 30;
    clearInterval(timer);
    timer = setInterval(() => { left = Math.max(0, left - 1); if (!left) clearInterval(timer); renderCode(); }, 1000);
    renderCode();
  }
  async function sendCode() {
    const d = digits();
    if (d.length !== 10) { shake($('.uline')); setHelp('bad'); return; }
    if (busy) return;
    busy = true;
    cont.disabled = true;
    setHelp('wait');
    try {
      await askCode(d);
      setHelp('');
      show('code', 'fwd');
      inputs[0].focus({ preventScroll: true });
    } catch (err) {
      setHelp('error', errWords(err));
    } finally {
      busy = false;
      cont.disabled = digits().length !== 10;
    }
  }
  async function check() {
    if (busy || codeState === 'ok') return;
    const code = inputs.map((i) => i.value).join('');
    if (code.length < 6) { codeState = 'short'; shake(box); renderCode(); return; }
    busy = true;
    try {
      const r = await ctx.api('/api/me/verify', { method: 'POST', body: { phone: sentTo, code } });
      codeState = 'ok';
      codeExtra = null;
      clearInterval(timer);
      left = 0;
      renderCode();
      ctx.setMe(r.me);
      const next = ctx.query.get('next');
      setTimeout(() => ctx.go(next && next.startsWith('/') && !next.startsWith('//') ? next : '/me/orders', { replace: true }), 550);
    } catch (err) {
      codeExtra = null;
      if (err.offline) { codeState = 'error'; codeExtra = TT().offline; } else if (err.status === 401) { codeState = 'wrong'; codeExtra = err.attemptsLeft ?? null; } else if (err.status === 410) codeState = 'expired';
      else if (err.status === 429) codeState = 'many';
      else { codeState = 'error'; codeExtra = err.message; }
      shake(box);
      renderCode();
      setTimeout(() => { inputs.forEach((i) => { i.value = ''; }); inputs[0].focus({ preventScroll: true }); }, 450);
    } finally { busy = false; }
  }
  inputs.forEach((p, i) => {
    p.addEventListener('input', () => {
      const d = p.value.replace(/\D/g, '');
      if (d.length > 1) {
        d.split('').slice(0, 6 - i).forEach((c, j) => { inputs[i + j].value = c; });
        inputs[Math.min(5, i + d.length)].focus();
      } else {
        p.value = d;
        if (d && i < 5) inputs[i + 1].focus();
      }
      if (codeState && codeState !== 'ok') { codeState = ''; renderCode(); }
      if (inputs.every((x) => x.value)) check();
    });
    p.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !p.value && i > 0) { inputs[i - 1].value = ''; inputs[i - 1].focus(); e.preventDefault(); }
      if (e.key === 'Enter') check();
    });
  });
  $('.rs').addEventListener('click', async () => {
    try { await askCode(sentTo); codeState = 'resent'; } catch (err) { codeState = 'error'; codeExtra = errWords(err); }
    renderCode();
    inputs[0].focus({ preventScroll: true });
  });

  /* ---------- taps ---------- */
  root.addEventListener('click', (e) => {
    if (e.target.closest('.chg')) { show('phone', 'back'); phone.focus({ preventScroll: true }); return; }
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (a === 'orders') ctx.go(ctx.signedIn ? '/me/orders' : '/me/sign-in');
    else if (a === 'find') ctx.go('/me/tailors');
    else if (a === 'send') sendCode();
    else if (a === 'check') check();
    else if (a === 'back') {
      if (step === 'code') { show('phone', 'back'); phone.focus({ preventScroll: true }); } else ctx.back('/me');
    }
  });

  /* ---------- start ---------- */
  const pre = (ctx.query.get('phone') || ctx.lastPhone() || '').replace(/\D/g, '').slice(-10);
  if (pre.length === 10 && startStep === 'phone') { phone.value = pre; fmtPhone(); }
  write();
  show(startStep);
  const offLang = ctx.onLang(write);
  if (startStep === 'phone') setTimeout(() => phone.focus({ preventScroll: true }), 120);
  (async () => {
    if (!speechCfg) { try { speechCfg = await ctx.api('/api/config'); } catch { speechCfg = {}; } }
    mic.hidden = !canDictate();
    setHelp(helpState);
  })();
  if (opening) startSplash(root);

  return {
    unmount() {
      offLang();
      stopListening();
      clearInterval(timer);
      clearTimeout(helpTimer);
    },
  };
}

/* ---------- the opening: the tape slides in and snaps into the wave (the prototype's A3) ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, p) => a + (b - a) * p;
const eo = (p) => 1 - (1 - p) ** 3;
const eio = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const backE = (p) => { const c = 1.9; return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2; };
const DUR = 1400;
function startSplash(scr) {
  scr.style.setProperty('--wo', 0);
  const run = () => {
    const sp = scr.querySelector('.splash');
    if (!sp) return;
    const L = sp.querySelector('.lockup'); const mkw = L.querySelector('.mkw'); const word = L.querySelector('.word'); const svg = L.querySelector('svg');
    const P = { grad: svg.querySelector('.grad'), tapeg: svg.querySelector('.tapeg'), tape: svg.querySelector('.tape'), ticks: svg.querySelector('.ticks') };
    const sw = scr.offsetWidth; const sh = scr.offsetHeight; const lw = L.offsetWidth; const lh = L.offsetHeight; const mw = mkw.offsetWidth;
    const s = Math.min(1.8, (sw * 0.8) / lw); const cy = sh * 0.47;
    const G = { sw, s, mw, xMark: sw / 2 - (mw / 2) * s, xLock: sw / 2 - (lw / 2) * s, y: cy - (lh / 2) * s };
    const stroke = (path, d, w, op = 1) => { path.setAttribute('d', d); path.setAttribute('stroke-width', w); path.style.opacity = op; };
    const frameAt = (t) => {
      const slide = eo(seg(t, 0, 460)); const snap = seg(t, 440, 800);
      const xa = lerp(-70, MK.xa, eo(snap)); const xb = lerp(182, MK.xb, eo(snap));
      const dx = (1 - slide) * -(G.sw / ((G.mw * G.s) / 112) + 260);
      const d = waveD(backE(snap) * (snap > 0 ? 1 : 0), { xa, xb, n: 200 });
      const w = lerp(10, MK.sw, eo(snap));
      P.tapeg.style.opacity = 1; P.tapeg.setAttribute('transform', `translate(${dx.toFixed(1)} 0)`);
      stroke(P.tape, d, w); P.ticks.setAttribute('d', d); P.ticks.style.opacity = 1 - seg(t, 640, 840);
      P.ticks.setAttribute('stroke-width', (w * 0.45).toFixed(2)); P.ticks.setAttribute('transform', `translate(0 ${(-w * 0.26).toFixed(2)})`);
      stroke(P.grad, d, w, eio(seg(t, 640, 920)));
      P.tape.style.opacity = 1 - seg(t, 860, 940);
      word.style.clipPath = `inset(-20% ${(100 * (1 - eio(seg(t, 760, 1040)))).toFixed(1)}% -20% 0)`;
      const x = lerp(G.xMark, G.xLock, eio(seg(t, 680, 960)));
      L.style.transform = `translate(${x.toFixed(2)}px,${G.y.toFixed(2)}px) scale(${G.s.toFixed(4)})`;
      const wo = eio(seg(t, 1040, 1400));
      sp.style.opacity = 1 - wo;
      return wo;
    };
    scr.classList.add('hidebrand');
    const finish = () => { scr.style.setProperty('--wo', 1); sp.remove(); scr.classList.remove('hidebrand', 'anim'); };
    scr.style.setProperty('--wo', frameAt(0));
    setTimeout(() => {
      const t0 = performance.now();
      const tick = (now) => {
        if (!scr.isConnected) return;
        const tt = now - t0;
        scr.style.setProperty('--wo', frameAt(Math.min(tt, DUR)));
        if (tt >= DUR) { finish(); return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, 250);
  };
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(run));
}
