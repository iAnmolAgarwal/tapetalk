// The shop front for "Find a tailor" (customer side).
//
// Adapted from the tailor app's My shop drawing (shopArtSVG and fitSign inside
// public/tailor/pages.js): same parts and line style, laid out as the approved customer
// prototype (finale/design/customer-tailors) with the signboard above the awning so the
// name reads at card size, and the awning colour as a parameter. The tailor app keeps its
// drawing inside createPages(), so it cannot be imported without changing that file; if it
// is ever exported, this file can call it instead.
//
// The sign shows the shop's name as the tailor typed it, in the app's script when a form is
// known (../forms.js transliterates names, never translates them): it shrinks to fit the
// board, then ends in "…".
import { shown } from '../forms.js';

export const AWNING_COLOURS = { periwinkle: '#747FFF', sunflower: '#FFD022', pink: '#F26FA3', orange: '#FF5A0A' };

/** The SVG markup. awning: one of the AWNING_COLOURS names (or a #colour). */
export function shopSVG(awning = 'orange') {
  const color = AWNING_COLOURS[awning] || (/^#[0-9a-f]{3,8}$/i.test(awning) ? awning : AWNING_COLOURS.orange);
  const stripes = 12; const tx0 = 56; const tx1 = 264; const bx0 = 42; const bx1 = 278; const ty = 50; const by = 84;
  let aw = '';
  for (let i = 0; i < stripes; i += 1) {
    const a = tx0 + ((tx1 - tx0) * i) / stripes; const b = tx0 + ((tx1 - tx0) * (i + 1)) / stripes;
    const c = bx0 + ((bx1 - bx0) * i) / stripes; const d = bx0 + ((bx1 - bx0) * (i + 1)) / stripes; const r = (d - c) / 2;
    aw += `<path class="${i % 2 ? 'tl-sa-c' : 'tl-sa-o'}" d="M${a.toFixed(1)} ${ty}L${b.toFixed(1)} ${ty}L${d.toFixed(1)} ${by}A${r.toFixed(2)} ${(r * 0.8).toFixed(2)} 0 0 1 ${c.toFixed(1)} ${by}Z"/>`;
  }
  let hatch = ''; // the light shade under the awning
  for (let x = 62; x < 262; x += 7) hatch += `M${x} 96L${x + 6} 90`;
  return `<svg viewBox="10 6 300 246" aria-hidden="true" focusable="false" style="--tl-awn:${color}"><g class="tl-sa">
    <path class="tl-sa-g" d="M14 243H306M26 248H72M252 248H296"/>
    <rect class="tl-sa-w" x="56" y="66" width="208" height="172"/>
    <path class="tl-sa-h" d="${hatch}"/>
    <rect class="tl-sa-w" x="50" y="8" width="220" height="42" rx="3"/><rect class="tl-sa-in" x="56" y="14" width="208" height="30" rx="1.5"/>
    <text class="tl-sign" x="160" y="29.5" text-anchor="middle" dominant-baseline="central"></text>
    ${aw}
    <rect class="tl-sa-w" x="70" y="104" width="94" height="96" rx="1.5"/><path class="tl-sa-l" d="M74 108H160V196H74Z"/>
    <path class="tl-sa-l" d="M117 108V116M110.5 122.5a6.5 5.5 0 0 1 13 0ZM117 124.5v1.5"/>
    <g transform="translate(-31.2 -54.4) scale(1.3)">
      <path class="tl-sa-l" d="M94 146v3M90.5 149h7M88 151.5c-3 1-4.4 4-3.8 8 .5 3.6 2.6 5.4 3 8.6.3 2.5-1.2 4.6-1.8 7.4-.3 1.6.4 2.5 2 2.5h13.2c1.6 0 2.3-.9 2-2.5-.6-2.8-2.1-4.9-1.8-7.4.4-3.2 2.5-5 3-8.6.6-4-.8-7-3.8-8-2.5 1.4-9.5 1.4-12 0zM94 178.5v9M88.5 188h11"/>
      <path class="tl-sa-l" d="M127 145.5c0-1.6 2.6-1.6 2.6 0 0 1.3-1.3 1.6-1.3 3M128.3 148.5l-11.5 5.5h23zM118 154.5l-5.5 3.5 1.8 17h4l.4-12v22h19.2v-22l.4 12h4l1.8-17-5.5-3.5M124.5 154.5l3.8 6 3.8-6M128.3 160.5v24"/>
    </g>
    <rect class="tl-sa-w" x="70" y="206" width="94" height="32" rx="1.5"/><rect class="tl-sa-in" x="76" y="212" width="82" height="20" rx="1"/>
    <rect class="tl-sa-dark" x="178" y="104" width="56" height="134"/>
    <path class="tl-sa-w" d="M234 104L234 238L194 242L194 101Z"/>
    <path class="tl-sa-in" d="M200 111L228 109V160L200 161Z"/><path class="tl-sa-in" d="M200 176L228 175V226L200 229Z"/>
    <circle class="tl-sa-k" cx="205" cy="168" r="1.8"/>
    <path class="tl-sa-l" d="M178 104H234V238"/>
    <path class="tl-sa-w" d="M170 238H242V244H170Z"/>
    <path class="tl-sa-w" d="M242.5 222H259.5L257 238H245Z"/>
    <path class="tl-sa-l" d="M251 222C250.5 214 249 209 245 204.5M251 222C251.5 213 253.5 208 257.5 203.5M251 222V200.5M245 204.5C243 208 244 211.5 247.5 212.5C248.5 209 247.5 206.5 245 204.5ZM257.5 203.5C260 207 259 210.5 255.5 211.5C254.5 208 255.5 205.5 257.5 203.5ZM251 200.5C248.5 203.5 249 207 251 208.5C253 207 253.5 203.5 251 200.5Z"/>
  </g></svg>`;
}

const graphemes = (s) => (typeof Intl !== 'undefined' && Intl.Segmenter
  ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map((x) => x.segment)
  : [...s]);

/** Puts the name on the sign: shrinks it to fit the board, then ends it in "…". Needs layout. */
export function fitSign(svg, name) {
  const el = svg && svg.querySelector('.tl-sign');
  if (!el || !svg.getBoundingClientRect().width) return false;
  name = shown(name, document.documentElement.lang === 'hi' ? 'hi' : 'en'); // in the app's language (../forms.js)
  const MAX = 192; const BIG = 25; const SMALL = 17;
  el.textContent = name;
  el.style.fontSize = `${BIG}px`;
  let w = el.getComputedTextLength();
  if (w > MAX) {
    el.style.fontSize = `${Math.max(SMALL, Math.floor((BIG * MAX * 2) / w) / 2)}px`;
    w = el.getComputedTextLength();
  }
  if (w > MAX) {
    const g = graphemes(name);
    let n = g.length;
    while (n > 1 && el.getComputedTextLength() > MAX) { n -= 1; el.textContent = `${g.slice(0, n).join('').trimEnd()}…`; }
  }
  return true;
}
