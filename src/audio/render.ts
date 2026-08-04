import type { Project } from '../types';
import { createGraph, playVoice, syncGraph } from './graph';
import {
  eventsForRange,
  loopLength,
  patternModeBeats,
  songBeats,
  trackAudible,
  type PlayMode,
} from './sequencer';

/**
 * Offline bounce.
 *
 * Reuses the live sequencer and mixer graph inside an OfflineAudioContext, so
 * an export sounds like what you heard — no second code path to drift.
 */

export interface RenderOptions {
  mode: PlayMode;
  /** Repeats of the loop (pattern mode). Song mode always renders once. */
  loops: number;
  /** Extra seconds captured after the last event so tails aren't clipped. */
  tail: number;
  sampleRate?: number;
  /** Restrict to these track ids (stem rendering). */
  onlyTracks?: string[];
  /** Deterministic probability rolls. */
  seed?: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function renderLengthBeats(project: Project, opts: RenderOptions): number {
  if (opts.mode === 'song') return songBeats(project) || patternModeBeats(project);
  return loopLength(project, 'pattern') * Math.max(1, opts.loops);
}

export async function renderProject(
  project: Project,
  opts: RenderOptions,
): Promise<AudioBuffer> {
  const spb = 60 / project.bpm;
  const beats = renderLengthBeats(project, opts);
  const sampleRate = opts.sampleRate ?? 44100;
  const seconds = beats * spb + opts.tail;
  const frames = Math.max(1, Math.ceil(seconds * sampleRate));

  const scoped: Project = opts.onlyTracks
    ? {
        ...project,
        tracks: project.tracks.map((t) =>
          opts.onlyTracks!.includes(t.id)
            ? { ...t, mute: false, solo: false }
            : { ...t, mute: true, solo: false },
        ),
      }
    : project;

  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  const graph = createGraph(ctx, ctx.destination);
  syncGraph(graph, scoped, (t) => trackAudible(scoped, t));

  const rng = mulberry32(opts.seed ?? 0x5eed);
  const loopBeats = loopLength(scoped, opts.mode);

  // Schedule the entire timeline up front, looping the pattern as needed.
  let cursor = 0;
  while (cursor < beats) {
    const cycleStart = Math.floor(cursor / loopBeats) * loopBeats;
    const localTo = Math.min(beats - cycleStart, loopBeats);
    const events = eventsForRange(scoped, {
      mode: opts.mode,
      from: cursor - cycleStart,
      to: localTo,
      timeAtZero: cycleStart * spb,
      rng,
    });
    for (const e of events) playVoice(graph, e);
    cursor = cycleStart + localTo;
    if (localTo <= 0) break;
  }

  return ctx.startRendering();
}

/** Renders one track's pattern as a fresh loop, ready to re-import as a source. */
export async function bounceTrack(
  project: Project,
  trackId: string,
  loops = 1,
): Promise<AudioBuffer> {
  return renderProject(project, {
    mode: 'pattern',
    loops,
    tail: 0.25,
    onlyTracks: [trackId],
  });
}
