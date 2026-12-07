// The example sessions that come with the app.
//
// How a session is stored (this is also the JSON format for the sync folder):
//   id         unique id (text)
//   name       name of the session
//   updatedAt  time of the last change (milliseconds since 1970)
//   deleted    true when the session was deleted (needed for sync)
//   items      list of intervals and loops, in the order they happen
//
// Item kinds:
//   { kind: "time",   seconds: 20, names: ["Work"] }
//   { kind: "button", names: ["10 push-ups"] }                  -> counts up until the button is pressed
//   { kind: "breath", inhale: 1.5, exhale: 1.5, cycles: 30, names: ["Breathe"] }
//   { kind: "loop",   times: 8, items: [ ...more items, loops too... ] }
//   { kind: "loop",   times: 3, name: "Set", items: [...] }   -> shown as "Set 2 / 3"
//                                                               (without name: "Round 2 / 3")
//
// "names" is always a list. Inside a loop, cycle 1 shows the 1st name,
// cycle 2 the 2nd name, and so on (it starts again from the 1st when the list is used up).
//
// Options for intervals (left out when not used):
//   skipLast: true   -> "!last" in the code: the interval is skipped in the last round
//                       of its loop (e.g. no rest after the last exercise)

export const presets = [
  {
    id: "preset-tabata",
    name: "Tabata",
    updatedAt: 0,
    deleted: false,
    items: [
      { kind: "time", seconds: 10, names: ["Get ready"] },
      {
        kind: "loop",
        times: 8,
        items: [
          { kind: "time", seconds: 20, names: ["Work"] },
          { kind: "time", seconds: 10, names: ["Rest"], skipLast: true },
        ],
      },
    ],
  },
  {
    // Shows a loop inside a loop: 3 Tabata sets with a 2 minute rest in between
    id: "preset-tabata-3-sets",
    name: "Tabata (3 sets)",
    updatedAt: 0,
    deleted: false,
    items: [
      { kind: "time", seconds: 10, names: ["Get ready"] },
      {
        kind: "loop",
        times: 3,
        name: "Set",
        items: [
          {
            kind: "loop",
            times: 8,
            items: [
              { kind: "time", seconds: 20, names: ["Work"] },
              { kind: "time", seconds: 10, names: ["Rest"], skipLast: true },
            ],
          },
          { kind: "time", seconds: 120, names: ["Long rest"], skipLast: true },
        ],
      },
    ],
  },
  {
    id: "preset-wim-hof",
    name: "Wim Hof breathing (3 rounds)",
    updatedAt: 0,
    deleted: false,
    items: [
      {
        kind: "loop",
        times: 3,
        items: [
          { kind: "breath", inhale: 1.5, exhale: 1.5, cycles: 30, names: ["Breathe"] },
          { kind: "button", names: ["Hold (press when you breathe in)"] },
          { kind: "time", seconds: 15, names: ["Recovery breath hold"] },
        ],
      },
    ],
  },
  {
    id: "preset-strength",
    name: "Push-ups & squats (5 rounds)",
    updatedAt: 0,
    deleted: false,
    items: [
      // The name lists switch every round: push-ups, squats, push-ups, squats, push-ups.
      // "skipLast" leaves out the rest after the 5th round.
      {
        kind: "loop",
        times: 5,
        items: [
          { kind: "button", names: ["10 push-ups", "15 squats"] },
          {
            kind: "time",
            seconds: 120,
            names: ["Rest - squats next", "Rest - push-ups next"],
            skipLast: true,
          },
        ],
      },
    ],
  },
];
