// The customer's card (approved R1): a 4:5 picture of a paper slip on cream, drawn on a canvas
// so the same picture shows on the "Sent to" screen and goes to WhatsApp as a PNG.
//
// Layout is the wrap-up prototype's card (finale/design/wrapup, .card), drawn at 320 x 400 and
// scaled to 1080 x 1350: shop name, "Order 0142", up to three garment lines with mini drawings
// and prices, bold balance in orange with "Total · Advance" under it, "Ready by", the cloth
// photo stapled at the top right, and "made with ~ tapetalk" under the slip. No customer name,
// note, sizes or address is ever drawn.
//
// renderCard(o) -> Promise<Blob>
//   o: { shop, order, items: [{ garment, label, amount }], balance: { label, amount|null, sub },
//        ready: { label, value } | null, photos: [src], made: 'made with {m} {w}', more: '+ 2 more' | '', hi }
import { ART } from './art.js';
import { waveD } from './ui.js';

const W = 320;
const H = 400;
export const CARD_PX = { w: 1080, h: 1350 };
const S = CARD_PX.w / W;

const INK = '#140C08';
const MUTED = 'rgba(20,12,8,.62)';
const SERIF = '"PT Serif", Georgia, "Times New Roman", serif';
const SANS = '"Instrument Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const DEVA = '"Kohinoor Devanagari", "Noto Sans Devanagari", "Nirmala UI", -apple-system, sans-serif';
const WORD = '"Urbanist", "Avenir Next", "Nunito", "Segoe UI", -apple-system, sans-serif';

const artOf = (g) => ART[g] ?? ART[g === 'kameez' ? 'kurta' : 'shirt'];

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// A garment's small drawing, fitted into a box (like preserveAspectRatio meet).
function drawGarment(ctx, garment, x, y, w, h, strokePx) {
  const a = artOf(garment);
  const [vx, vy, vx2, vy2] = a.vb;
  const vw = vx2 - vx; const vh = vy2 - vy;
  const k = Math.min(w / vw, h / vh);
  ctx.save();
  ctx.translate(x + (w - vw * k) / 2, y + (h - vh * k) / 2);
  ctx.scale(k, k);
  ctx.translate(-vx, -vy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const p of a.parts) {
    if (p.k !== 'o' && p.k !== 'l') continue;
    const path = new Path2D(p.d);
    if (p.k === 'o') {
      ctx.fillStyle = '#fff';
      ctx.fill(path);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = INK;
      ctx.lineWidth = strokePx / k;
      ctx.stroke(path);
    } else {
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = INK;
      ctx.lineWidth = (strokePx * 0.85) / k;
      ctx.stroke(path);
      ctx.globalAlpha = 1;
    }
  }
  ctx.fillStyle = INK;
  ctx.globalAlpha = 0.8;
  for (const [bx, by] of a.buttons || []) { ctx.beginPath(); ctx.arc(bx, by, 15, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

function fitFont(ctx, text, weight, size, family, maxW, min = 11) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > min && ctx.measureText(text).width > maxW) { s -= 0.5; ctx.font = `${weight} ${s}px ${family}`; }
  return s;
}

function ellipsis(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

function dashed(ctx, x, y, w) {
  ctx.save();
  ctx.strokeStyle = 'rgba(20,12,8,.24)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.stroke();
  ctx.restore();
}

function staple(ctx, cx, y) {
  const w = 38; const h = 8; const x = cx - w / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(20,12,8,.2)';
  roundRect(ctx, x + 0.5, y + 4.6 * (h / 9), w - 1, 3.2 * (h / 9), 1.4); ctx.fill();
  const g = ctx.createLinearGradient(0, y + 2, 0, y + 6);
  g.addColorStop(0, '#FBFCFD'); g.addColorStop(0.45, '#C3C8CF'); g.addColorStop(1, '#80878F');
  ctx.fillStyle = g;
  roundRect(ctx, x, y + 2.2 * (h / 9), w, 3.6 * (h / 9), 1.6); ctx.fill();
  ctx.strokeStyle = '#737A83'; ctx.lineWidth = 0.45; ctx.stroke();
  ctx.fillStyle = '#5d636b';
  for (const px of [x + 1.6, x + w - 1.6]) { ctx.beginPath(); ctx.arc(px, y + 4 * (h / 9), 0.9, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// The paper with its zig-zag torn bottom (teeth 16 wide, 8 deep, centred like the CSS mask).
function paperPath(x, y, w, h) {
  const t = 8;
  const p = new Path2D();
  const bottom = y + h;
  p.moveTo(x, y); p.lineTo(x + w, y); p.lineTo(x + w, bottom - t);
  const n = Math.ceil(w / (2 * t)) + 1;
  const start = x + w / 2 - t - 2 * t * Math.ceil(n / 2);
  const pts = [];
  for (let i = 0; i <= n + 1; i += 1) {
    const tx = start + i * 2 * t;
    pts.push([tx, bottom - t], [tx + t, bottom]);
  }
  for (const [px, py] of pts.reverse()) {
    if (px > x + w || px < x) continue;
    p.lineTo(px, py);
  }
  p.lineTo(x, bottom - t);
  p.closePath();
  return p;
}

function photoFrame(ctx, img, box, rot, tx, ty, withStaple) {
  const { left, top, w, pad, iw, ih } = box;
  const fh = pad + ih + pad + 1;
  ctx.save();
  ctx.translate(left + w / 2, top);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.translate(tx - w / 2, ty);
  ctx.save();
  ctx.shadowColor = 'rgba(40,20,5,.30)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 7;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, fh);
  ctx.restore();
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.12)'; ctx.shadowBlur = 2; ctx.shadowOffsetY = 1;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, fh);
  ctx.restore();
  if (img) {
    const k = Math.max(iw / img.width, ih / img.height);
    const sw = iw / k; const sh = ih / k;
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, pad, pad, iw, ih);
  } else {
    ctx.fillStyle = '#E9E2D9'; ctx.fillRect(pad, pad, iw, ih);
  }
  if (withStaple) staple(ctx, w / 2, 8);
  ctx.restore();
}

export async function renderCard(o) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_PX.w;
  canvas.height = CARD_PX.h;
  const ctx = canvas.getContext('2d');
  ctx.scale(S, S);
  ctx.textBaseline = 'middle';
  const UI = o.hi ? DEVA : SANS;

  const photos = (await Promise.all((o.photos || []).slice(0, 3).map(loadImage))).filter(Boolean);
  const hasPh = photos.length > 0;
  const items = o.items.slice(0, 3);
  const n3 = o.items.length > 2;

  // Measure first, then draw centred.
  const pt = n3 ? 19 : 22; const pb = 30; const side = 20; const sw = 250; const cw = sw - 2 * side;
  const hrM = n3 ? 10 : 13;
  const rowH = n3 ? 34 : 39;
  const headH = Math.max(18 * 1.12 + 4 + 10.5 * 1.2, hasPh ? (n3 ? 48 : 58) : 0);
  const hrH = hrM * 2 + 1.25;
  const moreH = o.more ? 16 : 0;
  const balH = o.balance ? hrH + 15.5 * 1.15 + 3 + 13 : 0;
  const readyH = o.ready ? hrH + 19 : 0;
  const paperH = pt + headH + hrH + items.length * rowH + moreH + balH + readyH + pb;
  const madeH = 14 + 16;
  const top = 26 + Math.max(0, (H - 38 - paperH - madeH) / 2);
  const x0 = (W - sw) / 2;

  ctx.fillStyle = '#FDF6EE';
  ctx.fillRect(0, 0, W, H);

  // the paper, with its two soft shadows
  const paper = paperPath(x0, top, sw, paperH);
  ctx.save();
  ctx.shadowColor = 'rgba(80,35,10,.15)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#fff'; ctx.fill(paper);
  ctx.shadowColor = 'rgba(80,35,10,.09)'; ctx.shadowBlur = 1.5; ctx.shadowOffsetY = 1;
  ctx.fill(paper);
  ctx.restore();
  ctx.fillStyle = '#FFFEFC'; ctx.fill(paper);

  let y = top + pt;
  const xl = x0 + side; const xr = x0 + sw - side;
  // head
  const nameMax = cw - (hasPh ? 62 : 0);
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  fitFont(ctx, o.shop, 700, 18, SERIF, nameMax, 12);
  ctx.fillText(ellipsis(ctx, o.shop, nameMax), xl, y + 10);
  ctx.font = `400 10.5px ${UI}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(o.order, xl, y + 18 * 1.12 + 4 + 6.3);
  y += headH;
  y += hrM; dashed(ctx, xl, y, cw); y += 1.25 + hrM;

  // items
  for (const it of items) {
    const cy = y + rowH / 2;
    drawGarment(ctx, it.garment, xl, cy - 15, 28, 30, 1.15);
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = `400 13.5px ${UI}`;
    ctx.fillText(ellipsis(ctx, it.label, cw - 40 - 70), xl + 40, cy);
    ctx.textAlign = 'right';
    if (it.amount) { ctx.font = `700 14px ${SANS}`; ctx.fillStyle = INK; ctx.fillText(it.amount, xr, cy); }
    else { ctx.font = `400 14px ${SANS}`; ctx.fillStyle = 'rgba(20,12,8,.3)'; ctx.fillText('—', xr, cy); }
    y += rowH;
  }
  if (o.more) {
    ctx.textAlign = 'left'; ctx.fillStyle = MUTED; ctx.font = `400 11.5px ${UI}`;
    ctx.fillText(o.more, xl + 40, y + 9);
    y += moreH;
  }
  // balance
  if (o.balance) {
    y += hrM; dashed(ctx, xl, y, cw); y += 1.25 + hrM;
    const cy = y + 9;
    ctx.textAlign = 'left'; ctx.fillStyle = INK; ctx.font = `700 15.5px ${UI}`;
    ctx.fillText(o.balance.label, xl, cy);
    if (o.balance.amount) {
      ctx.textAlign = 'right'; ctx.fillStyle = '#FF5A0A'; ctx.font = `700 15.5px ${SANS}`;
      ctx.fillText(o.balance.amount, xr, cy);
    }
    if (o.balance.sub) {
      ctx.textAlign = 'left'; ctx.fillStyle = MUTED; ctx.font = `400 10px ${UI}`;
      ctx.fillText(o.balance.sub, xl, y + 17.8 + 3 + 6.5);
    }
    y += 15.5 * 1.15 + 3 + 13;
  }
  // ready by
  if (o.ready) {
    y += hrM; dashed(ctx, xl, y, cw); y += 1.25 + hrM;
    const cy = y + 10;
    ctx.textAlign = 'left'; ctx.fillStyle = INK; ctx.font = `400 13.5px ${UI}`;
    ctx.fillText(o.ready.label, xl, cy);
    ctx.textAlign = 'right'; ctx.font = `700 16px ${o.hi ? DEVA : SERIF}`;
    ctx.fillText(o.ready.value, xr, cy);
  }

  // the cloth photo, stapled at the top right (others peek out behind it)
  if (hasPh) {
    const box = n3 ? { w: 86, pad: 5, iw: 76, ih: 80, dt: -14, dr: -17 } : { w: 100, pad: 5, iw: 90, ih: 96, dt: -11, dr: -19 };
    box.left = x0 + sw - box.dr - box.w;
    box.top = top + box.dt;
    const order = photos.map((img, i) => ({ img, i })).reverse();
    for (const { img, i } of order) {
      if (i === 0) photoFrame(ctx, img, box, 4, 0, 0, true);
      else if (i === 1) photoFrame(ctx, img, box, -4, -9, 5, false);
      else photoFrame(ctx, img, box, 10, 5, 9, false);
    }
  }

  // made with ~ tapetalk
  const my = top + paperH + 14 + 8;
  const parts = String(o.made || 'made with {m} {w}').split(/(\{m\}|\{w\})/).map((s) => s.trim()).filter(Boolean);
  const gap = 5;
  ctx.textAlign = 'left';
  const widths = parts.map((p) => {
    if (p === '{m}') return 32;
    if (p === '{w}') { ctx.font = `800 12.5px ${WORD}`; return ctx.measureText('tapetalk').width; }
    ctx.font = `400 10px ${o.hi ? DEVA : SANS}`; return ctx.measureText(p).width;
  });
  let mx = W / 2 - (widths.reduce((a, b) => a + b, 0) + gap * (parts.length - 1)) / 2;
  parts.forEach((p, i) => {
    if (p === '{m}') {
      ctx.save();
      ctx.translate(mx, my - 8);
      const k = 32 / 112;
      ctx.scale(k, k);
      ctx.translate(0, -2);
      const g = ctx.createLinearGradient(12, 0, 100, 0);
      g.addColorStop(0, '#747FFF'); g.addColorStop(0.5, '#F26FA3'); g.addColorStop(1, '#FF5A0A');
      ctx.strokeStyle = g; ctx.lineWidth = 6.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke(new Path2D(waveD(1)));
      ctx.restore();
    } else if (p === '{w}') {
      ctx.font = `800 12.5px ${WORD}`; ctx.fillStyle = INK; ctx.fillText('tapetalk', mx, my);
    } else {
      ctx.font = `400 10px ${o.hi ? DEVA : SANS}`; ctx.fillStyle = 'rgba(20,12,8,.55)'; ctx.fillText(p, mx, my);
    }
    mx += widths[i] + gap;
  });

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}
