// The calendar file: your training plan as an iCalendar file (training-planer.ics), the
// standard format every calendar program understands (Google Calendar, Nextcloud, Etar
// with DAVx⁵ / ICSx⁵, Thunderbird, Outlook, …). Calendar programs can only read it:
// changes there do not come back into the app.
//
// It contains the same as the Calendar page, for the last 4 weeks and the next 8 weeks:
//   - sessions on fixed days: "Tabata" (planned), "✓ Tabata" (done), "✕ Tabata (missed)",
//     with their time, or as an all-day entry when the plan has no time
//   - finished sessions that are not part of a fixed entry: "✓ Tabata" at the time it was done
//   - flexible sessions: one all-day entry on the first day of each unit (week),
//     e.g. "Flexible (Summer plan): HIIT 2×" or, once started, "HIIT 1/2"
//
// The file is written into the sync folder (sync.js) and can be saved with
// "Save calendar file" on the Settings page.
//
// Every entry has a fixed UID, so calendar programs update an entry instead of adding
// it twice. Times have no time zone ("floating"): 18:00 stays 18:00 where you are.

import { getAllPlans, getAllSessions, getAllCompletions } from "./db.js";
import { dayReader, unitFor } from "./plan.js";
import { addDays, today } from "./dates.js";
import { summarize, describeItems } from "./session-code.js";

export const CALENDAR_FILE = "training-planer.ics";

const DAYS_BEFORE = 28; // 4 weeks back
const DAYS_AFTER = 56;  // 8 weeks ahead (today included)

// ---------- iCalendar text helpers ----------

// Commas, semicolons, backslashes and line breaks must be escaped in text values
function escapeText(text) {
  return String(text)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

// Lines may be at most 75 bytes long; longer ones continue on the next line after a space
function fold(line) {
  const encoder = new TextEncoder();
  const parts = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      parts.push(current);
      current = " ";
      bytes = 1;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n");
}

const pad = (n) => String(n).padStart(2, "0");

// "2026-12-08" -> "20261208"
const icsDay = (day) => day.replace(/-/g, "");

// Date object -> "20261208T183000" (local time, no time zone)
function icsLocalTime(date) {
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `T${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

// "2026-12-08" + "18:30" -> Date object (local time)
function localDate(day, time) {
  const [y, m, d] = day.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min);
}

// One VEVENT. start / end: { day } for all-day entries, or { date } (a Date object)
function event({ uid, stamp, start, end, summary, description }) {
  const lines = ["BEGIN:VEVENT", `UID:${uid}@training-planer`, `DTSTAMP:${stamp}`];
  if (start.day) {
    lines.push(`DTSTART;VALUE=DATE:${icsDay(start.day)}`, `DTEND;VALUE=DATE:${icsDay(end.day)}`);
  } else {
    lines.push(`DTSTART:${icsLocalTime(start.date)}`, `DTEND:${icsLocalTime(end.date)}`);
  }
  lines.push(`SUMMARY:${escapeText(summary)}`);
  if (description) lines.push(`DESCRIPTION:${escapeText(description)}`);
  lines.push("TRANSP:TRANSPARENT", "END:VEVENT"); // TRANSPARENT: does not block "busy" time
  return lines;
}

// How long a planned session takes in the calendar: its length, at least 15 minutes
// (button intervals have no known length)
function plannedMinutes(session) {
  const { seconds } = summarize(session.items, session.id);
  return Math.max(15, Math.ceil(seconds / 60));
}

// ---------- The file ----------

const TITLE = {
  planned: (name) => name,
  done: (name) => `✓ ${name}`,
  missed: (name) => `✕ ${name} (missed)`,
};

// The whole file as text
export async function calendarFileText() {
  const [allPlans, sessions, completions] = await Promise.all([
    getAllPlans(),
    getAllSessions(),
    getAllCompletions(),
  ]);
  const plans = allPlans.filter((p) => !p.deleted && p.active);
  const sessionById = new Map(sessions.filter((s) => !s.deleted).map((s) => [s.id, s]));
  const todayDay = today();
  const reader = dayReader(plans, sessionById, completions, todayDay);

  // changes once a day, so the file stays the same when nothing else changed
  const stamp = `${icsDay(todayDay)}T000000Z`;
  const first = addDays(todayDay, -DAYS_BEFORE);
  const last = addDays(todayDay, DAYS_AFTER - 1);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Training Planer//Training Planer//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Training Planer",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];

  for (let day = first; day <= last; day = addDays(day, 1)) {
    for (const item of reader.itemsForDay(day)) {
      if (item.type === "fixed") {
        const { session, plan, entry, time, state } = item;
        const start = time ? { date: localDate(day, time) } : { day };
        const end = time
          ? { date: new Date(start.date.getTime() + plannedMinutes(session) * 60000) }
          : { day: addDays(day, 1) };
        lines.push(...event({
          uid: `${plan.id}-${entry.id}-${day}`,
          stamp, start, end,
          summary: TITLE[state](session.name),
          description: `Training plan: ${plan.name}\n${describeItems(session.items, session.id)}`,
        }));
      } else {
        const c = item.completion;
        const endDate = new Date(c.finishedAt);
        const startDate = new Date(c.finishedAt - (c.seconds || 0) * 1000);
        lines.push(...event({
          uid: c.id,
          stamp,
          start: { date: startDate },
          end: { date: endDate },
          summary: TITLE.done(c.sessionName),
          description: "Done with Training Planer",
        }));
      }
    }

    // flexible sessions: one entry on the first day of each unit
    // (the unit that was already running on the first day of the file starts that day)
    for (const plan of plans) {
      const flexible = plan.entries.filter((e) => e.kind === "flexible" && sessionById.has(e.sessionId));
      if (flexible.length === 0) continue;
      const unit = unitFor(plan, day);
      if (!unit || (unit.start !== day && day !== first)) continue;
      lines.push(...flexibleEvent(plan, unit, day, flexible, sessionById, reader, todayDay, stamp));
    }
  }

  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

function flexibleEvent(plan, unit, day, entries, sessionById, reader, todayDay, stamp) {
  const started = unit.start <= todayDay;
  const status = started ? reader.unitStatus(plan, unit) : null;
  let allDone = true;
  const parts = entries.map((entry) => {
    const name = sessionById.get(entry.sessionId).name;
    if (!status) {
      allDone = false;
      return `${name} ${entry.count}×`;
    }
    const { done } = status.flexible.find((f) => f.entry === entry);
    if (done < entry.count) allDone = false;
    return `${name} ${done}/${entry.count}`;
  });
  let prefix = "";
  if (started && allDone) prefix = "✓ ";
  else if (started && unit.end < todayDay) prefix = "✕ ";

  const period = plan.start.type === "weekday" ? "this week" : `until ${unit.end}`;
  return event({
    uid: `${plan.id}-flexible-${unit.start}`,
    stamp,
    start: { day },
    end: { day: addDays(day, 1) },
    summary: `${prefix}Flexible (${plan.name}): ${parts.join(", ")}`,
    description: `Do these any day ${period}:\n` + parts.join("\n"),
  });
}

// "Save calendar file": downloads the file (works in every browser)
export async function downloadCalendarFile() {
  const blob = new Blob([await calendarFileText()], { type: "text/calendar" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = CALENDAR_FILE;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
