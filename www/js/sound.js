// Beeps and the breathing sound, made with the Web Audio API (no sound files needed).
//
// Beeps are planned in advance on the audio clock (AudioContext.currentTime),
// so they play exactly on time even if the screen is busy or not redrawn.

let ctx = null;
let planned = []; // sounds that are planned but maybe not played yet
let noise = null; // a short piece of noise, the raw material of the breathing sound

const SOUNDS = {
  tick:   { freq: 880,  length: 0.12 }, // last seconds of a step
  change: { freq: 1320, length: 0.35 }, // a new step starts
  end:    { freq: 1760, length: 0.8 },  // session finished
};

// Browsers only allow sound after the user pressed something.
// Call this inside a click handler (e.g. the Start button).
export function unlockAudio() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") ctx.resume();
}

// Remember a planned sound, so cancelBeeps() can stop it
function track(source) {
  source.onended = () => {
    planned = planned.filter((s) => s !== source);
  };
  planned.push(source);
}

function playAt(audioTime, type, length) {
  if (type === "inhale" || type === "exhale") {
    playBreath(audioTime, type, length);
    return;
  }
  playBeep(audioTime, type);
}

function playBeep(audioTime, type) {
  const { freq, length } = SOUNDS[type];
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  // short fade in and out, so it does not click
  gain.gain.setValueAtTime(0.0001, audioTime);
  gain.gain.exponentialRampToValueAtTime(0.5, audioTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioTime + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(audioTime);
  osc.stop(audioTime + length + 0.02);
  track(osc);
}

// ---------- Breathing sound ----------
//
// Sounds like air: noise that goes through a filter.
// Breathing in: the sound gets louder and its pitch rises.
// Breathing out: it starts loud and its pitch falls while it fades away.

function noiseBuffer() {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); // 2 seconds
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

const BREATH_VOLUME = 0.7;

function playBreath(audioTime, type, length) {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer();
  source.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 0.9;

  const gain = ctx.createGain();
  const end = audioTime + length;
  const fade = Math.min(0.25, length * 0.2); // short fade at the end, so breaths stay apart
  gain.gain.setValueAtTime(0, audioTime);

  if (type === "inhale") {
    filter.frequency.setValueAtTime(300, audioTime);
    filter.frequency.exponentialRampToValueAtTime(1200, end - fade);
    gain.gain.linearRampToValueAtTime(BREATH_VOLUME, end - fade);
  } else {
    filter.frequency.setValueAtTime(900, audioTime);
    filter.frequency.exponentialRampToValueAtTime(250, end);
    gain.gain.linearRampToValueAtTime(BREATH_VOLUME, audioTime + Math.min(0.15, length * 0.1));
    gain.gain.linearRampToValueAtTime(BREATH_VOLUME * 0.6, end - fade);
  }
  gain.gain.linearRampToValueAtTime(0, end);

  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(audioTime);
  source.stop(end + 0.02);
  track(source);
}

// The Settings page: play one breath right now (in, then out)
export function previewBreath(inhale, exhale) {
  if (!ctx) return;
  const now = ctx.currentTime + 0.05;
  playBreath(now, "inhale", inhale);
  playBreath(now + inhale, "exhale", exhale);
}

// Play one beep right now.
export function beepNow(type) {
  if (!ctx) return;
  playAt(ctx.currentTime, type);
}

// Stop all planned beeps (e.g. on pause or skip).
export function cancelBeeps() {
  for (const source of planned) {
    try { source.stop(0); } catch { /* already stopped */ }
    source.disconnect();
  }
  planned = [];
}

// beeps: list of { at: performance.now() time in ms, type, length }
//   type "tick" | "change" | "end", or "inhale" | "exhale" (these need length in seconds)
// Replaces all planned beeps with these.
export function planBeeps(beeps) {
  cancelBeeps();
  if (!ctx) return;
  // Convert the performance.now() clock into the audio clock.
  const nowPerf = performance.now();
  const nowAudio = ctx.currentTime;
  for (const beep of beeps) {
    const audioTime = nowAudio + (beep.at - nowPerf) / 1000;
    // a beep that is only a few milliseconds late is still played (right now)
    if (audioTime >= nowAudio - 0.03) playAt(Math.max(audioTime, nowAudio), beep.type, beep.length);
  }
}
