// The sync folder: keeps sessions and training plans in a folder you choose, so that
// a sync program (Syncthing, Nextcloud, …) can bring them to your other devices.
//
// The app always works without it: IndexedDB stays the main storage.
//
// In the folder:
//   session/<id>.json   one file per session
//   plan/<id>.json      one file per training plan
//   completion/<id>.json   one file per finished session (the "done" history; these never
//                       change, so new ones are simply copied both ways)
//   session-order.json  the order of the session list
//   training-planer.ics the training plan for calendar programs (only written, see ics.js)
// Deleted ones keep a small file with "deleted": true, otherwise another device would
// bring them back.
//
// How syncing works (syncNow):
//   - every file is compared with the same id in the app by "updatedAt": the newer wins
//   - newer in the folder -> saved in the app; newer (or missing) in the folder -> written
// It runs at the start, when the app comes back to the foreground and shortly after
// something was saved.
//
// Which apps can use it: Chrome and Edge (File System Access API). Firefox and Safari
// cannot pick a folder; the Android and desktop apps get their own way later.

import {
  getAllSessions, putSession, getAllPlans, putPlan, getAllCompletions, putCompletion,
  getSessionOrder, putSessionOrder, getMeta, setMeta,
} from "./db.js";
import { calendarFileText, CALENDAR_FILE } from "./ics.js";

const KINDS = [
  { folder: "session", getAll: getAllSessions, put: putSession },
  { folder: "plan", getAll: getAllPlans, put: putPlan },
  // finished sessions have no updatedAt (they never change): only missing ones are copied
  { folder: "completion", getAll: getAllCompletions, put: putCompletion },
];

const ORDER_FILE = "session-order.json";

let folder = null;     // the chosen folder (a directory handle), saved in IndexedDB meta
let running = null;    // the sync that is running right now (a Promise)
let again = false;     // something changed while syncing: sync once more afterwards
let saveTimer = null;

// What the Settings page shows
let status = { state: "off" }; // off | needs-permission | ok | error
const listeners = [];

export function onSyncStatus(callback) {
  listeners.push(callback);
}

export function getSyncStatus() {
  return status;
}

function setStatus(newStatus) {
  status = newStatus;
  for (const callback of listeners) callback(status);
}

export function syncSupported() {
  return "showDirectoryPicker" in window;
}

export function folderName() {
  return folder ? folder.name : "";
}

// ---------- Folder access ----------

// The browser asks once per visit (or remembers it, if you allowed that).
// ask = true may only be used right after a click (the browser shows a question).
async function hasPermission(ask) {
  const options = { mode: "readwrite" };
  if ((await folder.queryPermission(options)) === "granted") return true;
  if (!ask) return false;
  return (await folder.requestPermission(options)) === "granted";
}

// All *.json files in a subfolder: [{ fileName, data }]. Broken files are skipped.
async function readFolder(name, problems) {
  const dir = await folder.getDirectoryHandle(name, { create: true });
  const files = [];
  for await (const [fileName, handle] of dir.entries()) {
    if (handle.kind !== "file" || !fileName.endsWith(".json")) continue;
    // Syncthing makes "…sync-conflict-…" copies when two devices changed a file at once
    if (fileName.includes(".sync-conflict-")) {
      problems.conflicts.push(`${name}/${fileName}`);
      continue;
    }
    try {
      const data = JSON.parse(await (await handle.getFile()).text());
      // the file name must match the id inside, otherwise the file is not ours
      if (data && typeof data.id === "string" && fileName === `${data.id}.json`) {
        files.push({ fileName, data });
      } else {
        problems.broken.push(`${name}/${fileName}`);
      }
    } catch {
      problems.broken.push(`${name}/${fileName}`); // e.g. only half synced yet
    }
  }
  return files;
}

async function writeFile(name, data) {
  const dir = await folder.getDirectoryHandle(name, { create: true });
  await writeJson(dir, `${data.id}.json`, data);
}

async function writeJson(dir, fileName, data) {
  await writeText(dir, fileName, JSON.stringify(data, null, 2));
}

async function writeText(dir, fileName, text) {
  const file = await dir.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  await writable.write(text);
  await writable.close();
}

// A file directly in the sync folder, or null if it is missing.
// Returns "broken" if it cannot be read.
async function readTopFile(fileName) {
  try {
    const handle = await folder.getFileHandle(fileName);
    return JSON.parse(await (await handle.getFile()).text());
  } catch (error) {
    return error.name === "NotFoundError" ? null : "broken";
  }
}

// ---------- Syncing ----------

const time = (item) => (item && item.updatedAt) || 0;

async function syncKind(kind, problems) {
  const local = new Map((await kind.getAll()).map((item) => [item.id, item]));
  const inFolder = new Map();
  let changedHere = false;

  for (const { data } of await readFolder(kind.folder, problems)) {
    inFolder.set(data.id, data);
    const mine = local.get(data.id);
    if (!mine || time(data) > time(mine)) {
      await kind.put(data, "sync"); // newer in the folder
      changedHere = true;
    }
  }
  for (const item of local.values()) {
    const theirs = inFolder.get(item.id);
    if (!theirs || time(item) > time(theirs)) await writeFile(kind.folder, item);
  }
  return changedHere;
}

// The order of the session list: the newer order wins, like a session
async function syncOrder(problems) {
  for await (const [fileName] of folder.entries()) {
    if (fileName.startsWith("session-order.sync-conflict-")) problems.conflicts.push(fileName);
  }
  const mine = await getSessionOrder();
  const theirs = await readTopFile(ORDER_FILE);
  if (theirs === "broken" || (theirs && !Array.isArray(theirs.ids))) {
    problems.broken.push(ORDER_FILE);
    return false;
  }
  if (theirs && time(theirs) > time(mine)) {
    await putSessionOrder({ ids: theirs.ids, updatedAt: theirs.updatedAt }, "sync");
    return true;
  }
  if (!theirs || time(mine) > time(theirs)) await writeJson(folder, ORDER_FILE, mine);
  return false;
}

// The calendar file: only written when it changed, so sync programs do not upload it
// again and again
async function writeCalendarFile() {
  const text = await calendarFileText();
  try {
    const old = await (await (await folder.getFileHandle(CALENDAR_FILE)).getFile()).text();
    if (old === text) return;
  } catch {
    // not there yet
  }
  await writeText(folder, CALENDAR_FILE, text);
}

async function runSync(ask) {
  if (!folder) {
    setStatus({ state: "off" });
    return;
  }
  if (!(await hasPermission(ask))) {
    setStatus({ state: "needs-permission" });
    return;
  }
  try {
    const problems = { conflicts: [], broken: [] };
    let changedHere = false;
    for (const kind of KINDS) {
      if (await syncKind(kind, problems)) changedHere = true;
    }
    if (await syncOrder(problems)) changedHere = true;
    await writeCalendarFile();
    setStatus({ state: "ok", lastSync: Date.now(), ...problems });
    // show the new data on the page that is open
    if (changedHere) window.dispatchEvent(new Event("sync-changed-data"));
  } catch (error) {
    // e.g. the folder was deleted or moved
    setStatus({ state: "error", message: error.message });
  }
}

// Syncs now. If a sync is already running, one more follows when it is done.
export async function syncNow({ ask = false } = {}) {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await runSync(ask);
    } while (again);
  })();
  try {
    await running;
  } finally {
    running = null;
  }
}

// ---------- Settings page buttons ----------

// "Choose folder": must be called from a click
export async function chooseFolder() {
  try {
    folder = await window.showDirectoryPicker({ id: "training-planer-sync", mode: "readwrite" });
  } catch {
    return; // the user closed the folder picker
  }
  await setMeta("syncFolder", folder);
  await syncNow({ ask: true });
}

// "Stop syncing": the app forgets the folder; the files in it stay
export async function forgetFolder() {
  folder = null;
  await setMeta("syncFolder", null);
  setStatus({ state: "off" });
}

// ---------- Start ----------

export async function startSync() {
  if (!syncSupported()) return;
  folder = (await getMeta("syncFolder")) || null;
  await syncNow();

  // back in the foreground: another device may have changed something
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && folder) syncNow();
  });
  // something was saved here: write it to the folder a moment later
  window.addEventListener("local-data-changed", () => {
    if (!folder) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => syncNow(), 1000);
  });
}
