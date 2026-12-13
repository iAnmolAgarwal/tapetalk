// The way in: the opening animation, Welcome, Create my shop (one question per screen), Sign in
// with a phone number and a one-time code, and the PIN pad ("Welcome back").
//
// createEntry(app) where app gives:
//   T()                       the words of the current language
//   go(name, { back })        show a screen ('w', 'c', 's', 'p', ...)
//   auth                      public/tailor/auth.js
//   canDictate()              true when a speech service can fill a field
//   dictate({ input, btn, help, helpKey, phone, next })  fill a field by voice
//   onShop(data)              after a shop was created or signed in: { shop, pinCheck }
//   afterCreate()             "Open my shop" on the shop sign: to Home
//   afterSignIn()             after a sign-in or the PIN: open the app
//   lockShop()                { shopName, pinCheck } of the shop on this phone, for the PIN pad
//   onUnlock()                the right PIN on the PIN pad
import { $, $$, esc, IC, brandHTML, markSVG, gradDef, lettersHTML, waveD, MK, reduced, prettyPhone, phoneTen } from './ui.js';

const PIN_TRIES = 5;
const PIN_LOCK_MS = 15 * 60 * 1000;
const FAILS_KEY = 'tt.pinFails';

const langBtn = () => '<button class="lang" type="button" data-act="lang"></button>';
const peek = () => '<div class="peek" aria-hidden="true"><div class="peek-in"><img src="/img/hero.webp" alt="" draggable="false"></div></div>';

function codeUI() {
  const boxes = Array.from({ length: 6 }, (_, i) => `<input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder=" " autocomplete="${i ? 'off' : 'one-time-code'}" data-digit="${i + 1}">`).join('');
  return `<p class="sent"></p>
    <div class="otp" role="group">${boxes}</div>
    <p class="help omsg" aria-live="polite"></p>
    <p class="quiet-line nosms" hidden></p>
    <div class="resend"><span class="cd"></span><button class="inl rs" type="button" hidden data-t="o.resend"></button></div>`;
}

function micStep(n, field, ph) {
  return `<section class="step" data-s="${n}" aria-labelledby="cq${n}">
    <h1 class="q" id="cq${n}"><span data-t="c.q${n}a"></span><em data-t="c.q${n}b"></em></h1>
    <div class="entry"><label class="uline"><input class="big${field === 'area' ? ' smaller' : ''}" data-f="${field}" type="text" maxlength="60" autocomplete="off" enterkeyhint="next" data-ph="${ph}" aria-labelledby="cq${n}"></label>
      <button class="mic" type="button" data-act="mic" data-tl="c.micLabel">${IC.mic}</button></div>
    <p class="help" data-help="c.mic" aria-live="polite"></p>
  </section>`;
}

const SCREENS = {
  w: () => `<header class="topbar">${brandHTML()}${langBtn()}</header>
    <div class="w-copy">
      <h1 class="hl"><span data-t="w.h1"></span><em data-t="w.h2"></em></h1>
      <p class="sub" data-t="w.sub"></p>
    </div>
    <div class="hero"><img src="/img/hero.webp" data-alt="heroAlt" alt="" draggable="false"></div>
    <div class="sheet">
      <button class="btn" type="button" data-act="go-c" data-t="w.create"></button>
      <button class="link" type="button" data-act="go-s" data-t="w.have"></button>
    </div>`,
  c: () => `<header class="topbar c-top">
      <button class="icon-btn" type="button" data-act="back" data-tl="back">${IC.back}</button>
      <span class="mkw">${markSVG()}</span>
      ${langBtn()}
    </header>
    <div class="c-main">
      <div class="prog"><span class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="pt"></span></div>
      <div class="steps">
        ${micStep(1, 'name', 'c.namePh')}
        ${micStep(2, 'area', 'c.areaPh')}
        <section class="step" data-s="3" aria-labelledby="cq3">
          <h1 class="q" id="cq3"><span data-t="c.q3a"></span><em data-t="c.q3b"></em></h1>
          <div class="entry"><label class="uline"><span class="prefix">+91</span><input class="big" data-f="phone" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="98450 12345" maxlength="17" aria-labelledby="cq3"></label>
            <button class="mic" type="button" data-act="mic" data-tl="c.micLabel">${IC.mic}</button></div>
          <p class="help" data-help="c.mic" data-off="c.phoneHelp" aria-live="polite"></p>
        </section>
        <section class="step code-step" data-s="4" aria-labelledby="cq4">
          <h1 class="q" id="cq4"><span data-t="o.h1"></span><em data-t="o.h2"></em></h1>
          ${codeUI()}
        </section>
        <section class="step" data-s="5" aria-labelledby="cq5">
          <h1 class="q" id="cq5"><span data-t="c.q4a"></span><em data-t="c.q4b"></em></h1>
          <div class="pins" role="group" aria-labelledby="cq5">${Array.from({ length: 6 }, (_, i) => `<input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder=" " autocomplete="${i ? 'off' : 'new-password'}" data-pin="${i + 1}">`).join('')}</div>
          <p class="help" data-help="c.pinHelp" aria-live="polite"></p>
        </section>
        <section class="step done" data-s="6" aria-labelledby="cq6">
          <div class="hang"><span class="cord l"></span><span class="cord r"></span>
            <div class="board"><div class="nm" data-sign="name"></div><span class="mk2">${markSVG()}</span><div class="ar" data-sign="area"></div></div></div>
          <h1 class="q" id="cq6"><span data-sign="name"></span><em data-t="c.ready"></em></h1>
          <p class="help" data-t="c.readyHelp"></p>
        </section>
      </div>
      ${peek()}
      <button class="btn" type="button" data-act="c-next"></button>
    </div>`,
  s: () => `<header class="topbar c-top">
      <button class="icon-btn" type="button" data-act="back" data-tl="back">${IC.back}</button>
      <span class="mkw">${markSVG()}</span>
      ${langBtn()}
    </header>
    <div class="c-main s-main">
      <div class="s-st s-phone cur">
        <h1 class="q s-q"><span data-t="s.h1"></span><em data-t="s.h2"></em></h1>
        <p class="flabel" id="s-ph" data-t="s.phone"></p>
        <div class="entry s-entry"><label class="uline s-line"><span class="prefix">+91</span><input class="big" data-f="phone" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="98450 12345" maxlength="17" aria-labelledby="s-ph"></label>
          <button class="mic" type="button" data-act="mic" data-tl="c.micLabel">${IC.mic}</button></div>
        <p class="help s-phmsg" aria-live="polite"></p>
      </div>
      <div class="s-st s-code">
        <h1 class="q s-q"><span data-t="o.h1"></span><em data-t="o.h2"></em></h1>
        ${codeUI()}
      </div>
      ${peek()}
      <button class="btn" type="button" data-act="s-go"></button>
    </div>`,
  p: () => `<header class="topbar">${brandHTML()}${langBtn()}</header>
    <div class="p-body">
      <div class="p-who"><div class="avatar"><img src="/img/hero.webp" alt="" draggable="false"></div>
        <p class="hello" data-t="p.hello"></p><h1 class="p-shop"></h1></div>
      <div class="p-pin">
        <p class="lbl"></p>
        <div class="pdots" role="img"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <p class="pmsg" aria-live="assertive"></p>
      </div>
      <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<button class="key" type="button" data-key="${k}">${k}</button>`).join('')}<span></span><button class="key" type="button" data-key="0">0</button><button class="key ghost" type="button" data-key="del" data-tl="p.del">${IC.del}</button></div>
      <div class="p-links">
        <button class="small" type="button" data-act="other"><span data-t="p.notyou"></span> <u data-t="p.other"></u></button>
      </div>
    </div>`,
};

/* ---------- six boxes with auto-advance, paste and backspace ---------- */
function wireBoxes(inputs, onChange, onEnter) {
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
      onChange?.();
    });
    p.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !p.value && i > 0) { inputs[i - 1].value = ''; inputs[i - 1].focus(); e.preventDefault(); onChange?.(); }
      if (e.key === 'Enter') onEnter?.();
    });
    p.addEventListener('focus', () => p.select());
  });
}
const shake = (el) => { el.classList.remove('bad'); void el.offsetWidth; el.classList.add('bad'); setTimeout(() => el.classList.remove('bad'), 450); };
const fmtPhone = (inp) => { const d = phoneTen(inp.value); inp.value = d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d; };
const phoneOf = (inp) => phoneTen(inp.value);
const minutes = (sec) => Math.max(1, Math.ceil((sec || 60) / 60));

export function createEntry(app) {
  const { T, auth } = app;
  for (const [id, html] of Object.entries(SCREENS)) $(`#scr-${id}`).innerHTML = html();

  /* ---------- the one-time code block (used by Create and Sign in) ---------- */
  function codeCtl(root) {
    const inputs = $$('.otp input', root);
    const box = $('.otp', root);
    const msg = $('.omsg', root);
    const cd = $('.cd', root);
    const rs = $('.rs', root);
    const sent = $('.sent', root);
    const nosms = $('.nosms', root);
    let phone = '';
    let purpose = null; // 'create' or 'signin': the server checks the number before sending
    let left = 0;
    let timer = null;
    let state = '';
    let extra = null;
    let shown = null; // the code the server showed (no SMS service)
    let busy = false;
    const ctl = { onOk: null, onChange: null };
    const render = () => {
      const t = T();
      const [before, after = ''] = t['o.sent']('§').split('§');
      sent.innerHTML = `${esc(before)}<b>+91 ${esc(prettyPhone(phone))}</b>${esc(after)} <button class="inl chg" type="button">${esc(t['o.change'])}</button>`;
      const bad = ['wrong', 'short', 'expired', 'many', 'error'].includes(state);
      msg.className = `help omsg${bad ? ' bad' : state === 'ok' ? ' good' : ''}`;
      const words = {
        wrong: extra != null ? t['o.wrongLeft'](extra) : t['o.wrong'], short: t['o.short'], expired: t['o.expired'], many: t['o.tooMany'],
        resent: t['o.resent'], error: extra || t.wrong, wait: extra,
      };
      if (state === 'ok') msg.innerHTML = `<span class="chk">${IC.chk}</span><span>${esc(t['o.ok'])}</span>`;
      else msg.textContent = words[state] || '';
      box.classList.toggle('err', bad && state !== 'short');
      box.classList.toggle('ok', state === 'ok');
      box.setAttribute('aria-label', t['o.group']);
      inputs.forEach((inp, i) => inp.setAttribute('aria-label', t['o.digit'](i + 1)));
      nosms.hidden = !shown;
      if (shown) nosms.textContent = t['o.noSms'](shown);
      cd.textContent = left > 0 ? t['o.resendIn'](`0:${String(left).padStart(2, '0')}`) : '';
      cd.hidden = left <= 0 || state === 'ok';
      rs.hidden = left > 0 || state === 'ok';
    };
    ctl.render = render;
    ctl.phone = () => phone;
    // Ask the server for a code; resolves true when one is on its way.
    ctl.send = async (p, why = purpose) => {
      phone = p;
      purpose = why;
      try {
        const r = await auth.requestCode(p, why);
        shown = r.code || null;
        inputs.forEach((i) => { i.value = ''; });
        state = '';
        left = r.resendIn || 30;
        clearInterval(timer);
        timer = setInterval(() => { left = Math.max(0, left - 1); if (!left) clearInterval(timer); render(); }, 1000);
        render();
        return { ok: true };
      } catch (err) {
        return { ok: false, err };
      }
    };
    ctl.check = async () => {
      if (busy || state === 'ok') return;
      const code = inputs.map((i) => i.value).join('');
      if (code.length < 6) { state = 'short'; shake(box); render(); return; }
      busy = true;
      try {
        const r = await auth.verifyCode(phone, code);
        state = 'ok'; extra = null; clearInterval(timer); left = 0; render();
        setTimeout(() => ctl.onOk?.(r), 550);
      } catch (err) {
        extra = null;
        if (err.offline) { state = 'error'; extra = T().offline; }
        else if (err.status === 401) { state = 'wrong'; extra = err.attemptsLeft ?? null; }
        else if (err.status === 410) state = 'expired';
        else if (err.status === 429) state = 'many';
        else { state = 'error'; extra = err.message; }
        shake(box); render();
        setTimeout(() => { inputs.forEach((i) => { i.value = ''; }); inputs[0].focus({ preventScroll: true }); }, 450);
      } finally { busy = false; }
    };
    ctl.reset = () => { clearInterval(timer); left = 0; state = ''; shown = null; inputs.forEach((i) => { i.value = ''; }); render(); };
    ctl.focus = () => inputs[0].focus({ preventScroll: true });
    // A code said aloud (voice mode): fill the boxes and check it.
    ctl.fill = (d) => { inputs.forEach((inp, i) => { inp.value = d[i] || ''; }); if (state && state !== 'ok') state = ''; ctl.check(); };
    rs.addEventListener('click', async () => {
      const r = await ctl.send(phone);
      if (r.ok) { state = 'resent'; render(); ctl.focus(); } else { state = 'error'; extra = errorWords(r.err); render(); }
    });
    wireBoxes(inputs, () => {
      if (state && state !== 'ok') { state = ''; render(); }
      if (inputs.every((i) => i.value)) ctl.check();
    }, () => ctl.check());
    root.addEventListener('click', (e) => { if (e.target.closest('.chg')) ctl.onChange?.(); });
    render();
    return ctl;
  }

  function errorWords(err) {
    const t = T();
    if (err?.offline) return t.offline;
    if (err?.status === 429) return t['o.wait'](minutes(err.retryAfter));
    return err?.message || t.wrong;
  }

  /* ---------- C: Create my shop ---------- */
  const C = (() => {
    const scr = $('#scr-c');
    const steps = $$('.step', scr);
    const next = $('[data-act="c-next"]', scr);
    const pins = $$('.pins input', scr);
    const field = (f) => $(`[data-f="${f}"]`, scr);
    const code = codeCtl($('.code-step', scr));
    let step = 1;
    let token = null; // { phone, token }
    let taken = ''; // a number the server said already has a shop (no code was sent)
    let busy = false;
    const val = (f) => field(f).value.trim();
    code.onChange = () => show(3, -1);
    code.onOk = (r) => {
      // hasShop: kept only for "Sign in instead"; Next with this number asks the server again.
      token = { phone: code.phone(), token: r.token, hasShop: Boolean(r.hasShop) };
      if (r.hasShop) {
        const h = $('.omsg', scr);
        h.className = 'help omsg bad';
        takenLine(h);
        return;
      }
      show(5);
      pins[0].focus({ preventScroll: true });
    };
    const takenLine = (h) => {
      h.innerHTML = `${esc(T()['c.taken'])} <button class="inl" type="button" data-act="signin-instead">${esc(T()['c.signInstead'])}</button>`;
    };
    const sign = () => {
      $$('[data-sign="name"]', scr).forEach((e) => { e.textContent = val('name'); });
      $$('[data-sign="area"]', scr).forEach((e) => { e.textContent = val('area'); });
    };
    const resetHelp = (s) => { const h = $('[data-help]', s); if (h) { h.textContent = T()[h.dataset.help === 'c.mic' && !app.canDictate() ? (h.dataset.off || 'c.type') : h.dataset.help]; h.className = 'help'; } };
    function show(n, dir = 1) {
      step = n;
      steps.forEach((s) => {
        const on = +s.dataset.s === n;
        s.classList.toggle('cur', on);
        s.classList.toggle('back', on && dir < 0);
      });
      $$('.prog i', scr).forEach((d, i) => { d.classList.toggle('on', i < n); d.classList.toggle('cur', i === n - 1); });
      $('.prog', scr).style.visibility = n > 5 ? 'hidden' : 'visible';
      $('[data-act="back"]', scr).style.visibility = n > 5 ? 'hidden' : 'visible';
      refresh();
      scr.classList.toggle('c-done', n === 6);
      if (n === 6) sign();
      app.stepChanged?.();
    }
    function refresh() {
      const t = T();
      $('.pt', scr).textContent = t.of(Math.min(step, 5), 5);
      next.textContent = step === 5 ? t['c.create'] : step === 6 ? t['s.open'] : t.next;
      next.disabled = busy;
      $$('.mic', scr).forEach((m) => { m.hidden = !app.canDictate(); });
      pins.forEach((p, i) => p.setAttribute('aria-label', t.pinDigit(i + 1)));
      steps.forEach((s) => { const h = $('[data-help]', s); if (h && !h.classList.contains('bad') && !h.classList.contains('live')) resetHelp(s); });
      code.render();
      // "This number already has a shop" stays, in the new language, when the language changes.
      if (step === 3 && taken && taken === phoneOf(field('phone'))) takenLine($('[data-help]', steps[2]));
      if (step === 4 && token?.hasShop) { const h = $('.omsg', scr); h.className = 'help omsg bad'; takenLine(h); }
    }
    function fail(s, words) {
      const h = $('[data-help]', s) || $('.omsg', s);
      const box = $('.uline,.pins', s);
      h.textContent = words;
      h.className = 'help bad';
      if (box) shake(box);
    }
    async function go() {
      const s = steps[step - 1];
      const t = T();
      if (busy) return;
      if (step === 1 && !val('name')) return fail(s, t['c.empty']);
      if (step === 2 && !val('area')) return fail(s, t['c.empty']);
      if (step === 3) {
        const p = phoneOf(field('phone'));
        if (p.length !== 10) return fail(s, t['c.badPhone']);
        if (token?.phone === p && !token.hasShop) { show(5); pins[0].focus({ preventScroll: true }); return; }
        busy = true; refresh();
        const r = await code.send(p, 'create');
        busy = false; refresh();
        if (!r.ok && r.err?.code === 'shop_exists') { taken = p; fail(s, ''); takenLine($('[data-help]', s)); return; }
        if (!r.ok) return fail(s, errorWords(r.err));
        show(4); code.focus();
        return;
      }
      if (step === 4) { code.check(); return; }
      if (step === 5) {
        const pin = pins.map((p) => p.value).join('');
        if (pin.length !== 6) return fail(s, t['c.badPin']);
        busy = true; refresh();
        try {
          const areaName = val('area');
          const area = areaName.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || null;
          const data = await auth.createShop({ name: val('name'), phone: token.phone, pin, area, areaName, codeToken: token.token });
          await app.onShop(data);
          token = null;
          busy = false;
          show(6);
        } catch (err) {
          busy = false; refresh();
          if (err.code === 'verify_phone') { token = null; show(3, -1); fail(steps[2], t['o.expired']); return; }
          if (err.status === 409) { fail(s, t['c.taken']); return; }
          fail(s, errorWords(err));
        }
        return;
      }
      if (step === 6) { app.afterCreate(); return; }
      resetHelp(s);
      show(step + 1);
      const f = $('input', steps[step - 1]);
      f?.focus({ preventScroll: true });
    }
    next.addEventListener('click', go);
    scr.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="back"]')) {
        if (step === 5 && token) show(3, -1);
        else if (step > 1) show(step - 1, -1);
        else app.go('w', { back: true });
      }
      if (e.target.closest('[data-act="signin-instead"]')) S.open(token ? { phone: token.phone, token: token.token } : { phone: taken });
    });
    $$('.big', scr).forEach((inp) => {
      inp.addEventListener('input', () => {
        // Words the mic is filling in keep "Listening…" up; typing resets the help line.
        if (!$('[data-help]', inp.closest('.step'))?.classList.contains('live')) resetHelp(inp.closest('.step'));
        if (inp.dataset.f === 'phone') { fmtPhone(inp); if (token && token.phone !== phoneOf(inp)) token = null; taken = ''; }
      });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    });
    $$('.mic', scr).forEach((mic) => mic.addEventListener('click', () => {
      const s = mic.closest('.step');
      const input = $('.big', s);
      app.dictate({ input, btn: mic, help: $('.help', s), helpKey: 'c.mic', listenKey: 'c.listen', failKey: 'c.noMic', phone: input.dataset.f === 'phone', next });
    }));
    wireBoxes(pins, () => resetHelp(steps[4]), go);
    return {
      open({ phone = '', tokenFor = null } = {}) {
        steps.forEach((s) => { const i = $('.big', s); if (i && i.dataset.f !== 'phone') i.value = ''; });
        pins.forEach((p) => { p.value = ''; });
        field('phone').value = phone ? prettyPhone(phone) : '';
        token = tokenFor;
        code.reset();
        busy = false;
        show(1);
        app.go('c');
        setTimeout(() => field('name').focus({ preventScroll: true }), 80);
      },
      refresh,
      // Voice mode: which step is showing, and a value said for it (as if typed, then Next).
      voice: {
        get step() { return step; },
        fill(f, v) {
          if (f === 'code') { if (step === 4) code.fill(String(v)); return; }
          if (f === 'pin') {
            if (step !== 5) return;
            pins.forEach((p, i) => { p.value = String(v)[i] || ''; });
            go();
            return;
          }
          if (f === 'next') { go(); return; }
          const inp = field(f);
          if (!inp) return;
          inp.value = f === 'phone' ? prettyPhone(v) : String(v);
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          go();
        },
        back() { $('[data-act="back"]', scr).click(); },
      },
    };
  })();

  /* ---------- S: Sign in with a phone number and a code, then the PIN ---------- */
  const S = (() => {
    const scr = $('#scr-s');
    const phone = $('[data-f="phone"]', scr);
    const line = $('.s-line', scr);
    const phMsg = $('.s-phmsg', scr);
    const btn = $('[data-act="s-go"]', scr);
    const mic = $('.mic', scr);
    const stP = $('.s-phone', scr);
    const stC = $('.s-code', scr);
    const code = codeCtl(stC);
    let mode = 'phone';
    let phState = '';
    let phErr = '';
    let busy = false;
    let verified = null; // { phone, token }
    const render = () => {
      const t = T();
      phMsg.className = `help s-phmsg${phState ? ' bad' : ''}`;
      if (phState === 'noshop') phMsg.innerHTML = `${esc(t['s.noshop'])} <button class="inl" type="button" data-act="go-create">${esc(t['s.create'])}</button>`;
      else phMsg.textContent = phState === 'short' ? t['c.badPhone'] : phState === 'error' ? phErr : t[app.canDictate() ? 'c.mic' : 's.help'];
      mic.hidden = !app.canDictate();
      line.classList.toggle('err', Boolean(phState));
      btn.textContent = mode === 'phone' ? t['s.send'] : t['s.open'];
      btn.disabled = busy;
      code.render();
    };
    const setMode = (m, dir = 1) => {
      mode = m;
      [stP, stC].forEach((el) => {
        const on = el === (m === 'phone' ? stP : stC);
        el.classList.toggle('cur', on);
        el.classList.toggle('back', on && dir < 0);
      });
      render();
      app.stepChanged?.();
    };
    phone.addEventListener('input', () => { fmtPhone(phone); phState = ''; render(); });
    phone.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); btn.click(); } });
    mic.addEventListener('click', () => app.dictate({ input: phone, btn: mic, help: phMsg, helpKey: 'c.mic', listenKey: 'c.listen', failKey: 'c.noMic', phone: true, next: btn }));
    btn.addEventListener('click', async () => {
      if (busy) return;
      if (mode === 'phone') {
        const d = phoneOf(phone);
        if (d.length !== 10) { phState = 'short'; shake(line); render(); return; }
        busy = true; render();
        const r = await code.send(d, 'signin');
        busy = false;
        if (!r.ok && r.err?.code === 'no_shop') { verified = null; phState = 'noshop'; shake(line); render(); return; }
        if (!r.ok) { phState = 'error'; phErr = errorWords(r.err); shake(line); render(); return; }
        setMode('code');
        code.focus();
        return;
      }
      code.check();
    });
    code.onOk = (r) => {
      verified = { phone: code.phone(), token: r.token };
      if (!r.hasShop) { setMode('phone', -1); phState = 'noshop'; render(); return; }
      P.openSignIn(verified);
    };
    code.onChange = () => { setMode('phone', -1); phone.focus({ preventScroll: true }); };
    scr.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="back"]')) { if (mode === 'code') code.onChange(); else app.go(app.hasShop() ? 'p' : 'w', { back: true }); }
      if (e.target.closest('[data-act="go-create"]')) C.open({ phone: verified?.phone ?? phoneOf(phone), tokenFor: verified });
    });
    return {
      open({ phone: p = '', token = null } = {}) {
        phone.value = p ? prettyPhone(p) : '';
        phState = '';
        code.reset();
        if (p && token) { verified = { phone: p, token }; P.openSignIn(verified); return; }
        setMode('phone');
        app.go('s');
        setTimeout(() => phone.focus({ preventScroll: true }), 80);
      },
      refresh: render,
      voice: {
        get step() { return mode; },
        fill(f, v) {
          if (f === 'phone' && mode === 'phone') { phone.value = prettyPhone(v); phState = ''; render(); btn.click(); }
          if (f === 'code' && mode === 'code') code.fill(String(v));
        },
      },
    };
  })();

  /* ---------- P: the PIN pad, for the daily lock or to finish a sign-in ---------- */
  const P = (() => {
    const scr = $('#scr-p');
    const box = $('.p-pin', scr);
    const dots = $$('.pdots i', scr);
    const msg = $('.pmsg', scr);
    const dz = $('.pdots', scr);
    let pin = '';
    let busy = false;
    let state = '';
    let mode = 'lock'; // 'lock': the shop on this phone; 'signin': after phone + code
    let signin = null; // { phone, token }
    let left = null;
    let lockedFor = 0;
    const fails = () => { try { return JSON.parse(localStorage.getItem(FAILS_KEY) || 'null') || { n: 0, until: 0 }; } catch { return { n: 0, until: 0 }; } };
    const setFails = (f) => { try { localStorage.setItem(FAILS_KEY, JSON.stringify(f)); } catch { /* private mode */ } };
    const render = () => {
      const t = T();
      dots.forEach((d, i) => d.classList.toggle('on', i < pin.length));
      dz.setAttribute('aria-label', t['p.dots'](pin.length));
      $('.lbl', scr).textContent = mode === 'signin' ? t['p.signin'] : t['p.enter'];
      $('.p-shop', scr).textContent = mode === 'signin' ? `+91 ${prettyPhone(signin?.phone)}` : (app.lockShop()?.shopName || '');
      $('.p-links', scr).hidden = false;
      msg.classList.toggle('err', state === 'err' || state === 'locked');
      if (state === 'err') msg.textContent = left != null ? t['p.wrong'](left) : (t.wrong);
      else if (state === 'locked') msg.textContent = t['p.locked'](lockedFor);
      else if (state === 'ok') msg.innerHTML = `<span class="chk">${IC.chk}</span><span>${esc(t['p.ok'])}</span>`;
      else if (state === 'error') msg.textContent = left;
      else msg.textContent = '';
      $$('.key', scr).forEach((k) => { k.disabled = state === 'locked'; });
    };
    const wrong = () => {
      box.classList.remove('err'); void box.offsetWidth; box.classList.add('err');
      render();
      setTimeout(() => { pin = ''; busy = false; render(); }, 650);
    };
    async function check() {
      busy = true;
      if (mode === 'lock') {
        const f = fails();
        if (f.until > Date.now()) { state = 'locked'; lockedFor = Math.ceil((f.until - Date.now()) / 60000); pin = ''; busy = false; render(); return; }
        const ok = await auth.checkPin(pin, app.lockShop()?.pinCheck);
        if (!ok) {
          const n = f.n + 1;
          if (n >= PIN_TRIES) { setFails({ n: 0, until: Date.now() + PIN_LOCK_MS }); state = 'locked'; lockedFor = Math.ceil(PIN_LOCK_MS / 60000); }
          else { setFails({ n, until: 0 }); state = 'err'; left = PIN_TRIES - n; }
          wrong();
          return;
        }
        setFails({ n: 0, until: 0 });
        state = 'ok'; box.classList.add('ok'); render();
        setTimeout(() => { pin = ''; state = ''; busy = false; box.classList.remove('ok'); render(); app.onUnlock(); }, 600);
        return;
      }
      try {
        const data = await auth.signIn({ phone: signin.phone, pin, codeToken: signin.token });
        state = 'ok'; box.classList.add('ok'); render();
        setFails({ n: 0, until: 0 });
        await app.onShop(data);
        setTimeout(() => { pin = ''; state = ''; busy = false; box.classList.remove('ok'); mode = 'lock'; app.afterSignIn(); }, 400);
      } catch (err) {
        if (err.status === 401) { state = 'err'; left = err.triesLeft ?? null; wrong(); return; }
        if (err.status === 429) { state = 'locked'; lockedFor = minutes(err.retryAfter); wrong(); return; }
        if (err.code === 'verify_phone') { pin = ''; busy = false; mode = 'lock'; S.open({}); return; }
        state = 'error'; left = errorWords(err); wrong();
      }
    }
    function press(k) {
      if (busy || state === 'locked') return;
      if (state === 'err' || state === 'error') { state = ''; box.classList.remove('err'); }
      if (k === 'del') pin = pin.slice(0, -1);
      else if (pin.length < 6) pin += k;
      render();
      if (pin.length === 6) check();
    }
    $$('[data-key]', scr).forEach((b) => b.addEventListener('click', () => press(b.dataset.key)));
    scr.tabIndex = -1;
    scr.addEventListener('keydown', (e) => {
      if (e.target.closest('button:not(.key)')) return;
      const k = /^[0-9]$/.test(e.key) ? e.key : e.key === 'Backspace' ? 'del' : null;
      if (!k) return;
      e.preventDefault();
      press(k);
      const b = $(`[data-key="${k}"]`, scr);
      b?.classList.add('press');
      setTimeout(() => b?.classList.remove('press'), 120);
    });
    $('[data-act="other"]', scr).addEventListener('click', () => S.open({}));
    function prepare() {
      pin = ''; busy = false; state = ''; box.classList.remove('err', 'ok');
      const f = fails();
      if (mode === 'lock' && f.until > Date.now()) { state = 'locked'; lockedFor = Math.ceil((f.until - Date.now()) / 60000); }
      render();
    }
    return {
      openLock() { mode = 'lock'; signin = null; prepare(); app.go('p'); setTimeout(() => scr.focus({ preventScroll: true }), 60); },
      openSignIn(v) { mode = 'signin'; signin = v; prepare(); app.go('p'); setTimeout(() => scr.focus({ preventScroll: true }), 60); },
      refresh: render,
      voice: {
        get step() { return mode; },
        fill(f, v) { if (f !== 'pin') return; pin = ''; for (const k of String(v).slice(0, 6)) press(k); },
      },
    };
  })();

  /* ---------- W: Welcome ---------- */
  const W = $('#scr-w');
  W.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="go-c"]')) C.open();
    if (e.target.closest('[data-act="go-s"]')) S.open();
  });

  function refresh() {
    $('img[data-alt]', W).alt = T()[$('img[data-alt]', W).dataset.alt];
    C.refresh(); S.refresh(); P.refresh();
  }

  return {
    welcome: () => app.go('w'),
    create: (o) => C.open(o),
    signIn: (o) => S.open(o),
    lock: () => P.openLock(),
    refresh,
    playSplash,
    // Voice mode: the create, sign-in and PIN screens' steps and inputs.
    voice: { c: C.voice, s: S.voice, p: P.voice, welcome: (a) => (a === 'create' ? C.open() : S.open()) },
  };
}

/* ---------- the opening animation: a yellow tape slides in and becomes the wave (A3) ---------- */
const DUR = 1400;
const ease = { eo: (p) => 1 - (1 - p) ** 3, eio: (p) => (p < 0.5 ? 4 * p * p * p : 1 - ((-2 * p + 2) ** 3) / 2), back: (p) => { const c = 1.9; return 1 + (c + 1) * ((p - 1) ** 3) + c * ((p - 1) ** 2); } };
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t, a, b) => cl((t - a) / (b - a));
const lerp = (a, b, p) => a + (b - a) * p;

function splashHTML() {
  const id = `sp${Math.random().toString(36).slice(2, 7)}`;
  return `<div class="splash" aria-hidden="true"><div class="lockup brand">
    <span class="mkw"><svg viewBox="0 0 112 56"><defs>${gradDef(`${id}g`)}<clipPath id="${id}c"><rect class="clip" x="-40" y="-60" width="200" height="180"/></clipPath></defs>
      <g class="tapeg"><path class="tape" fill="none" stroke="#FFD022" stroke-linecap="round" stroke-linejoin="round"/>
        <path class="ticks" fill="none" stroke="#140C08" stroke-opacity=".5" stroke-dasharray=".55 3.4" stroke-width="3.6"/></g>
      <path class="grad" fill="none" stroke="url(#${id}g)" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#${id}c)"/>
    </svg></span><span class="word">${lettersHTML('tapetalk')}</span></div></div>`;
}

// Plays once over `scr` (a screen with the brand in its top bar, or none: then it fades in place).
// Resolves when it is over. Reduced motion: the logo shows for a moment, then the screen.
export function playSplash(scr) {
  return new Promise((resolve) => {
    scr.insertAdjacentHTML('afterbegin', splashHTML());
    scr.classList.add('scr-w', 'anim');
    const sp = $('.splash', scr);
    const L = $('.lockup', sp);
    const mkw = $('.mkw', L);
    const word = $('.word', L);
    const lets = $$('.l', word);
    const svg = $('svg', L);
    const P = { grad: $('.grad', svg), tapeg: $('.tapeg', svg), tape: $('.tape', svg), ticks: $('.ticks', svg) };
    const target = $('.topbar .brand', scr);
    const sw = scr.offsetWidth;
    const sh = scr.offsetHeight;
    const sr = scr.getBoundingClientRect();
    const br = target?.getBoundingClientRect();
    const lw = L.offsetWidth; const lh = L.offsetHeight; const mw = mkw.offsetWidth; const ww = word.offsetWidth;
    lets.forEach((l) => {
      Object.assign(l.style, { backgroundImage: 'var(--grad)', backgroundSize: `${ww}px 100%`, backgroundPosition: `${-l.offsetLeft}px 0`, webkitBackgroundClip: 'text', backgroundClip: 'text', color: 'var(--ink)' });
    });
    const s = Math.min(1.8, (sw * 0.8) / lw);
    const G = {
      xMark: sw / 2 - (mw / 2) * s, xLock: sw / 2 - (lw / 2) * s, y: sh * 0.47 - (lh / 2) * s,
      bx: br ? br.left - sr.left : sw / 2 - lw / 2, by: br ? br.top - sr.top : sh * 0.47 - lh / 2,
    };
    if (target) scr.classList.add('hidebrand');
    const place = (x, y, sc) => { L.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) scale(${sc.toFixed(4)})`; };
    const stroke = (path, d, w, op = 1) => { path.setAttribute('d', d); path.setAttribute('stroke-width', w); path.style.opacity = op; };
    function frame(t) {
      const slide = ease.eo(seg(t, 0, 460)); const snap = seg(t, 440, 800);
      const xa = lerp(-70, MK.xa, ease.eo(snap)); const xb = lerp(182, MK.xb, ease.eo(snap));
      const dx = (1 - slide) * -(sw / ((mw * s) / 112) + 260);
      const d = waveD(ease.back(snap) * (snap > 0 ? 1 : 0), { xa, xb, n: 120 });
      const w = lerp(10, MK.sw, ease.eo(snap));
      P.tapeg.style.opacity = 1;
      P.tapeg.setAttribute('transform', `translate(${dx.toFixed(1)} 0)`);
      stroke(P.tape, d, w);
      P.ticks.setAttribute('d', d);
      P.ticks.style.opacity = 1 - seg(t, 640, 840);
      P.ticks.setAttribute('stroke-width', (w * 0.45).toFixed(2));
      P.ticks.setAttribute('transform', `translate(0 ${(-w * 0.26).toFixed(2)})`);
      stroke(P.grad, d, w, ease.eio(seg(t, 640, 920)));
      P.tape.style.opacity = 1 - seg(t, 860, 940);
      word.style.clipPath = `inset(-20% ${(100 * (1 - ease.eio(seg(t, 760, 1040)))).toFixed(1)}% -20% 0)`;
      const g = target ? ease.eio(seg(t, 1040, 1400)) : 0;
      const x0 = lerp(G.xMark, G.xLock, ease.eio(seg(t, 680, 960)));
      place(lerp(x0, G.bx, g), lerp(G.y, G.by, g), lerp(s, 1, g));
      const wo = ease.eio(seg(t, 1040, 1400));
      sp.style.background = target ? `rgba(253,246,238,${1 - wo})` : '';
      if (!target) sp.style.opacity = 1 - wo;
      return wo;
    }
    const finish = () => {
      sp.remove();
      scr.classList.remove('hidebrand', 'anim');
      scr.style.removeProperty('--wo');
      resolve();
    };
    if (reduced()) {
      frame(1000);
      word.style.clipPath = '';
      place(G.xLock, G.y, s);
      sp.style.background = 'var(--cream)';
      scr.style.setProperty('--wo', 0);
      setTimeout(finish, 300);
      return;
    }
    const t0 = performance.now();
    const tick = (now) => {
      const tt = now - t0;
      scr.style.setProperty('--wo', frame(Math.min(tt, DUR)));
      if (tt >= DUR) { finish(); return; }
      requestAnimationFrame(tick);
    };
    scr.style.setProperty('--wo', frame(0));
    requestAnimationFrame(tick);
  });
}
