// App settings (the Settings page).
//
// Saved in the browser's localStorage, like the theme. They belong to this device
// (you may want sounds on the phone but not on the laptop), so they are not synced.

import { localVoices, onVoicesChanged, speak } from "./speech.js";
import {
  syncSupported, chooseFolder, syncNow, forgetFolder, folderName, getSyncStatus, onSyncStatus,
} from "./sync.js";
import { downloadCalendarFile } from "./ics.js";

const KEY = "settings";

const DEFAULTS = {
  countdown: true,   // beeps in the last seconds of each interval
  countdownSeconds: 3,
  breathSound: true, // a soft "breathing in / out" sound during breathing intervals
  speakNames: false, // read the interval names aloud
  voice: "",         // voiceURI of the chosen voice; "" = automatic
};

let current = { ...DEFAULTS, ...readSaved() };

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {}; // broken or missing: use the defaults
  }
}

export function getSetting(name) {
  return current[name];
}

export function setSetting(name, value) {
  current = { ...current, [name]: value };
  localStorage.setItem(KEY, JSON.stringify(current));
}

// ---------- Settings page ----------

// Connects a checkbox on the Settings page to a setting
function connectCheckbox(id, name, onChange) {
  const box = document.getElementById(id);
  box.checked = getSetting(name);
  box.addEventListener("change", () => {
    setSetting(name, box.checked);
    if (onChange) onChange(box.checked);
  });
}

// The voice list: "Automatic" and all voices installed on this device
function fillVoices() {
  const select = document.getElementById("setting-voice");
  const voices = localVoices();
  select.innerHTML = "";
  select.append(new Option("Automatic", ""));
  for (const voice of voices) select.append(new Option(voice.name, voice.voiceURI));
  // a voice that is not installed any more counts as "Automatic"
  select.value = voices.some((v) => v.voiceURI === getSetting("voice")) ? getSetting("voice") : "";
  const none = voices.length === 0;
  document.getElementById("voice-missing").hidden = !none;
  select.disabled = none;
  document.getElementById("btn-test-voice").disabled = none;
}

// The number of countdown seconds; the field can only be used while the beeps are on
function setupCountdown() {
  const box = document.getElementById("setting-countdown");
  const field = document.getElementById("setting-countdown-seconds");
  const error = document.getElementById("countdown-error");
  field.value = getSetting("countdownSeconds");
  field.disabled = !getSetting("countdown");
  connectCheckbox("setting-countdown", "countdown", (on) => {
    field.disabled = !on;
  });
  field.addEventListener("input", () => {
    const seconds = Number(field.value);
    const ok = field.value !== "" && Number.isInteger(seconds) && seconds >= 1 && seconds <= 10;
    error.hidden = ok;
    field.setAttribute("aria-invalid", String(!ok));
    if (ok) setSetting("countdownSeconds", seconds); // a wrong number is not saved
  });
  // leaving the field with a wrong number: show the saved number again
  field.addEventListener("change", () => {
    field.value = getSetting("countdownSeconds");
    error.hidden = true;
    field.setAttribute("aria-invalid", "false");
  });
  box.checked = getSetting("countdown");
}

// ---------- Sync folder ----------

function showSyncStatus(status) {
  const text = document.getElementById("sync-status");
  const problems = document.getElementById("sync-problems");
  const choose = document.getElementById("btn-sync-choose");
  const now = document.getElementById("btn-sync-now");
  const stop = document.getElementById("btn-sync-stop");
  const name = folderName();

  choose.textContent = status.state === "off" ? "Choose folder" : "Choose another folder";
  now.hidden = status.state === "off";
  stop.hidden = status.state === "off";
  now.textContent = status.state === "needs-permission" ? "Allow and sync" : "Sync now";
  problems.hidden = true;
  problems.innerHTML = "";

  if (status.pickError) {
    // the desktop app could not show a folder picker (e.g. Linux without zenity or kdialog)
    text.textContent = `Could not open the folder picker (${status.pickError}).`;
  } else if (status.state === "off") {
    text.textContent = "Not syncing. Your data is only on this device.";
  } else if (status.state === "needs-permission") {
    text.textContent = `Folder "${name}": the browser needs your OK again. Press "Allow and sync".`;
  } else if (status.state === "error") {
    text.textContent = `Could not use the folder "${name}" (${status.message}). Please choose it again.`;
  } else {
    const at = new Date(status.lastSync).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    text.textContent = `Synced with the folder "${name}" at ${at}.`;
    const lines = [
      ...status.conflicts.map((file) =>
        `Conflict copy not used: ${file}. Two devices changed the same item at the same time. ` +
        "Check the item in the app, then delete this file from the folder."),
      ...status.broken.map((file) => `Could not read: ${file} (it may still be syncing).`),
    ];
    for (const line of lines) problems.append(Object.assign(document.createElement("li"), { textContent: line }));
    problems.hidden = lines.length === 0;
  }
}

function setupSync() {
  const supported = syncSupported();
  document.getElementById("sync-unsupported").hidden = supported;
  document.getElementById("sync-controls").hidden = !supported;
  if (!supported) return;
  document.getElementById("btn-sync-choose").addEventListener("click", chooseFolder);
  document.getElementById("btn-sync-now").addEventListener("click", () => syncNow({ ask: true }));
  document.getElementById("btn-sync-stop").addEventListener("click", forgetFolder);
  onSyncStatus(showSyncStatus);
  showSyncStatus(getSyncStatus());
}

export function setupSettingsPage({ previewBreath }) {
  setupSync();
  document.getElementById("btn-save-calendar").addEventListener("click", downloadCalendarFile);
  setupCountdown();
  connectCheckbox("setting-breath-sound", "breathSound");
  document.getElementById("btn-preview-breath").addEventListener("click", previewBreath);

  connectCheckbox("setting-speak-names", "speakNames");
  const select = document.getElementById("setting-voice");
  select.addEventListener("change", () => setSetting("voice", select.value));
  document.getElementById("btn-test-voice").addEventListener("click", () => {
    speak("Get ready. 20 seconds work.");
  });
  fillVoices();
  onVoicesChanged(fillVoices); // the voices are loaded a moment after the start
}

export function renderSettingsPage() {
  document.getElementById("setting-countdown").checked = getSetting("countdown");
  document.getElementById("setting-countdown-seconds").value = getSetting("countdownSeconds");
  document.getElementById("setting-countdown-seconds").disabled = !getSetting("countdown");
  document.getElementById("setting-breath-sound").checked = getSetting("breathSound");
  document.getElementById("setting-speak-names").checked = getSetting("speakNames");
  fillVoices();
}
