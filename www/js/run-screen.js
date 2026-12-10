// The running screen: shows the timer and handles the buttons.
//
// The drawing part (redraw) only READS the timer. All changes to the timer
// happen in the button handlers.

import { buildSteps } from "./steps.js";
import { Timer } from "./timer.js";
import { unlockAudio, beepNow, planBeeps, cancelBeeps } from "./sound.js";
import { getSetting } from "./settings.js";
import { speak, stopSpeaking, chosenVoice } from "./speech.js";
import { putCompletion, newId } from "./db.js";
import { today } from "./dates.js";
import { openOverlay, closeOverlay } from "./back-button.js";
import { confirmDialog } from "./dialog.js";
import { isAndroidApp, callNative, usesDesktopCommands, callDesktop } from "./native.js";

const HOLD_TO_END_MS = 1000; // how long the ▶▶| button must be held to end the session

const $ = (id) => document.getElementById(id);

let session = null;
let timer = null;
let frameRequest = null;
let lastShownIndex = -1;
let wakeLock = null;
let onCloseCallback = null;

// About the current run, to save it as "done" when it is finished:
//   startedAt   when Start was pressed (Date.now())
//   endedEarly  true when the end was reached by jumping (▶| or ▶▶|), not by playing
//   handled     true once the finish was saved (or the question was shown)
let run = null;

function newRun() {
  return { startedAt: Date.now(), endedEarly: false, handled: false };
}

// ---------- Opening and closing ----------

// The back button: a finished session just closes; a running one pauses and asks first
let overlay = null;
function catchBackButton() {
  overlay = openOverlay(async () => {
    overlay = null;
    if (!timer) return;
    if (timer.isFinished(performance.now())) {
      close();
      return;
    }
    if (timer.running) pause();
    const stop = await confirmDialog("Stop this session? It will not count as done.", "Stop", true);
    if (stop) close();
    else if (timer) catchBackButton(); // keep going (paused)
  });
}

export function startSession(theSession, onClose) {
  session = theSession;
  onCloseCallback = onClose;
  timer = new Timer(buildSteps(session.items, session.id));
  lastShownIndex = -1;
  run = newRun();
  showFinishMessage(null);

  if (document.activeElement) document.activeElement.blur(); // the Start button is now hidden
  $("home-screen").hidden = true;
  $("run-screen").hidden = false;
  $("run-session-name").textContent = session.name;

  unlockAudio(); // allowed here because the user just pressed "Start"
  requestWakeLock();
  play();

  if (frameRequest === null) frameRequest = requestAnimationFrame(redrawLoop);
  catchBackButton();
}

async function close() {
  const open = overlay;
  overlay = null;
  await closeOverlay(open);
  cancelBeeps();
  stopSpeaking();
  cancelAnimationFrame(frameRequest);
  frameRequest = null;
  releaseWakeLock();
  timer = null;
  updateNative();
  $("run-screen").hidden = true;
  $("home-screen").hidden = false;
  if (onCloseCallback) onCloseCallback();
}

// ---------- Actions (these change the timer) ----------

// countdown beeps in the last seconds (Settings page); 0 = no countdown beeps
function countdownSeconds() {
  return getSetting("countdown") ? getSetting("countdownSeconds") : 0;
}

function replanBeeps() {
  planBeeps(timer.upcomingBeeps(performance.now(), countdownSeconds(), getSetting("breathSound")));
  updateNative();
}

// ---------- Android app: the timer with the screen off ----------
//
// While the running screen is open, the app's TimerService (TimerService.java) shows a
// notification with the current interval. While the page cannot be seen (screen off,
// another app), the service plays the beeps, vibrates and reads the names aloud, because
// the page is not running then. Called after every change of the timer and when the page
// is hidden or shown again.
// When the page starts, no session is open (e.g. after Android closed the page)
if (isAndroidApp) callNative("Timer", "stop").catch(() => {});

function updateNative() {
  if (!isAndroidApp) return;
  const now = performance.now();
  if (!timer || timer.isFinished(now)) {
    callNative("Timer", "stop").catch(() => {});
    return;
  }
  const pos = timer.positionAt(now);
  const steps = timer.steps;
  const step = steps[pos.index];
  // the same beeps as the page plans (without the breathing sound)
  const events = timer.upcomingBeeps(now, countdownSeconds()).map((beep) => {
    const next = steps[beep.index];
    return {
      in: Math.max(0, Math.round(beep.at - now)),
      type: beep.type,
      name: next ? next.name : "",
      duration: next ? next.duration : null,
    };
  });
  callNative("Timer", "update", {
    title: session.name,
    name: step.name,
    running: timer.running,
    elapsed: pos.elapsed,
    duration: step.duration,
    events,
    background: document.visibilityState === "hidden",
    speak: getSetting("speakNames"),
    voice: chosenVoice(),
  }).catch(() => {});
}

function play() {
  const now = performance.now();
  const pos = timer.positionAt(now);
  if (pos.finished) return;
  timer.play(now);
  // beep when a step starts from its very beginning
  if (pos.elapsed === 0) beepNow("change");
  replanBeeps();
  // keyboard users: move the focus to the Pause button
  redraw();
  $("btn-pause").focus();
}

function pause() {
  timer.pause(performance.now());
  cancelBeeps();
  stopSpeaking();
  updateNative();
  // keyboard users: move the focus from the (now hidden) Pause button to Play
  redraw();
  $("btn-play").focus();
}

function pressDone() {
  if (timer.pressButton(performance.now())) {
    const pos = timer.positionAt(performance.now());
    beepNow(pos.finished ? "end" : "change");
    replanBeeps();
  }
}

// while paused: <<|  <|  |>  |>>
function jump(action) {
  timer[action]();
  if (timer.isFinished(performance.now())) run.endedEarly = true;
  updateNative();
}

function restart() {
  timer = new Timer(timer.steps);
  lastShownIndex = -1;
  run = newRun();
  showFinishMessage(null);
  play();
}

// ---------- Saving a finished session ("done") ----------

// Called regularly: when the session has just finished, save it as done.
// If it was ended early (by jumping to the end), ask first.
function checkFinished() {
  if (!timer || run.handled || !timer.isFinished(performance.now())) return;
  run.handled = true;
  updateNative(); // removes the notification
  if (run.endedEarly) showFinishMessage("ask");
  else saveCompletion();
}

async function saveCompletion() {
  await putCompletion({
    id: newId(),
    sessionId: session.id,
    sessionName: session.name,
    day: today(),
    finishedAt: Date.now(),
    seconds: Math.round((Date.now() - run.startedAt) / 1000),
    endedEarly: run.endedEarly,
  });
  showFinishMessage("saved");
}

// what = "ask" (Count as done?), "saved" (✓ Saved as done), "not-saved" or null (nothing)
function showFinishMessage(what) {
  $("finish-ask").hidden = what !== "ask";
  $("finish-saved").hidden = what !== "saved" && what !== "not-saved";
  $("finish-saved").textContent = what === "saved" ? "✓ Saved as done" : "Not counted as done";
}

// ---------- Drawing (only reads the timer) ----------

// 45 -> "45", 90 -> "1:30", 3600 -> "1:00:00"
function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${s}`;
  if (m > 0) return `${m}:${s}`;
  return String(seconds % 60);
}

// The big time: the longer the text, the smaller the font, so "10:00" and "1:00:00"
// fit on a phone too (see .run-time in style.css)
function showTime(text) {
  const time = $("run-time");
  time.textContent = text;
  time.style.setProperty("--chars", Math.max(4, text.length));
}

// Which round of which loop, outer loop first, e.g.
//   "Round 5 / 8"                 one loop without a name
//   "Set 2 / 3 › Round 5 / 8"     loops with names
//   "Round 2 / 3 › 5 / 8"         a name is not repeated when it is the same as the one before
//   "Warm-up › Round 2 / 8"       inside the session "Warm-up" (a session has no rounds)
function loopText(loops) {
  let previousName = null;
  return loops
    .map((loop) => {
      if (loop.session) {
        previousName = null;
        return loop.name;
      }
      const name = loop.name === previousName ? "" : loop.name + " ";
      previousName = loop.name;
      return `${name}${loop.round} / ${loop.rounds}`;
    })
    .join(" › ");
}

function redrawLoop() {
  redraw();
  checkFinished();
  frameRequest = requestAnimationFrame(redrawLoop);
}

function redraw() {
  if (!timer) return;
  const now = performance.now();
  const pos = timer.positionAt(now);
  const steps = timer.steps;
  const running = timer.running && !pos.finished;

  // which buttons are visible
  $("controls-running").hidden = !running;
  $("controls-paused").hidden = running || pos.finished;
  $("controls-finished").hidden = !pos.finished;

  if (pos.finished) {
    $("run-round").textContent = "";
    $("run-name").textContent = "Finished!";
    $("run-breath").textContent = "";
    showTime("✓");
    $("run-next").textContent = "–";
    $("run-step-count").textContent = `${steps.length} / ${steps.length}`;
    $("run-progress-bar").style.width = "100%";
    showStepChange(pos.index, "Session finished", "Finished");
    return;
  }

  const step = steps[pos.index];
  const next = steps[pos.index + 1];

  $("run-step-count").textContent = `${pos.index + 1} / ${steps.length}`;
  $("run-round").textContent = loopText(step.loops);
  $("run-name").textContent = step.name;
  $("run-next").textContent = next ? next.name : "Finish";

  // big number: counts down for timed steps, counts up for button steps
  if (step.duration === null) {
    showTime(formatTime(Math.floor(pos.elapsed)));
  } else {
    showTime(formatTime(Math.ceil(step.duration - pos.elapsed)));
  }

  // breathing: show "Breathe in / out" and which breath it is
  if (step.kind === "breath") {
    const oneBreath = step.inhale + step.exhale;
    const breathNumber = Math.min(Math.floor(pos.elapsed / oneBreath) + 1, step.cycles);
    const phase = pos.elapsed % oneBreath < step.inhale ? "Breathe in" : "Breathe out";
    $("run-breath").textContent = `${phase} · ${breathNumber} / ${step.cycles}`;
  } else {
    $("run-breath").textContent = "";
  }

  // the "Done" button is only shown for button steps
  $("btn-done").hidden = step.kind !== "button";

  // progress bar: finished steps + part of the current step
  const part = step.duration ? Math.min(pos.elapsed / step.duration, 1) : 0;
  $("run-progress-bar").style.width = `${((pos.index + part) / steps.length) * 100}%`;

  showStepChange(pos.index, step.duration ? `${step.name}, ${step.duration} seconds` : step.name, step.name);
}

// When a new step is shown: flash the screen (for people who cannot hear the beep),
// vibrate (phones), tell screen readers and (if switched on) read the name aloud.
function showStepChange(index, announcement, spokenText) {
  if (index === lastShownIndex) return;
  const firstDraw = lastShownIndex === -1;
  lastShownIndex = index;
  $("run-announcer").textContent = announcement;
  // while the page cannot be seen, the Android app's TimerService does this
  if (document.visibilityState === "hidden") return;
  // also when skipping while paused, so you hear where you are
  if (getSetting("speakNames")) speak(spokenText);
  if (firstDraw || !timer.running) return;

  const screen = $("run-screen");
  screen.classList.remove("flash");
  void screen.offsetWidth; // restart the CSS animation
  screen.classList.add("flash");
  setTimeout(() => screen.classList.remove("flash"), 600);
  if (isAndroidApp) callNative("Phone", "vibrate", { ms: 200 }).catch(() => {});
  else if (navigator.vibrate) navigator.vibrate(200);
}

// ---------- Keep the screen awake ----------

async function requestWakeLock() {
  if (isAndroidApp) {
    callNative("Phone", "keepScreenOn", { on: true }).catch(() => {});
    return;
  }
  // desktop app on macOS / Linux: src-tauri/src/awake.rs (the web view's wakeLock is tried too)
  if (usesDesktopCommands) callDesktop("keep_awake", { on: true }).catch(() => {});
  try {
    if ("wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen");
  } catch {
    // not allowed right now (e.g. battery saver) – the timer still works
  }
}

function releaseWakeLock() {
  if (isAndroidApp) callNative("Phone", "keepScreenOn", { on: false }).catch(() => {});
  if (usesDesktopCommands) callDesktop("keep_awake", { on: false }).catch(() => {});
  if (wakeLock) wakeLock.release();
  wakeLock = null;
}

// When the app comes back to the foreground: the timer is already correct
// (it uses timestamps), but the wake lock and the planned beeps must be renewed.
// Android app: while the page is hidden, the TimerService plays the beeps instead.
document.addEventListener("visibilitychange", () => {
  if (!timer) return;
  if (document.visibilityState === "hidden") {
    if (isAndroidApp) cancelBeeps(); // the TimerService takes over
    updateNative();
    return;
  }
  // the TimerService already said the name of the interval that is on now
  if (isAndroidApp) lastShownIndex = timer.positionAt(performance.now()).index;
  requestWakeLock();
  unlockAudio();
  replanBeeps();
});

// ---------- ▶▶| End of the session (press and hold, so it cannot happen by accident) ----------

function setupHoldToEnd() {
  const button = $("btn-to-end");
  let holdTimeout = null;

  const start = () => {
    if (holdTimeout) return;
    button.classList.add("holding");
    holdTimeout = setTimeout(() => {
      stop();
      jump("toEnd"); // shows the "Finished!" screen
      beepNow("end");
      redraw();
      checkFinished(); // asks "Count it as done?"
      $(run.handled && !$("finish-ask").hidden ? "btn-count-yes" : "btn-close").focus();
    }, HOLD_TO_END_MS);
  };
  const stop = () => {
    clearTimeout(holdTimeout);
    holdTimeout = null;
    button.classList.remove("holding");
  };

  button.addEventListener("pointerdown", start);
  button.addEventListener("pointerup", stop);
  button.addEventListener("pointerleave", stop);
  button.addEventListener("pointercancel", stop);
  button.addEventListener("contextmenu", (e) => e.preventDefault()); // no menu on long press
  // keyboard: hold Enter or Space
  button.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); start(); }
  });
  button.addEventListener("keyup", (e) => {
    if (e.key === "Enter" || e.key === " ") stop();
  });
}

// ---------- Connect the buttons ----------

$("btn-pause").addEventListener("click", pause);
$("btn-play").addEventListener("click", play);
$("btn-done").addEventListener("click", pressDone);
$("btn-to-start").addEventListener("click", () => jump("toStart"));
$("btn-back").addEventListener("click", () => jump("back"));
$("btn-next").addEventListener("click", () => jump("next"));
$("btn-restart").addEventListener("click", restart);
// "Back to home": always to the Home page, wherever the session was started
$("btn-close").addEventListener("click", async () => {
  await close(); // first remove the back-button entry from the history
  location.hash = "#/";
});
$("btn-count-yes").addEventListener("click", async () => {
  await saveCompletion();
  $("btn-close").focus();
});
$("btn-count-no").addEventListener("click", () => {
  showFinishMessage("not-saved");
  $("btn-close").focus();
});
setupHoldToEnd();

// Space bar = pause / play (when no button has keyboard focus)
document.addEventListener("keydown", (e) => {
  if (!timer || e.key !== " ") return;
  // a visible button with focus handles Space itself (it gets "clicked")
  if (e.target.tagName === "BUTTON" && e.target.offsetParent !== null) return;
  e.preventDefault();
  if (timer.running) pause();
  else play();
});
