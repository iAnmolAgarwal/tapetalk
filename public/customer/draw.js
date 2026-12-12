// A garment drawing with its sizes on their dimension lines, in the calm "measured" look
// (copied from the customer order prototype, which copied the tailor Order screen's sizes sheet).
// drawGarment(stage, garment, [[field, label]]) fills `stage` (a sized box).
import { artOf } from '/tailor/ui.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (n, a = {}, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function fitOf(W, H, vb) {
  const gap = 8; const bot = 10; const side = 12; const vw = vb[2] - vb[0]; const vh = vb[3] - vb[1];
  const s = Math.min((W - 2 * side) / vw, (H - gap - bot - 30) / vh, 0.56);
  return { s, gap, W, H, vx: vb[0], vy: vb[1], ox: (W - vw * s) / 2, oy: gap + 18 + Math.max(0, (H - gap - bot - 30 - vh * s) / 2) };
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
  for (let i = 1; i <= 24; i++) { const p = at(i / 24); L += Math.hypot(p[0] - pr[0], p[1] - pr[1]); pr = p; }
  return { a, b, ua: nrm([c[0] - a[0], c[1] - a[1]]), ub: nrm([b[0] - c[0], b[1] - c[1]]), L, d: `M${a[0]} ${a[1]}Q${c[0]} ${c[1]} ${b[0]} ${b[1]}`, at,
    nAt: (k) => { const r = 1 - k; const tg = nrm([2 * r * (c[0] - a[0]) + 2 * k * (b[0] - c[0]), 2 * r * (c[1] - a[1]) + 2 * k * (b[1] - c[1])]); return [-tg[1], tg[0]]; } };
}
function ticks(G, h) {
  const n1 = [-G.ua[1], G.ua[0]]; const n2 = [-G.ub[1], G.ub[0]]; const a = G.a; const b = G.b;
  return `M${a[0] + n1[0] * h} ${a[1] + n1[1] * h}L${a[0] - n1[0] * h} ${a[1] - n1[1] * h}M${b[0] + n2[0] * h} ${b[1] + n2[1] * h}L${b[0] - n2[0] * h} ${b[1] - n2[1] * h}`;
}

/** labels: [[fieldId, "Chest 40"], ...]; fields without a line on the drawing are left off it. */
export function drawGarment(stage, garment, labels) {
  const W = stage.clientWidth; const H = stage.clientHeight;
  if (!W || !H) return;
  const a = artOf(garment); const F = fitOf(W, H, a.vb);
  const pg = document.createElement('div'); pg.setAttribute('aria-hidden', 'true'); pg.style.cssText = 'position:absolute;inset:0';
  const art = sv('svg', { class: 'art', width: W, height: H, viewBox: `${F.vx - F.ox / F.s} ${F.vy - F.oy / F.s} ${W / F.s} ${H / F.s}` }, pg);
  const grp = sv('g', {}, art);
  for (const p of a.parts) { const el = sv('path', { d: p.d, class: p.k }, grp); if (p.k === 's') el.setAttribute('stroke-dasharray', '3.4 3'); }
  for (const [x, y, r] of a.buttons || []) {
    sv('circle', { cx: x, cy: y, r, class: 'bt' }, grp);
    sv('circle', { cx: x - r * 0.33, cy: y, r: r * 0.16, class: 'bh' }, grp);
    sv('circle', { cx: x + r * 0.33, cy: y, r: r * 0.16, class: 'bh' }, grp);
  }
  const ov = sv('svg', { class: 'ov', width: W, height: H, viewBox: `0 0 ${W} ${H}` }, pg);
  const labs = document.createElement('div'); labs.className = 'labs'; pg.appendChild(labs);
  const fields = labels.filter(([f]) => a.m?.[f]).map(([f, text]) => {
    const G = geom(a.m[f], F);
    sv('path', { class: 'ln', d: G.d }, ov); sv('path', { class: 'tk', d: ticks(G, 6.5) }, ov);
    const lab = document.createElement('span'); lab.className = 'lab'; lab.textContent = text; labs.appendChild(lab);
    return { f, G, lab };
  });
  stage.replaceChildren(pg);
  const placed = []; const M = 4;
  const over = (r) => placed.reduce((s, q) => s + Math.max(0, Math.min(r.x + r.w, q.x + q.w) + M - Math.max(r.x, q.x)) * Math.max(0, Math.min(r.y + r.h, q.y + q.h) + M - Math.max(r.y, q.y)), 0);
  for (const { f, G, lab } of fields) {
    const w = lab.offsetWidth; const h = lab.offsetHeight; const m = a.m[f];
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
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      const x = clamp(c[0] - w / 2, 6, F.W - 6 - w); const y = clamp(c[1] - h / 2, F.gap, F.H - 4 - h);
      const r = { x, y, w, h }; const o2 = over(r); const disp = Math.hypot(x + w / 2 - c[0], y + h / 2 - c[1]);
      const score = o2 * 10 + disp * 1.5 + i * 2;
      if (o2 === 0 && disp < w * 0.55) { best = r; break; }
      if (score < bestScore) { bestScore = score; best = r; }
    }
    placed.push(best);
    lab.style.left = `${best.x.toFixed(1)}px`; lab.style.top = `${best.y.toFixed(1)}px`;
  }
}
