import { renderFlat, withUnit } from './flat.js';

const SHORT = { frontNeckDepth: 'Front neck', backNeckDepth: 'Back neck', inseam: 'Inseam', underbust: 'Under bust' };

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
  root.innerHTML = '<div class="pc-state"><h1></h1><p></p></div>';
  root.querySelector('h1').textContent = title;
  root.querySelector('p').textContent = text;
}

async function load() {
  const id = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
  if (!/^\d+$/.test(id)) return showState('No such card', 'This link has no card number.');

  let garments = {}; let fields = {}; let receiptText = null;
  try {
    const [g, c] = await Promise.all([import('/core/garments.js'), import('/core/card.js')]);
    garments = g.GARMENTS; fields = g.FIELDS; receiptText = c.receiptText;
  } catch { /* labels fall back to field names */ }

  let order; let shop = 'Tape Talk Tailors';
  try {
    const [res, cfg] = await Promise.all([fetch(`/api/orders/${id}`), fetch('/api/config').catch(() => null)]);
    if (res.status === 404) return showState(`Card No. ${id} not found`, 'It may be on another shop’s phone.');
    if (!res.ok) throw new Error(`status ${res.status}`);
    order = await res.json();
    if (cfg?.ok) shop = (await cfg.json()).shopName || shop;
  } catch {
    return showState('Could not load the card', 'Check the connection and reload.');
  }

  const g = garments[order.garment];
  const gl = g?.label ?? { en: order.garment, hi: '' };
  const unit = order.unit === 'cm' ? 'cm' : 'in';
  const ids = g ? [...g.fields, ...Object.keys(order.measurements).filter((f) => !g.fields.includes(f))] : Object.keys(order.measurements);
  const no = String(order.id).padStart(4, '0');
  const who = order.customer?.name || phone(order.customer?.phone);
  document.title = `Card No. ${no} · ${who} · ${shop}`;

  root.innerHTML = `
    <header class="pc-head">
      <p class="pc-shop">${esc(shop)}</p>
      <h1 class="pc-who">${esc(order.customer?.name || '—')}<span class="pc-phone">${esc(phone(order.customer?.phone))}</span></h1>
      <p class="pc-no"><span>${esc(day(order.createdAt, { day: 'numeric', month: 'short', year: 'numeric' }))}</span></p>
    </header>
    <div class="pc-paper">
      <span class="pc-unit">${unit === 'cm' ? 'cm' : 'inches'}</span>
      <span class="pc-garment">${esc(gl.en)}</span>
      <div class="pc-draw"><svg class="flat" id="pc-flat" role="img" aria-label="${esc(gl.en)} measurements"></svg></div>
      <ul class="margin-dims" id="pc-margin"></ul>
    </div>
    <div class="stub pc-stub">
      <div class="perf" aria-hidden="true"></div>
      <div class="stub-body">
        ${order.deliveryDate ? `<span class="pc-due"><svg class="ico" aria-hidden="true"><use href="#i-cal"/></svg>${esc(day(order.deliveryDate, { weekday: 'short', day: 'numeric', month: 'short' }))}</span>` : ''}
        ${order.notes?.length ? `<ul class="notes-list">${order.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        <span class="stamp"><span class="slip-no">No. ${no}</span></span>
      </div>
    </div>`;

  const labels = Object.fromEntries(ids.map((f) => [f, SHORT[f] ?? fields[f]?.label?.en ?? f]));
  const wideCard = () => innerWidth >= 700;
  const flat = renderFlat(document.getElementById('pc-flat'), order.garment, {
    fieldIds: ids, standardIds: g?.fields ?? ids, labels, wide: wideCard,
    maxHeight: () => (wideCard() ? 560 : Math.max(380, innerHeight - 260)),
  });
  flat.update(order.measurements, unit);
  new ResizeObserver(() => flat.layout()).observe(document.querySelector('.pc-draw'));
  document.fonts?.ready.then(() => flat.layout(true));
  const rest = ids.filter((f) => !flat.drawn.has(f) && order.measurements[f] !== undefined);
  const margin = document.getElementById('pc-margin');
  margin.hidden = !rest.length;
  margin.innerHTML = rest.map((f) => `<li><span class="mdim"><span class="mdim-name">${esc(fields[f]?.label?.en ?? f)}</span><span class="mdim-value">${esc(withUnit(order.measurements[f], unit))}</span></span></li>`).join('');

  if (receiptText && /^\d{10}$/.test(order.customer?.phone || '')) {
    const text = receiptText(order, { shopName: shop, cardUrl: location.href });
    const send = document.getElementById('send');
    send.href = `https://wa.me/91${order.customer.phone}?text=${encodeURIComponent(text)}`;
    send.hidden = false;
  }
}

load();
