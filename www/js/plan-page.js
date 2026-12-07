// The training plan page (list of plans) and the plan editor.

import { getAllPlans, putPlan, getAllSessions, newId } from "./db.js";
import { newPlan, describePlan, findPlanProblem, dayLabel, unitLength, fixedDays } from "./plan.js";
import { WEEKDAYS, today } from "./dates.js";
import { confirmDialog } from "./dialog.js";
import { openOverlay, closeOverlay } from "./back-button.js";
import { iconText } from "./icons.js";

const $ = (id) => document.getElementById(id);

function el(tag, props = {}, children = []) {
  const element = document.createElement(tag);
  Object.assign(element, props);
  element.append(...children);
  return element;
}

// ===================== List of plans =====================

// focusId: id of a plan whose Edit button gets the keyboard focus afterwards
export async function renderPlanPage(focusId = null) {
  const plans = (await getAllPlans())
    .filter((p) => !p.deleted)
    .sort((a, b) => a.name.localeCompare(b.name));

  const list = $("plan-list");
  list.innerHTML = "";
  if (plans.length === 0) {
    list.append(el("li", {
      className: "empty-hint",
      textContent: 'No training plans yet. Press "+ New plan" to create one.',
    }));
  }
  for (const plan of plans) list.append(renderPlanCard(plan));

  if (focusId) {
    const button = list.querySelector(`[data-plan-id="${focusId}"] .edit-button`);
    if (button) button.focus();
  }
}

function renderPlanCard(plan) {
  const li = el("li", { className: "card" });
  li.dataset.planId = plan.id;

  const active = el("input", { type: "checkbox", checked: plan.active });
  active.addEventListener("change", async () => {
    plan.active = active.checked;
    plan.updatedAt = Date.now();
    await putPlan(plan);
  });

  const edit = el("button", { type: "button", className: "card-button edit-button" });
  iconText(edit, "edit", "Edit");
  edit.setAttribute("aria-label", `Edit ${plan.name}`);
  edit.addEventListener("click", () => openPlanEditor(plan));

  const remove = el("button", { type: "button", className: "card-button small danger-text" });
  iconText(remove, "delete", "Delete");
  remove.setAttribute("aria-label", `Delete ${plan.name}`);
  remove.addEventListener("click", () => deletePlan(plan));

  li.append(
    el("h3", { textContent: plan.name }),
    el("p", { className: "meta", textContent: describePlan(plan) }),
    el("label", { className: "check-field" }, [active, el("span", { textContent: "Active" })]),
    el("div", { className: "card-actions two" }, [edit, remove])
  );
  return li;
}

async function deletePlan(plan) {
  const ok = await confirmDialog(
    `Delete the plan "${plan.name}"? Your sessions and statistics are kept.`,
    "Delete",
    true
  );
  if (!ok) return;
  // keep a small "deleted" entry, so the sync (later) does not bring the plan back
  await putPlan({ id: plan.id, name: plan.name, deleted: true, updatedAt: Date.now() });
  await renderPlanPage();
  $("btn-new-plan").focus();
}

// ===================== Plan editor =====================

let draft = null;
let originalJson = "";
let sessions = []; // sessions to choose from (not deleted), sorted by name

// The back button works like "Cancel" (asks first if something was changed)
let overlay = null;
function catchBackButton() {
  overlay = openOverlay(async () => {
    overlay = null;
    await cancel();
    if (draft) catchBackButton(); // "Discard your changes?" -> Cancel: still editing
  });
}

export async function openPlanEditor(plan) {
  sessions = (await getAllSessions())
    .filter((s) => !s.deleted)
    .sort((a, b) => a.name.localeCompare(b.name));
  draft = plan ? structuredClone(plan) : newPlan();
  // older plans: one "day" per fixed entry -> list of "days"
  for (const entry of draft.entries) {
    if (entry.kind === "fixed" && !Array.isArray(entry.days)) {
      entry.days = fixedDays(entry);
      delete entry.day;
    }
  }
  originalJson = JSON.stringify(draft);

  $("plan-editor-title").textContent = plan ? "Edit plan" : "New plan";
  $("plan-name").value = draft.name;
  $("plan-active").checked = draft.active;
  $("plan-repeat-weekday").checked = draft.start.type === "weekday";
  $("plan-repeat-date").checked = draft.start.type === "date";
  $("plan-weekday").value = String(draft.start.weekday || 1);
  $("plan-start-date").value = draft.start.date || "";
  $("plan-unit-days").value = draft.unitDays;
  renderRepeat();
  renderEntries();

  $("home-screen").hidden = true;
  $("plan-editor-screen").hidden = false;
  window.scrollTo(0, 0);
  $("plan-name").focus();
  catchBackButton();
}

async function closePlanEditor(savedPlan) {
  const open = overlay;
  overlay = null;
  await closeOverlay(open);
  $("plan-editor-screen").hidden = true;
  $("home-screen").hidden = false;
  draft = null;
  renderPlanPage(savedPlan ? savedPlan.id : null);
}

function sessionIds() {
  return new Set(sessions.map((s) => s.id));
}

function updateStatus() {
  const status = $("plan-editor-status");
  const problem = findPlanProblem(draft, sessionIds());
  status.textContent = problem ? "⚠ " + problem : "✓ " + describePlan(draft);
  status.classList.toggle("error", Boolean(problem));
}

async function save() {
  const problem = findPlanProblem(draft, sessionIds());
  if (problem) {
    updateStatus();
    if (draft.name.trim() === "") $("plan-name").focus();
    return;
  }
  draft.name = draft.name.trim();
  // days after the end of a shortened unit are dropped
  for (const entry of draft.entries) {
    if (entry.kind === "fixed") entry.days = entry.days.filter((d) => d <= unitLength(draft));
  }
  draft.updatedAt = Date.now();
  if (!draft.createdOn) draft.createdOn = today();
  await putPlan(draft);
  closePlanEditor(draft);
}

async function cancel() {
  if (JSON.stringify(draft) !== originalJson &&
      !(await confirmDialog("Discard your changes?", "Discard", true))) return;
  closePlanEditor(null);
}

// ---------- "Repeats" ----------

function renderRepeat() {
  const weekly = draft.start.type === "weekday";
  $("plan-weekday-fields").hidden = !weekly;
  $("plan-date-fields").hidden = weekly;
  updateStatus();
}

function setRepeat(type) {
  if (type === "weekday") {
    draft.start = { type: "weekday", weekday: Number($("plan-weekday").value) || 1 };
  } else {
    if (!$("plan-start-date").value) $("plan-start-date").value = today();
    draft.start = { type: "date", date: $("plan-start-date").value };
    draft.unitDays = Number($("plan-unit-days").value) || 7;
  }
  renderRepeat();
  renderEntries(); // the day names change ("Monday" <-> "Day 1")
}

// ---------- Sessions in the plan ----------

function sessionSelect(entry) {
  const select = el("select");
  select.setAttribute("aria-label", "Session");
  if (!sessions.some((s) => s.id === entry.sessionId)) {
    select.append(el("option", { value: "", textContent: entry.sessionId ? "(deleted session)" : "Choose a session…" }));
  }
  for (const session of sessions) {
    select.append(el("option", { value: session.id, textContent: session.name }));
  }
  select.value = sessions.some((s) => s.id === entry.sessionId) ? entry.sessionId : "";
  select.addEventListener("change", () => {
    entry.sessionId = select.value;
    updateStatus();
  });
  return el("label", { className: "field grow" }, [el("span", { textContent: "Session" }), select]);
}

function removeButton(entry, label) {
  const button = el("button", { type: "button", className: "icon-button", textContent: "✕", title: label });
  button.setAttribute("aria-label", label);
  button.addEventListener("click", () => {
    draft.entries = draft.entries.filter((e) => e !== entry);
    renderEntries();
  });
  return button;
}

// One checkbox per day of the unit ("Mon Tue ..." for weekly plans, "1 2 3 ..." otherwise)
function dayChoice(entry) {
  const weekly = draft.start.type === "weekday";
  const length = unitLength(draft);
  const boxes = [];
  const chips = [];
  for (let d = 1; d <= length; d++) {
    const box = el("input", { type: "checkbox", checked: entry.days.includes(d) });
    box.setAttribute("aria-label", dayLabel(draft, d));
    box.addEventListener("change", () => {
      // days after the end of a (shortened) unit are kept until saving
      const hidden = entry.days.filter((d) => d > length);
      entry.days = [...boxes.map((b, i) => (b.checked ? i + 1 : 0)).filter(Boolean), ...hidden];
      updateAll();
    });
    boxes.push(box);
    const text = weekly ? dayLabel(draft, d).slice(0, 3) : String(d);
    chips.push(el("label", { className: "day-chip", title: dayLabel(draft, d) }, [
      box,
      el("span", { textContent: text }),
    ]));
  }

  // "Every day" when no day is chosen, otherwise "Clear days"
  const all = el("button", { type: "button", className: "card-button every-day" });
  function updateAll() {
    const anyDay = entry.days.some((d) => d <= length);
    all.textContent = anyDay ? "Clear days" : "Every day";
    updateStatus();
  }
  all.addEventListener("click", () => {
    const select = !entry.days.some((d) => d <= length);
    boxes.forEach((b) => (b.checked = select));
    entry.days = select ? boxes.map((b, i) => i + 1) : [];
    updateAll();
  });
  updateAll();

  return el("fieldset", { className: "day-choice" }, [
    el("legend", { textContent: "Days" }),
    el("div", { className: "day-chips" }, [...chips, all]),
  ]);
}

function renderFixed(entry) {
  const time = el("input", { type: "time", value: entry.time || "" });
  time.addEventListener("input", () => {
    entry.time = time.value || null;
    updateStatus();
  });

  return el("li", { className: "block block-time plan-row" }, [
    el("div", { className: "block-fields" }, [
      sessionSelect(entry),
      el("label", { className: "field small wide" }, [el("span", { textContent: "Time (optional)" }), time]),
      removeButton(entry, "Remove this session from the plan"),
      dayChoice(entry),
    ]),
  ]);
}

function renderFlexible(entry) {
  const count = el("input", { type: "number", min: 1, step: 1, value: entry.count, inputMode: "numeric" });
  count.addEventListener("input", () => {
    entry.count = count.value === "" ? NaN : Number(count.value);
    count.setAttribute("aria-invalid", String(!(Number.isInteger(entry.count) && entry.count >= 1)));
    updateStatus();
  });
  const unitText = draft.start.type === "weekday" ? "Times per week" : "Times per unit";

  return el("li", { className: "block block-button plan-row" }, [
    el("div", { className: "block-fields" }, [
      sessionSelect(entry),
      el("label", { className: "field small wide" }, [el("span", { textContent: unitText }), count]),
      removeButton(entry, "Remove this session from the plan"),
    ]),
  ]);
}

function renderEntries() {
  const fixedList = $("plan-fixed-list");
  const flexibleList = $("plan-flexible-list");
  fixedList.innerHTML = "";
  flexibleList.innerHTML = "";
  for (const entry of draft.entries) {
    if (entry.kind === "fixed") fixedList.append(renderFixed(entry));
    else flexibleList.append(renderFlexible(entry));
  }
  if (sessions.length === 0) {
    fixedList.append(el("li", { className: "empty-hint", textContent: "Create a session first (Sessions page)." }));
  }
  updateStatus();
}

function addEntry(kind) {
  const entry =
    kind === "fixed"
      ? { id: newId(), kind, sessionId: sessions[0] ? sessions[0].id : "", days: [], time: null }
      : { id: newId(), kind, sessionId: sessions[0] ? sessions[0].id : "", count: 2 };
  draft.entries.push(entry);
  renderEntries();
  // focus the session choice of the new row
  const list = $(kind === "fixed" ? "plan-fixed-list" : "plan-flexible-list");
  const rows = list.querySelectorAll(".plan-row");
  rows[rows.length - 1].querySelector("select").focus();
}

// ===================== Connect the controls =====================

for (let i = 0; i < 7; i++) {
  $("plan-weekday").append(el("option", { value: String(i + 1), textContent: WEEKDAYS[i] }));
}

$("btn-new-plan").addEventListener("click", () => openPlanEditor(null));
$("btn-plan-save").addEventListener("click", save);
$("btn-plan-cancel").addEventListener("click", cancel);
$("btn-add-fixed").addEventListener("click", () => addEntry("fixed"));
$("btn-add-flexible").addEventListener("click", () => addEntry("flexible"));
$("plan-name").addEventListener("input", () => {
  draft.name = $("plan-name").value;
  updateStatus();
});
$("plan-active").addEventListener("change", () => {
  draft.active = $("plan-active").checked;
});
$("plan-repeat-weekday").addEventListener("change", () => setRepeat("weekday"));
$("plan-repeat-date").addEventListener("change", () => setRepeat("date"));
$("plan-weekday").addEventListener("change", () => setRepeat("weekday"));
$("plan-start-date").addEventListener("input", () => {
  draft.start.date = $("plan-start-date").value;
  updateStatus();
});
$("plan-unit-days").addEventListener("input", () => {
  const value = $("plan-unit-days").value;
  draft.unitDays = value === "" ? NaN : Number(value);
  renderEntries(); // more or fewer days to choose from
});
