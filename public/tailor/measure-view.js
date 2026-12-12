// The Measure screen's look: the garment rail, the big drawing with a line for every size
// (unmeasured, measured, just spoken, "last time" hint), the bottom box with the wave and the
// words heard, the pause / Done button, and the editor for fixing a size by hand.
// It only draws; app.js owns the card and tells it what to show.
//
// createMeasureView(root, {
//   T, label(garment, field), fmt(value, unit),
//   onGarment(id), onEdit(field, value), onAct(state), onBack(), onEar(), onNote(), onType(text),
// })
import { $, $$, esc, IC, artOf, railIconSVG, clamp, reduced } from './ui.js';
import { createVoicePill } from './voice-pill.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (n, a = {}, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };

export function createMeasureView(root, opts) {
  const { T } = opts;
  root.innerHTML = `
    <header class="topbar m-top">
      <button class="icon-btn" type="button" data-act="m-back" data-tl="back">${IC.back}</button>
      <h1 class="m-name"></h1>
      <button class="ear" type="button" data-act="ear">${IC.ear}<span class="ear-t"></span></button>
    </header>
    <nav class="rail-wrap"><div class="rail" role="tablist"></div></nav>
    <div class="matches-bar" hidden></div>
    <div class="stage"></div>
    <div class="vbox-slot"></div>`;
  const rail = $('.rail', root);
  const stage = $('.stage', root);
  const pill = createVoicePill({
    T,
    onMic: (on) => opts.onAct(on ? 'on' : 'off'),
    onDone: () => opts.onAct('done'),
    onNote: () => opts.onNote(),
    onType: (text) => opts.onType(text),
  });
  $('.vbox-slot', root).replaceWith(pill.el);
  const said = pill.said;
  let page = null;
  let state = null; // last render state
  let editor = null;

  /* ---------- rail ---------- */
  function buildRail(ids) {
    if (rail.dataset.ids === ids.join(',')) return;
    rail.dataset.ids = ids.join(',');
    rail.innerHTML = ids.map((g) => `<button class="tab" type="button" role="tab" data-g="${g}">${railIconSVG(g)}<span class="tn"></span><i class="dot" aria-hidden="true"></i><span class="qn" aria-hidden="true"></span></button>`).join('');
  }
  rail.addEventListener('click', (e) => {
    const b = e.target.closest('.tab');
    if (b && b.dataset.g !== state?.garment) opts.onGarment(b.dataset.g);
  });
  const railEnds = () => rail.classList.toggle('end', rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2);
  rail.addEventListener('scroll', railEnds, { passive: true });
  new ResizeObserver(railEnds).observe(rail);
  function scrollRailTo(g, instant) {
    const tab = $(`.tab[data-g="${g}"]`, rail);
    if (!tab) return;
    const pad = parseFloat(getComputedStyle(rail).paddingLeft) || 0;
    const l = tab.offsetLeft; const r = l + tab.offsetWidth; const vl = rail.scrollLeft; const vr = vl + rail.clientWidth - 40;
    if (l - pad >= vl && r <= vr) return;
    rail.scrollTo({ left: Math.max(0, l - pad), behavior: instant || reduced() ? 'auto' : 'smooth' });
  }

  /* ---------- the drawing ---------- */
  function fitOf(W, H, vb) {
    // Clear cream under the rail: at least `gap` above the topmost line or label.
    const gap = clamp(H * 0.05, 20, 30); const over = 17; const bot = 26 + (state?.extras?.length ? 34 : 0); const side = 10;
    const aw = W - 2 * side; const ah = H - gap - over - bot; const vw = vb[2] - vb[0]; const vh = vb[3] - vb[1];
    const s = Math.min(aw / vw, ah / vh, 0.56);
    return { s, gap, W, H, vx: vb[0], vy: vb[1], ox: side + (aw - vw * s) / 2, oy: gap + 12 };
  }
  function geom(m, F) {
    const P = (x, y) => [F.ox + (x - F.vx) * F.s, F.oy + (y - F.vy) * F.s];
    const nrm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
    if (m.p) {
      const a = P(m.p[0], m.p[1]); const b = P(m.p[2], m.p[3]); const u = nrm([b[0] - a[0], b[1] - a[1]]);
      return { a, b, ua: u, ub: u, L: Math.hypot(b[0] - a[0], b[1] - a[1]), d: `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`,
        at: (k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], nAt: () => [-u[1], u[0]] };
    }
    const q = m.q; const a = P(q[0], q[1]); const c = P(q[2], q[3]); const b = P(q[4], q[5]);
    const at = (k) => { const r = 1 - k; return [r * r * a[0] + 2 * r * k * c[0] + k * k * b[0], r * r * a[1] + 2 * r * k * c[1] + k * k * b[1]]; };
    let L = 0; let pr = a;
    for (let i = 1; i <= 24; i += 1) { const p = at(i / 24); L += Math.hypot(p[0] - pr[0], p[1] - pr[1]); pr = p; }
    return { a, b, ua: nrm([c[0] - a[0], c[1] - a[1]]), ub: nrm([b[0] - c[0], b[1] - c[1]]), L, d: `M${a[0]} ${a[1]}Q${c[0]} ${c[1]} ${b[0]} ${b[1]}`, at,
      nAt: (k) => { const r = 1 - k; const tg = nrm([2 * r * (c[0] - a[0]) + 2 * k * (b[0] - c[0]), 2 * r * (c[1] - a[1]) + 2 * k * (b[1] - c[1])]); return [-tg[1], tg[0]]; } };
  }
  function buildPage(g, fields) {
    const pg = document.createElement('div');
    pg.className = 'pg';
    pg.dataset.g = g;
    const a = artOf(g);
    const art = sv('svg', { class: 'art', 'aria-hidden': 'true' }, pg);
    const grp = sv('g', {}, art);
    for (const p of a.parts) sv('path', { d: p.d, class: p.k }, grp);
    for (const [x, y, r] of a.buttons) {
      sv('circle', { cx: x, cy: y, r, class: 'bt' }, grp);
      sv('circle', { cx: x - r * 0.33, cy: y, r: r * 0.16, class: 'bh' }, grp);
      sv('circle', { cx: x + r * 0.33, cy: y, r: r * 0.16, class: 'bh' }, grp);
    }
    const ov = sv('svg', { class: 'ov' }, pg);
    const labs = document.createElement('div');
    labs.className = 'labs';
    pg.appendChild(labs);
    const extras = document.createElement('div');
    extras.className = 'extras';
    pg.appendChild(extras);
    const P = { el: pg, g, art, ov, labs, extras, fields: {}, F: null, key: `${g}|${fields.join(',')}` };
    for (const f of fields) {
      if (!a.m[f]) continue;
      const gg = sv('g', { class: 'ms st-u', 'data-f': f }, ov);
      const ln = sv('path', { class: 'ln' }, gg); const tk = sv('path', { class: 'tk' }, gg);
      const d1 = sv('circle', { class: 'dt', r: 4 }, gg); const d2 = sv('circle', { class: 'dt', r: 4 }, gg);
      const hit = sv('path', { class: 'hit' }, gg);
      hit.addEventListener('click', () => openEditor(f));
      const lab = document.createElement('button');
      lab.type = 'button';
      lab.className = 'lab';
      lab.dataset.f = f;
      lab.style.display = 'none';
      lab.addEventListener('click', () => openEditor(f));
      labs.appendChild(lab);
      P.fields[f] = { gg, ln, tk, d1, d2, hit, lab, geo: null, m: a.m[f] };
    }
    return P;
  }
  function sizePage(P) {
    const W = stage.clientWidth; const H = stage.clientHeight;
    if (!W || !H) return false;
    const a = artOf(P.g);
    const F = fitOf(W, H, a.vb);
    P.F = F;
    P.art.setAttribute('width', W); P.art.setAttribute('height', H);
    P.art.setAttribute('viewBox', `${F.vx - F.ox / F.s} ${F.vy - F.oy / F.s} ${W / F.s} ${H / F.s}`);
    $$('.s', P.art).forEach((p) => p.setAttribute('stroke-dasharray', '3.4 3'));
    P.ov.setAttribute('width', W); P.ov.setAttribute('height', H); P.ov.setAttribute('viewBox', `0 0 ${W} ${H}`);
    for (const f in P.fields) {
      const o = P.fields[f];
      const G = geom(o.m, F);
      o.geo = G;
      o.ln.setAttribute('d', G.d); o.hit.setAttribute('d', G.d);
      o.ln.style.setProperty('--L', G.L.toFixed(1));
      o.d1.setAttribute('cx', G.a[0]); o.d1.setAttribute('cy', G.a[1]); o.d2.setAttribute('cx', G.b[0]); o.d2.setAttribute('cy', G.b[1]);
    }
    return true;
  }
  function ticks(G, h) {
    const n1 = [-G.ua[1], G.ua[0]]; const n2 = [-G.ub[1], G.ub[0]]; const a = G.a; const b = G.b;
    return `M${a[0] + n1[0] * h} ${a[1] + n1[1] * h}L${a[0] - n1[0] * h} ${a[1] - n1[1] * h}M${b[0] + n2[0] * h} ${b[1] + n2[1] * h}L${b[0] - n2[0] * h} ${b[1] - n2[1] * h}`;
  }
  function paint(P, land) {
    if (!P || !P.F || !state) return;
    const { values, just, last, warn, unit, garment } = state;
    const t = T();
    for (const f in P.fields) {
      const o = P.fields[f];
      const v = values[f];
      const st = v == null ? 'u' : warn.has(f) ? 'w' : just === f ? 'j' : 'm';
      const doLand = land === f && st === 'j' && !reduced();
      o.gg.setAttribute('class', `ms st-${st}`);
      if (doLand) { void o.gg.getBoundingClientRect(); o.gg.classList.add('land'); }
      o.tk.setAttribute('d', ticks(o.geo, st === 'j' ? 8 : 6.5));
      const lab = o.lab;
      lab.classList.remove('pop');
      const name = opts.label(garment, f);
      if (st === 'u') {
        if (last && last[f] != null) { lab.className = 'lab h'; lab.textContent = t.lastTime(opts.fmt(last[f], unit)); lab.style.display = ''; }
        else lab.style.display = 'none';
      } else {
        lab.className = `lab${st === 'j' ? ' j' : st === 'w' ? ' w' : ''}`;
        lab.textContent = `${name} ${opts.fmt(v, unit)}`;
        lab.style.display = '';
        if (doLand) { void lab.offsetWidth; lab.classList.add('pop'); }
      }
      lab.setAttribute('aria-label', t.edit(name) + (v != null ? `: ${opts.fmt(v, unit)}` : ''));
    }
    // Sizes with no line on this drawing (an extra row said by name) sit under it.
    P.extras.replaceChildren(...(state.extras || []).map(({ field, value }) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `lab${state.just === field ? ' j' : ''}${warn.has(field) ? ' w' : ''}`;
      b.textContent = `${opts.label(garment, field)} ${opts.fmt(value, unit)}`;
      b.style.pointerEvents = 'auto';
      b.addEventListener('click', () => openEditor(field));
      return b;
    }));
    layoutLabels(P);
  }
  function layoutLabels(P) {
    const F = P.F; const placed = []; const M = 4;
    const rank = (f) => { const o = P.fields[f].lab; return o.classList.contains('j') ? 0 : o.classList.contains('h') ? 2 : 1; };
    const order = Object.keys(P.fields).filter((f) => P.fields[f].lab.style.display !== 'none').sort((a, b) => rank(a) - rank(b));
    const ov = (r) => placed.reduce((s, q) => s + Math.max(0, Math.min(r.x + r.w, q.x + q.w) + M - Math.max(r.x, q.x)) * Math.max(0, Math.min(r.y + r.h, q.y + q.h) + M - Math.max(r.y, q.y)), 0);
    for (const f of order) {
      const o = P.fields[f]; const lab = o.lab; const G = o.geo; const w = lab.offsetWidth; const h = lab.offsetHeight; const m = o.m;
      const ts = [...new Set([...(m.t || []), 0.5, 0.36, 0.64, 0.22, 0.78])];
      const on = ts.map((k) => G.at(k)); const beside = [];
      for (const k of [m.t ? m.t[0] : 0.5, 0.32, 0.68]) {
        for (const sg of [1, -1]) {
          const n = G.nAt(k); const c = G.at(k); const off = Math.abs(n[0]) * (w / 2 + 9) + Math.abs(n[1]) * (h / 2 + 9);
          beside.push([c[0] + n[0] * off * sg, c[1] + n[1] * off * sg]);
        }
      }
      const across = Math.abs(G.b[0] - G.a[0]) >= Math.abs(G.b[1] - G.a[1]) ? w : h;
      const cands = across > G.L * 0.72 ? [...beside, ...on] : [...on, ...beside];
      let best = null; let bestScore = Infinity;
      for (let i = 0; i < cands.length; i += 1) {
        const c = cands[i];
        const x = clamp(c[0] - w / 2, 6, F.W - 6 - w); const y = clamp(c[1] - h / 2, F.gap, F.H - 8 - h);
        const r = { x, y, w, h }; const o2 = ov(r); const disp = Math.hypot(x + w / 2 - c[0], y + h / 2 - c[1]);
        const score = o2 * 10 + disp * 1.5 + i * 2;
        if (o2 === 0 && disp < w * 0.55) { best = r; break; }
        if (score < bestScore) { bestScore = score; best = r; }
      }
      placed.push(best);
      lab.style.left = `${best.x.toFixed(1)}px`;
      lab.style.top = `${best.y.toFixed(1)}px`;
    }
  }
  function showPage(fade, land) {
    const old = page;
    const P = buildPage(state.garment, state.fields);
    stage.appendChild(P.el);
    page = P;
    if (!sizePage(P)) return;
    paint(P, land);
    if (old) {
      if (fade && !reduced()) {
        P.el.classList.add('enter'); old.el.classList.add('out');
        requestAnimationFrame(() => requestAnimationFrame(() => P.el.classList.remove('enter')));
        setTimeout(() => old.el.remove(), 300);
      } else old.el.remove();
    }
    $$('.pg', stage).forEach((el) => { if (el !== P.el && el !== old?.el) el.remove(); });
    setTimeout(() => P.el.classList.add('glide'), 60);
  }
  new ResizeObserver(() => { if (page && state && sizePage(page)) paint(page); }).observe(stage);

  /* ---------- fix a size by hand ---------- */
  function openEditor(f) {
    if (!state) return;
    closeEditor();
    const t = T();
    const name = opts.label(state.garment, f);
    const cur = state.values[f] ?? state.last?.[f] ?? null;
    const cm = state.unit === 'cm';
    const whole = cur == null ? '' : cm ? cur : Math.floor(cur);
    const frac = cur == null || cm ? 0 : cur - Math.floor(cur);
    const veil = document.createElement('div');
    veil.className = 'ed-veil';
    const ed = document.createElement('div');
    ed.className = 'ed';
    ed.setAttribute('role', 'dialog');
    ed.setAttribute('aria-label', t.edit(name));
    ed.innerHTML = `<div class="ed-h"><div>${esc(name)}<span>${esc(cm ? t.cms : t.inches)}</span></div><button class="ed-x" type="button" aria-label="${esc(t.close)}">${IC.x}</button></div>
      <div class="ed-row"><input class="ed-in" type="text" inputmode="decimal" autocomplete="off" value="${whole}" aria-label="${esc(name)}">
      ${cm ? '' : [[0.25, '¼'], [0.5, '½'], [0.75, '¾']].map(([v, s]) => `<button class="fr${Math.abs(frac - v) < 0.01 ? ' on' : ''}" type="button" data-v="${v}" aria-pressed="${Math.abs(frac - v) < 0.01}">${s}</button>`).join('')}
      <button class="ed-ok" type="button" aria-label="${esc(t.save)}">${IC.done.replace('class="i-done" ', '')}</button></div>`;
    root.append(veil, ed);
    const anchor = page?.fields[f]?.lab.style.display !== 'none' ? page?.fields[f]?.lab : (page?.fields[f]?.hit ?? $$('.extras .lab', root).find((b) => b.textContent.startsWith(name)));
    const sr = root.getBoundingClientRect(); const lr = (anchor || said).getBoundingClientRect();
    const ew = ed.offsetWidth; const eh = ed.offsetHeight;
    const x = clamp(lr.left - sr.left + lr.width / 2 - ew / 2, 12, sr.width - 12 - ew);
    let y = lr.bottom - sr.top + 10;
    if (y + eh > sr.height - 100) y = lr.top - sr.top - eh - 10;
    ed.style.left = `${x}px`;
    ed.style.top = `${Math.max(12, y)}px`;
    const inp = $('.ed-in', ed);
    const save = () => {
      const raw = inp.value.replace(',', '.').replace('¼', '.25').replace('½', '.5').replace('¾', '.75').trim();
      let v = parseFloat(raw);
      if (!Number.isFinite(v) || v <= 0 || v > (cm ? 250 : 99)) { inp.focus(); return; }
      if (!cm) {
        if (/[.]/.test(raw)) v = Math.round(v * 4) / 4;
        else { const on = $('.fr.on', ed); v = Math.floor(v) + (on ? +on.dataset.v : 0); }
      }
      closeEditor();
      opts.onEdit(f, v);
    };
    ed.addEventListener('click', (e) => {
      const fr = e.target.closest('.fr');
      if (fr) {
        const was = fr.classList.contains('on');
        $$('.fr', ed).forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
        if (!was) { fr.classList.add('on'); fr.setAttribute('aria-pressed', 'true'); }
      }
      if (e.target.closest('.ed-x')) closeEditor();
      if (e.target.closest('.ed-ok')) save();
    });
    inp.addEventListener('input', () => { inp.value = inp.value.replace(/[^\d.,¼½¾]/g, '').slice(0, 6); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') closeEditor(); });
    veil.addEventListener('click', closeEditor);
    editor = { ed, veil };
    setTimeout(() => { inp.focus({ preventScroll: true }); inp.select(); }, 30);
  }
  function closeEditor() { if (editor) { editor.ed.remove(); editor.veil.remove(); editor = null; } }
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeEditor(); });

  root.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'm-back') { closeEditor(); opts.onBack(); }
    if (a === 'ear') opts.onEar();
  });

  return {
    /**
     * state: { name, ear, rail: [{ id, label, has, qty }], garment, fields, values, unit, just, land, warn:Set, last, extras }
     */
    render(next, { fade = false, land = null } = {}) {
      const t = T();
      const prevKey = page?.key;
      state = next;
      const nm = $('.m-name', root);
      nm.textContent = next.name;
      nm.style.fontSize = '';
      requestAnimationFrame(() => {
        let fs = parseFloat(getComputedStyle(nm).fontSize);
        while (nm.scrollWidth > nm.clientWidth + 0.5 && fs > 15) { fs -= 0.5; nm.style.fontSize = `${fs}px`; }
      });
      const ear = $('.ear', root);
      ear.classList.toggle('off', !next.ear);
      $('.ear-t', ear).textContent = next.ear ? t.earOn : t.earOff;
      ear.setAttribute('aria-label', `${next.ear ? t.earOn : t.earOff}. ${t.earLabel}`);
      buildRail(next.rail.map((r) => r.id));
      rail.setAttribute('aria-label', t.garments);
      for (const r of next.rail) {
        const b = $(`.tab[data-g="${r.id}"]`, rail);
        const on = r.id === next.garment;
        b.classList.toggle('cur', on);
        b.setAttribute('aria-selected', String(on));
        b.classList.toggle('has', r.has && !(r.qty > 1));
        $('.tn', b).textContent = r.label;
        $('.qn', b).textContent = r.qty > 1 ? `×${r.qty}` : '';
      }
      const key = `${next.garment}|${next.fields.join(',')}`;
      if (key !== prevKey || !page) { showPage(fade && Boolean(prevKey), land); scrollRailTo(next.garment, !fade); }
      else if (page.F || sizePage(page)) paint(page, land);
    },
    box: pill.box,
    wave: pill.wave,
    // on: the mic is listening; done: every size of this garment is in (the tick shows).
    setMic: pill.setMic,
    matches(list, pick) {
      const bar = $('.matches-bar', root);
      bar.hidden = !list.length;
      bar.replaceChildren();
      if (!list.length) return;
      const k = document.createElement('span');
      k.textContent = T().whichCustomer;
      bar.append(k, ...list.map((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = c.label;
        b.addEventListener('click', () => pick(c));
        return b;
      }));
    },
    closeEditor,
    relayout() { if (page && sizePage(page)) paint(page); },
  };
}
