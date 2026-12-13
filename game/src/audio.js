// WebAudio synth only — no audio files. Every sound is a few oscillators;
// the context is created on first user gesture and failures are silent.

let ctx = null;

function ensure() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq, dur, type = 'sine', gain = 0.12, delay = 0, slideTo = null) {
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  kentongan() { // hollow bamboo knock, struck twice
    tone(210, 0.14, 'square', 0.16);
    tone(210, 0.18, 'square', 0.14, 0.16);
    tone(420, 0.08, 'triangle', 0.08);
  },
  hit() { tone(140, 0.12, 'sawtooth', 0.1, 0, 70); },
  step() { tone(320, 0.05, 'triangle', 0.04); },
  steal() { tone(880, 0.09, 'sine', 0.1); tone(1320, 0.12, 'sine', 0.1, 0.09); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.16, 'sine', 0.09, i * 0.09)); },
  stun() { tone(1600, 0.3, 'sine', 0.1, 0, 300); },
  select() { tone(660, 0.05, 'triangle', 0.05); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, 'triangle', 0.12, i * 0.14)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.32, 'triangle', 0.12, i * 0.17)); },
};

export function play(name) {
  if (name && sfx[name]) {
    try { sfx[name](); } catch { /* headless or blocked: stay silent */ }
  }
}
