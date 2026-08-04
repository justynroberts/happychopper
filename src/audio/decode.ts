import type { SourceMeta } from '../types';
import { computePeaks, detectTempo, detectTransients, onsetEnvelope, toMono } from './analysis';
import { audioCtx } from './context';
import { putSample } from './registry';
import { buildSliceEdges, inferBars } from './slice';

const PALETTE = ['#06d6a0', '#4cc9f0', '#f72585', '#ffd166', '#b388ff', '#ff7b54'];

let colorCursor = 0;
export function nextColor(): string {
  return PALETTE[colorCursor++ % PALETTE.length];
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function snapToNearest(t: number, candidates: number[], tolerance: number): number {
  let best = t;
  let dist = tolerance;
  for (const c of candidates) {
    const d = Math.abs(c - t);
    if (d < dist) {
      dist = d;
      best = c;
    }
  }
  return best;
}

export interface ImportResult {
  meta: SourceMeta;
  buffer: AudioBuffer;
}

/** Decodes a File, runs analysis, and registers the sample data. */
export async function importAudioFile(file: File, beatsPerBar: number): Promise<ImportResult> {
  const bytes = await file.arrayBuffer();
  const buffer = await audioCtx().decodeAudioData(bytes);
  return registerBuffer(buffer, file.name.replace(/\.[^.]+$/, ''), beatsPerBar);
}

/** Shared by file import and track bouncing. */
export function registerBuffer(
  buffer: AudioBuffer,
  name: string,
  beatsPerBar: number,
  opts: { bpm?: number; bounced?: boolean } = {},
): ImportResult {
  const mono = toMono(buffer);
  const env = onsetEnvelope(mono, buffer.sampleRate);
  const detected = detectTempo(env, { beatsPerBar, duration: buffer.duration });
  const bpm = opts.bpm ?? Math.round(detected.bpm * 100) / 100;
  const transients = detectTransients(env);
  // The envelope is only accurate to a frame (~6 ms); a nearby transient is a
  // better downbeat than the frame centre.
  const offset =
    opts.bpm !== undefined
      ? 0
      : Math.max(0, snapToNearest(Math.max(0, detected.offset), transients, 0.04));

  const meta: SourceMeta = {
    id: uid('src'),
    name,
    duration: buffer.duration,
    sampleRate: buffer.sampleRate,
    channels: buffer.numberOfChannels,
    bpm,
    bpmConfidence: detected.confidence,
    offset,
    bars: inferBars(buffer.duration, bpm, beatsPerBar),
    transients,
    division: 4,
    sliceEdges: [],
    snapToTransients: false,
    rootPitch: 0,
    gain: 1,
    color: nextColor(),
    bounced: opts.bounced,
  };
  meta.sliceEdges = buildSliceEdges(meta, beatsPerBar);

  putSample(meta.id, { buffer, peaks: computePeaks(buffer) });
  return { meta, buffer };
}
