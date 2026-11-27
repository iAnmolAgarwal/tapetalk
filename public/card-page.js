import { renderFlat, formatValue } from './flat.js';

const root = document.getElementById('pc');
document.getElementById('print').addEventListener('click', () => window.print());

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const phone = (p) => (p && p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : p || '');
const day = (iso, opts) => {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', opts);
};

function showState(title, text) {
  root.innerHTML = `<div class="pc-state"><h1></h1><p></p><p style="margin-top:16px"><a class="btn btn-line" href="/">Open Tape Talk</a></p></div>`;
  root.querySelector('h1').textContent = title;
  root.querySelector('p').textContent = text;
}

async function load() {
  const id = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
  if (!/^\d+$/.test(id)) return showState('No such card', 'This link does not point to a card number.');

  let garments = {}; let fields = {};
  try {
    const g = await import('/core/garments.js');
    garments = g.GARMENTS; fields = g.FIELDS;
  } catch { /* labels fall back to field names */ }

  let order; let shop = 'Tape Talk Tailors';
  try {
    const [res, cfg] = await Promise.all([fetch(`/api/orders/${id}`), fetch('/api/config').catch(() => null)]);
    if (res.status === 404) return showState(`Card No. ${id} not found`, 'It may have been entered on another shop’s phone.');
    if (!res.ok) throw new Error(`status ${res.status}`);
    order = await res.json();
    if (cfg?.ok) shop = (await cfg.json()).shopName || shop;
  } catch {
    return showState('Could not load the card', 'Check the connection and reload the page.');
  }

  const g = garments[order.garment];
  const gl = g?.label ?? { en: order.garment, hi: '' };
  const unit = order.unit === 'cm' ? 'cm' : 'in';
  const ids = g ? [...g.fields, ...Object.keys(order.measurements).filter((f) => !g.fields.includes(f))] : Object.keys(order.measurements);
  const rows = ids.filter((f) => order.measurements[f] !== undefined).map((f) => {
    const l = fields[f]?.label ?? { en: f, hi: '' };
    return `<tr><th scope="row">${esc(l.en)}<span lang="hi">${esc(l.hi)}</span></th><td>${esc(formatValue(order.measurements[f]))}<small>${unit}</small></td></tr>`;
  }).join('');
  const no = String(order.id).padStart(4, '0');
  document.title = `Card No. ${no} · ${order.customer?.name || 'Customer'} · ${shop}`;

  root.innerHTML = `
    <header class="pc-head">
      <div><p class="pc-shop">${esc(shop)}</p><h1 class="pc-title">${esc(gl.en)} measurements <span lang="hi" style="font-size:20px;font-weight:500">${esc(gl.hi)}</span></h1></div>
      <p class="pc-no">Card No.<strong>${no}</strong>${esc(day(order.createdAt, { day: 'numeric', month: 'short', year: 'numeric' }))}</p>
    </header>
    <dl class="pc-who">
      <div><dt>Customer</dt><dd>${esc(order.customer?.name || '—')}</dd></div>
      <div><dt>Phone</dt><dd>${esc(phone(order.customer?.phone))}</dd></div>
    </dl>
    <div class="pc-body">
      <table class="pc-table"><caption class="visually-hidden">Measurements in ${unit === 'cm' ? 'centimetres' : 'inches'}</caption><tbody>${rows || '<tr><th>No measurements</th><td></td></tr>'}</tbody></table>
      <div class="pc-flat"><svg class="flat" id="pc-flat" role="img" aria-label="${esc(gl.en)} pattern piece with the measurements"></svg></div>
    </div>
    <dl class="pc-meta">
      <div><dt>Delivery</dt><dd>${esc(order.deliveryDate ? day(order.deliveryDate, { weekday: 'long', day: 'numeric', month: 'long' }) : 'To be told')}</dd></div>
      <div><dt>Unit</dt><dd>${unit === 'cm' ? 'Centimetres' : 'Inches'}</dd></div>
      ${order.notes?.length ? `<div class="pc-notes"><dt>Notes</dt><dd><ul>${order.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></dd></div>` : ''}
    </dl>
    <div class="stub pc-stub">
      <div class="perf" aria-hidden="true"></div>
      <div class="stub-body">
        <p class="stub-kicker">Counterfoil</p>
        <p class="stub-line">Card No. ${no} · ${esc(order.customer?.name || phone(order.customer?.phone))} · ${esc(gl.en)}${order.deliveryDate ? ` · ready ${esc(day(order.deliveryDate, { weekday: 'short', day: 'numeric', month: 'short' }))}` : ''}</p>
      </div>
    </div>`;

  const svg = document.getElementById('pc-flat');
  const fieldIds = ids;
  const labels = Object.fromEntries(fieldIds.map((f) => [f, fields[f]?.label?.en ?? f]));
  renderFlat(svg, order.garment, { fieldIds, labels }).update(order.measurements, unit);
}

load();
