// Backing the phone's cards up to the shop's server, and sending messages (plan 4.1, 5).
//
// A card is dirty while rev > backedUpRev. run() sends every dirty card with
// PUT /api/shop/cards/:id, then the pending messages in order with
// POST /api/shop/cards/:id/messages. It runs after every save (kick), on `online`, when the
// app comes back to the front, and every 15 seconds.
//
// pull({ full }) fetches the shop's cards changed since the last pull (GET /api/shop/cards?since=)
// and merges them into the cards and customers stores; full: every card (used at sign-in). It
// also runs every 45 seconds while the app is open, so "paid" reports, ratings and message
// states from the customer's page reach the Order screen without signing in again.
//
// createSync({ store, core, shopName, lang, onChange, onAuthLost, onMessage })
//   lang()                     'en' or 'hi': the language of message texts asked for again
//   core: the functions of src/core/order.js and card.js receiptText
//   onChange()                 something was backed up or pulled: redraw
//   onAuthLost()               the server no longer knows this phone's session (401)
//   onMessage(cardId, msg)     a message got an answer: { kind, state, at, waLink?, text?, error? }

const INTERVAL_MS = 15000;
const PULL_MS = 45000;

async function http(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { offline: true, status: 0, data: null };
  }
  const data = await res.json().catch(() => null);
  return { offline: false, status: res.status, ok: res.ok, data };
}

/** The one-tap WhatsApp text, made on the phone when the server has no messages route. */
function fallbackText(core, rec, kind, shopName, lang = 'en') {
  const alsoPaid = (rec.paid?.amount ?? 0) + (rec.collected ?? 0);
  if (kind === 'receipt') return core.receiptMessage({ shopName, card: rec, lang, alsoPaid });
  const o = { shopName, card: rec, lang, alsoPaid };
  return kind === 'ready' ? core.readyMessage(o) : core.thanksMessage(o);
}

export function createSync({ store, core, shopName = () => 'tapetalk', lang = () => 'en', onChange = () => {}, onAuthLost = () => {}, onMessage = () => {} }) {
  let running = null;
  let again = false;
  let timer = null;
  let kickTimer = null;
  let pullTimer = null;
  let pulling = null;
  let wired = false; // the online / visible listeners, added once
  const state = { offline: false, authLost: false, lastRunAt: 0 };

  async function putCards() {
    for (const rec of await store.dirtyCards()) {
      if (rec.syncErrorRev === rec.rev) continue; // refused before at this rev; wait for a change
      const r = await http('PUT', `/api/shop/cards/${encodeURIComponent(rec.id)}`, core.serverBody(rec));
      if (r.offline) { state.offline = true; return false; }
      state.offline = false;
      if (r.status === 401) { state.authLost = true; onAuthLost(); return false; }
      const fresh = await store.getCard(rec.id);
      if (!fresh) continue;
      if (r.ok && r.data?.applied === false && r.data?.deleted) {
        // Deleted on another phone: this card is gone.
        await store.deleteCard(rec.id);
        for (const p of await store.allPending()) if (p.cardId === rec.id) await store.deletePending(p.key);
        onChange();
        continue;
      }
      if (r.ok) {
        // An older rev than the server's is "not applied": the server already has newer, so
        // this phone's copy counts as backed up to that point.
        const acked = core.ackBackup(fresh, Math.min(fresh.rev, Math.max(rec.rev, r.data?.rev ?? rec.rev)));
        const { syncError: _e, syncErrorRev: _r, ...clean } = acked;
        if (r.data?.readyAt) clean.readyAt = r.data.readyAt;
        // The server capped a counter collection the customer had already paid by link.
        if (r.data && 'collected' in r.data && fresh.rev === rec.rev) clean.collected = r.data.collected;
        await store.putCard(clean);
        await store.setMeta('lastBackupAt', new Date().toISOString());
        onChange();
      } else {
        await store.putCard({ ...fresh, syncError: r.data?.error || `Error ${r.status}`, syncErrorRev: rec.rev });
        onChange();
      }
    }
    return true;
  }

  async function record(cardId, msg) {
    const rec = await store.getCard(cardId);
    if (!rec) return;
    const messages = (rec.messages ?? []).filter((m) => m.kind !== msg.kind);
    await store.putCard({ ...rec, messages: [...messages, msg] });
    onMessage(cardId, msg);
  }

  async function sendPending() {
    const now = Date.now();
    for (const p of core.duePending(await store.allPending(), now)) {
      const rec = await store.getCard(p.cardId);
      if (!rec) { await store.deletePending(p.key); continue; }
      // The server must have the card first.
      if (core.isDirty(rec) && rec.syncErrorRev !== rec.rev) return;
      const body = { kind: p.kind };
      if (p.image) body.image = p.image;
      if (p.lang) body.lang = p.lang;
      const r = rec.syncErrorRev === rec.rev
        ? { status: 404, offline: false }
        : await http('POST', `/api/shop/cards/${encodeURIComponent(rec.id)}/messages`, body);
      if (r.offline) {
        state.offline = true;
        await store.putPending({ ...p, tries: (p.tries ?? 0) + 1, nextAt: Date.now() + core.retryAfter(p.tries ?? 0) });
        return;
      }
      if (r.status === 401) { state.authLost = true; onAuthLost(); return; }
      const at = new Date().toISOString();
      if (r.ok && r.data?.state) {
        const msg = { kind: p.kind, state: r.data.state, at };
        if (r.data.state === 'manual') {
          msg.waLink = r.data.waLink || r.data.whatsapp || r.data.url || null;
          msg.text = r.data.text || null;
        }
        await record(rec.id, msg);
      } else if (r.status === 404 || r.status === 405) {
        // No messages route on this server (or it lost the card): the one-tap WhatsApp text.
        const phone = rec.customer?.phone;
        const text = fallbackText(core, rec, p.kind, shopName(), p.lang);
        await record(rec.id, {
          kind: p.kind, state: 'manual', at, text, local: true,
          waLink: /^\d{10}$/.test(phone ?? '') ? `https://wa.me/91${phone}?text=${encodeURIComponent(text)}` : null,
        });
      } else {
        await record(rec.id, { kind: p.kind, state: 'failed', at, error: r.data?.error || `Error ${r.status}` });
      }
      await store.deletePending(p.key);
    }
  }

  // Cloth photos of backed-up cards go up one by one (PUT .../photos/:id). A failure is
  // tried again on the next run; it never holds back cards or messages.
  async function putPhotos() {
    for (const rec of await store.allCards()) {
      const waiting = (rec.photos ?? []).filter((p) => p.data && !p.up);
      if (!waiting.length || core.isDirty(rec)) continue;
      for (const ph of waiting) {
        const r = await http('PUT', `/api/shop/cards/${encodeURIComponent(rec.id)}/photos/${encodeURIComponent(ph.id)}`, { image: ph.data });
        if (r.offline) { state.offline = true; return; }
        if (r.status === 401) { state.authLost = true; onAuthLost(); return; }
        if (!r.ok) continue;
        const fresh = await store.getCard(rec.id);
        if (!fresh) continue;
        await store.putCard({ ...fresh, photos: (fresh.photos ?? []).map((p) => (p.id === ph.id ? { ...p, up: true } : p)) });
      }
    }
  }

  async function run() {
    if (running) { again = true; return running; }
    running = (async () => {
      do {
        again = false;
        if (state.authLost) break;
        if (await putCards()) { await sendPending(); await putPhotos(); }
      } while (again);
      state.lastRunAt = Date.now();
    })().finally(() => { running = null; onChange(); });
    return running;
  }

  return {
    state,
    run,
    /** After a save: back up soon (several saves in a row make one trip). */
    kick() {
      clearTimeout(kickTimer);
      kickTimer = setTimeout(run, 150);
    },
    /** Queue a message for a card and try to send it now. Resolves once this try is over. */
    /** opts: { image?: data URL (for the bot), lang?: 'en' | 'hi' } */
    async send(cardId, kind, { image = null, lang = null } = {}) {
      const list = await store.allPending();
      if (!list.some((p) => p.cardId === cardId && p.kind === kind)) {
        await store.addPending({ cardId, kind, ...(image ? { image } : {}), ...(lang ? { lang } : {}) });
      }
      await run();
    },
    /** The shop's cards from the server (changed since the last pull, or all), merged into the phone's. */
    pull({ full = false } = {}) {
      if (pulling) return pulling;
      pulling = pullNow(full).finally(() => { pulling = null; });
      return pulling;
    },
    start() {
      clearInterval(timer);
      timer = setInterval(run, INTERVAL_MS);
      clearInterval(pullTimer);
      pullTimer = setInterval(() => {
        if (document.visibilityState === 'visible' && !state.authLost) this.pull().catch(() => {});
      }, PULL_MS);
      // Started again after a sign-out: the timers are new, the listeners are not added twice.
      if (!wired) {
        wired = true;
        addEventListener('online', () => { if (timer) run(); });
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState !== 'visible' || !timer) return;
          run();
          if (!state.authLost) this.pull().catch(() => {});
        });
      }
      run();
    },
    stop() { clearInterval(timer); clearInterval(pullTimer); timer = null; pullTimer = null; },
    resume() { state.authLost = false; run(); },
  };

  // One card at a time, each read fresh just before it is written, so a save made on this
  // phone while the pull is on its way is never overwritten.
  async function pullNow(full) {
    const since = full ? 0 : ((await store.getMeta('seq')) ?? 0);
    const r = await http('GET', `/api/shop/cards?since=${since}`);
    if (r.offline) { state.offline = true; return { ok: false, offline: true }; }
    if (r.status === 401) { state.authLost = true; onAuthLost(); return { ok: false, status: 401 }; }
    if (!r.ok) return { ok: false, status: r.status };
    for (const entry of r.data.cards ?? []) {
      const merged = core.mergePulled(await store.getCard(entry.id), entry);
      if (merged) await store.putCard(merged);
    }
    for (const id of r.data.deleted ?? []) {
      const c = await store.getCard(id);
      if (c && !core.isDirty(c)) await store.deleteCard(id);
    }
    const all = await store.allCards();
    await store.replaceCustomers(core.customersFrom(all));
    await store.setMeta('seq', r.data.seq ?? since);
    const top = Math.max(0, ...all.map((c) => c.serial ?? 0));
    if (((await store.getMeta('nextSerial')) ?? 1) <= top) await store.setMeta('nextSerial', top + 1);
    state.authLost = false;
    onChange();
    if (full) await restoreMessages(all);
    return { ok: true, count: all.length, changed: (r.data.cards ?? []).length };
  }

  // The server keeps which messages went (kind, state, when) but not their text or link. After a
  // full pull (a new sign-in on this phone) the hand-sent ones are asked for again: the server
  // answers with the same link and text and changes nothing. Kind, state and time stay as pulled.
  async function restoreMessages(all) {
    const want = [];
    for (const rec of all) {
      for (const m of rec.messages ?? []) if (m.state === 'manual' && !m.text && !m.local) want.push([rec.id, m.kind]);
    }
    let changed = false;
    for (const [id, kind] of want.slice(0, 40)) {
      const r = await http('POST', `/api/shop/cards/${encodeURIComponent(id)}/messages`, { kind, lang: lang() });
      if (r.offline || r.status === 401) break;
      if (!r.ok || r.data?.state !== 'manual') continue;
      const fresh = await store.getCard(id);
      if (!fresh) continue;
      const messages = (fresh.messages ?? []).map((m) => (m.kind === kind && !m.text
        ? { ...m, text: r.data.text || null, waLink: r.data.waLink || null } : m));
      await store.putCard({ ...fresh, messages });
      changed = true;
    }
    if (changed) onChange();
  }
}
