// Storage in IndexedDB (the browser's built-in database). Works offline.
//
// Stores:
//   sessions  one entry per session (same JSON as in presets.js), key = id
//   plans        one entry per training plan (see plan.js), key = id
//   completions  one entry per finished session (for plans and statistics), key = id
//   meta         small app values, e.g. { key: "presetsAdded", value: true }
//
// Deleted sessions and plans are NOT removed: they keep { deleted: true } so that the
// sync folder (later) does not bring them back from another device.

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

export function putSession(session) {
  return withStore("sessions", "readwrite", (store) => store.put(session));
}

// All training plans, including deleted ones (needed for sync).
export function getAllPlans() {
  return withStore("plans", "readonly", (store) => store.getAll());
}

export function putPlan(plan) {
  return withStore("plans", "readwrite", (store) => store.put(plan));
}

// Finished sessions: { id, sessionId, sessionName, day: "YYYY-MM-DD", finishedAt, seconds }
export function getAllCompletions() {
  return withStore("completions", "readonly", (store) => store.getAll());
}

export function putCompletion(completion) {
  return withStore("completions", "readwrite", (store) => store.put(completion));
}

export async function getMeta(key) {
  const entry = await withStore("meta", "readonly", (store) => store.get(key));
  return entry ? entry.value : undefined;
}

export function setMeta(key, value) {
  return withStore("meta", "readwrite", (store) => store.put({ key, value }));
}

// A new unique id for a session
export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // fallback for old browsers
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}
