// WebAudio synthesizes every impact and interface sound without samples.

let audioContext = null;
let muted = false;

// Creates or resumes the audio context after a user gesture.
export function startAudio() {
  if (muted) return null;
  const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioContext) audioContext = new AudioContextClass();
  if (audioContext.state === 'suspended') audioContext.resume();
  return audioContext;
}

// Sets the global sound state and returns the resulting mute flag.
export function setMuted(value) {
  muted = Boolean(value);
  if (audioContext) audioContext.destination.channelCount = audioContext.destination.channelCount;
  return muted;
}

// Reads whether synthesized game sounds are muted.
export function isMuted() {
  return muted;
}

// Plays one short oscillator tone with an exponential amplitude envelope.
function tone(frequency, duration, shape = 'sine', volume = 0.07, endFrequency = frequency * 0.7) {
  const context = startAudio();
  if (!context) return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const now = context.currentTime;
  oscillator.type = shape;
  oscillator.frequency.setValueAtTime(Math.max(30, frequency), now);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, endFrequency), now + duration);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.02);
}

// Plays a dry timber snap with a bright transient.
export function playSnap() {
  tone(620, 0.11, 'triangle', 0.09, 145);
  tone(210, 0.16, 'sawtooth', 0.035, 65);
}

// Plays a low, weighted crash for a vehicle fall or large impact.
export function playCrash(intensity = 1) {
  const amount = Math.max(0.3, Math.min(1.5, intensity));
  tone(105, 0.34, 'sawtooth', 0.11 * amount, 38);
  tone(58, 0.43, 'triangle', 0.09 * amount, 30);
}

// Plays a pair of soft water tones for a splash.
export function playSplash() {
  tone(520, 0.38, 'sine', 0.055, 130);
  tone(810, 0.22, 'sine', 0.025, 220);
}

// Plays a two-note confirmation chime for a cleared challenge.
export function playChime() {
  tone(523, 0.23, 'sine', 0.065, 523);
  globalThis.setTimeout(() => tone(784, 0.32, 'sine', 0.06, 784), 110);
}

// Adds a quiet wooden creak proportional to current structural stress.
export function playCreak(stress = 0.5) {
  const amount = Math.max(0.25, Math.min(1, stress));
  tone(170 + amount * 90, 0.2, 'triangle', 0.014 + amount * 0.025, 120);
}

// Plays the short UI tone used when a material or mode changes.
export function playClick() {
  tone(380, 0.055, 'sine', 0.025, 450);
}
