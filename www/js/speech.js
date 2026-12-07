// Reading text aloud (interval names) with the browser's built-in voices.
//
// Privacy: some browsers also offer online voices (e.g. "Google ..." voices in Chrome),
// which send the text to a server. This app never uses them: only voices installed on
// the device ("localService") are used. If there is no such voice, nothing is spoken.
//
// Not available everywhere: the Android app needs a plugin for this later, and on
// Linux there are often no voices installed.

import { getSetting } from "./settings.js";

const synth = "speechSynthesis" in window ? window.speechSynthesis : null;

// Voices installed on this device
export function localVoices() {
  if (!synth) return [];
  return synth.getVoices().filter((voice) => voice.localService);
}

// The voices are loaded a moment after the page starts; call `callback` when they change
export function onVoicesChanged(callback) {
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

// Speak `text` now (stops whatever is being said). Returns false if no voice is available.
export function speak(text) {
  const voice = pickVoice();
  if (!voice || !text) return false;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice; // always set, so the browser cannot choose an online voice
  utterance.lang = voice.lang;
  synth.speak(utterance);
  return true;
}

export function stopSpeaking() {
  if (synth) synth.cancel();
}
