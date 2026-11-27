// Pattern-piece drawings of a shirt and a trouser with labelled dimension lines.
// The numbers on the dimension lines are filled from the current card.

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
    { field: ['neck'], x1: 290, y1: 50, x2: 350, y2: 50, ext: [[290, 84, 290, 44], [350, 84, 350, 44]], lx: 320, ly: 26 },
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
      ext: [[216, 106, 192, 94.4], [110, 324, 86, 312.4]], rotate: -64.1,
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
    { field: ['waist'], x1: 228, y1: 30, x2: 412, y2: 30, ext: [[228, 58, 228, 24], [412, 58, 412, 24]] },
    { field: ['hip'], x1: 221, y1: 160, x2: 419, y2: 160 },
    { field: ['thigh'], x1: 225, y1: 254, x2: 318, y2: 254, lx: 212, ly: 254, anchor: 'end' },
    { field: ['knee'], x1: 232, y1: 380, x2: 313, y2: 380, lx: 218, ly: 380, anchor: 'end' },
    { field: ['bottom'], x1: 240, y1: 548, x2: 308, y2: 548, ext: [[240, 524, 240, 554], [308, 524, 308, 554]], lx: 226, ly: 548, anchor: 'end' },
    { field: ['rise'], x1: 180, y1: 62, x2: 180, y2: 232, ext: [[224, 62, 174, 62], [214, 232, 174, 232]], rotate: -90, dashedExt: true },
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

// Builds the drawing once per garment; returns an object that can update the numbers.
export function renderFlat(svg, garment, { fieldIds = null, labels = {} } = {}) {
  const d = drawingFor(garment);
  svg.replaceChildren();
  svg.setAttribute('viewBox', d.viewBox);
  svg.dataset.garment = garment ?? 'shirt';

  const piece = el('g', { class: 'piece' }, svg);
  el('path', { d: d.allowance, class: 'allowance' }, piece);
  el('path', { d: d.outline, class: 'outline' }, piece);
  for (const p of d.details) el('path', { d: p, class: 'detail' }, piece);
  for (const [x, y] of d.buttons) el('circle', { cx: x, cy: y, r: 3.5, class: 'button' }, piece);
  for (const [x, y] of d.notches) el('path', { d: `M${x - 5},${y - 6} L${x},${y} L${x + 5},${y - 6}`, class: 'notch' }, piece);

  const g = d.grain;
  const grain = el('g', { class: 'grain' }, piece);
  el('line', { x1: g.x1, y1: g.y1, x2: g.x2, y2: g.y2 }, grain);
  const ang = Math.atan2(g.y2 - g.y1, g.x2 - g.x1);
  arrowHead(grain, g.x2, g.y2, ang);
  arrowHead(grain, g.x1, g.y1, ang + Math.PI);
  const gt = el('text', {
    x: g.x1 - 8, y: (g.y1 + g.y2) / 2, class: 'grain-label',
    transform: `rotate(-90 ${g.x1 - 8} ${(g.y1 + g.y2) / 2})`, 'text-anchor': 'middle',
  }, grain);
  gt.textContent = 'GRAIN';

  const wanted = fieldIds ? new Set(fieldIds) : null;
  const slots = {};
  for (const dim of d.dims) {
    const field = wanted ? dim.field.find((f) => wanted.has(f)) : dim.field[0];
    if (!field) continue;
    const grp = el('g', { class: 'dim is-empty', 'data-field': field }, svg);
    for (const [x1, y1, x2, y2] of dim.ext ?? []) {
      el('line', { x1, y1, x2, y2, class: dim.dashedExt ? 'dim-ext dashed' : 'dim-ext' }, grp);
    }
    el('line', { x1: dim.x1, y1: dim.y1, x2: dim.x2, y2: dim.y2, class: 'dim-line' }, grp);
    const a = Math.atan2(dim.y2 - dim.y1, dim.x2 - dim.x1);
    arrowHead(grp, dim.x2, dim.y2, a);
    arrowHead(grp, dim.x1, dim.y1, a + Math.PI);

    const lx = dim.lx ?? (dim.x1 + dim.x2) / 2;
    const ly = dim.ly ?? (dim.y1 + dim.y2) / 2;
    const text = el('text', {
      x: lx, y: ly, class: 'dim-text', 'text-anchor': dim.anchor ?? 'middle', 'dominant-baseline': 'central',
      ...(dim.rotate ? { transform: `rotate(${dim.rotate} ${lx} ${ly})` } : {}),
    }, grp);
    const name = el('tspan', { class: 'dim-name' }, text);
    name.textContent = (labels[field] ?? field).toUpperCase() + ' ';
    const val = el('tspan', { class: 'dim-value' }, text);
    val.textContent = '—';
    slots[field] = { grp, val };
  }

  return {
    garment,
    update(measurements = {}, unit = 'in', changed = []) {
      for (const [field, slot] of Object.entries(slots)) {
        const v = measurements[field];
        const has = typeof v === 'number';
        slot.grp.classList.toggle('is-empty', !has);
        slot.val.textContent = has ? formatValue(v) + (unit === 'cm' ? ' cm' : '″') : '—';
        if (changed.includes(field) && has) {
          slot.grp.classList.remove('is-new');
          void slot.grp.getBoundingClientRect();
          slot.grp.classList.add('is-new');
        }
      }
    },
  };
}
