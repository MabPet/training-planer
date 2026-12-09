// Main file of the app: starts everything when the page loads.

import { presets } from "./presets.js";
import { describeItems, containsSession } from "./session-code.js";
import { startSession } from "./run-screen.js";
import { openEditor } from "./editor.js";
import { getAllSessions, putSession, getMeta, setMeta, newId, getSessionOrder, putSessionOrder, knownSessions } from "./db.js";
import { confirmDialog } from "./dialog.js";
import { startListDrag } from "./list-drag.js";
import { renderHome } from "./home.js";
import { otherSessionNames, copyName } from "./names.js";
import { renderPlanPage } from "./plan-page.js";
import { renderCalendar } from "./calendar.js";
import { setupSettingsPage, renderSettingsPage } from "./settings.js";
import { unlockAudio, previewBreath } from "./sound.js";
import { iconText } from "./icons.js";
import { startSync } from "./sync.js";

// ---------- Pages (Home, Sessions, Training plan, Calendar) ----------
//
// The part after "#" in the address decides which page is shown:
//   #/  -> Home     #/sessions -> Sessions     #/plan -> Training plan     #/calendar -> Calendar
//   #/settings -> Settings
// Because the address changes, the browser's back button (and Android's) works.

const PAGES = {
  "": { id: "page-home", title: "Training Planer" },
  sessions: { id: "page-sessions", title: "Sessions" },
  plan: { id: "page-plan", title: "Training plans" },
  calendar: { id: "page-calendar", title: "Calendar" },
  settings: { id: "page-settings", title: "Settings" },
};

function currentPageName() {
  const name = location.hash.replace(/^#\/?/, "");
  return name in PAGES ? name : "";
}

async function showPage(moveFocus) {
  const name = currentPageName();
  for (const [key, page] of Object.entries(PAGES)) {
    document.getElementById(page.id).hidden = key !== name;
  }
  document.getElementById("back-home").hidden = name === "";
  document.title = name === "" ? "Training Planer" : `${PAGES[name].title} – Training Planer`;

  await renderPage();

  // screen readers: start reading at the new page's heading
  if (moveFocus) {
    const heading = document.querySelector(`#${PAGES[name].id} h2`);
    if (heading) heading.focus();
  }
  window.scrollTo(0, 0);
}

// Draws the open page again from the database (e.g. after the sync brought new data)
async function renderPage() {
  const name = currentPageName();
  if (name === "") await renderHome();
  if (name === "sessions") await refreshList();
  if (name === "plan") await renderPlanPage();
  if (name === "calendar") await renderCalendar();
  if (name === "settings") renderSettingsPage();
}

// ---------- Theme (system / light / dark) ----------

const THEMES = ["system", "light", "dark"];

function applyTheme(theme) {
  if (theme === "system") {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = theme;
  }
  const button = document.getElementById("theme-button");
  button.setAttribute("aria-label", `Theme: ${theme}. Press to change.`);
  button.title = `Theme: ${theme}`;
}

function setupThemeButton() {
  let theme = localStorage.getItem("theme") || "system";
  applyTheme(theme);
  document.getElementById("theme-button").addEventListener("click", () => {
    // go to the next theme in the list
    theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    localStorage.setItem("theme", theme);
    applyTheme(theme);
  });
}

// ---------- Example sessions ----------

// The first time the app starts, the example sessions are copied into the database.
// After that they are normal sessions: they can be edited and deleted.
async function addPresetsOnce() {
  if (await getMeta("presetsAdded")) return;
  for (const preset of presets) await putSession(structuredClone(preset));
  await setMeta("presetsAdded", true);
}

// ---------- Session list ----------

// The order of the sessions is saved as a list of ids ("sessionOrder").
// Sessions that are not in that list yet come at the end, sorted by name.
let shownIds = []; // ids of the sessions in the order they are shown right now

async function getSessionsInOrder() {
  const sessions = (await getAllSessions()).filter((s) => !s.deleted);
  const order = (await getSessionOrder()).ids;
  const position = (id) => (order.includes(id) ? order.indexOf(id) : Infinity);
  return sessions.sort(
    (a, b) => position(a.id) - position(b.id) || a.name.localeCompare(b.name)
  );
}

function saveOrder(ids) {
  return putSessionOrder({ ids, updatedAt: Date.now() });
}

// Draws the list again from the database.
// focusId: id of a session whose card gets the keyboard focus afterwards,
// focusSelector: which button on that card (default: Edit).
async function refreshList(focusId = null, focusSelector = ".edit-button") {
  const sessions = await getSessionsInOrder();
  shownIds = sessions.map((s) => s.id);

  const list = document.getElementById("session-list");
  list.innerHTML = "";
  if (sessions.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-hint";
    empty.textContent = 'No sessions yet. Press "+ New session" to create one.';
    list.append(empty);
  }
  sessions.forEach((session, index) => list.append(renderCard(session, index, sessions.length)));

  if (focusId) {
    const card = list.querySelector(`[data-session-id="${focusId}"]`);
    const button = card && (card.querySelector(`${focusSelector}:not(:disabled)`) || card.querySelector(".edit-button"));
    if (button) button.focus();
  }
}

// Moves the session at position `from` to position `to` and saves the new order.
async function moveSession(from, to, focusSelector) {
  const ids = [...shownIds];
  const [id] = ids.splice(from, 1);
  ids.splice(to, 0, id);
  await saveOrder(ids);
  await refreshList(focusSelector ? id : null, focusSelector);
  const card = document.querySelector(`[data-session-id="${id}"]`);
  if (card) card.classList.add("just-moved");
}

function moveButton(symbol, label, className, disabled, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon-button " + className;
  button.textContent = symbol;
  button.disabled = disabled;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", onClick);
  return button;
}

function smallButton(iconName, text, label, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "card-button " + className;
  iconText(button, iconName, text);
  button.setAttribute("aria-label", label);
  button.addEventListener("click", onClick);
  return button;
}

function renderCard(session, index, count) {
  const li = document.createElement("li");
  li.className = "card";
  li.dataset.sessionId = session.id;

  // header: drag handle, name, ↑ ↓
  const handle = document.createElement("div");
  handle.className = "drag-handle";
  handle.textContent = "⠿";
  handle.title = "Drag to change the order";
  handle.setAttribute("aria-hidden", "true"); // keyboard and screen reader users use ↑ ↓
  handle.addEventListener("pointerdown", (e) =>
    startListDrag(e, li, document.getElementById("session-list"), (from, to) => moveSession(from, to))
  );

  const title = document.createElement("h3");
  title.textContent = session.name;

  const moves = document.createElement("div");
  moves.className = "card-moves";
  moves.append(
    moveButton("↑", `Move ${session.name} up`, "move-up", index === 0, () =>
      moveSession(index, index - 1, ".move-up")
    ),
    moveButton("↓", `Move ${session.name} down`, "move-down", index === count - 1, () =>
      moveSession(index, index + 1, ".move-down")
    )
  );

  const head = document.createElement("div");
  head.className = "card-head";
  head.append(handle, title, moves);

  const meta = document.createElement("p");
  meta.className = "meta";
  meta.textContent = describeItems(session.items, session.id);

  const startButton = document.createElement("button");
  startButton.type = "button";
  startButton.className = "big-button primary start-button";
  startButton.textContent = "▶ Start";
  startButton.setAttribute("aria-label", `Start ${session.name}`);
  // after the session, put the keyboard focus back on this button
  startButton.addEventListener("click", () => startSession(session, () => startButton.focus()));

  const actions = document.createElement("div");
  actions.className = "card-actions";
  actions.append(
    smallButton("edit", "Edit", `Edit ${session.name}`, "edit-button", () => editSession(session)),
    smallButton("copy", "Duplicate", `Duplicate ${session.name}`, "small", () => duplicateSession(session)),
    smallButton("delete", "Delete", `Delete ${session.name}`, "small danger-text", () => deleteSession(session))
  );

  li.append(head, meta, startButton, actions);
  return li;
}

// ---------- Actions ----------

function editSession(session) {
  openEditor(session, (saved) => refreshList(saved ? saved.id : session.id));
}

function newSession() {
  openEditor(null, async (saved) => {
    if (!saved) {
      document.getElementById("btn-new-session").focus();
      return;
    }
    // a new session goes to the top of the list
    await saveOrder([saved.id, ...shownIds.filter((id) => id !== saved.id)]);
    refreshList(saved.id);
  });
}

async function duplicateSession(session) {
  const copy = structuredClone(session);
  copy.id = newId();
  copy.name = copyName(session.name, await otherSessionNames());
  copy.updatedAt = Date.now();
  await putSession(copy);
  // the copy goes right below the original
  const ids = [...shownIds];
  ids.splice(ids.indexOf(session.id) + 1, 0, copy.id);
  await saveOrder(ids);
  await refreshList(copy.id);
}

async function deleteSession(session) {
  // sessions that contain this one (e.g. a warm-up) would then miss it
  const users = knownSessions()
    .filter((other) => other.id !== session.id && containsSession(other.items, session.id))
    .map((other) => `"${other.name}"`);
  const usedText = users.length > 0
    ? ` It is used in ${users.join(", ")}; there it will be missing and is left out.`
    : "";
  const ok = await confirmDialog(`Delete "${session.name}"?${usedText} This cannot be undone.`, "Delete", true);
  if (!ok) return;
  // keep a small "deleted" entry, so the sync (later) does not bring the session back
  await putSession({ id: session.id, name: session.name, items: [], deleted: true, updatedAt: Date.now() });
  await refreshList();
  document.getElementById("btn-new-session").focus();
}

// ---------- Start ----------

setupThemeButton();
document.getElementById("btn-new-session").addEventListener("click", newSession);
setupSettingsPage({
  previewBreath: () => {
    unlockAudio();
    previewBreath(2, 2);
  },
});
window.addEventListener("hashchange", () => showPage(true));
await addPresetsOnce();
await showPage(false);

// ---------- Sync folder (see sync.js) ----------
window.addEventListener("sync-changed-data", () => renderPage());
startSync();

// ---------- Offline (service worker, see sw.js) ----------
//
// Only when the app comes from a web address (http / https). The Android and desktop
// apps have their files on the device anyway.
async function setupOffline() {
  if (!("serviceWorker" in navigator) || !location.protocol.startsWith("http")) return;
  // the Android app (Capacitor) also uses an https address, but has its files built in
  if (window.Capacitor && window.Capacitor.isNativePlatform()) return;
  // the same for the desktop app (Tauri, http://tauri.localhost on Windows)
  if (window.__TAURI_INTERNALS__) return;
  try {
    await navigator.serviceWorker.register("sw.js");
    const registration = await navigator.serviceWorker.ready;
    // the page has loaded: the service worker now looks for a new version of the app
    // (all files at once, see sw.js); it also gets every file this page loaded
    const files = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((url) => url.startsWith(location.origin));
    registration.active.postMessage({ cacheUrls: [location.href.split("#")[0], ...files] });
  } catch {
    // no offline support (e.g. private window) – the app still works online
  }
}
setupOffline();
