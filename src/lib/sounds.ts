// Tiny synthesized UI sounds — no audio assets, pure WebAudio.
let ctx: AudioContext | null = null;

function ac(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freqA: number, freqB: number, dur: number, peak: number, at = 0, type: OscillatorType = "sine") {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + at;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqA, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqB), t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** Soft warm pop on button presses — two layered sines, rounded decay. */
export function click() {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime;
  for (const [f0, f1, peak] of [
    [660, 940, 0.05],
    [1320, 1880, 0.012],
  ] as const) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(f1, t0 + 0.07);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
    osc.connect(gain).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + 0.11);
  }
}

/** Two-note chime when a message or file arrives. */
export function notify() {
  tone(880, 880, 0.12, 0.07);
  tone(1318, 1318, 0.18, 0.07, 0.11);
}

/** Short airy whoosh when one of our transfers completes. */
export function sent() {
  tone(520, 1040, 0.14, 0.05, 0, "triangle");
}

/** Low buzz for failures. */
export function error() {
  tone(220, 160, 0.22, 0.07, 0, "sawtooth");
}
