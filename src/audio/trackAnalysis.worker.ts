import {
  detectTempo,
  detectTransients,
  lockTempo,
  onsetEnvelope,
  peaksFromMono,
  sliceEnvelope,
} from './analysis';

/**
 * Whole-track analysis, off the main thread.
 *
 * A five-minute file is tens of thousands of FFTs. On the main thread that
 * freezes the page for seconds; here it just reports progress.
 */

export interface AnalyseRequest {
  mono: Float32Array;
  sampleRate: number;
  duration: number;
  beatsPerBar: number;
  peakBuckets: number;
}

export interface AnalyseResult {
  type: 'done';
  bpm: number;
  offset: number;
  confidence: number;
  transients: number[];
  peaks: Float32Array;
  envelope: Float32Array;
  envelopeLow: Float32Array;
  envelopeRate: number;
  envelopeOrigin: number;
}

export type WorkerMessage =
  | { type: 'progress'; stage: string; fraction: number }
  | AnalyseResult
  | { type: 'error'; message: string };

/** Tempo search window, seconds. Long enough to be reliable, short enough to be quick. */
const TEMPO_WINDOW = 60;

self.onmessage = (e: MessageEvent<AnalyseRequest>) => {
  const post = (m: WorkerMessage, transfer?: Transferable[]) =>
    (self as unknown as Worker).postMessage(m, transfer ?? []);
  try {
    const { mono, sampleRate, duration, beatsPerBar, peakBuckets } = e.data;

    post({ type: 'progress', stage: 'Reading waveform', fraction: 0 });
    const peaks = peaksFromMono(mono, peakBuckets);

    const env = onsetEnvelope(mono, sampleRate, (f) =>
      post({ type: 'progress', stage: 'Finding onsets', fraction: f * 0.8 }),
    );

    post({ type: 'progress', stage: 'Locking the grid', fraction: 0.85 });
    // Coarse octave from a window in the middle — where a track is most likely
    // to be in full swing — with the whole-bars prior off, since a full song
    // is not a loop.
    const mid = duration / 2;
    const window = sliceEnvelope(
      env,
      Math.max(0, mid - TEMPO_WINDOW / 2),
      Math.min(duration, mid + TEMPO_WINDOW / 2),
    );
    const coarse = detectTempo(window, { beatsPerBar });
    const grid = lockTempo(env, coarse.bpm, beatsPerBar);

    post({ type: 'progress', stage: 'Marking transients', fraction: 0.95 });
    const transients = detectTransients(env);

    post(
      {
        type: 'done',
        bpm: grid.bpm,
        offset: grid.offset,
        confidence: coarse.confidence,
        transients,
        peaks,
        envelope: env.values,
        envelopeLow: env.low,
        envelopeRate: env.rate,
        envelopeOrigin: env.origin,
      },
      [peaks.buffer, env.values.buffer, env.low.buffer],
    );
  } catch (err) {
    post({ type: 'error', message: (err as Error).message });
  }
};
