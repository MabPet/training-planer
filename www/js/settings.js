// App settings (the Settings page).
//
// Saved in the browser's localStorage, like the theme. They belong to this device
// (you may want sounds on the phone but not on the laptop), so they are not synced.

import { localVoices, onVoicesChanged, speak } from "./speech.js";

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

export function setupSettingsPage({ previewBreath }) {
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
