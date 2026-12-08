// The short text code for sessions, in both directions:
//   itemsToCode(items)  session -> text
//   codeToItems(text)   text -> session (with helpful error messages)
//
// Example:
//   10 Get ready                 # timed interval: seconds (or m:ss, h:mm:ss) + name
//   8x {                         # loop (without a name: shown as "Round 2 / 8")
//   3x Set {                     # loop with a name: shown as "Set 2 / 3"
//     20 [Push-ups, Squats]      # list of names: next name every round
//     10 Rest !last              # option: skipped in the last round
//   }
//   b 10 push-ups                # button interval
//   breath 1.5 1.5 30 Breathe    # breathing: in, out, number of breaths, name
//
// Rules:
// - one item per line, a loop starts with "Nx {" or "Nx Name {" and ends with "}"
// - "#" starts a comment (at the start of a line or after a space)
// - names with special characters ( , [ ] # ! ) can be put in "double quotes"
// - options start with "!" and go at the end of a line (or after "}" for a loop)
// - another session inside this one: "session Warm-up" (JSON { kind: "session", sessionId };
//   it stays linked: changing "Warm-up" changes it everywhere)

import { buildSteps } from "./steps.js";
import { knownSession, knownSessions } from "./db.js";
import { sameName } from "./names.js";

// ===================== Default names =====================

export const DEFAULT_NAMES = {
  time: "Interval",
  button: "Press when done",
  breath: "Breathe",
};

// ===================== Session -> text =====================

// Puts a name in quotes if it could be misread.
function quoteIfNeeded(name, inList, isLoopName = false) {
  const risky =
    name !== name.trim() ||
    /^["\[]/.test(name) ||
    /(^|\s)[#!]/.test(name) ||
    (inList && /[,\]]/.test(name)) ||
    (isLoopName && /[{}]/.test(name));
  return risky ? `"${name}"` : name;
}

// One name -> Work, several names -> [Push-ups, Squats]
function namesToCode(names) {
  if (names.length === 1) return quoteIfNeeded(names[0], false);
  return "[" + names.map((n) => quoteIfNeeded(n, true)).join(", ") + "]";
}

// Options written at the end of a line, e.g. " !last"
function optionsToCode(item) {
  return item.skipLast ? " !last" : "";
}

export function itemsToCode(items, indent = "") {
  const lines = [];
  for (const item of items) {
    const names = item.names ? namesToCode(item.names) : "";
    if (item.kind === "time") {
      lines.push(`${indent}${timeToText(item.seconds)} ${names}${optionsToCode(item)}`);
    } else if (item.kind === "button") {
      lines.push(`${indent}b ${names}${optionsToCode(item)}`);
    } else if (item.kind === "breath") {
      lines.push(
        `${indent}breath ${item.inhale} ${item.exhale} ${item.cycles} ${names}${optionsToCode(item)}`
      );
    } else if (item.kind === "session") {
      lines.push(`${indent}session ${quoteIfNeeded(sessionName(item), false)}${optionsToCode(item)}`);
    } else if (item.kind === "loop") {
      const loopName = item.name ? " " + quoteIfNeeded(item.name, false, true) : "";
      lines.push(`${indent}${item.times}x${loopName} {`);
      if (item.items.length > 0) lines.push(itemsToCode(item.items, indent + "  "));
      lines.push(`${indent}}${optionsToCode(item)}`);
    }
  }
  return lines.join("\n");
}

// ===================== Text -> session =====================

export class CodeError extends Error {
  constructor(line, message) {
    super(`Line ${line}: ${message}`);
    this.line = line;
  }
}

// Removes a "#" comment, but not a "#" inside "quotes" or inside a word (like "Set#2").
function stripComment(text) {
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') inQuotes = !inQuotes;
    if (ch === "#" && !inQuotes && (i === 0 || /\s/.test(text[i - 1]))) {
      return text.slice(0, i);
    }
  }
  return text;
}

// Reads options like "!last" at the end of a line.
// Returns { rest: text before the options, options: { skipLast: true } }
function takeOptions(text, line) {
  const options = {};
  let rest = text;
  let match;
  while ((match = rest.match(/(^|\s)!(\S*)\s*$/))) {
    const word = match[2];
    // a "!" inside "quotes" is part of a name, not an option
    const quotesBefore = rest.slice(0, match.index).split('"').length - 1;
    if (word.includes('"') || quotesBefore % 2 === 1) break;
    if (word === "last") {
      options.skipLast = true;
    } else {
      throw new CodeError(line, `Unknown option "!${word}". Known options: !last`);
    }
    rest = rest.slice(0, match.index);
  }
  return { rest: rest.trim(), options };
}

// "[Push-ups, "Rest, then squats"]" -> ["Push-ups", "Rest, then squats"]
function parseList(inner, line) {
  // 1. split at commas that are not inside quotes
  const parts = [];
  let current = "";
  let inQuotes = false;
  for (const ch of inner) {
    if (ch === '"') inQuotes = !inQuotes;
    if (ch === "," && !inQuotes) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (inQuotes) throw new CodeError(line, 'A quote (") is not closed.');
  parts.push(current);

  // 2. remove the quotes (text inside quotes is kept exactly as written)
  const names = parts.map((part) => {
    const text = part.trim();
    return text.length >= 2 && text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1) : text;
  });
  if (names.some((n) => n === "")) {
    throw new CodeError(line, "There is an empty name in the list [ ].");
  }
  return names;
}

function parseNames(text, kind, line) {
  if (text === "") return [DEFAULT_NAMES[kind]];
  if (text.startsWith("[")) {
    if (!text.endsWith("]")) throw new CodeError(line, 'A list must end with "]".');
    return parseList(text.slice(1, -1), line);
  }
  if (text.startsWith('"')) {
    if (!text.endsWith('"') || text.length < 2) {
      throw new CodeError(line, 'A quote (") is not closed.');
    }
    return [text.slice(1, -1)];
  }
  return [text];
}

// "90" -> 90, "1:30" -> 90, "1:00:00" -> 3600, "2.5" -> 2.5, anything else -> null
export function parseSeconds(text) {
  let m = text.match(/^(\d+):([0-5]\d):([0-5]\d)$/);
  if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  m = text.match(/^(\d+):([0-5]\d)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = text.match(/^\d+(\.\d+)?$/);
  if (m) return Number(text);
  return null;
}

// How a time is written in the code and the block editor:
// below a minute in seconds ("45", "2.5"), then m:ss ("1:30", "20:00"), then h:mm:ss ("1:00:00")
export function timeToText(seconds) {
  if (seconds < 60 || !Number.isInteger(seconds)) return String(seconds);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

// The current name of a session inside a session (it may have been renamed since);
// for one that is gone completely, the name it had when it was added
export function sessionName(item) {
  const session = knownSession(item.sessionId, true); // a deleted one still has its name
  return session ? session.name : item.name || "?";
}

const EXAMPLES = '"20 Work", "b 10 push-ups", "breath 1.5 1.5 30 Breathe", "8x {" or "}"';

function parseInterval(text, line) {
  const { rest, options } = takeOptions(text, line);
  let m;

  // button interval: b Name
  if ((m = rest.match(/^b(?:\s+(.*))?$/))) {
    return { kind: "button", names: parseNames(m[1] || "", "button", line), ...options };
  }

  // another session: session Name
  if ((m = rest.match(/^session(?:\s+(.*))?$/))) {
    const name = m[1] ? parseNames(m[1], "session", line)[0] : "";
    if (!name) throw new CodeError(line, 'Write the name of the session, e.g. "session Warm-up".');
    const session = knownSessions().find((s) => sameName(s.name, name));
    if (!session) throw new CodeError(line, `There is no session called "${name}".`);
    return { kind: "session", sessionId: session.id, name: session.name, ...options };
  }

  // breathing: breath IN OUT CYCLES Name
  if (/^breath(\s|$)/.test(rest)) {
    m = rest.match(/^breath\s+(\S+)\s+(\S+)\s+(\S+)(?:\s+(.*))?$/);
    if (!m) {
      throw new CodeError(line, 'Breathing needs 3 numbers, e.g. "breath 1.5 1.5 30 Breathe".');
    }
    const [inhale, exhale, cycles] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (!(inhale > 0) || !(exhale > 0)) {
      throw new CodeError(line, "Breathing in and out must be numbers above 0, e.g. 1.5");
    }
    if (!Number.isInteger(cycles) || cycles < 1) {
      throw new CodeError(line, "The number of breaths must be a whole number, e.g. 30");
    }
    return {
      kind: "breath",
      inhale,
      exhale,
      cycles,
      names: parseNames(m[4] || "", "breath", line),
      ...options,
    };
  }

  // timed interval: SECONDS Name   (seconds can also be m:ss or h:mm:ss)
  m = rest.match(/^(\S+)(?:\s+(.*))?$/);
  const seconds = m ? parseSeconds(m[1]) : null;
  if (seconds !== null) {
    if (seconds <= 0) throw new CodeError(line, "The time must be more than 0 seconds.");
    return { kind: "time", seconds, names: parseNames(m[2] || "", "time", line), ...options };
  }

  throw new CodeError(line, `I don't understand this line. Examples: ${EXAMPLES}`);
}

export function codeToItems(code) {
  const root = { items: [], line: 0 };
  const stack = [root]; // the loops that are open right now

  code.split(/\r?\n/).forEach((rawLine, i) => {
    const line = i + 1;
    const text = stripComment(rawLine).trim();
    if (text === "") return;
    const current = stack[stack.length - 1];

    // end of a loop: "}" (maybe with options)
    if (text.startsWith("}")) {
      if (stack.length === 1) throw new CodeError(line, 'This "}" has no loop to close.');
      const { rest, options } = takeOptions(text.slice(1), line);
      if (rest !== "") throw new CodeError(line, 'After "}" only options like "!last" are allowed.');
      const closed = stack.pop();
      if (closed.loop.items.length === 0) {
        throw new CodeError(closed.line, "This loop is empty. Put at least one interval inside.");
      }
      Object.assign(closed.loop, options);
      return;
    }

    // start of a loop: "8x {" or with a name "3x Set {"
    let m = text.match(/^(\d+)x(?:\s+(.*?))?\s*\{$/i);
    if (m) {
      const times = Number(m[1]);
      if (times < 1) throw new CodeError(line, "A loop must repeat at least 1 time.");
      const loop = { kind: "loop", times, items: [] };
      if (m[2]) loop.name = parseNames(m[2], "loop", line)[0];
      current.items.push(loop);
      stack.push({ items: loop.items, loop, line });
      return;
    }
    if (/^\d+x(\s|\{|$)/i.test(text)) {
      throw new CodeError(line, 'A loop is written like "8x {" or "8x Name {" (the "{" on the same line).');
    }

    current.items.push(parseInterval(text, line));
  });

  if (stack.length > 1) {
    const open = stack[stack.length - 1];
    throw new CodeError(open.line, 'This loop is never closed. Add a line with "}".');
  }
  return root.items;
}

// ===================== Checks =====================

// Checks a session's items (used for the block editor and before saving).
// Returns an error message, or null when everything is fine.
// sessionId: the session the items belong to (it may not contain itself).
export function findProblem(items, where = "", sessionId = null) {
  if (items.length === 0) {
    return where ? `${where} is empty.` : "The session is empty. Add at least one interval.";
  }
  for (const item of items) {
    if (item.kind === "session") {
      const session = knownSession(item.sessionId);
      if (!session) {
        return `The session "${sessionName(item)}" inside this one is missing (deleted). Remove it or choose another one.`;
      }
      if (sessionId && (session.id === sessionId || containsSession(session.items, sessionId))) {
        return `"${session.name}" contains this session itself, so it would never end. Choose another one.`;
      }
      continue;
    }
    if (item.kind === "loop") {
      if (!Number.isInteger(item.times) || item.times < 1) {
        return "A loop must repeat a whole number of times (1 or more).";
      }
      const inner = findProblem(item.items, "A loop", sessionId);
      if (inner) return inner;
      continue;
    }
    if (item.kind === "time" && Number.isNaN(item.seconds)) {
      return `"${item.names[0]}": write the time as seconds (90), m:ss (1:30) or h:mm:ss (1:00:00).`;
    }
    if (item.kind === "time" && !(item.seconds > 0)) {
      return `"${item.names[0]}": the time must be more than 0 seconds.`;
    }
    if (item.kind === "breath") {
      if (!(item.inhale > 0) || !(item.exhale > 0)) {
        return `"${item.names[0]}": breathing in and out must be more than 0 seconds.`;
      }
      if (!Number.isInteger(item.cycles) || item.cycles < 1) {
        return `"${item.names[0]}": the number of breaths must be a whole number.`;
      }
    }
    if (item.names.some((n) => n.trim() === "")) {
      return "Every interval needs a name.";
    }
  }
  return null;
}

// ===================== Summary =====================

// Does a list of items contain the session with this id (also deeper inside)?
export function containsSession(items, id, seen = new Set()) {
  for (const item of items) {
    if (item.kind === "loop" && containsSession(item.items, id, seen)) return true;
    if (item.kind === "session") {
      if (item.sessionId === id) return true;
      const inner = knownSession(item.sessionId);
      if (inner && !seen.has(inner.id)) {
        seen.add(inner.id);
        if (containsSession(inner.items, id, seen)) return true;
      }
    }
  }
  return false;
}

// Total length in seconds (button intervals are not counted, their length is unknown)
// and the number of button intervals.
// Uses the same step list as the timer, so options like "!last" are counted correctly.
export function summarize(items, sessionId = null) {
  let seconds = 0;
  let buttons = 0;
  for (const step of buildSteps(items, sessionId)) {
    if (step.duration === null) buttons += 1;
    else seconds += step.duration;
  }
  return { seconds, buttons };
}

export function formatDuration(totalSeconds) {
  if (totalSeconds >= 3600) {
    // e.g. "1 h", "1 h 5 min" (seconds are left out)
    const hours = Math.floor(totalSeconds / 3600);
    const rest = Math.floor((totalSeconds % 3600) / 60);
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.round(totalSeconds % 60);
  if (minutes === 0) return `${seconds} s`;
  if (seconds === 0) return `${minutes} min`;
  return `${minutes} min ${seconds} s`;
}

// e.g. "15 min 40 s" or "8 min + 5 button steps"
export function describeItems(items, sessionId = null) {
  const { seconds, buttons } = summarize(items, sessionId);
  let text = formatDuration(seconds);
  if (buttons > 0) text += ` + ${buttons} button step${buttons > 1 ? "s" : ""}`;
  return text;
}
