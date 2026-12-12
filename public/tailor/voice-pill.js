// The voice pill (approved V1, "calm line"), shared by the Measure and wrap-up screens.
// The gradient mic in a soft white circle is the on/off switch; a faint line drifts while it
// waits; a small gradient wave dances by the mic while words come in; the words heard show
// in the middle. On Measure a Done tick appears at the right once a size is in (quieter until every size is in).
//
// createVoicePill({ T, onMic(on), onDone(), onNote(), onType(text), collapsible = false })
//   -> { el, said, box, wave(on), setMic(on, done), expand(), collapse(), expanded }
// collapsible (wrap-up): at rest only the round mic shows; expand() grows the pill to the right
// from it (CSS width animation, the mic stays put), collapse() shrinks it back.
// box: idle(text, state) | words(parts, { note, grey, speaking }) | saved(msg) | warn(msg) | typing(ph, label) | kind
import { $, $$, esc, IC, waveD, reduced } from './ui.js';

let vid = 0;
function micSVG() {
  vid += 1;
  const id = `vm${vid}`;
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="5" y1="0" x2="19" y2="0"><stop offset="0" stop-color="#747FFF"/><stop offset=".5" stop-color="#F26FA3"/><stop offset="1" stop-color="#FF5A0A"/></linearGradient></defs>
    <g class="g" style="stroke:url(#${id})"><rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.6 11.2a6.4 6.4 0 0 0 12.8 0M12 17.6V21M9 21h6"/></g>
    <path class="slb" d="M4.5 3.5 19.5 20.5"/><path class="sl" d="M4.5 3.5 19.5 20.5"/></svg>`;
}
function danceSVG() {
  vid += 1;
  const id = `vd${vid}`;
  return `<svg viewBox="0 2 112 56"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="12" y1="0" x2="100" y2="0"><stop offset="0" stop-color="#747FFF"/><stop offset=".5" stop-color="#F26FA3"/><stop offset="1" stop-color="#FF5A0A"/></linearGradient></defs><path d="${waveD(0.3, { n: 60 })}" fill="none" stroke="url(#${id})" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
// A long, low line that tiles (two copies side by side, so the drift loops).
function lineD(w, period, amp, cy) {
  let d = '';
  for (let x = 0; x <= w; x += 3) d += `${x ? 'L' : 'M'}${x} ${(cy + amp * Math.sin((2 * Math.PI * x) / period) + amp * 0.35 * Math.sin((2 * Math.PI * x) / (period / 2) + 1)).toFixed(2)}`;
  return d;
}

export function createVoicePill({ T, onMic = () => {}, onDone = () => {}, onNote = () => {}, onType = () => {}, collapsible = false }) {
  const vbox = document.createElement('div');
  vbox.className = collapsible ? 'vbox vp-c' : 'vbox';
  let open = !collapsible;
  let micLabel = null;
  vbox.dataset.s = 'off';
  vbox.innerHTML = `
      <button class="vmic" type="button" data-pill="mic" aria-pressed="false">${micSVG()}</button>
      <div class="vmid">
        <div class="vbg" aria-hidden="true"><svg class="drift" viewBox="0 0 1200 24" preserveAspectRatio="none"><path d="${lineD(1200, 150, 4, 12)}"/></svg></div>
        <span class="dance" aria-hidden="true">${danceSVG()}</span>
        <div class="said" aria-live="polite"></div>
      </div>
      <button class="vdone" type="button" data-pill="done" hidden>${IC.done.replace('class="i-done" ', '')}</button>`;
  const said = $('.said', vbox);
  const micBtn = $('.vmic', vbox);
  const doneBtn = $('.vdone', vbox);
  if (collapsible) $('.vmid', vbox).inert = true;
  let words = [];
  let boxKind = 'idle';

  vbox.addEventListener('click', (e) => {
    const a = e.target.closest('[data-pill]')?.dataset.pill;
    if (a === 'mic') onMic(micBtn.getAttribute('aria-pressed') !== 'true');
    if (a === 'done') onDone();
  });

  /* ---------- the small wave that dances beside the mic while words come in ---------- */
  const wave = (() => {
    const path = $('.dance path', vbox);
    let raf = 0; let amp = 0.3; let ph = 0; let live = false;
    function step() {
      ph += 0.3;
      const target = live ? 0.8 + 0.25 * Math.sin(ph * 0.9) : 0.3;
      amp += (target - amp) * (live ? 0.25 : 0.08);
      path.setAttribute('d', waveD(amp, { ph: live ? ph : ph * 0.2, n: 60 }));
      if (live || Math.abs(amp - 0.3) > 0.01) raf = requestAnimationFrame(step); else raf = 0;
    }
    return {
      set(on) {
        live = on;
        if (reduced()) { path.setAttribute('d', waveD(on ? 0.95 : 0.3, { ph: on ? 1.1 : 0, n: 60 })); return; }
        if (!raf) raf = requestAnimationFrame(step);
      },
    };
  })();

  /* ---------- what the pill says ---------- */
  function fitSaid() { said.classList.remove('over'); if (said.scrollWidth > said.clientWidth + 1) said.classList.add('over'); }
  // The box narrows (slides right of the wave) as words come in: measure again once it has.
  said.addEventListener('transitionend', (e) => { if (e.target === said && boxKind === 'words') fitSaid(); });
  const setS = (st) => { vbox.dataset.s = st; };
  const box = {
    // state: 'off' (mic off), 'first' (on, nothing said yet: the hint), 'silent' (on, waiting)
    idle(text, state = 'first') {
      boxKind = state === 'silent' ? 'silent' : 'idle'; words = [];
      setS(state);
      said.className = 'said';
      said.innerHTML = state === 'silent' ? '' : `<span class="hint">${esc(text)}</span>`;
    },
    // parts: [{ text, kind: '' | 'lost' | 'tail' }]; note: a button label for "Add as note"
    words(parts, opts2 = {}) {
      const { note = '', grey = false } = opts2;
      const flat = parts.flatMap((p) => p.text.trim().split(/\s+/).filter(Boolean).map((w) => ({ w, kind: p.kind })));
      const same = boxKind === 'words' && words.length && flat.length >= words.length && words.every((x, i) => x.w === flat[i].w);
      if (!same) { said.innerHTML = ''; words = []; }
      boxKind = 'words';
      setS(opts2.speaking ? 'speaking' : note ? 'notsize' : 'understood');
      said.className = `said${grey ? ' grey' : ''}`;
      $$('.note', said).forEach((n) => n.remove());
      const spans = $$('.w', said);
      flat.forEach((x, i) => {
        let s = spans[i];
        if (!s) { s = document.createElement('span'); s.className = 'w in'; said.appendChild(s); }
        s.textContent = x.w;
        s.classList.toggle('lost', x.kind === 'lost');
        s.classList.toggle('tail', x.kind === 'tail');
      });
      spans.slice(flat.length).forEach((s) => s.remove());
      words = flat;
      if (note) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'note'; b.textContent = note;
        b.addEventListener('click', () => onNote());
        said.appendChild(b);
      }
      fitSaid();
    },
    saved(msg) {
      boxKind = 'saved'; words = [];
      setS('understood');
      said.className = 'said';
      said.innerHTML = `<span class="ok"><i>${IC.tick}</i>${esc(msg)}</span>`;
    },
    warn(msg) {
      boxKind = 'warn'; words = [];
      setS('notsize');
      said.className = 'said';
      said.innerHTML = `<span class="warn">${esc(msg)}</span>`;
    },
    // No speech here (or the mic is blocked): a line to type into.
    typing(placeholder, label) {
      if (boxKind === 'typing') return;
      boxKind = 'typing'; words = [];
      setS('typing');
      said.className = 'said';
      said.innerHTML = `<input type="text" enterkeyhint="go" autocomplete="off" spellcheck="false" aria-label="${esc(label)}" placeholder="${esc(placeholder)}">`;
      const inp = $('input', said);
      inp.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const v = inp.value.trim();
        inp.value = '';
        if (v) onType(v);
      });
    },
    get kind() { return boxKind; },
  };

  return {
    el: vbox,
    said,
    box,
    wave: (on) => wave.set(on),
    // on: the mic is listening; done: show the Done tick (true), or its quieter outline while
    // some sizes are still missing ('part'). Folded, the mic keeps its colours.
    setMic(on, done = false) {
      const t = T();
      micBtn.setAttribute('aria-pressed', String(on));
      micBtn.setAttribute('aria-label', !open && micLabel ? micLabel() : on ? t.micOn : t.micOff);
      vbox.classList.toggle('mic-off', !on && open);
      doneBtn.hidden = !done;
      doneBtn.classList.toggle('part', done === 'part');
      doneBtn.setAttribute('aria-label', t.done);
    },
    /** label(): the folded mic's name for screen readers. */
    foldedLabel(label) { micLabel = label; },
    expand() {
      if (!collapsible || open) return;
      open = true;
      vbox.classList.add('open');
      $('.vmid', vbox).inert = false;
    },
    collapse() {
      if (!collapsible || !open) return;
      open = false;
      vbox.classList.remove('open');
      $('.vmid', vbox).inert = true;
      vbox.classList.remove('mic-off');
    },
    get expanded() { return open; },
  };
}
