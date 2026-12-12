// The pocket screen: black, the last number in large type, and nothing a cloth can press.
//
// Every touch is swallowed except holding the pill for HOLD_MS. A Wake Lock keeps the screen on
// underneath, so the page (and the microphone) keeps running while the phone is in a pocket.

const HOLD_MS = 2000;

/**
 * @param {{ label: () => { hold: string, holding: string, listening: string }, onExit?: () => void }} opts
 */
export function createPocket({ label, onExit } = {}) {
  let root = null;
  let on = false;
  let lock = null;
  let holdTimer = null;
  let awake = false; // keep the screen on while listening, pocket screen or not

  async function wake() {
    if (!(on || awake) || lock || !navigator.wakeLock) return;
    try {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener?.('release', () => { lock = null; });
    } catch { lock = null; }
  }

  function release() {
    const l = lock;
    lock = null;
    l?.release?.().catch(() => {});
  }

  // A wake lock is dropped when the page is hidden; take it again on return.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });

  function build() {
    root = document.createElement('div');
    root.className = 'pocket';
    root.id = 'pocket';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.innerHTML = `
      <p class="pocket-state" id="pocket-state"></p>
      <div class="pocket-last" aria-live="polite"><span class="pocket-field" id="pocket-field"></span><span class="pocket-num" id="pocket-num"></span></div>
      <button type="button" class="pocket-pill" id="pocket-pill"><span class="pocket-fill" aria-hidden="true"></span><span class="pocket-pill-text" id="pocket-pill-text"></span></button>`;
    document.body.append(root);

    // Swallow everything that is not the pill.
    const swallow = (e) => {
      if (e.target.closest?.('#pocket-pill')) return;
      e.preventDefault();
      e.stopPropagation();
    };
    for (const type of ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointerup', 'click', 'contextmenu', 'gesturestart']) {
      root.addEventListener(type, swallow, { passive: false });
    }

    const pill = root.querySelector('#pocket-pill');
    const text = root.querySelector('#pocket-pill-text');
    const begin = (e) => {
      e.preventDefault();
      if (holdTimer) return;
      pill.classList.add('is-holding');
      text.textContent = label().holding;
      holdTimer = setTimeout(() => { holdTimer = null; pill.classList.remove('is-holding'); swallowRelease(); hide(); onExit?.(); }, HOLD_MS);
    };
    const end = (e) => {
      e?.preventDefault?.();
      clearTimeout(holdTimer);
      holdTimer = null;
      pill.classList.remove('is-holding');
      text.textContent = label().hold;
    };
    pill.addEventListener('pointerdown', begin);
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) pill.addEventListener(t, end);
    pill.addEventListener('contextmenu', (e) => e.preventDefault());
    // A keyboard user holds Space or Enter.
    pill.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) begin(e); });
    pill.addEventListener('keyup', end);
    pill.addEventListener('click', (e) => e.preventDefault());
  }

  // The pocket screen goes while the finger is still down. Its lift (and the click the
  // browser makes from it) must not land on whatever was under the pill.
  function swallowRelease() {
    const types = ['pointerup', 'touchend', 'mouseup', 'click'];
    let timer = setTimeout(done, 1500);
    function stop(e) {
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'click') { done(); return; }
      // The click, if any, follows the lift at once; do not hold taps after that.
      clearTimeout(timer);
      timer = setTimeout(done, 400);
    }
    function done() {
      clearTimeout(timer);
      for (const t of types) window.removeEventListener(t, stop, true);
    }
    for (const t of types) window.addEventListener(t, stop, true);
  }

  function show() {
    if (!root) build();
    on = true;
    const t = label();
    root.querySelector('#pocket-pill-text').textContent = t.hold;
    root.querySelector('#pocket-state').textContent = t.listening;
    root.hidden = false;
    document.body.classList.add('pocket-on');
    root.querySelector('#pocket-pill').focus({ preventScroll: true });
    wake();
  }

  function hide() {
    on = false;
    clearTimeout(holdTimer);
    holdTimer = null;
    if (root) root.hidden = true;
    document.body.classList.remove('pocket-on');
    if (!awake) release();
  }

  return {
    show,
    hide,
    get on() { return on; },
    /** The last number heard back, with its field's name above it. */
    setLast(field, value) {
      if (!root) build();
      root.querySelector('#pocket-field').textContent = field || '';
      root.querySelector('#pocket-num').textContent = value || '';
    },
    setState(text) {
      if (!root) build();
      root.querySelector('#pocket-state').textContent = text || '';
    },
    /** Keep the screen on while listening, even before the pocket screen shows. */
    keepAwake(yes) {
      awake = Boolean(yes);
      if (awake) wake();
      else if (!on) release();
    },
  };
}
