// Reading text aloud (interval names) with the browser's built-in voices.
//
// Privacy: some browsers also offer online voices (e.g. "Google ..." voices in Chrome),
// which send the text to a server. This app never uses them: only voices installed on
// the device ("localService") are used. If there is no such voice, nothing is spoken.
//
// The Android app has no speechSynthesis in its WebView: there the app's own plugin
// "Speech" (SpeechPlugin.java, Android's text-to-speech) is used instead, also only with
// voices installed on the phone. On Linux there are often no voices installed.

import { getSetting } from "./settings.js";
import { isAndroidApp, callNative } from "./native.js";

const synth = !isAndroidApp && "speechSynthesis" in window ? window.speechSynthesis : null;

// Android app: the voices, loaded once from the plugin: [{ voiceURI, name, lang, default }]
let androidVoices = [];
const voiceListeners = [];
if (isAndroidApp) {
  callNative("Speech", "getVoices")
    .then((result) => {
      androidVoices = result.voices || [];
      for (const callback of voiceListeners) callback();
    })
    .catch(() => {});
}

// Voices installed on this device
export function localVoices() {
  if (isAndroidApp) return androidVoices;
  if (!synth) return [];
  return synth.getVoices().filter((voice) => voice.localService);
}

// The voices are loaded a moment after the page starts; call `callback` when they change
export function onVoicesChanged(callback) {
  if (isAndroidApp) voiceListeners.push(callback);
  if (synth) synth.addEventListener("voiceschanged", callback);
}

// The chosen voice, or the first English one, or the first one at all
function pickVoice() {
  const voices = localVoices();
  return (
    voices.find((v) => v.voiceURI === getSetting("voice")) ||
    voices.find((v) => v.lang.startsWith("en") && v.default) ||
    voices.find((v) => v.lang.startsWith("en")) ||
    voices[0] ||
    null
  );
}

// The voice that speak() uses (its voiceURI), or "" if there is none.
// The Android app's timer service uses it with the screen off.
export function chosenVoice() {
  const voice = pickVoice();
  return voice ? voice.voiceURI : "";
}

// Speak `text` now (stops whatever is being said). Returns false if no voice is available.
export function speak(text) {
  const voice = pickVoice();
  if (!voice || !text) return false;
  if (isAndroidApp) {
    callNative("Speech", "speak", { text, voice: voice.voiceURI }).catch(() => {});
    return true;
  }
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice; // always set, so the browser cannot choose an online voice
  utterance.lang = voice.lang;
  synth.speak(utterance);
  return true;
}

export function stopSpeaking() {
  if (isAndroidApp) callNative("Speech", "stop").catch(() => {});
  if (synth) synth.cancel();
}
