import { FFT, hann } from './fft';

/**
 * Onset / tempo analysis.
 *
 * Pipeline: mono downmix -> STFT -> half-wave-rectified spectral flux ->
 * adaptive-mean subtraction -> autocorrelation with harmonic reinforcement ->
 * beat phase via pulse-train correlation.
 */

export interface OnsetEnvelope {
  /** One value per analysis frame, already normalised and mean-subtracted. */
  values: Float32Array;
  /** Frames per second of the envelope. */
  rate: number;
  /**
   * Seconds to add to `frame / rate` to get real time. Flux for frame i is
   * computed over samples [i·HOP, i·HOP + FFT), so the frame is attributed to
   * its window centre; without this every onset reads several milliseconds
   * early and the whole chop grid drifts forward.
   */
  origin: number;
}

const FFT_SIZE = 1024;
const HOP = 256;

export function toMono(buffer: AudioBuffer): Float32Array {
  const n = buffer.length;
  const out = new Float32Array(n);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < n; i++) out[i] += data[i];
  }
  const inv = 1 / Math.max(1, buffer.numberOfChannels);
  for (let i = 0; i < n; i++) out[i] *= inv;
  return out;
}

export function onsetEnvelope(mono: Float32Array, sampleRate: number): OnsetEnvelope {
  const fft = new FFT(FFT_SIZE);
  const win = hann(FFT_SIZE);
  // Pad the front with silence. Spectral flux needs something to difference
  // against, and a loop that starts on a kick — which is most of them — would
  // otherwise lose its single most important onset.
  const pad = FFT_SIZE;
  const padded = new Float32Array(mono.length + pad);
  padded.set(mono, pad);
  const frames = Math.max(1, Math.floor((padded.length - FFT_SIZE) / HOP));
  const flux = new Float32Array(frames);
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const bins = FFT_SIZE / 2;
  let prev = new Float32Array(bins);
  let cur = new Float32Array(bins);

  for (let f = 0; f < frames; f++) {
    const start = f * HOP;
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = padded[start + i] * win[i];
      im[i] = 0;
    }
    fft.transform(re, im);
    let sum = 0;
    for (let b = 0; b < bins; b++) {
      // Log-magnitude compresses dynamics so quiet hats still register.
      const mag = Math.log1p(80 * Math.hypot(re[b], im[b]));
      cur[b] = mag;
      const d = mag - prev[b];
      if (d > 0) sum += d;
    }
    // Frame 0 has nothing to difference against; counting it would produce a
    // spike big enough to flatten every real onset during normalisation.
    flux[f] = f === 0 ? 0 : sum;
    const swap = prev;
    prev = cur;
    cur = swap;
  }

  // Adaptive threshold: subtract a local mean so the envelope sits on zero.
  const win2 = 16;
  const out = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let acc = 0;
    let cnt = 0;
    for (let k = Math.max(0, f - win2); k < Math.min(frames, f + win2); k++) {
      acc += flux[k];
      cnt++;
    }
    out[f] = Math.max(0, flux[f] - acc / Math.max(1, cnt));
  }
  let peak = 0;
  for (let f = 0; f < frames; f++) peak = Math.max(peak, out[f]);
  if (peak > 0) for (let f = 0; f < frames; f++) out[f] /= peak;

  return { values: out, rate: sampleRate / HOP, origin: (FFT_SIZE / 2 - pad) / sampleRate };
}

export interface TempoResult {
  bpm: number;
  confidence: number;
  /** Seconds into the file where the first downbeat sits. */
  offset: number;
}

/** Comb weights: a true beat period lines up with its own multiples too. */
const COMB_WEIGHTS = [1, 0.7, 0.5, 0.35];

/**
 * How plausible a tempo is on its own merits, independent of the audio.
 * Purely periodic material (a hat on every eighth) makes 60, 80, 120 and 240
 * mathematically indistinguishable, so we lean on the well-documented human
 * preference for tempi around 120 to break the tie.
 */
function resonance(bpm: number): number {
  const octaves = Math.log2(bpm / 120);
  return Math.exp(-0.5 * (octaves / 1.1) ** 2);
}

/**
 * How well a tempo divides the file into whole bars.
 *
 * This is the assumption WavChop is allowed to make that a general-purpose
 * tempo tracker isn't: you are loading a loop, so its length is very likely a
 * whole number of bars — usually a power of two. It is what separates a real
 * beat from a 1.5-beat lag, which autocorrelation alone cannot do on steady
 * material. Kept soft (never below 0.4) so odd-length or non-loop material
 * still detects sensibly.
 */
function loopFit(bpm: number, duration: number, beatsPerBar: number): number {
  if (!duration || duration <= 0) return 1;
  const bars = (duration * bpm) / 60 / beatsPerBar;
  const nearest = Math.round(bars);
  if (nearest < 1) return 0.5;
  const err = Math.abs(bars - nearest);
  const fit = 0.4 + 0.6 * Math.exp(-0.5 * (err / 0.05) ** 2);
  const powerOfTwo = (nearest & (nearest - 1)) === 0;
  return fit * (powerOfTwo ? 1.12 : 1);
}

export interface TempoOptions {
  min?: number;
  max?: number;
  beatsPerBar?: number;
  /** True file duration in seconds; enables the whole-bars prior. */
  duration?: number;
}

/**
 * Comb-filtered autocorrelation tempo estimate.
 *
 * The search runs wide (40–320 BPM) so the true pulse is always in range, then
 * the winner is folded into `min`..`max` by octaves.
 */
export function detectTempo(env: OnsetEnvelope, opts: TempoOptions = {}): TempoResult {
  const { min = 70, max = 180, beatsPerBar = 4, duration = 0 } = opts;
  const { values, rate } = env;
  const n = values.length;
  if (n < 32) return { bpm: 120, confidence: 0, offset: 0 };

  let energy = 0;
  for (let i = 0; i < n; i++) energy += values[i] * values[i];
  if (energy <= 0) return { bpm: 120, confidence: 0, offset: 0 };
  const meanSquare = energy / n;

  // Biased normalisation (divide by n, not n-lag). The taper it introduces is
  // wanted: long lags are measured over less overlap and deserve less trust.
  const acfMax = Math.min(n - 2, Math.floor(n * 0.6));
  const acf = new Float32Array(acfMax + 1);
  for (let lag = 1; lag <= acfMax; lag++) {
    let acc = 0;
    for (let i = 0; i + lag < n; i++) acc += values[i] * values[i + lag];
    acf[lag] = acc / n / meanSquare;
  }

  const minLag = Math.max(2, Math.floor((60 / 320) * rate));
  const maxLag = Math.min(acfMax, Math.ceil((60 / 40) * rate));

  let bestLag = minLag;
  let best = -Infinity;
  let total = 0;
  let count = 0;
  const scored = new Float32Array(maxLag + 1);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    let wsum = 0;
    for (let k = 0; k < COMB_WEIGHTS.length; k++) {
      const l = lag * (k + 1);
      if (l > acfMax) break;
      s += acf[l] * COMB_WEIGHTS[k];
      wsum += COMB_WEIGHTS[k];
    }
    if (wsum === 0) continue;
    const folded = foldBpm((60 * rate) / lag, min, max);
    s = (s / wsum) * resonance(folded) * loopFit(folded, duration, beatsPerBar);
    scored[lag] = s;
    total += s;
    count++;
    if (s > best) {
      best = s;
      bestLag = lag;
    }
  }

  // Parabolic interpolation around the peak for sub-frame precision. Only
  // valid on a genuine concave peak, and never worth more than half a frame —
  // an unclamped shift on a near-flat neighbourhood lands anywhere.
  let refined = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const a = scored[bestLag - 1];
    const b = scored[bestLag];
    const c = scored[bestLag + 1];
    const denom = a - 2 * b + c;
    if (denom < 0) {
      const shift = (0.5 * (a - c)) / denom;
      refined = bestLag + Math.max(-0.5, Math.min(0.5, shift));
    }
  }

  const bpm = foldBpm((60 * rate) / refined, min, max);
  const mean = count ? total / count : 0;
  const confidence = mean > 0 ? Math.max(0, Math.min(1, (best / mean - 1) / 2)) : 0;

  return { bpm, confidence, offset: beatPhase(env, bpm) };
}

function foldBpm(bpm: number, min: number, max: number): number {
  let b = bpm;
  while (b < min) b *= 2;
  while (b > max) b /= 2;
  return b;
}

/**
 * Slides a pulse train across the envelope to find where beat 1 lands.
 *
 * Loops are nearly always trimmed to their downbeat, so equally-good phases
 * are broken in favour of the earliest one — otherwise a hat on the offbeat
 * can drag the whole grid half a beat late.
 */
export function beatPhase(env: OnsetEnvelope, bpm: number): number {
  const { values, rate, origin } = env;
  const period = (60 / bpm) * rate;
  const pulses = Math.max(1, Math.floor(values.length / period) - 1);
  const steps = Math.max(16, Math.round(period));
  let bestPhase = 0;
  let best = -Infinity;
  for (let s = 0; s < steps; s++) {
    const phase = (s / steps) * period;
    let acc = 0;
    for (let p = 0; p < pulses; p++) {
      const idx = Math.round(phase + p * period);
      if (idx < values.length) acc += values[idx];
    }
    acc *= 1 - 0.35 * (s / steps);
    if (acc > best) {
      best = acc;
      bestPhase = phase;
    }
  }
  let seconds = bestPhase / rate + origin;
  // A downbeat landing in the last sliver of a beat is almost always a
  // marginally early read of the beat at zero, not a genuinely late start.
  const periodSec = 60 / bpm;
  if (seconds > periodSec * 0.85) seconds -= periodSec;
  return Math.max(0, seconds);
}

/** Peak-picked transient positions in seconds. */
export function detectTransients(env: OnsetEnvelope, sensitivity = 0.18): number[] {
  const { values, rate, origin } = env;
  const out: number[] = [];
  const minGap = Math.round(0.03 * rate);
  let last = -minGap;
  for (let i = 1; i < values.length - 1; i++) {
    const v = values[i];
    if (v < sensitivity) continue;
    if (v <= values[i - 1] || v < values[i + 1]) continue;
    if (i - last < minGap) continue;
    last = i;
    out.push(i / rate + origin);
  }
  return out;
}

/** Downsampled min/max pairs for waveform drawing. */
export function computePeaks(buffer: AudioBuffer, buckets = 4096): Float32Array {
  const mono = toMono(buffer);
  const out = new Float32Array(buckets * 2);
  const per = mono.length / buckets;
  for (let b = 0; b < buckets; b++) {
    const s = Math.floor(b * per);
    const e = Math.min(mono.length, Math.floor((b + 1) * per));
    let lo = 0;
    let hi = 0;
    for (let i = s; i < e; i++) {
      const v = mono[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    out[b * 2] = lo;
    out[b * 2 + 1] = hi;
  }
  return out;
}
