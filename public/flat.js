// Pattern flats of six garments, drawn from the card's own measurements.
// Each garment is built from its measurements (within a restrained range), so the
// piece widens, tapers and lengthens as numbers land, like a cut pattern.
// The dimension lines are the card: each one carries its measurement, and a small
// layout routine places every label where it collides with nothing.

const SVG_NS = 'http://www.w3.org/2000/svg';
const U = 10; // drawing units per inch
const DEG = Math.PI / 180;

/* ---------- small geometry ---------- */

const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, s) => [a[0] * s, a[1] * s];
const len = (a) => Math.hypot(a[0], a[1]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const mir = (p) => [-p[0], p[1]];
const r1 = (n) => Math.round(n * 10) / 10;
const pt = (p) => `${r1(p[0])},${r1(p[1])}`;

// A path from a list: the first item is the start, then points (L) or { q, p } (quadratic).
function pathOf(list, close = false) {
  let d = '';
  list.forEach((s, i) => {
    if (i === 0) d += `M${pt(Array.isArray(s) ? s : s.p)}`;
    else if (Array.isArray(s)) d += `L${pt(s)}`;
    else d += `Q${pt(s.q)} ${pt(s.p)}`;
  });
  return close ? `${d}Z` : d;
}
const mirList = (list) => list.map((s) => (Array.isArray(s) ? mir(s) : { q: mir(s.q), p: mir(s.p) }));
const both = (list) => [pathOf(list), pathOf(mirList(list))];

// A symmetric closed outline from its right half, drawn from centre top to centre bottom.
function sym(list) {
  const pts = list.map((s) => (Array.isArray(s) ? s : s.p));
  let d = pathOf(list);
  for (let i = list.length - 1; i >= 1; i--) {
    const s = list[i];
    const to = mir(pts[i - 1]);
    d += Array.isArray(s) ? `L${pt(to)}` : `Q${pt(mir(s.q))} ${pt(to)}`;
  }
  return `${d}Z`;
}

// x on a polyline of [x, y] points (y increasing) at height y.
function xAt(points, y) {
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    if (y <= y1 || i === points.length - 1) return x0 + (x1 - x0) * Math.max(0, Math.min(1, (y - y0) / ((y1 - y0) || 1)));
  }
  return points[0][0];
}

// Intersection of the ray p + t*d with the segment a-b (t >= 0), or null.
function rayHit(p, d, a, b) {
  const e = sub(b, a);
  const den = d[0] * e[1] - d[1] * e[0];
  if (Math.abs(den) < 1e-9) return null;
  const w = sub(a, p);
  const t = (w[0] * e[1] - w[1] * e[0]) / den;
  const s = (w[0] * d[1] - w[1] * d[0]) / den;
  return t >= 0 && s >= -0.05 && s <= 1.05 ? add(p, mul(d, t)) : null;
}

// Measurements in inches, held to a restrained range around a typical card.
function params(defs, m, u) {
  const out = {};
  for (const [f, d] of Object.entries(defs)) {
    let v = m?.[f];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      if (u === 'cm') v /= 2.54;
      out[f] = Math.min(d * 1.15, Math.max(d * 0.87, v));
    } else out[f] = d;
  }
  return out;
}

// A sleeve hanging from the shoulder point at angle `a` from vertical.
function sleeveOf(SP, a, length, endW) {
  const u = [Math.sin(a), Math.cos(a)];
  const n = [-Math.cos(a), Math.sin(a)];
  const CO = add(SP, mul(u, length));
  const CI = add(CO, mul(n, endW));
  return { u, n, CO, CI };
}

// Layout tiers in drawing units: offsets are set in screen pixels so label room is the same on every garment.
function tiers(k, S, hindi) {
  const box = S.value * 1.45; const name = S.name * (hindi ? 1.85 : 1.35);
  return {
    // y of the n-th dimension line above a top edge
    above: (top, n) => top - k * (box / 2 + 8 + n * (box + name + 12)),
    off: (px) => px * k,
    // the least gap between two stacked labels' lines
    row: k * (box + name + 14),
  };
}

// A sleeve hanging close to the body: a rounded cap from the shoulder point, then straight to the hem.
// Its inner edge meets the body at the underarm, so it is wide at the top and tapers to the cuff.
function hangOf(SP, UA, a, length, topW, endW) {
  const u = [Math.sin(a), Math.cos(a)];
  const n = [-Math.cos(a), Math.sin(a)];
  const K = [UA[0] + topW, UA[1] + 4];
  const Q = [SP[0] + (K[0] - SP[0]) * 0.92, SP[1] + 3];
  const CO = add(K, mul(u, Math.max(20, length - len(sub(K, SP)) * 0.95)));
  const CI = add(CO, mul(n, endW));
  return { u, n, K, Q, CO, CI };
}

// Along a hanging sleeve: from the shoulder point to the hem, set off beyond the cap.
function alongHang(field, SP, s, off) {
  const lSP = mir(SP); const lCO = mir(s.CO); const lK = mir(s.K);
  const ld = unit(sub(lCO, lSP));
  const lo = [-ld[1], ld[0]]; // outward (up and to the left) for the left sleeve
  const bulge = Math.max(0, (lK[0] - lSP[0]) * lo[0] + (lK[1] - lSP[1]) * lo[1]);
  const o = off + bulge;
  const a = add(lSP, mul(lo, o)); const b = add(lCO, mul(lo, o));
  return {
    field, a, b, cand: ['on', 'on@.4', 'on@.6', 'left', 'on:i', 'start', 'end'],
    ext: [[add(lSP, mul(lo, 4)), add(a, mul(lo, 6))], [add(lCO, mul(lo, 4)), add(b, mul(lo, 6))]],
  };
}

// Dimension helpers. Candidates name where the label may sit, in order of preference.
const H = ['on', 'on@.3', 'on@.7', 'above', 'below', 'on:i', 'start', 'end'];
const hdim = (field, y, x0, x1, cand = H, extra = {}) => ({ field, a: [x0, y], b: [x1, y], cand, ...extra });

// Across a body at height y, between the side seams (with a small inset).
function across(field, side, y, cand, inset = 2) {
  const x = xAt(side, y) - inset;
  return hdim(field, y, -x, x, cand);
}

// A dimension above the piece between two points, with extension lines.
function over(field, y, p, q, cand = H) {
  return {
    field, a: [p[0], y], b: [q[0], y], cand,
    ext: [[[p[0], p[1] - 4], [p[0], y - 6]], [[q[0], q[1] - 4], [q[0], y - 6]]],
  };
}

// Along a sleeve's outer edge, set off outward.
function alongSleeve(field, SP, CO, out, off = 22) {
  const a = add(SP, mul(out, off));
  const b = add(CO, mul(out, off));
  return {
    field, a, b, cand: ['on', 'on@.4', 'on@.6', 'start', 'on:i', 'end'],
    ext: [[add(SP, mul(out, 4)), add(a, mul(out, 6))], [add(CO, mul(out, 4)), add(b, mul(out, 6))]],
  };
}

// Across a sleeve, perpendicular to it, `at` units from the shoulder point.
function acrossSleeve(field, s, SP, UA, at, cand) {
  const o = add(SP, mul(s.u, at));
  const hit = rayHit(o, s.n, UA, s.CI) ?? add(o, mul(s.n, 40));
  return { field, a: add(o, mul(s.n, 3)), b: sub(hit, mul(s.n, 3)), cand };
}

// Across the sleeve end, set off beyond it.
function sleeveEnd(field, s, off = 18) {
  const a = add(s.CO, mul(s.u, off));
  const b = add(s.CI, mul(s.u, off));
  return {
    field, a, b, cand: ['end', 'start', 'below', 'right', 'far@.5~44,40', 'far@.5~-50,44', 'on'],
    ext: [[add(s.CO, mul(s.u, 4)), add(a, mul(s.u, 6))], [add(s.CI, mul(s.u, 4)), add(b, mul(s.u, 6))]],
  };
}

// Round the armhole: a curved dimension following the armhole seam (SP, control, UA), set just inside it.
function armholeDim(field, SP, ctrl, UA, side, off) {
  const f = (p, dx, dy) => [side * (p[0] - dx), p[1] + dy];
  return {
    field, a: f(SP, off * 0.6, off * 0.9), curve: f(ctrl, off, 0), b: f(UA, off * 1.1, -off * 0.5),
    cand: side > 0 ? ['on@.6', 'on', 'left@.6', 'on@.6:i', 'left:i', 'below'] : ['on@.6', 'on', 'right@.6', 'on@.6:i', 'right:i', 'below'],
  };
}

// The length line beside the piece, from the neck point level to the hem.
function lengthDim(field, x, top, bottom, fromX, toX, cand = ['on', 'on@.4', 'on@.6', 'right', 'left']) {
  return {
    field, a: [x, top], b: [x, bottom], cand, dashedExt: true,
    ext: [[[fromX + 4, top], [x + 6, top]], [[toX + 4, bottom], [x + 6, bottom]]],
  };
}

// Trousers: rise and inseam chained on one line beside the leg, the full length beyond it.
function chain(x1, step, topX, cy, L, hemX, present) {
  const chained = !present || present.has('rise') || present.has('inseam');
  const x2 = chained ? x1 + step : x1;
  return [
    { field: 'rise', a: [x1, 0], b: [x1, cy], cand: ['on', 'right', 'on:i', 'left'], dashedExt: true, ext: [[[topX + 4, 0], [x2 + 6, 0]], [[6, cy], [x1 + 6, cy]]] },
    { field: 'inseam', a: [x1, cy], b: [x1, L], cand: ['on@.4', 'on', 'on@.3', 'on:i'], dashedExt: true, ext: [[[hemX + 4, L], [x2 + 6, L]]] },
    { field: 'length', a: [x2, 0], b: [x2, L], cand: ['on@.62', 'on@.75', 'on', 'right'], dashedExt: true, ext: chained ? [] : [[[topX + 4, 0], [x2 + 6, 0]], [[hemX + 4, L], [x2 + 6, L]]] },
  ];
}

/* ---------- the six garments ---------- */

// Men's shirt: collar, button stand, breast pocket, long sleeves with cuffs, curved hem.
function shirt(m, u, k = 1, S = sizesFor(false), hindi = false, present = null) {
  const t = tiers(k, S, hindi);
  const p = params({ chest: 40, waist: 37, hip: 40, shoulder: 18, sleeve: 24, length: 29, neck: 15, armhole: 19, cuff: 10, bicep: 14 }, m, u);
  const nh = p.neck / 5 * U; const sh = p.shoulder / 2 * U; const sy = 16;
  const ch = p.chest / 4 * U; const ay = p.armhole * 0.46 * U;
  const wh = p.waist / 4 * U; const hh = p.hip / 4 * U; const L = p.length * U; const wy = L * 0.62;
  const SP = [sh, sy]; const UA = [ch, ay];
  const s = hangOf(SP, UA, 11 * DEG, p.sleeve * U, p.bicep / 2 * U * 0.85, p.cuff / 2 * U * 0.82);
  const side = [UA, [wh, wy], [hh, L - 22]];
  const cuffO = sub(s.CO, mul(s.u, 26)); const cuffI = sub(s.CI, mul(unit(sub(s.CI, UA)), 26));
  const px = ch * 0.3; const pw = ch * 0.42; const py = ay * 0.62;
  const buttons = [];
  for (let y = 46; y < L - 26; y += 42) buttons.push([0, y]);
  return {
    outline: sym([[0, -10], { q: [nh * 0.7, -10], p: [nh, 0] }, SP, { q: s.Q, p: s.K }, s.CO, s.CI, UA, [wh, wy], [hh, L - 22], { q: [hh, L - 3], p: [hh * 0.45, L] }, [0, L]]),
    details: [
      ...both([[nh, 0], [nh * 0.42, 40], [0, 28]]),
      'M-7,28L-7,' + r1(L), 'M7,28L7,' + r1(L),
      ...both([SP, { q: [sh - 5, (sy + ay) / 2], p: UA }]),
      ...both([cuffO, cuffI]),
      pathOf([[px, py], [px + pw, py], [px + pw, py + 40], [px + pw / 2, py + 48], [px, py + 40]], true),
    ],
    hidden: [],
    buttons,
    notches: [[UA, [-1, 0]], [mir(UA), [1, 0]], [[hh, L - 22], [-1, 0]], [[-hh, L - 22], [1, 0]]],
    dims: [
      over('neck', t.above(-10, 0), [-nh, 0], [nh, 0], ['on', 'end', 'start', 'end:i', 'above']),
      over('shoulder', t.above(-10, 1), [-sh, sy], [sh, sy], ['on', 'on@.3', 'on@.7', 'above', 'on:i']),
      across('chest', side, ay + 8, ['on@.27', 'on@.73', 'on', 'on@.27:i', 'on:i', 'start', 'end']),
      across('waist', side, Math.max(wy, ay + 8 + t.row), ['on@.27', 'on@.73', 'on', 'on@.27:i', 'on:i', 'start', 'end']),
      across('hip', side, Math.min(L - 30, Math.max(L - 46, ay + 8 + 2 * t.row)), ['on@.27', 'on@.73', 'on', 'on@.27:i', 'on:i', 'start', 'end']),
      alongHang('sleeve', SP, s, t.off(16)),
      lengthDim('length', Math.max(s.CO[0], hh) + t.off(30), 0, L, nh, 6),
      sleeveEnd('cuff', s),
      acrossSleeve('bicep', s, s.K, UA, 18, ['on', 'far@.5~64,-34', 'far@.5~74,6', 'far@.5~-60,40', 'end', 'right', 'below']),
      { ...armholeDim('armhole', SP, [sh - 5, (sy + ay) / 2], UA, -1, t.off(12)), cand: ['on@.6', 'far@.35~-74,-44', 'far@.35~-90,-26', 'right@.6', 'on@.6:i'] },
    ],
  };
}

// Men's kurta: band collar, half placket, long straight body to the knee, side slits, plain sleeves.
function kurta(m, u, k = 1, S = sizesFor(false), hindi = false, present = null) {
  const t = tiers(k, S, hindi);
  const p = params({ chest: 40, waist: 39, hip: 42, shoulder: 18, sleeve: 24, length: 40, neck: 15, armhole: 19, cuff: 11, bicep: 14 }, m, u);
  const nh = p.neck / 5.2 * U; const sh = p.shoulder / 2 * U; const sy = 16;
  const ch = p.chest / 4 * U; const ay = p.armhole * 0.46 * U;
  const wh = p.waist / 4 * U; const hh = p.hip / 4 * U; const L = p.length * U;
  const wy = 17 * U; const hy = 23 * U; const slit = L - 11 * U; const flare = 12;
  const SP = [sh, sy]; const UA = [ch, ay];
  const s = hangOf(SP, UA, 9 * DEG, p.sleeve * U, p.bicep / 2 * U * 0.85, p.cuff / 2 * U * 0.86);
  const side = [UA, [wh, wy], [hh, hy], [hh + 3, slit], [hh + flare, L]];
  const hemO = sub(s.CO, mul(s.u, 12)); const hemI = sub(s.CI, mul(unit(sub(s.CI, UA)), 12));
  const plk = 13 * U;
  return {
    outline: sym([[0, -14], { q: [nh * 0.8, -14], p: [nh, -12] }, [nh, 0], SP, { q: s.Q, p: s.K }, s.CO, s.CI, UA, [wh, wy], [hh, hy], [hh + 3, slit], [hh + flare, L], [0, L]]),
    details: [
      `M${-nh},0Q0,10 ${nh},0`,
      `M-7,6L-7,${plk}L7,${plk}L7,6`,
      ...both([SP, { q: [sh - 5, (sy + ay) / 2], p: UA }]),
      ...both([hemO, hemI]),
      ...both([[hh + 3, slit], [hh + 1, L]]),
      ...both([[hh - 3, slit], [hh + 3, slit]]),
    ],
    hidden: [],
    buttons: [[0, 26], [0, 26 + (plk - 40) / 2], [0, plk - 14]],
    notches: [[UA, [-1, 0]], [mir(UA), [1, 0]]],
    dims: [
      over('neck', t.above(-14, 0), [-nh, -12], [nh, -12], ['on', 'end', 'start', 'end:i', 'above']),
      over('shoulder', t.above(-14, 1), [-sh, sy], [sh, sy], ['on', 'on@.3', 'on@.7', 'above', 'on:i']),
      across('chest', side, ay + 18, ['on@.27', 'on@.73', 'on', 'on@.27:i', 'on:i', 'start', 'end']),
      across('waist', side, Math.max(wy + 10, ay + 18 + t.row), ['on', 'on@.27', 'on@.73', 'on:i', 'start', 'end']),
      across('hip', side, Math.max(hy + 26, ay + 18 + 2 * t.row), ['on', 'on@.27', 'on@.73', 'on:i', 'start', 'end']),
      alongHang('sleeve', SP, s, t.off(16)),
      lengthDim('length', Math.max(s.CO[0], hh + flare) + t.off(30), 0, L, nh, hh + flare),
      sleeveEnd('cuff', s),
      acrossSleeve('bicep', s, s.K, UA, 18, ['on', 'far@.5~64,-34', 'far@.5~74,6', 'far@.5~-60,40', 'end', 'right', 'below']),
      { ...armholeDim('armhole', SP, [sh - 5, (sy + ay) / 2], UA, -1, t.off(12)), cand: ['on@.6', 'far@.35~-74,-44', 'far@.35~-90,-26', 'right@.6', 'on@.6:i'] },
    ],
  };
}

// Women's kameez: collarless U neck (back neck dashed), shaped waist, flared to the knee, side slits, ¾ sleeves.
function kameez(m, u, k = 1, S = sizesFor(false), hindi = false, present = null) {
  const t = tiers(k, S, hindi);
  const p = params({ chest: 38, waist: 33, hip: 40, shoulder: 15, sleeve: 18, length: 40, neck: 14, armhole: 17, frontNeckDepth: 7, backNeckDepth: 6, cuff: 10, bicep: 11 }, m, u);
  const nh = p.neck / 4.4 * U; const sh = p.shoulder / 2 * U; const sy = 14;
  const ch = p.chest / 4 * U; const ay = p.armhole * 0.56 * U;
  const wh = p.waist / 4 * U; const hh = p.hip / 4 * U; const L = p.length * U;
  const wy = 17 * U; const hy = 24 * U; const slit = 26 * U; const flare = 26;
  const fd = p.frontNeckDepth * U; const bd = p.backNeckDepth * U;
  const SP = [sh, sy]; const UA = [ch, ay];
  const s = hangOf(SP, UA, 14 * DEG, p.sleeve * U, p.bicep / 2 * U * 0.9, p.cuff / 2 * U * 0.9);
  const side = [UA, [wh, wy], [hh, hy], [hh + 4, slit], [hh + flare, L]];
  const hemO = sub(s.CO, mul(s.u, 10)); const hemI = sub(s.CI, mul(unit(sub(s.CI, UA)), 10));
  return {
    outline: sym([[0, fd], { q: [nh * 1.02, fd * 0.98], p: [nh, 0] }, SP, { q: s.Q, p: s.K }, s.CO, s.CI, UA, { q: [wh - 4, (ay + wy) / 2], p: [wh, wy] }, { q: [wh + 4, (wy + hy) / 2 + 10], p: [hh, hy] }, [hh + 4, slit], { q: [hh + flare * 0.5, L * 0.82], p: [hh + flare, L] }, { q: [(hh + flare) * 0.5, L + 6], p: [0, L + 6] }]),
    details: [
      ...both([SP, { q: [sh - 4, (sy + ay) / 2], p: UA }]),
      ...both([hemO, hemI]),
      ...both([[hh + 4, slit], [hh + 2, L + 2]]),
      ...both([[hh - 2, slit], [hh + 4, slit]]),
    ],
    hidden: [`M${-nh},0Q${-nh},${bd} 0,${bd}Q${nh},${bd} ${nh},0`],
    buttons: [],
    notches: [[UA, [-1, 0]], [mir(UA), [1, 0]], [[0, fd], [0, -1]]],
    dims: [
      { field: 'frontNeckDepth', a: [-t.off(10), 0], b: [-t.off(10), fd - 3], cand: ['start-l', 'left', 'start', 'start-l:i'], ext: [[[-nh - 2, 0], [nh + 2, 0]]], dashedExt: true },
      { field: 'backNeckDepth', a: [t.off(10), 0], b: [t.off(10), bd - 3], cand: ['start-r', 'right', 'start', 'start-r:i'] },
      over('neck', t.above(0, 2), [-nh, 0], [nh, 0], ['on', 'end', 'start', 'end:i', 'above']),
      over('shoulder', t.above(0, 1), [-sh, sy], [sh, sy], ['on', 'on@.3', 'on@.7', 'above', 'on:i']),
      across('chest', side, ay + 26, ['on', 'on@.27', 'on@.73', 'on:i', 'start', 'end']),
      across('waist', side, Math.max(wy + 4, ay + 26 + t.row), ['on', 'on@.27', 'on@.73', 'on:i', 'start', 'end']),
      across('hip', side, Math.max(hy + 6, ay + 26 + 2 * t.row), ['on', 'on@.27', 'on@.73', 'on:i', 'start', 'end']),
      alongHang('sleeve', SP, s, t.off(16)),
      lengthDim('length', Math.max(s.CO[0], hh + flare) + t.off(30), 0, L + 6, nh, 6),
      sleeveEnd('cuff', s),
      acrossSleeve('bicep', s, s.K, UA, 18, ['on', 'far@.5~64,-34', 'far@.5~74,6', 'far@.5~-60,40', 'end', 'right', 'below']),
      { ...armholeDim('armhole', SP, [sh - 4, (sy + ay) / 2], UA, 1, t.off(12)), cand: ['on@.6', 'far@.35~66,-46', 'far@.35~80,-30', 'on@.6:i'] },
    ],
  };
}

// Blouse: cropped, short flared sleeves, deep front neck (back neck dashed), bust darts, band under the bust, hooks.
function blouse(m, u, k = 1, S = sizesFor(false), hindi = false, present = null) {
  const t = tiers(k, S, hindi);
  const p = params({ bust: 34, underbust: 30, waist: 28, shoulder: 14, armhole: 16, sleeve: 10, bicep: 11, length: 15, frontNeckDepth: 7, backNeckDepth: 8 }, m, u);
  const nh = p.shoulder * 0.27 * U; const sh = p.shoulder / 2 * U; const sy = 12;
  const bh = p.bust / 4 * U; const ay = p.armhole * 0.52 * U;
  const L = p.length * U * 1.45; // drawn taller than life so its ten lines have room
  const uby = L - 34; const ubh = p.underbust / 4 * U + 2; const wh = p.waist / 4 * U + 4;
  const fd = p.frontNeckDepth * U; const bd = p.backNeckDepth * U;
  const SP = [sh, sy]; const UA = [bh, ay];
  const s = sleeveOf(SP, 38 * DEG, p.sleeve * U * 1.1, p.bicep / 2 * U * 0.95);
  const side = [UA, [bh + 2, ay + 40], [ubh, uby], [wh, L]];
  const by = Math.min(ay + 34, uby - 46);
  const hemO = sub(s.CO, mul(s.u, 9)); const hemI = sub(s.CI, mul(unit(sub(s.CI, UA)), 9));
  const dx = bh * 0.45;
  const hooks = [];
  for (let y = fd + 14; y < L - 8; y += 16) hooks.push(`M-5,${r1(y)}L5,${r1(y)}`);
  const out = [-Math.cos(38 * DEG), -Math.sin(38 * DEG)];
  return {
    outline: sym([[0, fd], { q: [nh * 1.05, fd * 1.05], p: [nh, 0] }, SP, s.CO, s.CI, UA, { q: [bh + 6, (ay + uby) / 2], p: [ubh, uby] }, [wh, L], { q: [wh * 0.5, L + 6], p: [0, L + 6] }]),
    details: [
      `M${-ubh},${r1(uby)}Q0,${r1(uby + 6)} ${ubh},${r1(uby)}`,
      ...both([SP, { q: [sh - 6, (sy + ay) / 2], p: UA }]),
      ...both([hemO, hemI]),
      ...both([[dx - 6, uby + 2], [dx, uby - 34], [dx + 6, uby + 2]]),
      `M0,${r1(fd)}L0,${r1(L + 6)}`,
      ...hooks,
    ],
    hidden: [`M${-nh},0Q${-nh * 1.04},${bd} 0,${bd}Q${nh * 1.04},${bd} ${nh},0`],
    buttons: [],
    notches: [[UA, [-1, 0]], [mir(UA), [1, 0]]],
    dims: [
      { field: 'frontNeckDepth', a: [-t.off(10), 0], b: [-t.off(10), fd - 3], cand: ['start-l', 'start', 'start-l:i', 'left'], ext: [[[-nh - 2, 0], [nh + 2, 0]]], dashedExt: true },
      { field: 'backNeckDepth', a: [t.off(10), 0], b: [t.off(10), bd - 3], cand: ['start-r', 'start', 'start-r:i', 'right'] },
      over('shoulder', t.above(0, 1), [-sh, sy], [sh, sy], ['on', 'on@.3', 'on@.7', 'above', 'on:i']),
      across('bust', side, by, ['on@.3', 'on@.7', 'on', 'start', 'end', 'on:i']),
      across('underbust', side, Math.min(L - 6, Math.max(uby - 8, by + t.row)), ['on', 'on@.3', 'on@.7', 'end', 'start', 'on:i', 'start:i']),
      hdim('waist', L + 6 + t.off(18 + S.name * 1.35 + S.value * 0.73), -wh, wh, ['on', 'on@.3', 'below', 'start', 'end'], { ext: [[[-wh, L + 4], [-wh, L + 12 + t.off(18 + S.name * 1.35 + S.value * 0.73)]], [[wh, L + 4], [wh, L + 12 + t.off(18 + S.name * 1.35 + S.value * 0.73)]]] }),
      alongSleeve('sleeve', mir(SP), mir(s.CO), out, t.off(20)),
      lengthDim('length', Math.max(s.CO[0], bh) + t.off(30), 0, L + 6, nh, 6, ['on@.75', 'on@.85', 'on', 'right']),
      { ...sleeveEnd('bicep', s, t.off(14)), cand: ['end', 'start', 'below', 'end:i', 'right'] },
      { ...armholeDim('armhole', SP, [sh - 6, (sy + ay) / 2], UA, 1, t.off(12)), cand: ['on@.6', 'far@.35~62,-40', 'far@.35~76,-26', 'on@.6:i'] },
    ],
  };
}

// Trouser: waistband with loops, fly, slant pockets, straight legs.
function pant(m, u, k = 1, S = sizesFor(false), hindi = false, present = null) {
  const t = tiers(k, S, hindi);
  const p = params({ waist: 34, hip: 40, length: 41, thigh: 24, knee: 17, bottom: 15, inseam: 31, rise: 11 }, m, u);
  const wh = p.waist / 4 * U; const hh = p.hip / 4 * U; const L = p.length * U;
  const cy = Math.max(L - p.inseam * U, 9 * U); const hy = cy * 0.62; const band = 20;
  const tw = Math.min(p.thigh / 2.4 * U, hh); const kw = p.knee / 2 * U * 0.95; const bw = p.bottom / 2 * U;
  const lc = 4 + tw / 2; const ky = cy + (L - cy) * 0.45;
  const outer = [[wh, band], [hh, hy], [4 + tw, cy + 20], [lc + kw / 2, ky], [lc + bw / 2, L]];
  const inner = [[4, cy], [lc - kw / 2, ky], [lc - bw / 2, L]];
  return {
    outline: sym([[0, 0], [wh, 0], [wh, band], { q: [hh, hy - 30], p: [hh, hy] }, [4 + tw, cy + 20], [lc + kw / 2, ky], [lc + bw / 2, L], [lc - bw / 2, L], [lc - kw / 2, ky], [4, cy], [0, cy - 6]]),
    details: [
      `M${-wh},${band}L${wh},${band}`,
      ...[-0.62, -0.24, 0.24, 0.62].map((f) => `M${r1(wh * f)},0L${r1(wh * f)},${band}`),
      `M0,${band}L0,${r1(cy - 6)}`, `M12,${band}L12,${r1(cy - 34)}Q12,${r1(cy - 20)} 0,${r1(cy - 16)}`,
      ...both([[wh - 26, band], { q: [wh - 22, band + 44], p: [xAt(outer, band + 70) - 2, band + 70] }]),
    ],
    hidden: [],
    buttons: [[0, band / 2]],
    notches: [[[hh, hy], [-1, 0]], [[-hh, hy], [1, 0]], [[0, cy - 6], [0, -1]]],
    dims: [
      over('waist', t.above(0, 0), [-wh, 0], [wh, 0], ['on', 'on@.3', 'above', 'on:i']),
      across('hip', outer, hy + 4, ['on@.27', 'on@.73', 'on@.27:i', 'start', 'end']),
      hdim('thigh', cy + 26, -xAt(outer, cy + 26) + 2, -(xAt(inner, cy + 26)) - 2, ['start', 'on', 'start:i', 'on:i']),
      hdim('knee', ky, -xAt(outer, ky) + 2, -xAt(inner, ky) - 2, ['start', 'on', 'start:i', 'on:i']),
      hdim('bottom', L + t.off(20), -(lc + bw / 2), -(lc - bw / 2), ['start', 'on', 'below', 'start:i'], { ext: [[[-(lc + bw / 2), L + 4], [-(lc + bw / 2), L + t.off(26)]], [[-(lc - bw / 2), L + 4], [-(lc - bw / 2), L + t.off(26)]]] }),
      ...chain(hh + t.off(26), t.off(62), wh, cy, L, lc + bw / 2, present),
    ],
  };
}

// Salwar: gathered waist on a drawstring, very full through hip and thigh, narrow ankle cuffs.
function salwar(m, u, k = 1, S = sizesFor(false), hindi = false, present = null) {
  const t = tiers(k, S, hindi);
  const p = params({ waist: 34, hip: 42, length: 40, thigh: 28, knee: 22, bottom: 14, inseam: 26, rise: 15 }, m, u);
  const L = p.length * U; const hh = p.hip / 4 * U + 22; const top = hh - 6; const band = 24;
  const cy = Math.max(L - p.inseam * U, 12 * U); const hy = cy * 0.7;
  const bw = p.bottom / 2 * U * 0.9; const lc = 4 + (hh + 10) / 2 + 6; const cuff = 26;
  const ky = cy + (L - cy) * 0.42; const full = hh + 22 * (p.thigh / 28);
  const outer = [[top, band], [hh, hy], [full, ky], [lc + bw / 2 + 4, L - cuff], [lc + bw / 2, L]];
  const inner = [[6, cy], [10, ky], [lc - bw / 2 - 4, L - cuff], [lc - bw / 2, L]];
  const gathers = [];
  for (let x = -top + 12; x < top - 6; x += 14) if (Math.abs(x) > 16) gathers.push(`M${r1(x)},${band + 3}L${r1(x + 1.5)},${band + 18}`);
  return {
    outline: sym([[0, 0], [top, 0], [top, band], { q: [hh + 4, hy * 0.7], p: [hh, hy] }, { q: [full + 4, ky - 30], p: [full, ky] }, { q: [lc + bw / 2 + 30, L - cuff - 40], p: [lc + bw / 2 + 4, L - cuff] }, [lc + bw / 2, L], [lc - bw / 2, L], [lc - bw / 2 - 4, L - cuff], { q: [14, ky + 40], p: [10, ky] }, { q: [6, cy + 20], p: [6, cy] }, { q: [3, cy - 12], p: [0, cy - 12] }]),
    details: [
      `M${-top},${band}L${top},${band}`,
      ...gathers,
      ...both([[lc - bw / 2 - 4, L - cuff], [lc + bw / 2 + 4, L - cuff]]),
      `M-3,8Q-8,40 -15,62`, `M3,8Q8,42 14,60`,
    ],
    hidden: [],
    buttons: [[-15, 64], [14, 62]],
    notches: [[[hh, hy], [-1, 0]], [[-hh, hy], [1, 0]]],
    dims: [
      over('waist', t.above(0, 0), [-top, 0], [top, 0], ['on', 'on@.3', 'above', 'on:i']),
      across('hip', outer, hy, ['on@.27', 'on@.73', 'on@.27:i', 'start', 'end']),
      hdim('thigh', Math.max(cy + 30, hy + t.row), -xAt(outer, Math.max(cy + 30, hy + t.row)) + 2, -xAt(inner, Math.max(cy + 30, hy + t.row)) - 2, ['on', 'start', 'on:i', 'start:i']),
      hdim('knee', ky + 30, -xAt(outer, ky + 30) + 2, -xAt(inner, ky + 30) - 2, ['on', 'start', 'on:i', 'start:i']),
      hdim('bottom', L + t.off(20), -(lc + bw / 2), -(lc - bw / 2), ['start', 'below', 'on', 'start:i'], { ext: [[[-(lc + bw / 2), L + 4], [-(lc + bw / 2), L + t.off(26)]], [[-(lc - bw / 2), L + 4], [-(lc - bw / 2), L + t.off(26)]]] }),
      ...chain(full + t.off(44), t.off(62), top, cy, L, lc + bw / 2, present),
    ],
  };
}

const BUILDERS = { shirt, kurta, kameez, blouse, pant, salwar };

export const GARMENT_IDS = Object.keys(BUILDERS);

/** A small outline of the garment for tabs and the register: { d, viewBox }. */
export function silhouette(garment) {
  const g = (BUILDERS[garment] ?? shirt)({}, 'in');
  const nums = g.outline.match(/-?\d+(\.\d+)?/g).map(Number);
  const xs = nums.filter((_, i) => i % 2 === 0); const ys = nums.filter((_, i) => i % 2 === 1);
  const x0 = Math.min(...xs); const y0 = Math.min(...ys); const w = Math.max(...xs) - x0; const h = Math.max(...ys) - y0;
  const s = Math.max(w, h); const pad = s * 0.06;
  return { d: g.outline, viewBox: `${r1(x0 - (s - w) / 2 - pad)} ${r1(y0 - (s - h) / 2 - pad)} ${r1(s + 2 * pad)} ${r1(s + 2 * pad)}` };
}

/* ---------- writing values ---------- */

// Format 17.5 as 17½ the way it is written on a card; centimetres as decimals (96.5).
export function formatValue(value, u = 'in') {
  if (value === undefined || value === null || Number.isNaN(value)) return '';
  if (u === 'cm') return String(Math.round(value * 10) / 10);
  const whole = Math.floor(value);
  const frac = Math.round((value - whole) * 100) / 100;
  const glyph = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[frac];
  if (frac === 0) return String(whole);
  if (glyph) return `${whole || ''}${glyph}`;
  return String(Math.round(value * 100) / 100);
}

// Inches carry the ″ mark; centimetres carry "cm".
export const withUnit = (v, u) => formatValue(v, u) + (u === 'cm' ? ' cm' : '″');

function el(name, attrs = {}, parent) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, typeof v === 'number' ? String(r1(v)) : String(v));
  if (parent) parent.appendChild(node);
  return node;
}

// Sizes in screen pixels; the drawing converts them to its own units so every garment is drawn with the same hand.
function sizesFor(wide) {
  return wide
    ? { name: 13.5, value: 22, old: 15, warn: 12, arrow: 9, gap: 5, pad: 3.5, boxPadX: 7 }
    : { name: 10.5, value: 17, old: 12.5, warn: 10, arrow: 8, gap: 4, pad: 2.5, boxPadX: 5 };
}

const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Draws a garment flat whose dimension lines are the card's rows.
 * opts: fieldIds (rows that exist), labels ({field: text}), hindi, sayAgain, onPick(field) (lines become buttons),
 * ghost (pale, empty example), maxHeight() (px), wide() (bool).
 * Returns { drawn, update(measurements, unit, changed, marks), layout(), boxOf(field), garment }.
 */
export function renderFlat(svg, garment, opts = {}) {
  const {
    fieldIds = null, standardIds = null, labels = {}, hindi = false, sayAgain = 'SAY AGAIN', onPick = null, ghost = false,
    maxHeight = () => Math.max(300, innerHeight - 330), wide = () => innerWidth >= 1024,
  } = opts;
  const build = BUILDERS[garment] ?? shirt;
  svg.dataset.garment = garment ?? 'shirt';
  svg.classList.toggle('is-hi', hindi);
  svg.classList.toggle('is-ghost', ghost);

  const probe = build({}, 'in');
  const wanted = fieldIds ? new Set(fieldIds) : null;
  const drawn = new Set(probe.dims.map((d) => d.field).filter((f) => !wanted || wanted.has(f)));

  let state = { m: {}, unit: 'in', changed: [], warn: new Set(), before: {}, transient: {} };
  let k = null;
  let lastW = 0;
  let spill = new Set();
  const order = fieldIds ? [...fieldIds] : [];
  const rank = (f) => (order.includes(f) ? order.indexOf(f) : 99);
  const standard = new Set(standardIds ?? order);
  const boxes = {};

  function avail() {
    const host = svg.parentElement;
    const cs = host ? getComputedStyle(svg) : null;
    const padX = cs ? parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) : 0;
    return { w: Math.max(0, (host?.clientWidth ?? 0) - padX), h: maxHeight() };
  }

  // Everything that is drawn in a pass, in units of the drawing.
  function buildAt(kk) {
    const S = sizesFor(wide());
    const geo = build(state.m, state.unit, kk, S, hindi, new Set([...drawn].filter((f) => !spill.has(f))));
    const px = (n) => n * kk;
    svg.style.setProperty('--k', kk);
    svg.replaceChildren();
    const paint = el('g', { class: 'paint' }, svg);
    const piece = el('g', { class: 'piece', 'aria-hidden': 'true' }, paint);
    const allowance = el('path', { class: 'allowance' }, piece);
    const outline = el('path', { d: geo.outline, class: 'outline' }, piece);
    const detailEls = geo.details.map((d) => el('path', { d, class: 'detail' }, piece));
    const hiddenEls = geo.hidden.map((d) => el('path', { d, class: 'hidden-line' }, piece));
    for (const [x, y] of geo.buttons) el('circle', { cx: x, cy: y, r: px(3.2), class: 'button' }, piece);
    for (const [[x, y], [dx, dy]] of geo.notches) {
      const n = px(6); const w = px(4);
      el('path', { class: 'notch', d: `M${pt([x - dy * w, y + dx * w])}L${pt([x + dx * n, y + dy * n])}L${pt([x + dy * w, y - dx * w])}` }, piece);
    }

    // Obstacles: sampled points of everything already drawn, each with an owner and a weight.
    const obs = [];
    const step = px(3);
    const sample = (node, weight, owner = null, kind = 'shape') => {
      const total = node.getTotalLength();
      for (let s = 0; s <= total; s += step) { const q = node.getPointAtLength(s); obs.push([q.x, q.y, weight, owner, kind]); }
    };
    // Labels may break interior details and extension lines cleanly, never the outline or another dimension.
    sample(outline, 1);
    detailEls.forEach((n) => sample(n, 0.08));
    hiddenEls.forEach((n) => sample(n, 0.15));
    for (const [x, y] of geo.buttons) for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) obs.push([x + dx * px(4), y + dy * px(4), 0.3, null, 'shape']);

    // Seam allowance: the outline offset outward by a constant distance on screen.
    const poly = [];
    const total = outline.getTotalLength();
    for (let s = 0; s < total; s += step) { const q = outline.getPointAtLength(s); poly.push([q.x, q.y]); }
    let area = 0;
    for (let i = 0; i < poly.length; i++) { const a = poly[i]; const b = poly[(i + 1) % poly.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const sgn = area > 0 ? -1 : 1;
    const off = px(7);
    let d = ''; let pen = false;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[(i - 2 + poly.length) % poly.length]; const b = poly[(i + 2) % poly.length];
      const t = unit(sub(b, a));
      const q = add(poly[i], mul([t[1] * sgn, -t[0] * sgn], off));
      let near = false;
      for (let j = 0; j < poly.length; j += 2) { if (Math.hypot(poly[j][0] - q[0], poly[j][1] - q[1]) < off * 0.8) { near = true; break; } }
      if (near) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${pt(q)}`; pen = true;
    }
    allowance.setAttribute('d', d);
    for (let i = 0; i < poly.length; i += 3) obs.push([poly[i][0], poly[i][1], 0.03, null, 'shape']);

    // Dimension lines.
    const lines = el('g', { class: 'dims' }, paint);
    const dims = geo.dims.filter((dm) => drawn.has(dm.field) && !spill.has(dm.field));
    const lineEls = {};
    for (const dm of dims) {
      const f = dm.field;
      const grp = el('g', { class: `dim${dm.curve ? ' is-curve' : ''}`, 'data-dim-line': f }, lines);
      for (const [p0, p1] of dm.ext ?? []) {
        const e = el('line', { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], class: dm.dashedExt ? 'dim-ext dashed' : 'dim-ext' }, grp);
        sample(e, 0.12, f, 'ext');
      }
      let main; let ta; let tb;
      if (dm.curve) {
        main = el('path', { d: `M${pt(dm.a)}Q${pt(dm.curve)} ${pt(dm.b)}`, class: 'dim-line' }, grp);
        ta = unit(sub(dm.a, dm.curve)); tb = unit(sub(dm.b, dm.curve));
      } else {
        main = el('line', { x1: dm.a[0], y1: dm.a[1], x2: dm.b[0], y2: dm.b[1], class: 'dim-line' }, grp);
        tb = unit(sub(dm.b, dm.a)); ta = mul(tb, -1);
      }
      main.setAttribute('pathLength', '100');
      const lineLen = main.getTotalLength();
      const tot = lineLen;
      const az = px(S.arrow + 3);
      for (let s = 0; s <= tot; s += step) {
        const q = main.getPointAtLength(s);
        obs.push([q.x, q.y, 1, f, s < az || s > tot - az ? 'arrow' : 'line']);
      }
      for (const [p, t] of [[dm.a, ta], [dm.b, tb]]) {
        const ang = Math.atan2(t[1], t[0]); const a = 0.42; const n = px(S.arrow);
        el('path', { class: 'dim-arrow', d: `M${pt([p[0] - n * Math.cos(ang - a), p[1] - n * Math.sin(ang - a)])}L${pt(p)}L${pt([p[0] - n * Math.cos(ang + a), p[1] - n * Math.sin(ang + a)])}` }, grp);
      }
      lineEls[f] = { grp, main };
    }

    // Labels: name row (with any struck old value), value box, warning row.
    const layer = el('g', { class: 'labels' }, paint);
    const hits = [];
    const placed = [];
    const failed = [];
    const frame = outline.getBBox();
    for (const dm of dims) {
      const f = dm.field;
      const v = state.m[f];
      const has = typeof v === 'number';
      const bad = has && state.warn.has(f);
      const was = state.before[f];
      // The earlier card's value stays on the name row, slashed; a value just corrected is
      // slashed in chalk inside its own box and fades as the new one is written in.
      const old = has && typeof was === 'number' && was !== v ? formatValue(was, state.unit) : '';
      const fixed = has && !bad && state.transient[f] !== undefined ? withUnit(state.transient[f], state.unit).replace(' cm', '') : '';

      const lab = el('g', { class: 'label', 'data-dim': f }, layer);
      const knock = el('rect', { class: 'knock' }, lab);
      const name = el('text', { class: 'lb-name', 'dominant-baseline': 'central', 'font-size': px(S.name * (hindi ? 1.18 : 1)) }, lab);
      const text = labels[f] ?? f;
      name.textContent = hindi ? text : text.toUpperCase();
      const oldEl = old ? el('text', { class: 'lb-old', 'dominant-baseline': 'central', 'font-size': px(S.old) }, lab) : null;
      if (oldEl) oldEl.textContent = old;
      const box = el('rect', { class: 'vbox', rx: px(2) }, lab);
      const val = el('text', { class: 'lb-value', 'dominant-baseline': 'central', 'text-anchor': 'middle', 'font-size': px(S.value) }, lab);
      if (has && state.unit === 'cm') {
        val.textContent = formatValue(v, 'cm');
        el('tspan', { class: 'lb-unit', dx: px(2), 'font-size': px(S.value * 0.56) }, val).textContent = 'cm';
      } else val.textContent = has ? withUnit(v, state.unit) : '';
      const warn = bad ? el('text', { class: 'lb-warn', 'dominant-baseline': 'central', 'text-anchor': 'middle', 'font-size': px(S.warn * (hindi ? 1.15 : 1)) }, lab) : null;
      if (warn) warn.textContent = sayAgain;

      const nameW = name.getBBox().width;
      const oldW = oldEl ? oldEl.getBBox().width : 0;
      const valW = has ? val.getBBox().width : 0;
      const warnW = warn ? warn.getBBox().width : 0;
      const nameH = px(S.name * (hindi ? 1.55 : 1.3));
      const boxH = px(S.value * 1.45);
      const boxW = Math.max(valW + 2 * px(S.boxPadX), px(S.value * 2.3));
      // "Say again" sits on its own row under the box, clear of the name and the line.
      const g2 = px(2);
      const warnH = warn ? g2 + px(S.warn * (hindi ? 1.7 : 1.35)) : 0;
      const rowW = nameW + (oldEl ? px(6) + oldW : 0);

      const forms = {
        // stacked: name row above the value box
        s: { w: Math.max(rowW, boxW, warnW), h: nameH + g2 + boxH + warnH },
        // inline: name row then the value box on one line
        i: { w: Math.max(rowW + px(6) + boxW, warnW), h: Math.max(nameH, boxH) + warnH },
      };

      // Where the box centre sits inside the label for a form and alignment.
      const boxAt = (form, align, w) => {
        if (form === 'i') return [w - boxW / 2, Math.max(nameH, boxH) / 2];
        const x = align === 'left' ? boxW / 2 : align === 'right' ? w - boxW / 2 : w / 2;
        return [x, nameH + g2 + boxH / 2];
      };

      const pointAt = (t) => {
        if (dm.curve) { const q = lineEls[f].main.getPointAtLength(lineEls[f].main.getTotalLength() * t); return [q.x, q.y]; }
        return lerp(dm.a, dm.b, t);
      };

      const candidates = dm.cand.map((spec) => {
        const [posPart, formPart] = spec.split(':');
        const form = formPart === 'i' ? 'i' : 's';
        const [pos, rest = ''] = posPart.split('@');
        const [tStr, offStr] = rest.split('~');
        const t = tStr ? Number(tStr) : 0.5;
        const { w, h } = forms[form];
        const gap = px(S.gap);
        let x0; let y0; let align = 'center'; let leader = null;
        const P = pointAt(t);
        if (pos === 'on') { const [bx, by] = boxAt(form, 'center', w); x0 = P[0] - bx; y0 = P[1] - by; }
        else if (pos === 'far') {
          // set off into free paper, with a leader back to the line
          const [dx, dy] = (offStr || '60,-40').split(',').map(Number);
          const C = [P[0] + px(dx), P[1] + px(dy)];
          x0 = C[0] - w / 2; y0 = C[1] - h / 2;
          const ex = Math.max(x0, Math.min(P[0], x0 + w)); const ey = Math.max(y0, Math.min(P[1], y0 + h));
          leader = [P, [ex === P[0] ? ex : ex, ey]];
        }
        else if (pos === 'above') { x0 = P[0] - w / 2; y0 = P[1] - gap - h; }
        else if (pos === 'below') { x0 = P[0] - w / 2; y0 = P[1] + gap + px(S.arrow * 0.6); }
        else if (pos === 'left') { align = 'right'; const [, by] = boxAt(form, align, w); x0 = P[0] - gap - w; y0 = P[1] - by; }
        else if (pos === 'right') { align = 'left'; const [, by] = boxAt(form, align, w); x0 = P[0] + gap; y0 = P[1] - by; }
        else {
          const atStart = pos.startsWith('start');
          const E = atStart ? dm.a : dm.b;
          const dir = unit(sub(E, atStart ? dm.b : dm.a));
          const side = pos.endsWith('-l') ? 'l' : pos.endsWith('-r') ? 'r' : '';
          if (side) {
            align = side === 'l' ? 'right' : 'left';
            x0 = side === 'l' ? E[0] + px(3) - w : E[0] - px(3);
            y0 = dir[1] < 0 ? E[1] - gap * 2.5 - h : E[1] + gap * 2.5;
            leader = [E, [E[0], dir[1] < 0 ? y0 + h : y0]];
          } else if (Math.abs(dir[0]) >= Math.abs(dir[1])) {
            align = dir[0] > 0 ? 'left' : 'right';
            const [, by] = boxAt(form, align, w);
            x0 = dir[0] > 0 ? E[0] + gap : E[0] - gap - w;
            y0 = E[1] - by + dir[1] * (gap + w / 2);
            leader = [E, [dir[0] > 0 ? x0 : x0 + w, E[1] + dir[1] * gap]];
          } else {
            const [bx] = boxAt(form, 'center', w);
            x0 = E[0] - bx + dir[0] * (gap + h / 2);
            y0 = dir[1] > 0 ? E[1] + gap : E[1] - gap - h;
            leader = [E, [E[0], dir[1] > 0 ? y0 : y0 + h]];
          }
        }
        return { spec, form, align, x0, y0, w, h, leader, pos };
      });

      const pad = px(S.pad);
      const score = (c) => {
        const x1 = c.x0 - pad; const y1 = c.y0 - pad; const x2 = c.x0 + c.w + pad; const y2 = c.y0 + c.h + pad;
        // hard: outline, dimension lines, arrows, other labels; soft: details a label may break cleanly
        let hard = 0; let soft = 0;
        for (const [x, y, w, owner, kind] of obs) {
          if (x < x1 || x > x2 || y < y1 || y > y2) continue;
          if (owner === f && (kind === 'line' || (kind === 'ext' && c.pos !== 'on'))) continue;
          if (owner === f && kind === 'arrow') hard += 0.45; else if (w >= 1) hard += w; else soft += w;
        }
        for (const r of placed) if (!(r.x2 < x1 || r.x1 > x2 || r.y2 < y1 || r.y1 > y2)) hard += 40;
        const outX = Math.max(0, frame.x - x1 - px(80)) + Math.max(0, x2 - (frame.x + frame.width) - px(80));
        c.ok = hard < 1 && soft < 9;
        c.hard = hard;
        return hard + soft * 0.5 + outX * 0.004;
      };
      let best = null;
      for (const c of candidates) {
        c.score = score(c);
        if (c.ok) { best = c; break; }
        if (!best || c.score < best.score - 0.01) best = c;
      }
      const c = best;
      if (c.hard >= 6) failed.push(f);
      placed.push({ x1: c.x0 - pad, y1: c.y0 - pad, x2: c.x0 + c.w + pad, y2: c.y0 + c.h + pad });

      // Position the rows.
      const [bx, by] = boxAt(c.form, c.align, c.w);
      const bcx = c.x0 + bx; const bcy = c.y0 + by;
      box.setAttribute('x', r1(bcx - boxW / 2)); box.setAttribute('y', r1(bcy - boxH / 2));
      box.setAttribute('width', r1(boxW)); box.setAttribute('height', r1(boxH));
      val.setAttribute('x', r1(bcx)); val.setAttribute('y', r1(bcy + px(1)));
      let nx; let ny;
      if (c.form === 'i') { nx = c.x0 + c.w - boxW - px(6) - rowW; ny = bcy; }
      else {
        ny = c.y0 + nameH / 2;
        nx = c.align === 'left' ? c.x0 : c.align === 'right' ? c.x0 + c.w - rowW : c.x0 + (c.w - rowW) / 2;
      }
      name.setAttribute('x', r1(nx)); name.setAttribute('y', r1(ny));
      if (oldEl) {
        const ox = nx + nameW + px(6);
        oldEl.setAttribute('x', r1(ox)); oldEl.setAttribute('y', r1(ny));
        // A slash, not a level strike, so it can never be read as a dimension line.
        el('line', { class: 'lb-strike', x1: ox - px(2), y1: ny + px(S.old * 0.45), x2: ox + oldW + px(2), y2: ny - px(S.old * 0.45) }, lab);
      }
      if (warn) {
        const wx = Math.min(Math.max(bcx, c.x0 + warnW / 2), c.x0 + c.w - warnW / 2);
        warn.setAttribute('x', r1(wx));
        warn.setAttribute('y', r1(bcy + boxH / 2 + warnH / 2 + g2 / 2));
        // One clean strike through a value that cannot be right; the number stays readable.
        const vw = val.getBBox().width;
        el('line', { class: 'lb-void', x1: bcx - vw / 2 - px(2), y1: bcy + px(1), x2: bcx + vw / 2 + px(2), y2: bcy + px(1) }, lab);
      }
      if (fixed) {
        val.classList.add('is-rewritten');
        const ft = el('text', { class: 'lb-fixed', x: bcx, y: bcy + px(1), 'dominant-baseline': 'central', 'text-anchor': 'middle', 'font-size': px(S.value) }, lab);
        ft.textContent = fixed;
        const fw = ft.getBBox().width;
        el('line', { class: 'lb-chalk', x1: bcx - fw / 2 - px(3), y1: bcy + px(S.value * 0.42), x2: bcx + fw / 2 + px(3), y2: bcy - px(S.value * 0.42) }, lab);
      }
      knock.setAttribute('x', r1(c.x0 - px(2))); knock.setAttribute('y', r1(c.y0 - px(1)));
      knock.setAttribute('width', r1(c.w + px(4))); knock.setAttribute('height', r1(c.h + px(2)));
      if (c.leader) el('line', { class: 'dim-ext leader', x1: c.leader[0][0], y1: c.leader[0][1], x2: c.leader[1][0], y2: c.leader[1][1] }, lineEls[f].grp);
      lab.dataset.place = c.spec;
      boxes[f] = box;
      hits.push({ f, lab, x: c.x0, y: c.y0, w: c.w, h: c.h });

      // State classes on both the line and its label.
      for (const node of [lab, lineEls[f].grp]) {
        node.classList.toggle('is-empty', !has);
        node.classList.toggle('is-warn', bad);
        node.classList.toggle('is-changed', Boolean(old));
      }
      lab.dataset.value = has ? formatValue(v, state.unit) : '';
      lab.setAttribute('aria-label', `${labels[f] ?? f} ${has ? formatValue(v, state.unit) + (state.unit === 'cm' ? ' cm' : ' in') : '—'}${bad ? `, ${sayAgain}` : ''}`);
    }
    return { paint, hits, failed, frame };
  }

  function draw() {
    const a = avail();
    if (a.w < 60) return;
    lastW = a.w;
    const pad = (kk) => 14 * kk;
    let kk = k ?? 1.2;
    let out; let vb; let scale = 1;
    spill = new Set();
    for (let round = 0; round < 5; round++) {
      for (let i = 0; i < 6; i++) {
        out = buildAt(kk);
        const bb = out.paint.getBBox();
        vb = [bb.x - pad(kk), bb.y - pad(kk), bb.width + 2 * pad(kk), bb.height + 2 * pad(kk)];
        scale = Math.min(a.w / vb[2], a.h / vb[3]);
        // The piece keeps at least half the room: when labels alone would outgrow it, they draw a little smaller instead.
        const kMax = Math.max(out.frame.width / (0.5 * a.w), out.frame.height / (0.5 * a.h));
        const nk = Math.min(1 / scale, kMax);
        const done = Math.abs(nk - kk) / kk < 0.015;
        kk = nk;
        if (done) break;
      }
      // At its settled scale, a label that cannot sit clear of everything is written in the margin instead.
      out = buildAt(kk);
      if (!out.failed.length) break;
      // Give up the least important row first: optional rows before standard ones, later before earlier.
      const optional = [...drawn].filter((f) => !spill.has(f) && !standard.has(f)).sort((x, y) => rank(y) - rank(x));
      spill.add(out.failed.find((f) => !standard.has(f)) ?? optional[0] ?? out.failed[0]);
    }
    {
      const bb = out.paint.getBBox();
      vb = [bb.x - pad(kk), bb.y - pad(kk), bb.width + 2 * pad(kk), bb.height + 2 * pad(kk)];
      scale = Math.min(a.w / vb[2], a.h / vb[3]);
    }
    k = kk;
    svg.style.setProperty('--k', kk);
    svg.setAttribute('viewBox', vb.map(r1).join(' '));
    svg.setAttribute('width', Math.round(vb[2] * scale));
    svg.setAttribute('height', Math.round(vb[3] * scale));

    // Tap areas: each label gets at least 48 px square, and the label is the button.
    for (const { f, lab, x, y, w, h } of out.hits) {
      const min = 48 / scale; // from the scale it is actually drawn at
      const W = Math.max(w + 8 * kk, min); const Hh = Math.max(h + 6 * kk, min);
      const hit = el('rect', { class: 'hit', x: x + w / 2 - W / 2, y: y + h / 2 - Hh / 2, width: W, height: Hh }, null);
      lab.insertBefore(hit, lab.firstChild);
      if (onPick) {
        lab.setAttribute('role', 'button');
        lab.setAttribute('tabindex', '0');
        lab.addEventListener('click', () => onPick(f));
        lab.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(f); } });
      }
      if (state.changed.includes(f) && typeof state.m[f] === 'number' && !reduced()) {
        lab.classList.add('is-new');
        out.paint.querySelector(`[data-dim-line="${f}"]`)?.classList.add('is-new');
      }
    }
  }

  return {
    garment,
    // fields drawn with a line (the rest go in the margin)
    get drawn() { return new Set([...drawn].filter((f) => !spill.has(f))); },
    // marks: { warn: Set of out-of-range fields, before: {field: value on the earlier card} }
    update(measurements = {}, u = 'in', changed = [], { warn = new Set(), before = {} } = {}) {
      const transient = {};
      if (!reduced()) {
        for (const f of changed) {
          const prev = state.m[f];
          if (typeof prev === 'number' && typeof measurements[f] === 'number' && prev !== measurements[f] && state.unit === u) transient[f] = prev;
        }
      }
      state = { m: { ...measurements }, unit: u, changed: [...changed], warn, before, transient };
      draw();
      state.changed = [];
      if (Object.keys(transient).length) {
        clearTimeout(this._t);
        this._t = setTimeout(() => { state.transient = {}; }, 1600);
      }
    },
    // Redraw when the space changes width (not when only the drawing's own height changes).
    layout(force = false) {
      const a = avail();
      if (!force && Math.abs(a.w - lastW) < 2) return;
      state.changed = [];
      draw();
    },
    boxOf(field) { return boxes[field] ?? null; },
  };
}
