// Pattern-piece drawings of a shirt and a trouser with labelled dimension lines.
// The dimension lines are the card: each one carries its measurement.

const SVG_NS = 'http://www.w3.org/2000/svg';

// Shirt front, drawn in a 640 x 500 box.
const SHIRT = {
  viewBox: '0 0 640 500',
  title: 'Shirt, front',
  outline:
    'M290,88 L220,108 L114,326 L148,342 L228,206 L232,330 L230,428 Q236,452 266,458 L374,458 ' +
    'Q404,452 410,428 L408,330 L412,206 L492,342 L526,326 L420,108 L350,88 Q320,112 290,88 Z',
  // Seam allowance: the cutting line drawn outside the stitch line.
  allowance:
    'M290,78 L214,100 L102,330 L150,356 L218,236 L220,330 L218,430 Q224,464 264,470 L376,470 ' +
    'Q416,464 422,430 L420,330 L422,236 L490,356 L538,330 L426,100 L350,78',
  details: [
    'M290,88 Q320,76 350,88',
    'M290,88 L301,124 L320,106 L339,124 L350,88',
    'M314,108 L314,458', 'M326,108 L326,458',
    'M220,108 Q236,160 228,206', 'M420,108 Q404,160 412,206',
    'M124.5,304.4 L160.2,321.3', 'M515.5,304.4 L479.8,321.3',
    'M352,150 L390,150 L390,190 L371,198 L352,190 Z',
  ],
  buttons: [146, 186, 252, 292, 366, 446].map((y) => [320, y]),
  notches: [[228, 206], [412, 206], [232, 330], [408, 330]],
  grain: { x1: 372, y1: 350, x2: 372, y2: 440 },
  dims: [
    { field: ['neck'], x1: 290, y1: 50, x2: 350, y2: 50, ext: [[290, 84, 290, 44], [350, 84, 350, 44]], lx: 320, ly: 26, warnInline: true },
    { field: ['shoulder'], x1: 222, y1: 120, x2: 418, y2: 120 },
    { field: ['chest', 'bust'], x1: 230, y1: 214, x2: 410, y2: 214 },
    { field: ['waist'], x1: 233, y1: 330, x2: 407, y2: 330 },
    { field: ['hip'], x1: 232, y1: 412, x2: 408, y2: 412 },
    {
      field: ['cuff'], x1: 500.5, y1: 360, x2: 534.5, y2: 344,
      ext: [[494, 346, 503, 365], [528, 330, 537, 349]], lx: 512, ly: 386,
    },
    {
      field: ['sleeve'], x1: 196.6, y1: 96.6, x2: 90.6, y2: 314.6,
      ext: [[216, 106, 192, 94.4], [110, 324, 86, 312.4]], rotate: -64.1, warnSide: -1,
    },
    {
      field: ['length'], x1: 590, y1: 88, x2: 590, y2: 458,
      ext: [[356, 88, 598, 88], [416, 458, 598, 458]], rotate: -90, dashedExt: true,
    },
  ],
};

// Trouser front, drawn in a 640 x 570 box.
const PANT = {
  viewBox: '0 0 640 570',
  title: 'Trouser, front',
  outline: 'M228,62 L412,62 L412,84 L420,180 L400,520 L332,520 L320,232 L308,520 L240,520 L220,180 L228,84 Z',
  allowance: 'M218,52 L422,52 L424,84 L432,180 L410,532 L322,532 L320,290 L318,532 L230,532 L208,180 L216,84 Z',
  details: [
    'M228,84 L412,84',
    'M320,84 L320,206', 'M332,84 L332,190 Q332,206 320,210',
    'M246,84 Q242,122 224,136', 'M394,84 Q398,122 416,136',
    'M252,62 L252,84', 'M290,62 L290,84', 'M350,62 L350,84', 'M388,62 L388,84',
  ],
  buttons: [[320, 73]],
  notches: [[220, 180], [420, 180], [320, 232]],
  grain: { x1: 276, y1: 404, x2: 277, y2: 500 },
  dims: [
    { field: ['waist'], x1: 228, y1: 30, x2: 412, y2: 30, ext: [[228, 58, 228, 24], [412, 58, 412, 24]], warnInline: true },
    { field: ['hip'], x1: 221, y1: 160, x2: 419, y2: 160 },
    { field: ['thigh'], x1: 225, y1: 254, x2: 318, y2: 254, lx: 212, ly: 254, anchor: 'end' },
    { field: ['knee'], x1: 232, y1: 380, x2: 313, y2: 380, lx: 218, ly: 380, anchor: 'end' },
    { field: ['bottom'], x1: 240, y1: 548, x2: 308, y2: 548, ext: [[240, 524, 240, 554], [308, 524, 308, 554]], lx: 226, ly: 548, anchor: 'end' },
    { field: ['rise'], x1: 180, y1: 62, x2: 180, y2: 232, ext: [[224, 62, 174, 62], [214, 232, 174, 232]], rotate: -90, dashedExt: true, warnSide: -1 },
    { field: ['inseam'], x1: 362, y1: 232, x2: 362, y2: 520, ext: [[324, 232, 368, 232]], rotate: -90 },
    { field: ['length'], x1: 470, y1: 62, x2: 470, y2: 520, ext: [[416, 62, 476, 62], [404, 520, 476, 520]], rotate: -90, dashedExt: true },
  ],
};

const DRAWINGS = { shirt: SHIRT, kurta: SHIRT, kameez: SHIRT, blouse: SHIRT, pant: PANT, salwar: PANT };

export function drawingFor(garment) {
  return DRAWINGS[garment] ?? SHIRT;
}

function el(name, attrs = {}, parent) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (parent) parent.appendChild(node);
  return node;
}

// Format 17.5 as 17½ the way it is written on a card.
export function formatValue(value) {
  if (value === undefined || value === null || Number.isNaN(value)) return '';
  const whole = Math.floor(value);
  const frac = Math.round((value - whole) * 100) / 100;
  const glyph = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[frac];
  if (frac === 0) return String(whole);
  if (glyph) return `${whole || ''}${glyph}`;
  return String(Math.round(value * 100) / 100);
}

function arrowHead(parent, x, y, angle) {
  const a = 0.45;
  const len = 9;
  const p1 = [x - len * Math.cos(angle - a), y - len * Math.sin(angle - a)];
  const p2 = [x - len * Math.cos(angle + a), y - len * Math.sin(angle + a)];
  el('path', { d: `M${p1[0]},${p1[1]} L${x},${y} L${p2[0]},${p2[1]}`, class: 'dim-arrow' }, parent);
}

const unitMark = (unit) => (unit === 'cm' ? ' cm' : '″');

/**
 * Draws the garment once; the dimension lines are the card's rows.
 * Options: fieldIds (which rows exist), labels ({field: text}), hindi (label script),
 * sayAgain (text under an out-of-range value), onPick(field) makes each line a button.
 * Returns { drawn: Set of fields that have a line, update(measurements, unit, changed, marks), layout() }.
 */
export function renderFlat(svg, garment, { fieldIds = null, labels = {}, hindi = false, sayAgain = 'SAY AGAIN', onPick = null } = {}) {
  const d = drawingFor(garment);
  svg.replaceChildren();
  svg.setAttribute('viewBox', d.viewBox);
  svg.dataset.garment = garment ?? 'shirt';
  svg.classList.toggle('is-hi', hindi);

  const piece = el('g', { class: 'piece', 'aria-hidden': 'true' }, svg);
  el('path', { d: d.allowance, class: 'allowance' }, piece);
  el('path', { d: d.outline, class: 'outline' }, piece);
  for (const p of d.details) el('path', { d: p, class: 'detail' }, piece);
  for (const [x, y] of d.buttons) el('circle', { cx: x, cy: y, r: 3.5, class: 'button' }, piece);
  for (const [x, y] of d.notches) el('path', { d: `M${x - 5},${y - 6} L${x},${y} L${x + 5},${y - 6}`, class: 'notch' }, piece);

  const wanted = fieldIds ? new Set(fieldIds) : null;
  const slots = {};
  for (const dim of d.dims) {
    const field = wanted ? dim.field.find((f) => wanted.has(f)) : dim.field[0];
    if (!field) continue;
    const grp = el('g', { class: 'dim is-empty', 'data-dim': field }, svg);
    if (onPick) {
      grp.setAttribute('role', 'button');
      grp.setAttribute('tabindex', '0');
      grp.addEventListener('click', () => onPick(field));
      grp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(field); }
      });
    }
    for (const [x1, y1, x2, y2] of dim.ext ?? []) {
      el('line', { x1, y1, x2, y2, class: dim.dashedExt ? 'dim-ext dashed' : 'dim-ext' }, grp);
    }
    el('line', { x1: dim.x1, y1: dim.y1, x2: dim.x2, y2: dim.y2, class: 'dim-line' }, grp);
    const a = Math.atan2(dim.y2 - dim.y1, dim.x2 - dim.x1);
    arrowHead(grp, dim.x2, dim.y2, a);
    arrowHead(grp, dim.x1, dim.y1, a + Math.PI);

    const lx = dim.lx ?? (dim.x1 + dim.x2) / 2;
    const ly = dim.ly ?? (dim.y1 + dim.y2) / 2;
    const anchor = dim.anchor ?? 'middle';
    const tag = el('g', { class: 'dim-tag', ...(dim.rotate ? { transform: `rotate(${dim.rotate} ${lx} ${ly})` } : {}) }, grp);
    const hit = el('rect', { class: 'dim-hit', x: lx, y: ly, width: 0, height: 0 }, tag);
    const text = el('text', { x: lx, y: ly, class: 'dim-text', 'text-anchor': anchor, 'dominant-baseline': 'central' }, tag);
    const name = el('tspan', { class: 'dim-name' }, text);
    name.textContent = `${hindi ? (labels[field] ?? field) : (labels[field] ?? field).toUpperCase()} `;
    const old = el('tspan', { class: 'dim-old' }, text);
    const val = el('tspan', { class: 'dim-value' }, text);
    val.textContent = '—';
    // An out-of-range value says so on the line itself: beside it, or just below (or above) it.
    let warn;
    if (dim.warnInline) {
      warn = el('tspan', { class: 'dim-warn', dx: 10 }, text);
    } else {
      warn = el('text', { x: lx, y: ly + 30 * (dim.warnSide ?? 1), class: 'dim-warn', 'text-anchor': anchor, 'dominant-baseline': 'central' }, tag);
    }
    warn.textContent = sayAgain;
    // The value it had on the earlier card, struck through with a drawn line.
    const strike = el('line', { class: 'dim-strike', x1: lx, y1: ly, x2: lx, y2: ly }, tag);
    slots[field] = { grp, val, old, text, hit, warn, strike, inline: Boolean(dim.warnInline), lx, ly, anchor, name: labels[field] ?? field };
  }

  // Each line's label gets a tap area of at least 48 px on screen, whatever the drawing's scale.
  function layout() {
    if (!onPick) return;
    const ctm = svg.getScreenCTM?.();
    const scale = ctm ? Math.hypot(ctm.a, ctm.b) || 1 : 1;
    const min = 48 / scale;
    for (const s of Object.values(slots)) {
      const n = s.old.textContent.length;
      if (n) {
        try {
          const a = s.old.getStartPositionOfChar(0);
          const z = s.old.getEndPositionOfChar(n - 1);
          s.strike.setAttribute('x1', a.x - 2); s.strike.setAttribute('x2', z.x + 2);
          s.strike.setAttribute('y1', s.ly); s.strike.setAttribute('y2', s.ly);
        } catch { /* not rendered yet */ }
      }
      s.strike.classList.toggle('is-on', n > 0);
      let b;
      try { b = s.text.getBBox(); } catch { continue; }
      if (!s.inline && s.warn.classList.contains('is-on')) {
        try {
          const w = s.warn.getBBox();
          const x1 = Math.min(b.x, w.x); const y1 = Math.min(b.y, w.y);
          b = { x: x1, y: y1, width: Math.max(b.x + b.width, w.x + w.width) - x1, height: Math.max(b.y + b.height, w.y + w.height) - y1 };
        } catch { /* keep label box */ }
      }
      const w = Math.max(b.width + 12, min);
      const h = Math.max(b.height + 8, min);
      s.hit.setAttribute('x', b.x + b.width / 2 - w / 2);
      s.hit.setAttribute('y', b.y + b.height / 2 - h / 2);
      s.hit.setAttribute('width', w);
      s.hit.setAttribute('height', h);
    }
  }

  return {
    garment,
    drawn: new Set(Object.keys(slots)),
    layout,
    // marks: { warn: Set of out-of-range fields, before: {field: value it had on the earlier card} }
    update(measurements = {}, unit = 'in', changed = [], { warn = new Set(), before = {} } = {}) {
      for (const [field, slot] of Object.entries(slots)) {
        const v = measurements[field];
        const has = typeof v === 'number';
        slot.grp.classList.toggle('is-empty', !has);
        slot.grp.dataset.value = has ? formatValue(v) : '';
        slot.val.textContent = has ? formatValue(v) + unitMark(unit) : '—';
        const was = before[field];
        const showOld = has && typeof was === 'number' && was !== v;
        slot.old.textContent = showOld ? formatValue(was) : '';
        slot.grp.classList.toggle('is-changed', showOld);
        if (showOld) slot.val.setAttribute('dx', '8'); else slot.val.removeAttribute('dx');
        const bad = has && warn.has(field);
        slot.grp.classList.toggle('is-warn', bad);
        slot.warn.classList.toggle('is-on', bad);
        slot.grp.setAttribute('aria-label', `${slot.name} ${has ? formatValue(v) + (unit === 'cm' ? ' cm' : ' in') : '—'}${bad ? `, ${slot.warn.textContent}` : ''}`);
        if (changed.includes(field) && has) {
          slot.grp.classList.remove('is-new');
          void slot.grp.getBoundingClientRect();
          slot.grp.classList.add('is-new');
        }
      }
      layout();
    },
  };
}
