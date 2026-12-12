// The shop's cards, kept on this phone (plan 4.1).
//
// IndexedDB database `tapetalk`:
//   meta       key name     { name, value }: shopId, shopName, nextSerial, pinCheck, lastBackupAt,
//                           seq (last pulled server number), settings, draft
//   cards      key id       the stored card records (see src/core/order.js); indexes phone,
//                           promisedDate, status, updatedAt
//   customers  key phone    { phone, name, nameKey, lastSeen, lastByGarment }
//   pending    auto key     { key, cardId, kind, image?, tries, nextAt }
//
// The card being made (the draft) is written here within 300 ms of each change, and also
// to localStorage as a safety net, read back if IndexedDB is not available.
//
// openStore() -> store. If IndexedDB cannot be opened (some private modes), the same API
// works from memory for this visit and only the localStorage draft survives a reload.

const DB_NAME = 'tapetalk';
const DB_VERSION = 1;
const DRAFT_KEY = 'tt.draft';

const local = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* private mode */ } },
};

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('No IndexedDB')); return; }
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'name' });
      if (!db.objectStoreNames.contains('cards')) {
        const cards = db.createObjectStore('cards', { keyPath: 'id' });
        cards.createIndex('phone', 'customer.phone');
        cards.createIndex('promisedDate', 'promisedDate');
        cards.createIndex('status', 'status');
        cards.createIndex('updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains('customers')) db.createObjectStore('customers', { keyPath: 'phone' });
      if (!db.objectStoreNames.contains('pending')) db.createObjectStore('pending', { keyPath: 'key', autoIncrement: true });
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}

/** The same calls over IndexedDB, or over Maps when there is none. */
function backend(db) {
  if (!db) {
    const mem = { meta: new Map(), cards: new Map(), customers: new Map(), pending: new Map() };
    let auto = 0;
    const keyOf = { meta: 'name', cards: 'id', customers: 'phone', pending: 'key' };
    return {
      async get(store, key) { return structuredClone(mem[store].get(key)); },
      async all(store) { return [...mem[store].values()].map((v) => structuredClone(v)); },
      async put(store, value) {
        const v = structuredClone(value);
        if (store === 'pending' && v.key == null) v.key = ++auto;
        mem[store].set(v[keyOf[store]], v);
        return v[keyOf[store]];
      },
      async del(store, key) { mem[store].delete(key); },
      async clear(store) { mem[store].clear(); },
      async replace(store, values) { mem[store].clear(); for (const v of values) await this.put(store, v); },
    };
  }
  const tx = (store, mode = 'readonly') => db.transaction(store, mode).objectStore(store);
  return {
    get: (store, key) => req(tx(store).get(key)),
    all: (store) => req(tx(store).getAll()),
    put: (store, value) => req(tx(store, 'readwrite').put(value)),
    del: (store, key) => req(tx(store, 'readwrite').delete(key)),
    clear: (store) => req(tx(store, 'readwrite').clear()),
    replace(store, values) {
      return new Promise((resolve, reject) => {
        const t = db.transaction(store, 'readwrite');
        const os = t.objectStore(store);
        os.clear();
        for (const v of values) os.put(v);
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      });
    },
  };
}

export async function openStore() {
  let db = null;
  try { db = await openDb(); } catch { db = null; }
  const b = backend(db);

  const store = {
    persistent: Boolean(db),

    // ---- meta ----
    async getMeta(name) { return (await b.get('meta', name))?.value ?? null; },
    async setMeta(name, value) {
      if (value === null || value === undefined) await b.del('meta', name);
      else await b.put('meta', { name, value });
    },
    async shop() {
      const [shopId, shopName, pinCheck] = await Promise.all(['shopId', 'shopName', 'pinCheck'].map((n) => this.getMeta(n)));
      return shopId ? { shopId, shopName, pinCheck } : null;
    },

    /** The next card number of this shop: one more than any card on the phone. */
    async nextSerial() {
      const stored = (await this.getMeta('nextSerial')) ?? 1;
      const top = Math.max(0, ...(await b.all('cards')).map((c) => c.serial ?? 0));
      const n = Math.max(stored, top + 1);
      await this.setMeta('nextSerial', n + 1);
      return n;
    },

    // ---- the draft (the card being made) ----
    async setDraft(draft) {
      // localStorage first: it is written at once, even if the page is closing.
      local.set(DRAFT_KEY, draft ? JSON.stringify(draft) : null);
      try { await this.setMeta('draft', draft ?? null); } catch { /* the mirror holds it */ }
    },
    async getDraft() {
      let fromDb = null;
      try { fromDb = await this.getMeta('draft'); } catch { fromDb = null; }
      let mirror = null;
      try { mirror = JSON.parse(local.get(DRAFT_KEY) || 'null'); } catch { mirror = null; }
      // The newer of the two wins (the mirror may hold a write the database did not finish).
      if (fromDb && mirror) return (mirror.at ?? 0) > (fromDb.at ?? 0) ? mirror : fromDb;
      return fromDb ?? mirror;
    },

    // ---- cards ----
    getCard: (id) => b.get('cards', id),
    allCards: () => b.all('cards'),
    putCard: (rec) => b.put('cards', rec),
    deleteCard: (id) => b.del('cards', id),
    async dirtyCards() {
      return (await b.all('cards')).filter((c) => (c.rev ?? 0) > (c.backedUpRev ?? 0));
    },

    // ---- customers ----
    allCustomers: () => b.all('customers'),
    replaceCustomers: (list) => b.replace('customers', list),

    // ---- pending messages ----
    async addPending(p) { return b.put('pending', { tries: 0, nextAt: 0, ...p }); },
    allPending: () => b.all('pending'),
    putPending: (p) => b.put('pending', p),
    deletePending: (key) => b.del('pending', key),

    /** A different shop signed in on this phone: nothing of the last one stays. */
    async clearShop() {
      await Promise.all(['meta', 'cards', 'customers', 'pending'].map((s) => b.clear(s)));
      local.set(DRAFT_KEY, null);
    },

    /** Replace every card with the merged list (used after a pull). */
    replaceCards: (list) => b.replace('cards', list),
  };
  return store;
}
