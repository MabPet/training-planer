// Storage in IndexedDB (the browser's built-in database). Works offline.
//
// Stores:
//   sessions  one entry per session (same JSON as in presets.js), key = id
//   plans        one entry per training plan (see plan.js), key = id
//   completions  one entry per finished session (for plans and statistics), key = id
//   meta         small app values, e.g. { key: "presetsAdded", value: true }
//
// Deleted sessions and plans are NOT removed: they keep { deleted: true } so that the
// sync folder does not bring them back from another device.
//
// After a session, plan, finished session or the session order is saved, the event "local-data-changed" is sent, so the sync
// folder (sync.js) can write the change. Saves made by the sync itself pass
// source = "sync" and send no event.

const DB_NAME = "training-planer";
const DB_VERSION = 2; // 1: sessions, meta   2: + plans, completions

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      // runs the first time and whenever DB_VERSION goes up: create missing stores
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const [name, key] of [
          ["sessions", "id"],
          ["meta", "key"],
          ["plans", "id"],
          ["completions", "id"],
        ]) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: key });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        // a newer version of the app was opened in another tab: let it upgrade
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

// Runs one action on a store and waits until it is safely written.
async function withStore(storeName, mode, action) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = action(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
  });
}

// All sessions, including deleted ones (needed for sync).
export function getAllSessions() {
  return withStore("sessions", "readonly", (store) => store.getAll());
}

export async function putSession(session, source) {
  await withStore("sessions", "readwrite", (store) => store.put(session));
  changed(source);
}

// All training plans, including deleted ones (needed for sync).
export function getAllPlans() {
  return withStore("plans", "readonly", (store) => store.getAll());
}

export async function putPlan(plan, source) {
  await withStore("plans", "readwrite", (store) => store.put(plan));
  changed(source);
}

function changed(source) {
  if (source !== "sync") window.dispatchEvent(new Event("local-data-changed"));
}

// Finished sessions: { id, sessionId, sessionName, day: "YYYY-MM-DD", finishedAt, seconds }
export function getAllCompletions() {
  return withStore("completions", "readonly", (store) => store.getAll());
}

export async function putCompletion(completion, source) {
  await withStore("completions", "readwrite", (store) => store.put(completion));
  changed(source);
}

export async function getMeta(key) {
  const entry = await withStore("meta", "readonly", (store) => store.get(key));
  return entry ? entry.value : undefined;
}

export function setMeta(key, value) {
  return withStore("meta", "readwrite", (store) => store.put({ key, value }));
}

// The order of the session list: { ids: [...], updatedAt }.
// Kept apart from the sessions, so reordering does not change every session's updatedAt.
export async function getSessionOrder() {
  return {
    ids: (await getMeta("sessionOrder")) || [],
    updatedAt: (await getMeta("sessionOrderUpdatedAt")) || 0,
  };
}

export async function putSessionOrder({ ids, updatedAt }, source) {
  await setMeta("sessionOrder", ids);
  await setMeta("sessionOrderUpdatedAt", updatedAt);
  changed(source);
}

// A new unique id for a session
export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // fallback for old browsers
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}
