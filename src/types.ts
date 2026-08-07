/**
 * Happy Chopper data model.
 *
 * Everything the user builds is plain, serialisable data (`Project`). Audio
 * sample data lives outside the store in the sample registry (see
 * `audio/registry.ts`) because AudioBuffers can't be cloned into JSON or
 * diffed for undo/redo.
 *
 * The key idea that makes "apply this pattern to another loop" work: a
 * `Step` never points at audio. It points at a *slice index*. Swap the
 * source on a track and the same pattern re-chops the new loop.
 */

export type WarpMode = 'off' | 'repitch' | 'stretch' | 'slice';

export type FilterKind = 'off' | 'lowpass' | 'highpass' | 'bandpass';

/** Grid resolution expressed as steps per beat. 4 = sixteenth notes. */
export type Division = 1 | 2 | 3 | 4 | 6 | 8 | 12 | 16;

export interface SourceMeta {
  id: string;
  name: string;
  /** Seconds. */
  duration: number;
  sampleRate: number;
  channels: number;
  /** BPM the file was recorded at (detected, then user-correctable). */
  bpm: number;
  /** Confidence 0..1 from the detector, purely informational. */
  bpmConfidence: number;
  /** Seconds into the file where beat 1 of bar 1 lands. */
  offset: number;
  /** How many bars of musical material the loop holds. */
  bars: number;
  /** Detected transient positions, seconds, absolute in the file. */
  transients: number[];
  /** Grid used when chopping this source into slices. */
  division: Division;
  /** Slice boundaries in seconds. Length = sliceCount + 1. */
  sliceEdges: number[];
  /** Snap slice edges to nearby transients when chopping. */
  snapToTransients: boolean;
  /** Semitone offset applied to every slice of this source. */
  rootPitch: number;
  gain: number;
  color: string;
  /** True when this source was bounced from a track rather than imported. */
  bounced?: boolean;
}

export interface Step {
  id: string;
  /** Index into the source's slice list. -1 = rest. */
  slice: number;
  mute: boolean;
  reverse: boolean;
  /** Linear gain multiplier, 0..2. */
  gain: number;
  /** -1 (L) .. 1 (R). */
  pan: number;
  /** Semitones. */
  pitch: number;
  /** Portion of the step the slice is allowed to sound for, 0.05..1. */
  gate: number;
  /** Retrigger/stutter count within the step, 1 = no stutter. */
  repeat: number;
  /** Per-repeat gain ramp, -1 (decay) .. 1 (swell). */
  repeatRamp: number;
  /** 0..1 chance the step fires. */
  probability: number;
  /** Nudge in fractions of a step, -0.5..0.5. */
  nudge: number;
  /** Playback-rate multiplier applied on top of warping. */
  rate: number;
  filter: FilterKind;
  /** Hz. */
  cutoff: number;
  resonance: number;
}

export interface Pattern {
  id: string;
  name: string;
  /** Number of steps in the loop. */
  length: number;
  /** Steps per beat, defines the timing grid of the pattern. */
  division: Division;
  /** 0 = straight, 0.75 = heavy shuffle. Delays every other step. */
  swing: number;
  steps: Step[];
  color: string;
}

export interface TrackSend {
  reverb: number;
  delay: number;
}

export interface Track {
  id: string;
  name: string;
  sourceId: string | null;
  patternId: string | null;
  volume: number;
  pan: number;
  mute: boolean;
  solo: boolean;
  warp: WarpMode;
  /** Semitones applied to the whole track. */
  pitch: number;
  filter: FilterKind;
  cutoff: number;
  resonance: number;
  /** Waveshaper amount, 0..1. */
  drive: number;
  sends: TrackSend;
  color: string;
}

export interface SceneClip {
  /** null = track is silent for this scene. */
  patternId: string | null;
}

export interface Scene {
  id: string;
  name: string;
  bars: number;
  /** trackId -> clip */
  clips: Record<string, SceneClip>;
}

export interface MasterSettings {
  volume: number;
  /** Soft-knee limiter ceiling in dB (0 = off-ish). */
  ceiling: number;
  reverbSize: number;
  reverbDecay: number;
  delayTime: number; // in beats
  delayFeedback: number;
  metronome: boolean;
}

export interface Project {
  version: number;
  name: string;
  bpm: number;
  beatsPerBar: number;
  swing: number;
  sources: SourceMeta[];
  patterns: Pattern[];
  tracks: Track[];
  scenes: Scene[];
  master: MasterSettings;
}

/** A single scheduled voice, produced by the sequencer, consumed by the graph. */
export interface VoiceEvent {
  trackId: string;
  /** Context time in seconds. */
  time: number;
  buffer: AudioBuffer;
  offset: number;
  duration: number;
  /**
   * Crossfade in/out, seconds. A slice carries a few milliseconds of the audio
   * that preceded it, and fades in across exactly that lead-in while the
   * previous slice fades out across the same window. On a 1:1 chop the two
   * regions hold identical audio and the linear fades sum back to unity, so
   * the chop reconstructs the source; on a rearranged pattern they blend
   * instead of clicking.
   */
  fadeIn: number;
  fadeOut: number;
  playbackRate: number;
  gain: number;
  pan: number;
  filter: FilterKind;
  cutoff: number;
  resonance: number;
  /** Step index that produced this voice, for UI highlighting. */
  step: number;
}
