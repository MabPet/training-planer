// The session editor: create or change a session, either with blocks or with code.
//
// Both editors change the same thing: `draft.items` (the JSON of the session).
// - Blocks: every input changes draft.items directly.
// - Code:   the text is read with codeToItems() after every key press. When the code
//           has a mistake, the error is shown and you cannot switch to Blocks or save.

import { putSession, newId, knownSession, knownSessions } from "./db.js";
import { otherSessionNames, isNameTaken } from "./names.js";
import {
  itemsToCode,
  codeToItems,
  CodeError,
  findProblem,
  describeItems,
  parseSeconds,
  timeToText,
  sessionName,
} from "./session-code.js";
import { confirmDialog } from "./dialog.js";
import { openOverlay, closeOverlay } from "./back-button.js";
import { DEFAULT_LOOP_NAME } from "./steps.js";
import { icon } from "./icons.js";

const $ = (id) => document.getElementById(id);

let draft = null;          // the session being edited (a copy, saved only on "Save")
let originalJson = "";     // to find out if something was changed
let mode = "blocks";       // "blocks" or "code"
let codeError = null;      // error message of the code, or null
let onDoneCallback = null;
let focusTarget = null;    // what gets the keyboard focus after the blocks are redrawn
let takenNames = [];       // names of the other sessions (a name may only be used once)

// What a new block looks like
const NEW_ITEMS = {
  time: () => ({ kind: "time", seconds: 30, names: ["Work"] }),
  button: () => ({ kind: "button", names: ["10 repetitions"] }),
  breath: () => ({ kind: "breath", inhale: 1.5, exhale: 1.5, cycles: 30, names: ["Breathe"] }),
  loop: () => ({
    kind: "loop",
    times: 3,
    items: [
      { kind: "time", seconds: 30, names: ["Work"] },
      { kind: "time", seconds: 15, names: ["Rest"], skipLast: true },
    ],
  }),
  // another session (e.g. a warm-up); it stays linked, see session-code.js
  session: () => {
    const first = otherSessions()[0];
    return { kind: "session", sessionId: first.id, name: first.name };
  },
};

const KIND_LABELS = {
  time: "Timed",
  button: "Button",
  breath: "Breathing",
  loop: "Loop",
  session: "Session",
};

// The sessions that can be put into the one being edited, sorted by name
function otherSessions() {
  return knownSessions()
    .filter((s) => s.id !== draft.id)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ===================== Open / close =====================

// session: the session to edit, or null for a new one.
// onDone(savedSession or null) is called when the editor closes.
// The back button works like "Cancel" (asks first if something was changed)
let overlay = null;
function catchBackButton() {
  overlay = openOverlay(async () => {
    overlay = null;
    await cancel();
    if (draft) catchBackButton(); // "Discard your changes?" -> Cancel: still editing
  });
}

export async function openEditor(session, onDone) {
  takenNames = await otherSessionNames(session ? session.id : null);
  draft = session
    ? structuredClone(session)
    : { id: newId(), name: "", updatedAt: 0, deleted: false, items: [NEW_ITEMS.time()] };
  originalJson = JSON.stringify(draft);
  onDoneCallback = onDone;
  codeError = null;
  mode = "blocks";

  $("editor-title").textContent = session ? "Edit session" : "New session";
  $("editor-name").value = draft.name;
  $("editor-name").setAttribute("aria-invalid", "false");
  showMode();

  $("home-screen").hidden = true;
  $("editor-screen").hidden = false;
  window.scrollTo(0, 0);
  $("editor-name").focus();
  catchBackButton();
}

async function closeEditor(savedSession) {
  const open = overlay;
  overlay = null;
  await closeOverlay(open);
  $("editor-screen").hidden = true;
  $("home-screen").hidden = false;
  draft = null;
  if (onDoneCallback) onDoneCallback(savedSession);
}

async function save() {
  draft.name = $("editor-name").value.trim();
  if (draft.name === "") {
    showStatus("Please give the session a name.", true);
    $("editor-name").focus();
    return;
  }
  if (nameProblem()) {
    showStatus(nameProblem(), true);
    $("editor-name").focus();
    return;
  }
  const problem = currentProblem();
  if (problem) {
    showStatus(problem, true);
    return;
  }
  draft.updatedAt = Date.now();
  await putSession(draft);
  closeEditor(draft);
}

async function cancel() {
  const changed = JSON.stringify(draft) !== originalJson || codeError !== null;
  if (changed && !(await confirmDialog("Discard your changes?", "Discard", true))) return;
  closeEditor(null);
}

// ===================== Status line =====================

// The name may not be used by another session.
function nameProblem() {
  const name = $("editor-name").value.trim();
  if (name !== "" && isNameTaken(name, takenNames)) {
    return `There is already a session called "${name}". Please choose another name.`;
  }
  return null;
}

function currentProblem() {
  if (nameProblem()) return nameProblem();
  if (mode === "code" && codeError) return codeError;
  return findProblem(draft.items, "", draft.id);
}

function showStatus(text, isError) {
  const status = $("editor-status");
  status.textContent = (isError ? "⚠ " : "") + text;
  status.classList.toggle("error", isError);
}

function updateStatus() {
  const problem = currentProblem();
  if (problem) showStatus(problem, true);
  else showStatus("Length: " + describeItems(draft.items, draft.id), false);
}

// ===================== Switching Blocks / Code =====================

function switchTo(newMode) {
  if (newMode === mode) return;
  if (mode === "code" && codeError) {
    // the blocks cannot show code with a mistake in it
    showStatus(codeError + " Fix it first, then switch to Blocks.", true);
    $("code-input").focus();
    return;
  }
  mode = newMode;
  showMode();
  $(mode === "blocks" ? "tab-blocks" : "tab-code").focus();
}

function showMode() {
  $("tab-blocks").setAttribute("aria-selected", String(mode === "blocks"));
  $("tab-code").setAttribute("aria-selected", String(mode === "code"));
  $("block-editor").hidden = mode !== "blocks";
  $("code-editor").hidden = mode !== "code";

  if (mode === "blocks") {
    renderBlocks();
  } else {
    $("code-input").value = itemsToCode(draft.items);
    codeError = null;
    fitCodeInput();
  }
  updateStatus();
}

function onCodeInput() {
  try {
    draft.items = codeToItems($("code-input").value);
    codeError = null;
  } catch (error) {
    if (!(error instanceof CodeError)) throw error;
    codeError = error.message;
  }
  fitCodeInput();
  updateStatus();
}

// make the text box as tall as the code
function fitCodeInput() {
  const input = $("code-input");
  input.rows = Math.max(10, input.value.split("\n").length + 1);
}

// ===================== Block editor =====================

// small helper to create an element
function el(tag, props = {}, children = []) {
  const element = document.createElement(tag);
  Object.assign(element, props);
  element.append(...children);
  return element;
}

// Filled while drawing, so we can find things again (focus, drag and drop):
let blockElements = new Map(); // item -> its <li>
let listElements = new Map();  // items array -> its <ol>
let blockPlaces = new Map();   // <li> -> { items, index }  (where the block is in the JSON)
let justMoved = null;          // item that was just dropped (gets a short highlight)

function renderBlocks() {
  blockElements = new Map();
  listElements = new Map();
  blockPlaces = new Map();
  const container = $("block-editor");
  container.innerHTML = "";
  container.append(renderList(draft.items, null));
  applyFocus();
  if (justMoved && blockElements.get(justMoved)) {
    blockElements.get(justMoved).classList.add("just-moved");
  }
  justMoved = null;
}

// After redrawing, put the keyboard focus where the user expects it.
function applyFocus() {
  if (!focusTarget) return;
  const { item, action, nameIndex } = focusTarget;
  focusTarget = null;
  const li = blockElements.get(item);
  if (!li) return;
  let target = null;
  if (action) target = li.querySelector(`:scope > .block-head [data-action="${action}"]:not(:disabled)`);
  if (nameIndex !== undefined) target = li.querySelectorAll(":scope > .block-fields .name-input")[nameIndex];
  if (!target) target = li.querySelector("input") || li.querySelector("button");
  if (target) target.focus();
}

// Something in the blocks changed. structural = blocks were added, moved or removed.
function changed(structural) {
  if (structural) renderBlocks();
  updateStatus();
}

// parent: the loop this list is inside, as { items, index } (where that loop is), or null
function renderList(items, parent) {
  const list = el("ol", { className: "block-list" });
  listElements.set(items, list);
  items.forEach((item, index) => list.append(renderBlock(items, index, parent)));
  list.append(renderAddRow(items, parent !== null));
  return list;
}

// Moves an item to another place (also into or out of loops).
function moveItem(item, fromItems, fromIndex, toItems, toIndex) {
  fromItems.splice(fromIndex, 1);
  // removing the item first shifts later positions in the same list by one
  if (toItems === fromItems && fromIndex < toIndex) toIndex -= 1;
  toItems.splice(toIndex, 0, item);
  // "Skip in last round" only makes sense inside a loop
  if (toItems === draft.items) delete item.skipLast;
}

function renderAddRow(items, inLoop) {
  const row = el("li", { className: "add-row" });
  row.append(el("span", { className: "add-label", textContent: inLoop ? "Add to loop:" : "Add:" }));
  for (const kind of ["time", "button", "breath", "loop", "session"]) {
    const button = el("button", {
      type: "button",
      className: "add-button",
      textContent: "+ " + KIND_LABELS[kind],
      // a session can only be added when there is another one
      disabled: kind === "session" && otherSessions().length === 0,
    });
    button.setAttribute("aria-label", `Add ${KIND_LABELS[kind].toLowerCase()}${inLoop ? " to this loop" : ""}`);
    button.addEventListener("click", () => {
      const item = NEW_ITEMS[kind]();
      items.push(item);
      focusTarget = { item };
      changed(true);
    });
    row.append(button);
  }
  return row;
}

function blockTitle(item) {
  if (item.kind === "loop") return `loop ${item.name ? `"${item.name}" ` : ""}${item.times}x`;
  if (item.kind === "session") return `session "${sessionName(item)}"`;
  return `"${item.names[0]}"`;
}

// symbol: a text like "↑" or an icon from icons.js
function iconButton(symbol, label, action, disabled, onClick) {
  const button = el("button", { type: "button", className: "icon-button", disabled });
  button.append(symbol);
  button.dataset.action = action;
  button.setAttribute("aria-label", label);
  button.title = label;
  button.addEventListener("click", onClick);
  return button;
}

// ↑: into the loop above (at its end) / one up / out of the loop (before it)
function moveUp(items, index, parent) {
  const item = items[index];
  const above = items[index - 1];
  if (above && above.kind === "loop") moveItem(item, items, index, above.items, above.items.length);
  else if (above) moveItem(item, items, index, items, index - 1);
  else if (parent) moveItem(item, items, index, parent.items, parent.index);
}

// ↓: into the loop below (at its start) / one down / out of the loop (after it)
function moveDown(items, index, parent) {
  const item = items[index];
  const below = items[index + 1];
  if (below && below.kind === "loop") moveItem(item, items, index, below.items, 0);
  else if (below) moveItem(item, items, index, items, index + 2);
  else if (parent) moveItem(item, items, index, parent.items, parent.index + 1);
}

function renderBlock(items, index, parent) {
  const item = items[index];
  const inLoop = parent !== null;
  const li = el("li", { className: `block block-${item.kind}` });
  blockElements.set(item, li);
  blockPlaces.set(li, { items, index });
  const title = blockTitle(item);
  const isFirst = index === 0 && !inLoop;
  const isLast = index === items.length - 1 && !inLoop;

  // --- header: drag handle, type, buttons ---
  const handle = el("div", { className: "drag-handle", textContent: "⠿", title: "Drag to move" });
  handle.setAttribute("aria-hidden", "true"); // keyboard and screen reader users use ↑ ↓
  handle.addEventListener("pointerdown", (e) => startDrag(e, li, items, index));

  const actions = el("div", { className: "block-actions" }, [
    iconButton("↑", `Move ${title} up`, "up", isFirst, () => {
      moveUp(items, index, parent);
      focusTarget = { item, action: "up" };
      changed(true);
    }),
    iconButton("↓", `Move ${title} down`, "down", isLast, () => {
      moveDown(items, index, parent);
      focusTarget = { item, action: "down" };
      changed(true);
    }),
    iconButton(icon("copy"), `Duplicate ${title}`, "copy", false, () => {
      const copy = structuredClone(item);
      items.splice(index + 1, 0, copy);
      focusTarget = { item: copy };
      changed(true);
    }),
    iconButton("✕", `Delete ${title}`, "delete", false, () => {
      items.splice(index, 1);
      const neighbour = items[index] || items[index - 1];
      if (neighbour) focusTarget = { item: neighbour };
      changed(true);
    }),
  ]);
  li.append(el("div", { className: "block-head" }, [
    el("div", { className: "block-title" }, [
      handle,
      el("span", { className: "block-kind", textContent: KIND_LABELS[item.kind] }),
    ]),
    actions,
  ]));

  // --- fields ---
  const fields = el("div", { className: "block-fields" });
  if (item.kind === "time") {
    fields.append(timeField(item));
  } else if (item.kind === "breath") {
    fields.append(
      numberField("In (s)", item.inhale, false, (v) => (item.inhale = v)),
      numberField("Out (s)", item.exhale, false, (v) => (item.exhale = v)),
      numberField("Breaths", item.cycles, true, (v) => (item.cycles = v))
    );
  } else if (item.kind === "loop") {
    fields.append(
      numberField("Repeat (times)", item.times, true, (v) => (item.times = v)),
      loopNameField(item)
    );
  } else if (item.kind === "session") {
    fields.append(sessionField(item));
  }
  if (item.kind !== "loop" && item.kind !== "session") fields.append(namesField(item, inLoop));
  if (inLoop) fields.append(skipLastField(item));
  li.append(fields);

  // --- a loop contains its own list of blocks ---
  if (item.kind === "loop") li.append(renderList(item.items, { items, index }));
  return li;
}

// ===================== Drag and drop =====================
//
// Works with mouse, touch and pen (pointer events). Grab a block at its ⠿ handle.
// A blue line shows where it will land. Dropping it on a loop's header puts it
// inside that loop. A loop is moved together with everything inside it.

let drag = null;

function dropIndicator() {
  let line = document.getElementById("drop-indicator");
  if (!line) {
    line = el("div", { id: "drop-indicator", hidden: true });
    document.body.append(line);
  }
  return line;
}

function startDrag(e, li, items, index) {
  if (e.button !== 0) return; // only the main mouse button
  e.preventDefault();
  const handle = e.currentTarget;
  // keep getting the pointer events, even when the pointer leaves the handle
  try { handle.setPointerCapture(e.pointerId); } catch { /* not possible for this pointer */ }
  drag = { item: items[index], items, index, li, handle, x: e.clientX, y: e.clientY, target: null };
  li.classList.add("dragging");
  document.body.classList.add("is-dragging");

  const onMove = (ev) => {
    drag.x = ev.clientX;
    drag.y = ev.clientY;
    updateDropTarget();
  };
  const onUp = () => endDrag(true);
  const onCancel = () => endDrag(false);
  const onKey = (ev) => { if (ev.key === "Escape") endDrag(false); };
  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", onUp);
  handle.addEventListener("pointercancel", onCancel);
  document.addEventListener("keydown", onKey);
  drag.cleanup = () => {
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", onUp);
    handle.removeEventListener("pointercancel", onCancel);
    document.removeEventListener("keydown", onKey);
  };
  // scroll the page when the pointer is near the top or bottom edge
  drag.scrollTimer = setInterval(autoScroll, 16);
  updateDropTarget();
}

function autoScroll() {
  const edge = 80;
  let speed = 0;
  if (drag.y < edge) speed = -Math.ceil((edge - drag.y) / 6);
  else if (drag.y > window.innerHeight - edge) speed = Math.ceil((drag.y - (window.innerHeight - edge)) / 6);
  if (speed !== 0) {
    window.scrollBy(0, speed);
    updateDropTarget();
  }
}

// The blocks directly inside a list (not the "Add" row)
function blocksOf(list) {
  return [...list.children].filter((child) => child.classList.contains("block"));
}

// Position in a list: before the first block whose middle is below the pointer.
function indexInList(list, y) {
  const blocks = blocksOf(list);
  const i = blocks.findIndex((b) => {
    const r = b.getBoundingClientRect();
    return y < r.top + r.height / 2;
  });
  return i === -1 ? blocks.length : i;
}

// Finds out where the block would land: { items, index }, or null.
function findDropTarget() {
  const under = document.elementFromPoint(drag.x, drag.y);
  const editor = $("block-editor");
  if (!under || !editor.contains(under)) return null;
  if (drag.li.contains(under)) return null; // a block cannot go inside itself

  const block = under.closest(".block");
  if (block && editor.contains(block)) {
    const { items, index } = blockPlaces.get(block);
    const rect = block.getBoundingClientRect();
    if (items[index].kind === "loop") {
      const inner = block.querySelector(":scope > .block-list");
      const innerRect = inner.getBoundingClientRect();
      if (drag.y < innerRect.top) {
        // over the loop's header: upper half = before the loop, lower half = inside at the top
        const middle = (rect.top + innerRect.top) / 2;
        return drag.y < middle ? { items, index } : { items: items[index].items, index: 0 };
      }
      if (drag.y > innerRect.bottom) return { items, index: index + 1 }; // below: after the loop
      return { items: items[index].items, index: indexInList(inner, drag.y) };
    }
    return drag.y < rect.top + rect.height / 2 ? { items, index } : { items, index: index + 1 };
  }

  // between blocks or over an "Add" row
  const list = under.closest(".block-list");
  if (!list) return null;
  for (const [items, element] of listElements) {
    if (element === list) return { items, index: indexInList(list, drag.y) };
  }
  return null;
}

function updateDropTarget() {
  const target = findDropTarget();
  drag.target = target;
  const line = dropIndicator();
  if (!target) {
    line.hidden = true;
    return;
  }
  // draw the line just above the block at that position (or above the "Add" row)
  const list = listElements.get(target.items);
  const next = blocksOf(list)[target.index] || list.querySelector(":scope > .add-row");
  const listRect = list.getBoundingClientRect();
  const nextRect = next.getBoundingClientRect();
  line.hidden = false;
  line.style.top = `${nextRect.top - 8}px`;
  line.style.left = `${listRect.left}px`;
  line.style.width = `${listRect.width}px`;
}

function endDrag(drop) {
  if (!drag) return;
  clearInterval(drag.scrollTimer);
  drag.cleanup();
  drag.li.classList.remove("dragging");
  document.body.classList.remove("is-dragging");
  dropIndicator().hidden = true;

  const { item, items, index, target } = drag;
  drag = null;
  if (drop && target) {
    moveItem(item, items, index, target.items, target.index);
    justMoved = item;
    changed(true);
  }
}

function numberField(label, value, wholeNumber, setValue) {
  const input = el("input", {
    type: "number",
    value: Number.isFinite(value) ? value : "",
    min: wholeNumber ? 1 : 0.1,
    step: wholeNumber ? 1 : "any",
    inputMode: wholeNumber ? "numeric" : "decimal",
  });
  input.addEventListener("input", () => {
    const v = input.value === "" ? NaN : Number(input.value);
    setValue(v);
    const ok = v > 0 && (!wholeNumber || Number.isInteger(v));
    input.setAttribute("aria-invalid", String(!ok));
    updateStatus();
  });
  return el("label", { className: "field small" }, [el("span", { textContent: label }), input]);
}

// Which session is put in here; below it its length
function sessionField(item) {
  const select = el("select");
  for (const session of otherSessions()) {
    select.append(el("option", { value: session.id, textContent: session.name }));
  }
  if (!knownSession(item.sessionId)) {
    // the chosen session was deleted (maybe on another device)
    select.prepend(el("option", { value: item.sessionId, textContent: `Missing: ${sessionName(item)}` }));
  }
  select.value = item.sessionId;
  const info = el("span", { className: "hint session-length" });
  const showLength = () => {
    const session = knownSession(item.sessionId);
    info.textContent = session ? describeItems(session.items, session.id) : "";
  };
  showLength();
  select.addEventListener("change", () => {
    const session = knownSession(select.value);
    item.sessionId = select.value;
    if (session) item.name = session.name;
    showLength();
    updateStatus();
  });
  return el("label", { className: "field" }, [
    el("span", { textContent: "Session (stays linked: changes to it show up here)" }),
    select,
    info,
  ]);
}

// The time of a timed interval: seconds ("90"), m:ss ("1:30") or h:mm:ss ("1:00:00")
function timeField(item) {
  const input = el("input", {
    type: "text",
    value: Number.isFinite(item.seconds) ? timeToText(item.seconds) : "",
    autocomplete: "off", // a normal keyboard: number keyboards have no ":"
    spellcheck: false,
  });
  input.addEventListener("input", () => {
    const v = parseSeconds(input.value.trim());
    item.seconds = v === null ? NaN : v;
    input.setAttribute("aria-invalid", String(!(item.seconds > 0)));
    updateStatus();
  });
  return el("label", { className: "field small" }, [
    el("span", { textContent: "Time (s or m:ss)" }),
    input,
  ]);
}

// A loop's name is shown while running, e.g. "Warm-up 2 / 10". Empty = "Round".
function loopNameField(item) {
  const input = el("input", {
    type: "text",
    value: item.name || "",
    placeholder: DEFAULT_LOOP_NAME,
    autocomplete: "off",
  });
  input.addEventListener("input", () => {
    const name = input.value.trim();
    if (name) item.name = name;
    else delete item.name;
    updateStatus();
  });
  return el("label", { className: "field names-field" }, [
    el("span", { textContent: `Loop name (empty = "${DEFAULT_LOOP_NAME}")` }),
    input,
  ]);
}

function namesField(item, inLoop) {
  const showList = inLoop || item.names.length > 1;
  const group = el("div", { className: "field names-field" });
  group.setAttribute("role", "group");
  const heading = el("span", { textContent: showList ? "Names (one per round)" : "Name" });
  group.append(heading);

  item.names.forEach((name, i) => {
    const input = el("input", { type: "text", value: name, className: "name-input", autocomplete: "off" });
    input.setAttribute("aria-label", showList ? `Name for round ${i + 1}` : "Name");
    input.addEventListener("input", () => {
      item.names[i] = input.value;
      updateStatus();
    });
    const row = el("div", { className: "name-row" }, [input]);
    if (item.names.length > 1) {
      row.append(iconButton("✕", `Remove name ${i + 1}`, "remove-name", false, () => {
        item.names.splice(i, 1);
        focusTarget = { item, nameIndex: Math.max(0, i - 1) };
        changed(true);
      }));
    }
    group.append(row);
  });

  if (showList) {
    const add = el("button", { type: "button", className: "add-button", textContent: "+ Add name" });
    add.addEventListener("click", () => {
      item.names.push("");
      focusTarget = { item, nameIndex: item.names.length - 1 };
      changed(true);
    });
    group.append(add);
  }
  return group;
}

function skipLastField(item) {
  const checkbox = el("input", { type: "checkbox", checked: Boolean(item.skipLast) });
  checkbox.addEventListener("change", () => {
    if (checkbox.checked) item.skipLast = true;
    else delete item.skipLast;
    updateStatus();
  });
  return el("label", { className: "check-field" }, [checkbox, el("span", { textContent: "Skip in last round" })]);
}

// ===================== Connect the buttons =====================

$("btn-editor-save").addEventListener("click", save);
$("btn-editor-cancel").addEventListener("click", cancel);
$("tab-blocks").addEventListener("click", () => switchTo("blocks"));
$("tab-code").addEventListener("click", () => switchTo("code"));
$("code-input").addEventListener("input", onCodeInput);
$("editor-name").addEventListener("input", () => {
  draft.name = $("editor-name").value;
  $("editor-name").setAttribute("aria-invalid", String(Boolean(nameProblem())));
  updateStatus();
});

// arrow keys move between the two tabs (usual keyboard behaviour for tabs)
for (const tab of [$("tab-blocks"), $("tab-code")]) {
  tab.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      switchTo(mode === "blocks" ? "code" : "blocks");
    }
  });
}
