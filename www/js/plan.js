// Training plans: which sessions to do when.
//
// How a plan is stored (also the JSON for the sync folder later, plan/<id>.json):
//   {
//     id, name, updatedAt, deleted,
//     active: true,              // several plans can be active at the same time
//     createdOn: "2026-12-07",   // day the plan was first saved; weekly plans start that week
//     unitDays: 7,               // length of one plan unit; the unit repeats forever
//     start: { type: "weekday", weekday: 1 }    // every week, unit starts on Monday (1..7)
//         or { type: "date", date: "2026-12-07" } // units start on this date, then every unitDays
//     entries: [
//       { id, kind: "fixed",    sessionId, days: [1, 3, 5], time: "18:00" } // days 1..unitDays, time optional (null)
//       { id, kind: "flexible", sessionId, count: 2 }               // 2 times somewhere in the unit
//     ]
//   }
//
// A session counts as done when it was finished (see "completions" in db.js).
// Completions are matched to the plan by session and day:
// - a fixed entry is done on each of its days by a completion on that day; a missed day
//   can still be caught up later in the same unit (it stays open until the unit ends),
// - the remaining completions of that session in the unit count for flexible entries.

import { getAllPlans, getAllSessions, getAllCompletions, newId } from "./db.js";
import { addDays, daysBetween, weekdayOf, WEEKDAYS, toDayString, isValidDay } from "./dates.js";

export function newPlan() {
  return {
    id: newId(),
    name: "",
    updatedAt: 0,
    deleted: false,
    active: true,
    unitDays: 7,
    start: { type: "weekday", weekday: 1 },
    entries: [],
  };
}

// The days (1..unitDays) of a fixed entry. Plans saved before several days were
// possible have a single "day" instead of "days".
export function fixedDays(entry) {
  if (Array.isArray(entry.days)) return entry.days;
  return entry.day ? [entry.day] : [];
}

export function unitLength(plan) {
  return plan.start.type === "weekday" ? 7 : plan.unitDays;
}

// The plan unit that contains `day`: { start, end, dayNumber } or null (plan not started yet)
export function unitFor(plan, day) {
  let start;
  if (plan.start.type === "weekday") {
    const back = (weekdayOf(day) - plan.start.weekday + 7) % 7;
    start = addDays(day, -back);
    // weeks that ended before the plan was created do not count
    if (plan.createdOn && addDays(start, 6) < plan.createdOn) return null;
  } else {
    const diff = daysBetween(plan.start.date, day);
    if (diff < 0) return null;
    start = addDays(plan.start.date, Math.floor(diff / plan.unitDays) * plan.unitDays);
  }
  return {
    start,
    end: addDays(start, unitLength(plan) - 1),
    dayNumber: daysBetween(start, day) + 1,
  };
}

// "Wednesday" for weekly plans, "Day 3" for other plans
export function dayLabel(plan, dayNumber) {
  if (plan.start.type === "weekday") {
    return WEEKDAYS[(plan.start.weekday - 1 + dayNumber - 1) % 7];
  }
  return `Day ${dayNumber}`;
}

// What is done and open in the plan unit that contains `day`.
// Returns null if the plan has not started yet, otherwise:
//   { unit,
//     fixed:    [ { entry, dayNumber, day: "YYYY-MM-DD", state: "done" | "today" | "missed" | "upcoming" } ],
//               (one item per day of each fixed entry)
//     flexible: [ { entry, done: 1, open: 1 } ] }
export function planStatus(plan, day, completions) {
  const unit = unitFor(plan, day);
  if (!unit) return null;

  // completions in this unit (up to `day`), per session, oldest first
  const pools = new Map();
  completions
    .filter((c) => c.day >= unit.start && c.day <= day)
    .sort((a, b) => a.day.localeCompare(b.day) || a.finishedAt - b.finishedAt)
    .forEach((c) => {
      if (!pools.has(c.sessionId)) pools.set(c.sessionId, []);
      pools.get(c.sessionId).push(c);
    });
  const poolOf = (sessionId) => pools.get(sessionId) || [];

  // one "slot" per day of each fixed entry
  const fixed = [];
  for (const entry of plan.entries.filter((e) => e.kind === "fixed")) {
    for (const dayNumber of fixedDays(entry)) {
      fixed.push({ entry, dayNumber, day: addDays(unit.start, dayNumber - 1), state: null });
    }
  }
  fixed.sort((a, b) => a.dayNumber - b.dayNumber || (a.entry.time || "").localeCompare(b.entry.time || ""));

  // 1. a session finished on the slot's own day
  for (const slot of fixed) {
    if (slot.dayNumber > unit.dayNumber) {
      slot.state = "upcoming";
      continue;
    }
    const pool = poolOf(slot.entry.sessionId);
    const match = pool.findIndex((c) => c.day === slot.day);
    if (match !== -1) {
      pool.splice(match, 1);
      slot.state = "done";
    }
  }
  // 2. a missed slot can still be caught up later in the unit
  for (const slot of fixed) {
    if (slot.state) continue;
    const pool = poolOf(slot.entry.sessionId);
    const match = pool.findIndex((c) => c.day > slot.day);
    if (match !== -1) {
      pool.splice(match, 1);
      slot.state = "done";
    } else {
      slot.state = slot.dayNumber === unit.dayNumber ? "today" : "missed";
    }
  }

  const flexible = plan.entries
    .filter((e) => e.kind === "flexible")
    .map((entry) => {
      const pool = poolOf(entry.sessionId);
      const done = Math.min(pool.length, entry.count);
      pool.splice(0, done);
      return { entry, done, open: entry.count - done };
    });

  return { unit, fixed, flexible };
}

// What happens on each day, for the calendar page and the calendar file (ics.js).
// plans: the active plans, sessionById: Map of the sessions that are not deleted.
//   reader.itemsForDay(day) ->
//     [ { type: "fixed", state: "done" | "planned" | "missed", session, plan, entry, time, unit },
//       { type: "done", completion } ]  // finished sessions not belonging to a fixed entry that day
//   reader.unitStatus(plan, unit) -> planStatus() of that unit, as far as it is known today
export function dayReader(plans, sessionById, completions, todayDay) {
  const cache = new Map(); // "planId|unitStart" -> planStatus result

  function unitStatus(plan, unit) {
    const key = plan.id + "|" + unit.start;
    if (!cache.has(key)) {
      const asOf = unit.end < todayDay ? unit.end : todayDay;
      cache.set(key, planStatus(plan, asOf, completions));
    }
    return cache.get(key);
  }

  function itemsForDay(day) {
    const items = [];
    for (const plan of plans) {
      const unit = unitFor(plan, day);
      if (!unit) continue;
      const entries = plan.entries.filter(
        (e) => e.kind === "fixed" && fixedDays(e).includes(unit.dayNumber)
      );
      if (entries.length === 0) continue;
      // a unit in the future: everything is just planned
      const status = unit.start > todayDay ? null : unitStatus(plan, unit);
      for (const entry of entries) {
        const session = sessionById.get(entry.sessionId);
        if (!session) continue;
        let state = status
          ? status.fixed.find((f) => f.entry === entry && f.dayNumber === unit.dayNumber).state
          : "upcoming";
        if (state === "today" && day < todayDay) state = "missed"; // last day of a past unit
        if (state === "today" || state === "upcoming") state = "planned";
        items.push({ type: "fixed", state, session, plan, entry, time: entry.time, unit });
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

  return { itemsForDay, unitStatus };
}

// For the home page: which sessions are due today, and which are still open this unit.
//   {
//     plansExist, hasPlan,                                    // any plans / any active plan
//     today: [ { session, plan, time, done } ],               // fixed for today
//     week:  [ { session, plan, missedDay } |                 // fixed, missed earlier in the unit
//              { session, plan, open, count } ],              // flexible, still open
//   }
export async function getDueSessions(date) {
  const day = toDayString(date);
  const [plans, sessions, completions] = await Promise.all([
    getAllPlans(),
    getAllSessions(),
    getAllCompletions(),
  ]);
  const existing = plans.filter((p) => !p.deleted);
  const active = existing.filter((p) => p.active);
  const sessionById = new Map(sessions.filter((s) => !s.deleted).map((s) => [s.id, s]));

  const today = [];
  const week = [];
  for (const plan of active) {
    const status = planStatus(plan, day, completions);
    if (!status) continue;
    for (const { entry, dayNumber, day: entryDay, state } of status.fixed) {
      const session = sessionById.get(entry.sessionId);
      if (!session) continue; // the session was deleted
      if (state === "today") today.push({ session, plan, time: entry.time, done: false });
      if (state === "done" && entryDay === day) today.push({ session, plan, time: entry.time, done: true });
      if (state === "missed") week.push({ session, plan, missedDay: dayLabel(plan, dayNumber) });
    }
    for (const { entry, open } of status.flexible) {
      const session = sessionById.get(entry.sessionId);
      if (session && open > 0) week.push({ session, plan, open, count: entry.count });
    }
  }
  // open ones first, then by time (sessions without a time last)
  today.sort((a, b) => a.done - b.done || (a.time || "99").localeCompare(b.time || "99"));
  return { plansExist: existing.length > 0, hasPlan: active.length > 0, today, week };
}

// ---------- Text and checks for the plan page ----------

export function describePlan(plan) {
  const repeat =
    plan.start.type === "weekday"
      ? `Every week, starts on ${WEEKDAYS[plan.start.weekday - 1]}`
      : `Every ${plan.unitDays} days from ${plan.start.date}`;
  const fixed = plan.entries
    .filter((e) => e.kind === "fixed")
    .reduce((sum, e) => sum + fixedDays(e).length, 0);
  const flexible = plan.entries
    .filter((e) => e.kind === "flexible")
    .reduce((sum, e) => sum + e.count, 0);
  const parts = [];
  if (fixed) parts.push(`${fixed} on fixed days`);
  if (flexible) parts.push(`${flexible} flexible`);
  return `${repeat} · ${parts.join(", ") || "no sessions yet"}`;
}

// Returns an error message, or null when the plan is fine.
export function findPlanProblem(plan, sessionIds) {
  if (plan.name.trim() === "") return "Please give the plan a name.";
  if (plan.start.type === "date") {
    if (!isValidDay(plan.start.date || "")) return "Please choose a start date.";
    if (!Number.isInteger(plan.unitDays) || plan.unitDays < 1 || plan.unitDays > 366) {
      return "The unit length must be a whole number of days (1 to 366).";
    }
  }
  if (plan.entries.length === 0) return "Add at least one session to the plan.";
  for (const entry of plan.entries) {
    if (!sessionIds.has(entry.sessionId)) return "Please choose a session for every row.";
    if (entry.kind === "fixed") {
      const days = fixedDays(entry).filter((d) => d >= 1 && d <= unitLength(plan));
      if (days.length === 0) return "Please choose at least one day for every fixed session.";
    }
    if (entry.kind === "flexible" && (!Number.isInteger(entry.count) || entry.count < 1)) {
      return "How often a flexible session is done must be a whole number (1 or more).";
    }
  }
  return null;
}
