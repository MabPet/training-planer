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
// Which apps can use it: Chrome and Edge (File System Access API), the Android app
// (its own plugin, FolderPlugin.java) and the desktop app (Windows: like Edge; macOS and
// Linux: its own commands, src-tauri/src/folder.rs). Firefox and Safari cannot pick a folder.

import {
  getAllSessions, putSession, getAllPlans, putPlan, getAllCompletions, putCompletion,
  getSessionOrder, putSessionOrder, getMeta, setMeta,
} from "./db.js";
import { calendarFileText, CALENDAR_FILE } from "./ics.js";
import { isAndroidApp, callNative, usesDesktopCommands, callDesktop } from "./native.js";

const KINDS = [
  { folder: "session", getAll: getAllSessions, put: putSession },
  { folder: "plan", getAll: getAllPlans, put: putPlan },
  // finished sessions have no updatedAt (they never change): only missing ones are copied
  { folder: "completion", getAll: getAllCompletions, put: putCompletion },
];

const ORDER_FILE = "session-order.json";

let folder = null;     // the chosen folder (see "Folder access"), saved in IndexedDB meta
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
  return isAndroidApp || usesDesktopCommands || "showDirectoryPicker" in window;
}

export function folderName() {
  return folder ? folder.name : "";
}

// ---------- Folder access ----------
//
// The folder is used through a small object with the same functions in the browser and in
// the Android app, so the syncing below does not care which one it is:
//   name                  the folder's name (shown on the Settings page)
//   saved                 what is kept in IndexedDB meta "syncFolder"
//   allowed(ask)          may the app use the folder? (ask = show the browser's question)
//   list(sub)             the *.json files in a subfolder ("" = the folder itself), created
//                         if missing: [{ name, text }] (text is null for conflict copies)
//   read(path)            a file's text, or null if it is missing
//   write(path, text)     write a file (created if missing)
// A path is "file" or "subfolder/file".

function splitPath(path) {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? ["", path] : [path.slice(0, slash), path.slice(slash + 1)];
}

// Browser (Chrome, Edge): the File System Access API, `handle` is a directory handle
function browserFolder(handle) {
  const dirOf = (sub, create) => (sub ? handle.getDirectoryHandle(sub, { create }) : handle);
  return {
    name: handle.name,
    saved: handle,
    // The browser asks once per visit (or remembers it, if you allowed that).
    // ask = true may only be used right after a click (the browser shows a question).
    async allowed(ask) {
      const options = { mode: "readwrite" };
      if ((await handle.queryPermission(options)) === "granted") return true;
      if (!ask) return false;
      return (await handle.requestPermission(options)) === "granted";
    },
    async list(sub) {
      const dir = await dirOf(sub, true);
      const files = [];
      for await (const [name, entry] of dir.entries()) {
        if (entry.kind !== "file" || !name.endsWith(".json")) continue;
        let text = null;
        if (!name.includes(".sync-conflict-")) {
          try {
            text = await (await entry.getFile()).text();
          } catch {
            text = ""; // cannot be read right now: counts as broken
          }
        }
        files.push({ name, text });
      }
      return files;
    },
    async read(path) {
      const [sub, name] = splitPath(path);
      try {
        const dir = await dirOf(sub, false);
        return await (await (await dir.getFileHandle(name)).getFile()).text();
      } catch (error) {
        if (error.name === "NotFoundError") return null;
        throw error;
      }
    },
    async write(path, text) {
      const [sub, name] = splitPath(path);
      const file = await (await dirOf(sub, true)).getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(text);
      await writable.close();
    },
  };
}

// Android app: the own plugin "Folder" (FolderPlugin.java, Android's folder picker).
// `saved` = { androidUri, name }; the access stays after a restart.
function androidFolder(saved) {
  const uri = saved.androidUri;
  return {
    name: saved.name,
    saved,
    async allowed() {
      return (await callNative("Folder", "hasAccess", { uri })).ok;
    },
    // (Android leaves out values that are null, so a missing `text` means null)
    async list(sub) {
      const { files } = await callNative("Folder", "list", { uri, sub });
      return files.map((file) => ({ name: file.name, text: file.text ?? null }));
    },
    async read(path) {
      return (await callNative("Folder", "read", { uri, path })).text ?? null;
    },
    async write(path, text) {
      await callNative("Folder", "write", { uri, path, text });
    },
  };
}

// Desktop app on macOS and Linux: the own commands in src-tauri/src/folder.rs.
// `saved` = { desktopPath, name }; desktopPath is the folder's full path.
function desktopFolder(saved) {
  const folder = saved.desktopPath;
  return {
    name: saved.name,
    saved,
    async allowed() {
      return callDesktop("folder_access", { folder });
    },
    async list(sub) {
      const files = await callDesktop("folder_list", { folder, sub });
      return files.map(([name, text]) => ({ name, text }));
    },
    async read(path) {
      return callDesktop("folder_read", { folder, path });
    },
    async write(path, text) {
      await callDesktop("folder_write", { folder, path, content: text });
    },
  };
}

// What is saved in IndexedDB → the folder object (or null)
function folderFrom(saved) {
  if (!saved) return null;
  if (isAndroidApp) return saved.androidUri ? androidFolder(saved) : null;
  if (usesDesktopCommands) return saved.desktopPath ? desktopFolder(saved) : null;
  return saved.androidUri || saved.desktopPath ? null : browserFolder(saved);
}

// All *.json files in a subfolder: [{ fileName, data }]. Broken files are skipped.
async function readFolder(name, problems) {
  const files = [];
  for (const { name: fileName, text } of await folder.list(name)) {
    // Syncthing makes "…sync-conflict-…" copies when two devices changed a file at once
    if (fileName.includes(".sync-conflict-")) {
      problems.conflicts.push(`${name}/${fileName}`);
      continue;
    }
    try {
      const data = JSON.parse(text);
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
  await writeJson(`${name}/${data.id}.json`, data);
}

async function writeJson(path, data) {
  await folder.write(path, JSON.stringify(data, null, 2));
}

// A file directly in the sync folder, or null if it is missing.
// Returns "broken" if it cannot be read.
async function readTopFile(fileName) {
  try {
    const text = await folder.read(fileName);
    return text === null ? null : JSON.parse(text);
  } catch {
    return "broken";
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
  for (const { name } of await folder.list("")) {
    if (name.startsWith("session-order.sync-conflict-")) problems.conflicts.push(name);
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
  if (!theirs || time(mine) > time(theirs)) await writeJson(ORDER_FILE, mine);
  return false;
}

// The calendar file: only written when it changed, so sync programs do not upload it
// again and again
async function writeCalendarFile() {
  const text = await calendarFileText();
  try {
    if ((await folder.read(CALENDAR_FILE)) === text) return;
  } catch {
    // cannot be read: write it again
  }
  await folder.write(CALENDAR_FILE, text);
}

async function runSync(ask) {
  if (!folder) {
    setStatus({ state: "off" });
    return;
  }
  try {
    if (!(await folder.allowed(ask))) {
      // the browser can ask again; Android lost the access (folder moved or deleted)
      if (isAndroidApp) setStatus({ state: "error", message: "no access any more" });
      else if (usesDesktopCommands) setStatus({ state: "error", message: "the folder is missing" });
      else setStatus({ state: "needs-permission" });
      return;
    }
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
    // e.g. the folder was deleted or moved (the desktop app's commands reject with a text)
    setStatus({ state: "error", message: error.message || String(error) });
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
    if (isAndroidApp) {
      const picked = await callNative("Folder", "pick");
      if (!picked.uri) return; // the user closed the folder picker
      folder = androidFolder({ androidUri: picked.uri, name: picked.name });
    } else if (usesDesktopCommands) {
      let picked;
      try {
        picked = await callDesktop("folder_pick");
      } catch (error) {
        // e.g. Linux without a folder picker program
        setStatus({ ...status, pickError: String(error) });
        return;
      }
      if (!picked) return; // the user closed the folder picker
      folder = desktopFolder({ desktopPath: picked[0], name: picked[1] });
    } else {
      folder = browserFolder(
        await window.showDirectoryPicker({ id: "training-planer-sync", mode: "readwrite" })
      );
    }
  } catch {
    return; // the user closed the folder picker
  }
  await setMeta("syncFolder", folder.saved);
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
  folder = folderFrom(await getMeta("syncFolder"));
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
