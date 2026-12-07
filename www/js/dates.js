// Small helpers for calendar days.
//
// A day is written as text "YYYY-MM-DD" (e.g. "2026-12-07"), in the user's local time.
// Calculations use UTC internally, so summer/winter time changes do not break them.

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// Date object (local time) -> "YYYY-MM-DD"
export function toDayString(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function today() {
  return toDayString(new Date());
}

// "YYYY-MM-DD" -> number of days since 1970-01-01
function dayNumber(day) {
  const [y, m, d] = day.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

function fromDayNumber(n) {
  const date = new Date(n * 86400000);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(day, count) {
  return fromDayNumber(dayNumber(day) + count);
}

// How many days from `a` to `b` (negative when b is before a)
export function daysBetween(a, b) {
  return dayNumber(b) - dayNumber(a);
}

// 1 = Monday ... 7 = Sunday
export function weekdayOf(day) {
  // 1970-01-01 was a Thursday (= 4)
  return ((((dayNumber(day) + 3) % 7) + 7) % 7) + 1;
}

export function isValidDay(text) {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && fromDayNumber(dayNumber(text)) === text;
}

// e.g. "Monday, 7 December" (in the user's language format)
export function formatDay(day, options = { weekday: "long", day: "numeric", month: "long" }) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, options);
}
