import { audioCtx } from '../audio/context';

/**
 * Synthesises a two-bar drum loop so the app has something to chop on a fresh
 * install. Deliberately dry and transient-heavy — it makes the detector's job
 * visible and the chop grid obvious.
 */
export function makeDemoLoop(bpm = 120, bars = 2, beatsPerBar = 4): AudioBuffer {
  const ctx = audioCtx();
  const sr = ctx.sampleRate;
  const spb = 60 / bpm;
  const steps = bars * beatsPerBar * 4; // sixteenths
  const stepSec = spb / 4;
  const length = Math.ceil(steps * stepSec * sr);
  const buf = ctx.createBuffer(2, length, sr);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  const add = (startSec: number, render: (t: number) => number, seconds: number, pan = 0) => {
    const start = Math.floor(startSec * sr);
    const n = Math.floor(seconds * sr);
    for (let i = 0; i < n && start + i < length; i++) {
      const v = render(i / sr);
      L[start + i] += v * (1 - Math.max(0, pan));
      R[start + i] += v * (1 + Math.min(0, pan));
    }
  };

  const kick = (t: number) => {
    const f = 120 * Math.exp(-t * 28) + 45;
    return Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 12) * 0.9;
  };
  const snare = (t: number) => {
    const noise = (Math.random() * 2 - 1) * Math.exp(-t * 26);
    const body = Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 30);
    return (noise * 0.7 + body * 0.5) * 0.7;
  };
  const hat = (t: number, open = false) => {
    const decay = open ? 9 : 55;
    return (Math.random() * 2 - 1) * Math.exp(-t * decay) * 0.22;
  };

  // 1 = kick, 2 = snare, 3 = open hat; closed hats fill the off-beats.
  const grid = [1, 0, 0, 0, 3, 0, 1, 0, 2, 0, 0, 1, 0, 0, 3, 0];
  for (let s = 0; s < steps; s++) {
    const t = s * stepSec;
    const cell = grid[s % grid.length];
    if (cell === 1) add(t, kick, 0.35);
    if (cell === 2) add(t, snare, 0.3);
    if (cell === 3) add(t, (x) => hat(x, true), 0.28, 0.3);
    if (s % 2 === 0 && cell !== 3) add(t, (x) => hat(x), 0.09, -0.2);
  }

  for (let i = 0; i < length; i++) {
    L[i] = Math.max(-1, Math.min(1, L[i]));
    R[i] = Math.max(-1, Math.min(1, R[i]));
  }
  return buf;
}
