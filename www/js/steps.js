// Turns a session (with loops) into a simple flat list of steps that the timer plays
// one after another.
//
// Example:  10 Get ready
//           2x { 20 [Push-ups, Squats]  10 Rest }
// becomes:  Get ready (10 s), Push-ups (20 s), Rest (10 s), Squats (20 s), Rest (10 s)
//
// Loops can be inside loops (as deep as you like), e.g. 3 Tabata sets:
//           3x { 8x { 20 Work  10 Rest !last }  120 Long rest !last }
//
// Every step looks like this:
//   { kind: "time" | "button" | "breath",
//     name: "Push-ups",
//     duration: 20,           // seconds, null for button steps (length unknown)
//     inhale, exhale, cycles, // only for breath steps
//     loops: [ { name: "Set", round: 2, rounds: 3 }, { name: "Round", round: 5, rounds: 8 } ] }
//                             // the loops this step is in, outermost first ([] outside a loop)

// Name of a loop without its own name (shown as "Round 2 / 8")
export const DEFAULT_LOOP_NAME = "Round";

// The loop that directly contains an item (the innermost one), or null.
function innermost(loops) {
  return loops.length > 0 ? loops[loops.length - 1] : null;
}

// Inside a loop, round 1 uses the 1st name, round 2 the 2nd name, ...
// (counted in the innermost loop). When the list is used up, it starts again from the 1st name.
function pickName(names, loops) {
  const loop = innermost(loops);
  if (loop === null) return names[0];
  return names[(loop.round - 1) % names.length];
}

// "!last": the item is left out in the last round of the loop that directly contains it
function isSkipped(item, loops) {
  const loop = innermost(loops);
  return Boolean(item.skipLast) && loop !== null && loop.round === loop.rounds;
}

function addItems(items, loops, steps) {
  for (const item of items) {
    if (isSkipped(item, loops)) continue;

    if (item.kind === "loop") {
      for (let r = 1; r <= item.times; r++) {
        const loop = { name: item.name || DEFAULT_LOOP_NAME, round: r, rounds: item.times };
        addItems(item.items, [...loops, loop], steps);
      }
      continue;
    }

    const step = { kind: item.kind, name: pickName(item.names, loops), loops };

    if (item.kind === "time") {
      step.duration = item.seconds;
    } else if (item.kind === "button") {
      step.duration = null;
    } else if (item.kind === "breath") {
      step.inhale = item.inhale;
      step.exhale = item.exhale;
      step.cycles = item.cycles;
      step.duration = (item.inhale + item.exhale) * item.cycles;
    }
    steps.push(step);
  }
}

export function buildSteps(items) {
  const steps = [];
  addItems(items, [], steps);
  return steps;
}
