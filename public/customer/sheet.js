// Bottom sheets of the customer screens (the tailor Order screen's sheet): open and close
// with the dim behind, drag the handle down to close, Escape closes, Tab stays inside, and
// focus goes back to the button that opened it. root: the screen's root element (it gets
// .open while a sheet is up); bg: the elements to make inert meanwhile.
export function createSheets(root, { bg = () => [], calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches } = {}) {
  let cur = null;
  let opener = null;
  const dim = root.querySelector('.dim');
  const S = {
    get current() { return cur; },
    open(el, { instant = false, onOpen } = {}) {
      if (cur) S.close(true);
      opener = document.activeElement && root.contains(document.activeElement) ? document.activeElement : null;
      el.hidden = false;
      const quick = instant || calm();
      if (quick) { el.style.transition = 'none'; dim.style.transition = 'none'; }
      onOpen?.();
      void el.offsetWidth;
      cur = el;
      root.classList.add('open');
      el.classList.add('on');
      for (const b of bg()) if (b) b.inert = true;
      if (quick) requestAnimationFrame(() => { el.style.transition = ''; dim.style.transition = ''; });
      setTimeout(() => el.focus({ preventScroll: true }), quick ? 0 : 60);
    },
    close(quick = false) {
      if (!cur) return;
      const el = cur;
      cur = null;
      el.classList.remove('on');
      el.style.removeProperty('--dy');
      root.classList.remove('open');
      for (const b of bg()) if (b) b.inert = false;
      if (quick || calm()) el.hidden = true;
      else setTimeout(() => { if (cur !== el) el.hidden = true; }, 340);
      if (!quick && opener && opener.isConnected) opener.focus({ preventScroll: true });
    },
  };
  dim.addEventListener('click', () => S.close());
  for (const sh of root.querySelectorAll('.sheet')) {
    const g = sh.querySelector('.grab');
    if (!g) continue;
    let y0 = null; let t0 = 0; let dy = 0;
    g.addEventListener('pointerdown', (e) => { y0 = e.clientY; t0 = performance.now(); dy = 0; sh.classList.add('drag'); g.setPointerCapture(e.pointerId); });
    g.addEventListener('pointermove', (e) => {
      if (y0 === null) return;
      const scr = root.closest('.screen') || root;
      const k = scr.getBoundingClientRect().height / scr.offsetHeight || 1;
      dy = Math.max(0, (e.clientY - y0) / k);
      sh.style.setProperty('--dy', `${dy}px`);
    });
    const end = () => {
      if (y0 === null) return;
      const v = dy / Math.max(1, performance.now() - t0);
      y0 = null;
      sh.classList.remove('drag');
      if (dy > 70 || v > 0.5) S.close(); else sh.style.removeProperty('--dy');
    };
    g.addEventListener('pointerup', end);
    g.addEventListener('pointercancel', end);
  }
  const onKey = (e) => {
    if (!cur) return;
    if (e.key === 'Escape') { e.preventDefault(); S.close(); return; }
    if (e.key === 'Tab') {
      const f = [...cur.querySelectorAll('a[href],button')].filter((b) => b.offsetParent !== null && !b.disabled);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (i === f.length - 1 || i === -1)) { e.preventDefault(); f[0].focus(); }
    }
  };
  document.addEventListener('keydown', onKey);
  S.destroy = () => document.removeEventListener('keydown', onKey);
  return S;
}
