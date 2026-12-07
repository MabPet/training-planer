// Session names must be unique, so sessions can be told apart (e.g. when choosing one
// for a training plan). "HIIT", "hiit" and " HIIT " count as the same name.

import { getAllSessions } from "./db.js";

export function sameName(a, b) {
  return a.trim().localeCompare(b.trim(), undefined, { sensitivity: "base" }) === 0;
}

// Names of all other sessions (not deleted, not the one with id `exceptId`)
export async function otherSessionNames(exceptId = null) {
  return (await getAllSessions())
    .filter((s) => !s.deleted && s.id !== exceptId)
    .map((s) => s.name);
}

export function isNameTaken(name, takenNames) {
  return takenNames.some((taken) => sameName(taken, name));
}

// A free name for a copy: "HIIT (copy)", then "HIIT (copy 2)", "HIIT (copy 3)", ...
export function copyName(name, takenNames) {
  let candidate = `${name} (copy)`;
  for (let i = 2; isNameTaken(candidate, takenNames); i++) candidate = `${name} (copy ${i})`;
  return candidate;
}
