// The calendar page: a month view that shows for each day which sessions are
// planned (from the active training plans), done, or missed.
// Select a day to see its details below the month (and start open sessions from there).
//
// Keyboard: arrow keys move between days, Page Up / Page Down change the month.

import { getAllPlans, getAllSessions, getAllCompletions } from "./db.js";
import { unitFor, planStatus, fixedDays } from "./plan.js";
import { addDays, today, weekdayOf, formatDay, WEEKDAYS } from "./dates.js";
import { startSession } from "./run-screen.js";

const $ = (id) => document.getElementById(id);

function el(tag, props = {}, children = []) {
  const element = document.createElement(tag);
  Object.assign(element, props);
  element.append(...children);
  return element;
}

// Data loaded from the database (renderCalendar loads it, draw() only uses it)
let plans = [];
let sessionById = new Map();
let completions = [];
let statusCache = new Map(); // "planId|unitStart" -> planStatus result

let selectedDay = null; // "YYYY-MM-DD"
let viewMonth = null;   // first day of the shown month, "YYYY-MM-01"

// ===================== What happens on a day =====================

// The status of a plan unit, as far as it is known today
function unitStatus(plan, unit, todayDay) {
  const key = plan.id + "|" + unit.start;
  if (!statusCache.has(key)) {
    const asOf = unit.end < todayDay ? unit.end : todayDay;
    statusCache.set(key, planStatus(plan, asOf, completions));
  }
  return statusCache.get(key);
}

// Everything to show for one day:
//   [ { type: "fixed", state: "done" | "planned" | "missed", session, plan, time, entryDay },
//     { type: "done", completion } ]   // finished sessions not belonging to a fixed entry that day
function itemsForDay(day) {
  const todayDay = today();
  const items = [];

  for (const plan of plans) {
    const unit = unitFor(plan, day);
    if (!unit) continue;
    const entries = plan.entries.filter(
      (e) => e.kind === "fixed" && fixedDays(e).includes(unit.dayNumber)
    );
    if (entries.length === 0) continue;
    // a unit in the future: everything is just planned
    const status = unit.start > todayDay ? null : unitStatus(plan, unit, todayDay);
    for (const entry of entries) {
      const session = sessionById.get(entry.sessionId);
      if (!session) continue;
      let state = status ? status.fixed.find((f) => f.entry === entry && f.dayNumber === unit.dayNumber).state : "upcoming";
      if (state === "today" && day < todayDay) state = "missed"; // last day of a past unit
      if (state === "today" || state === "upcoming") state = "planned";
      items.push({ type: "fixed", state, session, plan, time: entry.time, entryDay: day, unit });
    }
  }
  items.sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));

  // finished sessions on this day; one per "done" fixed entry of the same session is
  // already shown by that entry
  const used = new Map();
  for (const item of items) {
    if (item.state === "done") used.set(item.session.id, (used.get(item.session.id) || 0) + 1);
  }
  for (const completion of completions.filter((c) => c.day === day)) {
    const left = used.get(completion.sessionId) || 0;
    if (left > 0) {
      used.set(completion.sessionId, left - 1);
      continue;
    }
    items.push({ type: "done", completion });
  }
  return items;
}

const STATE_TEXT = { done: "done", planned: "planned", missed: "missed" };
const STATE_SYMBOL = { done: "✓", planned: "●", missed: "✕" };

function itemState(item) {
  return item.type === "done" ? "done" : item.state;
}

function itemName(item) {
  return item.type === "done" ? item.completion.sessionName : item.session.name;
}

// ===================== Drawing =====================

export async function renderCalendar() {
  const [allPlans, sessions, allCompletions] = await Promise.all([
    getAllPlans(),
    getAllSessions(),
    getAllCompletions(),
  ]);
  plans = allPlans.filter((p) => !p.deleted && p.active);
  sessionById = new Map(sessions.filter((s) => !s.deleted).map((s) => [s.id, s]));
  completions = allCompletions;
  statusCache = new Map();
  if (!selectedDay) selectDay(today());
  draw();
}

function selectDay(day) {
  selectedDay = day;
  viewMonth = day.slice(0, 8) + "01";
}

function monthTitle(firstDay) {
  return formatDay(firstDay, { month: "long", year: "numeric" });
}

function draw(focusSelected = false) {
  const todayDay = today();
  $("cal-month").textContent = monthTitle(viewMonth);

  const grid = $("cal-grid");
  grid.innerHTML = "";
  for (const name of WEEKDAYS) {
    grid.append(el("div", { className: "cal-weekday", textContent: name.slice(0, 3) }));
  }

  // start on the Monday on or before the 1st, end on the Sunday on or after the last day
  let day = addDays(viewMonth, -(weekdayOf(viewMonth) - 1));
  const nextMonth = addDays(viewMonth, 32).slice(0, 8) + "01";
  const lastDay = addDays(nextMonth, -1);
  const end = addDays(lastDay, 7 - weekdayOf(lastDay));

  for (; day <= end; day = addDays(day, 1)) {
    grid.append(dayCell(day, todayDay));
  }

  drawDetail();
  if (focusSelected) grid.querySelector(".cal-day.selected").focus();
}

function dayCell(day, todayDay) {
  const items = itemsForDay(day);
  const inMonth = day.slice(0, 7) === viewMonth.slice(0, 7);
  const button = el("button", { type: "button", className: "cal-day" });
  if (!inMonth) button.classList.add("other-month");
  if (day === todayDay) button.classList.add("is-today");
  if (day === selectedDay) button.classList.add("selected");
  button.tabIndex = day === selectedDay ? 0 : -1; // arrow keys move between days
  button.dataset.day = day;
  button.setAttribute("aria-pressed", String(day === selectedDay));

  // e.g. "Monday, 7 December, today: 1 done, 1 planned"
  const counts = {};
  for (const item of items) counts[itemState(item)] = (counts[itemState(item)] || 0) + 1;
  const summary = Object.entries(counts).map(([state, n]) => `${n} ${STATE_TEXT[state]}`).join(", ");
  button.setAttribute(
    "aria-label",
    formatDay(day) + (day === todayDay ? ", today" : "") + (summary ? ": " + summary : ": nothing planned")
  );

  button.append(el("span", { className: "cal-num", textContent: String(Number(day.slice(8))) }));
  const pills = el("span", { className: "cal-items" });
  pills.setAttribute("aria-hidden", "true");
  const MAX = 3;
  for (const item of items.slice(0, MAX)) {
    const state = itemState(item);
    pills.append(el("span", { className: `pill ${state}`, textContent: `${STATE_SYMBOL[state]} ${itemName(item)}` }));
  }
  if (items.length > MAX) pills.append(el("span", { className: "pill more", textContent: `+${items.length - MAX}` }));
  button.append(pills);

  button.addEventListener("click", () => {
    selectedDay = day;
    if (!inMonth) viewMonth = day.slice(0, 8) + "01";
    draw(true);
  });
  return button;
}

// ----- details of the selected day -----

function startButton(session, label) {
  const button = el("button", { type: "button", className: "big-button primary", textContent: "▶ Start" });
  button.setAttribute("aria-label", `Start ${label}`);
  button.addEventListener("click", () =>
    startSession(session, async () => {
      await renderCalendar();
      $("cal-grid").querySelector(".cal-day.selected").focus();
    })
  );
  return button;
}

function drawDetail() {
  const todayDay = today();
  const detail = $("cal-detail");
  detail.innerHTML = "";
  detail.append(el("h3", { textContent: formatDay(selectedDay) + (selectedDay === todayDay ? " (today)" : "") }));

  const items = itemsForDay(selectedDay);
  const list = el("ul", { className: "cal-detail-list" });
  if (items.length === 0) list.append(el("li", { className: "empty-hint", textContent: "Nothing planned or done on this day." }));

  for (const item of items) {
    const state = itemState(item);
    const li = el("li", { className: `cal-entry ${state}` });
    if (item.type === "done") {
      const c = item.completion;
      const time = new Date(c.finishedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
      li.append(el("span", { textContent: `✓ ${c.sessionName} – done at ${time}` }));
    } else {
      const time = item.time ? item.time + " · " : "";
      li.append(el("span", { textContent: `${STATE_SYMBOL[state]} ${time}${item.session.name} – ${STATE_TEXT[state]} (${item.plan.name})` }));
      // open sessions can be started: today's, and missed ones whose unit is not over yet
      const canStart =
        (state === "planned" && selectedDay === todayDay) ||
        (state === "missed" && item.unit.end >= todayDay);
      if (canStart) li.append(startButton(item.session, item.session.name));
    }
    list.append(li);
  }
  detail.append(list);

  // flexible sessions of the unit that contains this day
  const flexLines = [];
  for (const plan of plans) {
    const unit = unitFor(plan, selectedDay);
    if (!unit || unit.start > todayDay) continue;
    const status = unitStatus(plan, unit, todayDay);
    for (const { entry, done } of status.flexible) {
      const session = sessionById.get(entry.sessionId);
      if (!session) continue;
      // e.g. "Morning Routine: 1 of 2 done (7 Dec – 13 Dec, Summer plan)"
      const short = { day: "numeric", month: "short" };
      const period = `${formatDay(unit.start, short)} – ${formatDay(unit.end, short)}`;
      const li = el("li", { className: "cal-entry flexible" }, [
        el("span", { textContent: `${session.name}: ${done} of ${entry.count} done (${period}, ${plan.name})` }),
      ]);
      if (done < entry.count && unit.end >= todayDay) li.append(startButton(session, session.name));
      flexLines.push(li);
    }
  }
  if (flexLines.length > 0) {
    detail.append(el("h4", { textContent: "Flexible sessions" }), el("ul", { className: "cal-detail-list" }, flexLines));
  }
}

// ===================== Navigation =====================

function changeMonth(step) {
  // keep the same day number if possible (e.g. 31 -> last day of a shorter month)
  const target = addDays(viewMonth, step > 0 ? 32 : -1).slice(0, 8) + "01";
  const dayNumber = Number(selectedDay.slice(8));
  let day = target;
  for (let i = 1; i < dayNumber; i++) {
    const next = addDays(day, 1);
    if (next.slice(0, 7) !== target.slice(0, 7)) break;
    day = next;
  }
  selectDay(day);
}

$("cal-prev").addEventListener("click", () => { changeMonth(-1); draw(); });
$("cal-next").addEventListener("click", () => { changeMonth(1); draw(); });
$("cal-today").addEventListener("click", () => { selectDay(today()); draw(true); });

$("cal-grid").addEventListener("keydown", (e) => {
  const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  if (e.key in moves) {
    selectDay(addDays(selectedDay, moves[e.key]));
  } else if (e.key === "PageUp" || e.key === "PageDown") {
    changeMonth(e.key === "PageUp" ? -1 : 1);
  } else if (e.key === "Home" || e.key === "End") {
    // start / end of the week
    const offset = e.key === "Home" ? 1 - weekdayOf(selectedDay) : 7 - weekdayOf(selectedDay);
    selectDay(addDays(selectedDay, offset));
  } else {
    return;
  }
  e.preventDefault();
  draw(true);
});
