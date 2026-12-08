# Training Planer

## Vision
Creating training plans and using them across all operating systems and devices. There is a powerful tool to create interval timers (e.g. for HIIT sessions), meditation sessions, strength training sessions, breathing exercise sessions. Inclusive to people with hearing or visual impairments. A all in one, easy to use, cross-platform and low weigh app.

Open source (license: GPL-3.0). Free, no ads, no tracking, no accounts.
The full license text is in LICENSE (official GPL-3.0 text). The project is a git
repository (branch main); .gitignore excludes OS/editor files and later build output.

## Platforms
One shared web codebase in `www/`, packaged three ways:
1. Offline web app (PWA) for any browser, hosted on GitHub Pages
2. Android app with Capacitor (must be accepted by F-Droid)
3. Desktop app with Tauri (Windows, macOS, Linux)
All app code lives in `www/`. The `android/` and `src-tauri/` folders only hold packaging.

## Technical rules
- Plain HTML, CSS and JavaScript (ES modules). No frameworks, no build step.
- Works 100% offline. No CDNs, no external fonts, no network requests at all.
- No analytics, no Google services, no Firebase. Only dependencies with a FOSS license.
- Ask me before adding any dependency, and explain why it is needed.


## Offline web app (PWA)
- Hosted on GitHub Pages: https://mabpet.github.io/training-planer/ (repo MabPet/training-planer).
  `.github/workflows/pages.yml` uploads `www/` as it is on every push to main
  (official actions/* only, no build). Pages source must be "GitHub Actions".
- `www/manifest.webmanifest` (name, icons, standalone) and `www/sw.js` (service worker).
- Cache strategy "cache first, update all or nothing" (decided, replaced stale while
  revalidate, which could mix old and new modules in one start): the app is always served
  from the cache (network only for files not cached yet). After load, app.js messages the
  service worker, which downloads ALL files (fetch cache "no-cache") into memory and only
  then replaces the cache (and deletes files no longer used). Offline / 5xx = nothing
  changes. Updates show at the next start. No version number to bump.
- The files are found by following references: index.html (src/href), JS imports
  (from / import "…" / import("…")), CSS url(), manifest icons; plus the files the page
  loaded (performance entries, sent by app.js). So new files need no list update.
  404s are skipped (a misread reference must not block updates); the start page must exist.
- Registered only for http(s) pages (not needed in the Capacitor / Tauri apps).
- Icons: www/icons (blue square with the white stopwatch of the Sessions tile; drawn once with
  a Python/Pillow script, not part of the project).

## Storage and sync
- IndexedDB is the main storage. The app always works without a sync folder.
- Optional "sync folder" (desktop app, Android app, Chrome/Edge):
  the user picks a folder, the app writes one JSON file per session and training plan
  e.g. session/<id>.json.
- Each session has a unique id and an updatedAt timestamp.
  When the same program differs, the newer version wins.
- Deleted sessions keep a small file with "deleted": true,
  otherwise another device brings them back.
- Ignore Syncthing conflict files (*.sync-conflict-*) and show a hint instead.
- Read the folder at app start and when the app comes back to the foreground.
- Built (sync.js), step 1: sessions and plans. Browser: File System Access API
  (showDirectoryPicker, Chrome/Edge); the folder handle is kept in IndexedDB meta
  "syncFolder". Without permission after a restart the Settings page shows "Allow and sync"
  (requestPermission needs a click). db.js putSession/putPlan send "local-data-changed"
  (not for saves with source "sync"); sync.js syncs 1 s later. After the sync changed local
  data it sends "sync-changed-data" and app.js redraws the open page.
  Files whose name is not "<id>.json" of the id inside, or that do not parse, are skipped
  and listed in Settings, like *.sync-conflict-* files.
  Example sessions have updatedAt 0, so any edit / delete from another device wins.
- Step 2 (built): completion/<id>.json (completions never change: only missing ones are
  copied both ways) and session-order.json { ids, updatedAt } (meta "sessionOrder" +
  "sessionOrderUpdatedAt", db.js getSessionOrder / putSessionOrder; newer wins).
- Step 3 (built): calendar file (ics.js) training-planer.ics, written by sync.js into the
  sync folder after each sync (only when the text changed; DTSTAMP = today, so it changes at
  most once a day otherwise), and "Save calendar file" in Settings (download, any browser).
  Same rules as the Calendar page (dayReader() in plan.js is shared by both): active plans,
  last 4 weeks + next 8 weeks; fixed = "Name" / "✓ Name" / "✕ Name (missed)" at their time
  (length = session length, at least 15 min) or all-day; other completions at the time done;
  flexible = one all-day entry on the first day of each unit ("Flexible (Plan): HIIT 1/2").
  Fixed UIDs (planId-entryId-day, completion id, planId-flexible-unitStart), floating local
  times, read-only. Users subscribe to it via a Nextcloud share link (Nextcloud Calendar,
  DAVx⁵ / ICSx⁵ → Etar, Google "From URL"). No CalDAV writing (would need network + passwords).
- Next: Android (Capacitor) and Tauri need their own folder access (keep the folder
  functions in sync.js small and replaceable).

## Features (version 1)
- Create, edit, delete and duplicate different types of sessions
- A training plan unit consists of multiple sessions that are set flexible in time (2 HIIT sessions) or strict (the date or even the time of a specific session will be set)
- A training plan unit is usually 7 day long (can be changed) and will repeat after, start date (YYYY-MM-DD) or weekday (for 7 day repetition)
- There will be a calendar showing when each session has to be done
- statistics about session completion will be saved (decided: no statistics page for now;
  seeing done / missed sessions on Home and in the Calendar is enough)
- there are different types of intervals: standard time intervals (e.g. next interval begins after 30s), button intervals (next interval begins after the press of a button, e.g. do 10 push-ups and press the button), breathing interval   
- A session is build from intervals and loops of intervals added which are written in the chronological order
- Sessions can be created in a short text code or a clean UI with blocks
- the first interval value gives the type of interval (time in seconds, b, time for breathing in, time for breathing out, number of cycles), intervals also have a string or a list of strings (displayed string changes for every loop cycle to the next string in the list if an interval is inside a loop)
- A button interval counts UP (shows how long it took) until the button is pressed
- Session code syntax: always prefer the shortest, simplest style that works.
  One item per line, loops with `Nx { ... }`. Draft:
  ```
  5 Preparation                 # timed interval: seconds + name
  8x {                          # loop 8 times
    20 [Push-ups, Squats]       # list of names: next name each loop cycle
    10 Rest !last               # !last = skipped in the last round of its loop
  }
  b 10 push-ups                 # button interval
  breath 1.5 1.5 30 Breathe     # breathing: in, out, cycles, name
  ```
  Options go at the end of a line and start with `!` (only `!last` for now; more can be added
  the same way). In JSON `!last` is `"skipLast": true`. "Last round" means the last round of
  the loop the interval is directly in. In the block UI it will be a checkbox
  "Skip in last round", shown only for intervals inside a loop.
- Loops can be inside loops, as deep as needed, e.g. 3 Tabata sets with a 2 minute rest:
  `3x { 8x { 20 Work  10 Rest !last }  120 Long rest !last }`.
  A whole loop can also have `!last` (written after its closing `}`).
  Name lists switch with the rounds of the innermost loop.
  The running screen shows all loop levels, outer first: "Round 2 / 3 › 5 / 8".
- Loops can have a name: `10x Warm-up {` (JSON `"name": "Warm-up"`), shown as "Warm-up 2 / 10".
  Without a name the default "Round" is used. With nested loops each level shows its own name
  ("Set 2 / 3 › Round 5 / 8"); a name equal to the one before is not repeated ("Round 2 / 3 › 5 / 8").
- More code rules: time can be seconds, m:ss (`1:30`) or h:mm:ss (`1:00:00`); the code and
  the block editor's "Time" field write times below a minute in seconds, then m:ss / h:mm:ss; `#` starts a comment (at line start
  or after a space); names may be left out (defaults: "Interval", "Press when done", "Breathe");
  names with `, [ ] # !` go in "double quotes". Errors are shown with their line number.
- Editor: one screen with two tabs, Blocks and Code, that edit the same session JSON.
  Switching to Blocks or saving is only possible when the code has no mistakes.
  Blocks: + Timed / Button / Breathing / Loop / Session, each block has move up/down, duplicate, delete.
  Cancel with changes asks "Discard your changes?".
- Sessions inside sessions (decided): `session Warm-up` (JSON { kind: "session", sessionId,
  name } – name is only a fallback for display; options like `!last` work). It stays linked:
  changing "Warm-up" changes every session that uses it. Works inside loops. In the steps it is
  a level without rounds ({ name, session: true }): the running screen shows
  "Round 1 / 3 › Warm-up › Warm 2 / 2"; name lists and !last inside it follow only its own loops.
  Name in code matched like session names (names.js sameName); a rename shows up everywhere.
  A session may not contain itself (also not deeper): the editor shows an error.
  Deleting a used session warns ("It is used in …"); a missing one is left out when running and
  the editor shows an error until it is removed or replaced.
  db.js keeps all sessions in memory (knownSession / knownSessions), so steps.js and
  session-code.js can find them without waiting; buildSteps / summarize / describeItems /
  findProblem take the session's own id.
- Drag and drop in the block editor (pointer events, so mouse, touch and pen work): grab the ⠿
  handle, a line shows the drop place, blocks can go into and out of loops (lower half of a
  loop's header = top of that loop), a loop moves with everything inside it, Esc cancels,
  the page scrolls near the screen edges. A block cannot be dropped inside itself.
- Keyboard alternative: ↑ / ↓ also move blocks into and out of loops (↑ on the first block of
  a loop moves it out above the loop; ↑ below a loop moves it in at the end; ↓ the same way).
  Moving a block to the top level removes its "Skip in last round".
- Home page (index.html opens on it): "Today" = big start buttons for the sessions the training
  plan sets for today (with time if set); "This week" = loosely planned sessions still open this
  week; a menu with Sessions, Training plan, Calendar. Filled by getDueSessions() in plan.js
  (without an active plan the home page shows a hint). Sessions done today show a ✓.
- Training plans (decided):
  - Several plans can be active at the same time; Home shows all active plans together.
  - Plan JSON: { id, name, updatedAt, deleted, active, unitDays,
    start: { type: "weekday", weekday: 1..7 } (unit = 7 days) or { type: "date", date },
    entries: [ { id, kind: "fixed", sessionId, days: [1..unitDays, ...], time: "HH:MM" | null },
               { id, kind: "flexible", sessionId, count } ] }.
    One fixed entry can have several days (chosen with day toggles and "Every day" in the
    plan editor). Old plans with a single "day" are still read (fixedDays() in plan.js).
    Days are stored as "YYYY-MM-DD" text in local time (dates.js).
  - "Done": a session counts when the Finished screen appears. If it was ended early by
    jumping to the end (▶| / held ▶▶|), the Finished screen asks "Count it as done?".
    Each finish is saved in the IndexedDB store "completions":
    { id, sessionId, sessionName, day, finishedAt, seconds, endedEarly } (also for statistics).
  - Completions are matched to a plan by session id and day: each day of a fixed entry is
    done by a completion on that day; a missed day can be caught up by a later completion
    in the same unit; the rest count for flexible entries.
    So a missed fixed session stays open ("This week", "missed on Wednesday") until the unit ends.
  - Deleting a plan keeps a tombstone ({ deleted: true }) like sessions.
  - Plans store createdOn ("YYYY-MM-DD", set on first save). Weekly plans start in the week
    of createdOn, so earlier weeks are not shown as missed. Date plans start on their start date.
- Calendar (calendar.js): month view, weeks start on Monday. Each day shows its fixed plan
  sessions as done / planned / missed (same matching as Home) plus finished sessions that are
  not part of a fixed entry that day. Symbols and colours: ✓ green done, ● blue planned,
  ✕ red missed (symbols, so it does not rely on colour alone). Phones: coloured dots only.
  Selecting a day shows details below, with Start for today's open sessions and for missed
  ones whose unit is not over, and the flexible progress of that day's unit.
  Keyboard: arrows move days (roving tabindex), Page Up/Down month, Home/End week.
- Pages use the address hash: `#/` home, `#/sessions`, `#/plan`, `#/calendar`, `#/settings`, so the back
  button works. The editors, the running screen and dialogs are not pages: they add a
  history entry when they open (back-button.js), so the back button (browser, Android)
  closes them instead of leaving the page: editors = Cancel (asks "Discard your changes?"),
  running screen = pause + "Stop this session? It will not count as done.", finished
  screen = close, dialog = Cancel.
- Session names are unique (names.js; compared without case and outer spaces). The editor
  shows an error and does not save a name that another session has. Duplicate names the copy
  "Name (copy)", "Name (copy 2)", … Sessions that already share a name are not renamed
  automatically; the user has to rename one when editing it.
- Session list: + New session, and on each card Start, Edit, Duplicate, Delete (asks first).
  The order can be changed by dragging a card's ⠿ handle or with its ↑ ↓ buttons.
  The order is saved as a list of ids in IndexedDB meta ("sessionOrder"), not in the
  sessions themselves (so reordering does not change every session's updatedAt).
  Sessions missing from that list come last, sorted by name. A new session goes to the top
  of the list, a duplicate right below the original. The order is synced as session-order.json.
  The example sessions are copied into IndexedDB on the first start; after that they are
  normal sessions (editable, deletable).
  The syntax must stay extendable: later versions add more lists/strings per interval
  (sounds, images, GIFs, spoken text), so lists `[a, b, c]` must work for any field.
  The code is converted to/from JSON (JSON is what gets stored and synced).
- Running screen: very large countdown, interval name, next interval, progress.
  The countdown shows 45 / 1:30 / 1:00:00; its font size shrinks with the text length
  (CSS --chars, set in run-screen.js) so "10:00" and "1:00:00" fit on phones.
- Sound beeps for the last 3 (changeable) seconds and at each change; vibration on Android.
  Settings "countdown" (on/off, default on) and "countdownSeconds" (1 to 10, default 3).
  Switching the countdown off keeps the beep at each change.
- Settings page (settings.js): settings are saved per device in localStorage (like the theme),
  not synced. Opened with the ⚙ gear button in the top bar, next to the theme button.
- Breathing sound (setting "breathSound", on by default): synthesized with Web Audio
  (filtered noise, no sound files). Inhale: louder and rising pitch; exhale: falling pitch,
  fading. Planned in advance together with the beeps (timer.upcomingBeeps).
- Reading interval names aloud (speech.js, setting "speakNames", off by default; setting
  "voice" = voiceURI or "" for automatic = first English voice): browser speech synthesis,
  only voices installed on the device (localService), never online voices; the voice is
  always set explicitly. Spoken: the interval name at each change (also when skipping while
  paused) and "Finished". Stops on pause and close.
  Android WebView has no speech synthesis: needs a TTS plugin later (ask first, it is a
  dependency). Linux often has no voices.
- Controls while running: only Pause.
- Controls while paused (works like a video player):
  - Play: continue where it was paused
  - `<<|` skip to the beginning of the session
  - `<|` first press: back to the beginning of the current interval;
    pressed again right at the beginning: go to the previous interval
  - `|>` skip to the next interval
  - `|>>` end the session: red button, only works by pressing and holding (long press, 1 s),
    then the "Finished!" screen is shown (Start again / Back to home; it always goes to the Home page).
    There is no separate "end session" button.
- Keep the screen awake while a workout runs
- Light and dark theme

- there will be 4 Sessions predefined to showcase the functionality:
  1. Standard Tabata Interval Training (`10 Get ready`, `8x { 20 Work  10 Rest !last }`)
  1b. Tabata (3 sets): shows loops inside loops
     (`10 Get ready`, `3x Set { 8x { 20 Work  10 Rest !last }  120 Long rest !last }`)
  2. Wim Hof breathing session with 3 cycles. Each cycle: breathing interval (~30 breaths),
     then button interval "Hold" (counts up, press when you breathe again),
     then a 15 s timed interval "Recovery breath hold"
  3. Strength session "Push-ups & squats" (shows button intervals and lists of strings):
     5 rounds alternating "10 push-ups" / "15 squats" (button interval, press when done)
     with a 2 minute pause in between (4 pauses, no pause after the last round).
     Code: `5x { b [10 push-ups, 15 squats]  120 [Rest - squats next, Rest - push-ups next] !last }`

## Later (after two weeks of testing)
Everything here should be possible to implement after the implementation of **version 1**
- own sounds instead of the beeps / breathing sound: it will be possible to add your own sounds saved locally (either a single string to the location or a list of strings when the interval is inside a loop)
- You can also add images or GIFs to intervals (either a single string to the location or a list of strings when the interval is inside a loop) stored locally
- it will also be possible to use audio files, photos and gifs from the internet  
- the exertion level and time of each session is calculated and the workload of the upcoming training plans unit session is calculated (weight or repetitions)
- for now only an English version, but languages will be added
- connection of the calendar with tools like google or proton calendar or synchronized with a personal calendar with e.g. nextcloud
- it will be possible to start playing a music playlist with the start of a session
- Certain values can be recorded for a session. This can be internal values (e.g. meditation time) or external values (e.g. kilometers, exertion level). External values will be inquired from the user at the end of a session.
- Rework of the training plan editor:
    - Training plans are used either for holding a specific level, getting used to a habit or for reaching a goal. Currently, the last point is not considered in the app.
    - You can define variables inside of sessions (e.g. run x kilometers). The value of those variables are defined in the training plan either by adding a fixed value or by adding a function and a starting and target value or target date (e.g. starting value: 5km, ending value: 32km, increase by 5%/(training plan unit))
- Rework of the calendar:
    - 
- Compatibility with iOS and smartwatches
- A dedicated page where people can publish their training plans and sessions. (sharing JSON files should be possible before though)
## Timer accuracy
- Use performance.now() timestamps; never count ticks.
- Schedule beeps in advance with the Web Audio API (AudioContext.currentTime).
- Display updates only redraw; they never change the timer state.
- On returning to the foreground, recalculate and skip to the correct interval.
- In the Android app, a native foreground service handles timing and alerts in the background.

## Design
- Large touch targets
- Readable from 2 metres away during a workout.
- Simple and Clean
- Sharp look: small corner radius (8px big buttons / cards / dialogs, 6px buttons and
  fields, 4px small parts).
- Card buttons: Edit is half the width, Duplicate and Delete a quarter each (less
  important); on phones (≤ 540px) the small ones show only their icon.
- Icons are line SVGs in currentColor (icons.js, menu / top bar icons), never emoji:
  emoji look different on every device (big and coloured on Android).

## How to work with me
I am a beginner (some Python, C#, HTML, CSS). Work in small steps.
After each step, explain in simple words what you changed and how I can test it.
Keep the README up to date.