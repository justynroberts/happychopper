import type { Step } from '../types';
import { makeStep } from './defaults';

/**
 * Pattern presets.
 *
 * Every preset is a *generator*, not stored data: it builds a fresh step list
 * from the track's current slice count. That's what makes `straight` a
 * dependable return point — there is no stored copy to corrupt, rename or
 * delete, and it always matches whatever loop the track is holding, whether
 * that's a 16-slice one-bar break or a 128-slice eight-bar chop.
 *
 * Every preset starts from `base(ctx)`, which is the whole mix-and-match
 * mechanism: with `layer` off it returns a straight chop, so a preset always
 * produces the same predictable result; with `layer` on it returns the pattern
 * you already have, so the preset stacks on top. Presets need no knowledge of
 * which mode they're in.
 */

export interface PresetContext {
  /** Steps in the pattern being replaced. */
  length: number;
  /** Slices available on the track's source. */
  slices: number;
  /** Steps per beat. */
  division: number;
  beatsPerBar: number;
  /** The pattern as it stands, used as the base when layering. */
  steps: Step[];
  /** Build on the existing pattern instead of a straight chop. */
  layer: boolean;
}

export interface PatternPreset {
  id: string;
  name: string;
  group: string;
  description: string;
  build(ctx: PresetContext): Step[];
}

/** Straight chop, or the current pattern when mixing. */
function base(ctx: PresetContext): Step[] {
  if (ctx.layer && ctx.steps.length) return ctx.steps.map((s) => ({ ...s }));
  const slices = Math.max(1, ctx.slices);
  return Array.from({ length: Math.max(1, ctx.length) }, (_, i) => makeStep(i % slices));
}

/**
 * Rearranges whole steps, not just slice numbers.
 *
 * Moving the step wholesale is what makes reorders compose: layer "swap bars
 * 3 & 4" over a pattern with rolls in bar 4 and the rolls travel with it.
 * `indexOf(i, len)` returns which step should be heard at position `i`.
 */
function permute(ctx: PresetContext, indexOf: (i: number, len: number) => number): Step[] {
  const s = base(ctx);
  const source = s.map((st) => ({ ...st }));
  s.forEach((st, i) => {
    const donor = source[indexOf(i, s.length)];
    if (donor) Object.assign(st, donor, { id: st.id });
  });
  return s;
}

const stepsPerBar = (ctx: PresetContext) => Math.max(1, ctx.division * ctx.beatsPerBar);

const barCount = (ctx: PresetContext) =>
  Math.max(1, Math.floor(Math.max(1, ctx.length) / stepsPerBar(ctx)));

const identityBars = (ctx: PresetContext) => Array.from({ length: barCount(ctx) }, (_, i) => i);

/** `order[i]` is the bar heard at position `i`, so [0,1,3,2] swaps bars 3 and 4. */
function reorderBars(ctx: PresetContext, order: number[]): Step[] {
  const per = stepsPerBar(ctx);
  return permute(ctx, (i) => (order[Math.floor(i / per)] ?? Math.floor(i / per)) * per + (i % per));
}

/** Rearranges the steps inside every bar the same way. */
function reorderWithinBars(ctx: PresetContext, order: number[]): Step[] {
  const per = stepsPerBar(ctx);
  return permute(
    ctx,
    (i) => Math.floor(i / per) * per + (order[i % per] ?? i % per),
  );
}

export const PATTERN_PRESETS: PatternPreset[] = [
  // ── Basics ───────────────────────────────────────────────────────────────
  {
    id: 'straight',
    name: 'Straight',
    group: 'Basics',
    description: 'The untouched 1:1 chop, at the loop’s full slice count',
    build: (ctx) => {
      // Always a rebuild, never a layer — this is the reset.
      const n = Math.max(1, Math.min(128, ctx.slices || ctx.length));
      return Array.from({ length: n }, (_, i) => makeStep(i));
    },
  },
  {
    id: 'half-time',
    name: 'Half time',
    group: 'Basics',
    description: 'Each slice given two steps to breathe',
    build: (ctx) => {
      const s = permute(ctx, (i) => Math.floor(i / 2));
      s.forEach((st, i) => {
        if (i % 2 === 1) st.slice = -1;
      });
      return s;
    },
  },
  {
    id: 'double-time',
    name: 'Double time',
    group: 'Basics',
    description: 'Runs the chop twice as fast, so the loop covers two passes',
    build: (ctx) => permute(ctx, (i, len) => (i * 2) % len),
  },

  // ── Mutes & gaps ─────────────────────────────────────────────────────────
  {
    id: 'mute-4th',
    name: 'Every 4th muted',
    group: 'Mutes & gaps',
    description: 'Drops the last sixteenth of every beat',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => {
        if ((i + 1) % 4 === 0) st.mute = true;
      });
      return s;
    },
  },
  {
    id: 'mute-3rd',
    name: 'Every 3rd muted',
    group: 'Mutes & gaps',
    description: 'Three-against-four gaps that drift against the beat',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => {
        if ((i + 1) % 3 === 0) st.mute = true;
      });
      return s;
    },
  },
  {
    id: 'mute-offbeats',
    name: 'Offbeats muted',
    group: 'Mutes & gaps',
    description: 'Only the on-beats sound — instant half-speed feel',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => {
        if (i % 2 === 1) st.mute = true;
      });
      return s;
    },
  },
  {
    id: 'downbeats-only',
    name: 'Downbeats only',
    group: 'Mutes & gaps',
    description: 'One hit per beat, everything between it a rest',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => {
        if (i % ctx.division !== 0) st.slice = -1;
      });
      return s;
    },
  },
  {
    id: 'last-beat-drop',
    name: 'Last beat dropped',
    group: 'Mutes & gaps',
    description: 'Silences beat four of every bar — leaves a hole to fall into',
    build: (ctx) => {
      const s = base(ctx);
      const per = stepsPerBar(ctx);
      s.forEach((st, i) => {
        if (i % per >= per - ctx.division) st.mute = true;
      });
      return s;
    },
  },
  {
    id: 'random-drops',
    name: 'Random drops',
    group: 'Mutes & gaps',
    description: 'Roughly a third of the steps muted at random',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st) => {
        if (Math.random() < 0.3) st.mute = true;
      });
      return s;
    },
  },
  {
    id: 'breakdown',
    name: 'Breakdown',
    group: 'Mutes & gaps',
    description: 'Plays in full, then strips to downbeats for the second half',
    build: (ctx) => {
      const s = base(ctx);
      const half = s.length / 2;
      s.forEach((st, i) => {
        if (i >= half && i % ctx.division !== 0) st.slice = -1;
      });
      return s;
    },
  },
  {
    id: 'gated',
    name: 'Gated stab',
    group: 'Mutes & gaps',
    description: 'Every slice cut to a third of its step — tight and staccato',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st) => (st.gate = 0.3));
      return s;
    },
  },
  {
    id: 'ghost',
    name: 'Ghost notes',
    group: 'Mutes & gaps',
    description: 'Offbeats dropped in level and shortened, on-beats left alone',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => {
        if (i % 2 === 1) {
          st.gain = 0.35;
          st.gate = 0.5;
        }
      });
      return s;
    },
  },

  // ── Reorder ──────────────────────────────────────────────────────────────
  {
    id: 'two-step',
    name: 'Two-step',
    group: 'Reorder',
    description: 'Every slice played twice in a row',
    build: (ctx) => permute(ctx, (i) => Math.floor(i / 2)),
  },
  {
    id: 'backwards',
    name: 'Backwards',
    group: 'Reorder',
    description: 'Order flipped end to end, each slice still playing forwards',
    build: (ctx) => permute(ctx, (i, len) => len - 1 - i),
  },
  {
    id: 'bar-swap',
    name: 'Halves swapped',
    group: 'Reorder',
    description: 'Second half of the pattern played first',
    build: (ctx) => permute(ctx, (i, len) => (i + Math.floor(len / 2)) % len),
  },
  {
    id: 'swap-pairs',
    name: 'Pairs swapped',
    group: 'Reorder',
    description: 'Plays 2 1 4 3 6 5 — a constant tripping feel',
    build: (ctx) => permute(ctx, (i) => (i % 2 === 0 ? i + 1 : i - 1)),
  },
  {
    id: 'odd-even',
    name: 'Odds then evens',
    group: 'Reorder',
    description: 'All the on-beats first, then everything that fell between',
    build: (ctx) =>
      permute(ctx, (i, len) => {
        const half = Math.ceil(len / 2);
        return i < half ? i * 2 : (i - half) * 2 + 1;
      }),
  },
  {
    id: 'outside-in',
    name: 'Outside in',
    group: 'Reorder',
    description: 'First, last, second, second-last — folds the loop inwards',
    build: (ctx) =>
      permute(ctx, (i, len) => (i % 2 === 0 ? i / 2 : len - 1 - (i - 1) / 2)),
  },
  {
    id: 'skip-three',
    name: 'Every third slice',
    group: 'Reorder',
    description: 'Steps through the loop in threes and wraps around',
    build: (ctx) => permute(ctx, (i, len) => (i * 3) % len),
  },
  {
    id: 'scatter',
    name: 'Scatter',
    group: 'Reorder',
    description: 'On-beats held, offbeats pulled from anywhere in the loop',
    build: (ctx) => {
      const s = base(ctx);
      const slices = Math.max(1, ctx.slices);
      s.forEach((st, i) => {
        if (i % 2 === 1) st.slice = Math.floor(Math.random() * slices);
      });
      return s;
    },
  },

  // ── Bars ─────────────────────────────────────────────────────────────────
  {
    id: 'swap-bars-3-4',
    name: 'Swap bars 3 & 4',
    group: 'Bars',
    description: 'Plays 1 2 4 3 — the classic turnaround flip',
    build: (ctx) => {
      const order = identityBars(ctx);
      if (order.length >= 4) [order[2], order[3]] = [order[3], order[2]];
      return reorderBars(ctx, order);
    },
  },
  {
    id: 'swap-bars-1-2',
    name: 'Swap bars 1 & 2',
    group: 'Bars',
    description: 'Plays 2 1 3 4 — starts you on the answer phrase',
    build: (ctx) => {
      const order = identityBars(ctx);
      if (order.length >= 2) [order[0], order[1]] = [order[1], order[0]];
      return reorderBars(ctx, order);
    },
  },
  {
    id: 'bar-rotate',
    name: 'Rotate bars',
    group: 'Bars',
    description: 'Plays 2 3 4 1 — same bars, new downbeat',
    build: (ctx) => {
      const n = barCount(ctx);
      return reorderBars(ctx, Array.from({ length: n }, (_, i) => (i + 1) % n));
    },
  },
  {
    id: 'last-bar-twice',
    name: 'Last bar twice',
    group: 'Bars',
    description: 'Plays 1 2 4 4 — sits on the turnaround',
    build: (ctx) => {
      const order = identityBars(ctx);
      if (order.length >= 2) order[order.length - 2] = order[order.length - 1];
      return reorderBars(ctx, order);
    },
  },
  {
    id: 'first-bar-anchor',
    name: 'Bar 1 every other',
    group: 'Bars',
    description: 'Plays 1 2 1 4 — keeps dragging you back to the top',
    build: (ctx) => {
      const order = identityBars(ctx);
      for (let i = 2; i < order.length; i += 2) order[i] = 0;
      return reorderBars(ctx, order);
    },
  },
  {
    id: 'one-bar-loop',
    name: 'Lock to bar 2',
    group: 'Bars',
    description: 'Every bar replaced by bar 2 — a one-bar loop out of a longer one',
    build: (ctx) => {
      const n = barCount(ctx);
      const pick = Math.min(1, n - 1);
      return reorderBars(ctx, Array.from({ length: n }, () => pick));
    },
  },
  {
    id: 'bar-shuffle',
    name: 'Shuffle bars',
    group: 'Bars',
    description: 'Whole bars dealt into a random order',
    build: (ctx) => {
      const order = identityBars(ctx);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      return reorderBars(ctx, order);
    },
  },
  {
    id: 'bars-backwards',
    name: 'Bars backwards',
    group: 'Bars',
    description: 'Plays 4 3 2 1, each bar still running forwards',
    build: (ctx) => reorderBars(ctx, identityBars(ctx).reverse()),
  },
  {
    id: 'interleave-bars',
    name: 'Interleave bars',
    group: 'Bars',
    description: 'Alternates a beat of bar 1 with a beat of bar 2',
    build: (ctx) => {
      const per = stepsPerBar(ctx);
      const beat = Math.max(1, ctx.division);
      return permute(ctx, (i, len) => {
        const beatIndex = Math.floor(i / beat);
        const within = i % beat;
        const fromBar = beatIndex % 2;
        return (fromBar * per + Math.floor(beatIndex / 2) * beat + within) % len;
      });
    },
  },
  {
    id: 'half-bar-swap',
    name: 'Half-bar swap',
    group: 'Bars',
    description: 'Second half of every bar played first',
    build: (ctx) => {
      const per = stepsPerBar(ctx);
      const half = Math.floor(per / 2);
      return reorderWithinBars(
        ctx,
        Array.from({ length: per }, (_, i) => (i + half) % per),
      );
    },
  },
  {
    id: 'junglify',
    name: 'Junglify',
    group: 'Bars',
    description: 'Amen-style: quarters resequenced, offbeats flipped, roll to finish',
    build: (ctx) => {
      const per = stepsPerBar(ctx);
      const q = Math.max(1, Math.floor(per / 4));
      // Swap the middle two quarters of every bar — the move that turns a
      // straight break into a jungle chop.
      const within = Array.from({ length: per }, (_, i) => {
        const quarter = Math.floor(i / q);
        const off = i % q;
        const mapped = quarter === 1 ? 2 : quarter === 2 ? 1 : quarter;
        return mapped * q + off;
      });
      const s = reorderWithinBars(ctx, within);

      s.forEach((st, i) => {
        if (i % (q * 2) === q * 2 - 1) st.reverse = true;
        if (i % 2 === 1) {
          st.gain = 0.7;
          st.gate = 0.75;
        }
      });

      const tail = [3, 4];
      tail.forEach((count, k) => {
        const st = s[s.length - tail.length + k];
        if (!st) return;
        st.repeat = count;
        st.repeatRamp = -0.5;
        st.gain = 1;
        st.gate = 1;
      });
      return s;
    },
  },
  {
    id: 'every-other-bar-reverse',
    name: 'Every other bar reversed',
    group: 'Bars',
    description: 'Bars 2 and 4 play their slices backwards',
    build: (ctx) => {
      const s = base(ctx);
      const per = stepsPerBar(ctx);
      s.forEach((st, i) => {
        if (Math.floor(i / per) % 2 === 1) st.reverse = true;
      });
      return s;
    },
  },

  // ── Stutter & rolls ──────────────────────────────────────────────────────
  {
    id: 'roll-out',
    name: 'Roll out',
    group: 'Stutter & rolls',
    description: 'Last four steps retrigger 2, 3, 4 then 6 times, decaying',
    build: (ctx) => {
      const s = base(ctx);
      const counts = [2, 3, 4, 6];
      counts.forEach((count, k) => {
        const st = s[s.length - counts.length + k];
        if (!st) return;
        st.repeat = count;
        st.repeatRamp = -0.4;
        st.gate = 0.9;
      });
      return s;
    },
  },
  {
    id: 'final-bar-stutter',
    name: 'Final bar stutter',
    group: 'Stutter & rolls',
    description: 'Whole last bar retriggered four times a step',
    build: (ctx) => {
      const s = base(ctx);
      const from = Math.max(0, s.length - stepsPerBar(ctx));
      for (let i = from; i < s.length; i++) {
        s[i].repeat = 4;
        s[i].repeatRamp = -0.5;
      }
      return s;
    },
  },
  {
    id: 'beat-4-roll',
    name: 'Beat 4 roll',
    group: 'Stutter & rolls',
    description: 'A rolled fill on the last beat of every bar',
    build: (ctx) => {
      const s = base(ctx);
      const per = stepsPerBar(ctx);
      s.forEach((st, i) => {
        if (i % per >= per - ctx.division) {
          st.repeat = 3;
          st.repeatRamp = -0.3;
        }
      });
      return s;
    },
  },
  {
    id: 'ratchet-ramp',
    name: 'Ratchet ramp',
    group: 'Stutter & rolls',
    description: 'Retriggers climb 1, 2, 3, 4 across each bar',
    build: (ctx) => {
      const s = base(ctx);
      const per = stepsPerBar(ctx);
      s.forEach((st, i) => {
        st.repeat = 1 + Math.floor(((i % per) / per) * 4);
        st.repeatRamp = -0.3;
      });
      return s;
    },
  },
  {
    id: 'random-ratchets',
    name: 'Random ratchets',
    group: 'Stutter & rolls',
    description: 'A scattering of steps burst into 2, 3 or 4',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st) => {
        if (Math.random() < 0.25) {
          st.repeat = 2 + Math.floor(Math.random() * 3);
          st.repeatRamp = -0.4;
        }
      });
      return s;
    },
  },
  {
    id: 'building-roll',
    name: 'Building roll',
    group: 'Stutter & rolls',
    description: 'Retrigger count climbs from 1 to 8 across the pattern',
    build: (ctx) => {
      const s = base(ctx);
      const last = Math.max(1, s.length - 1);
      s.forEach((st, i) => {
        st.repeat = 1 + Math.floor((i / last) * 7);
        st.gain = 0.8 + (i / last) * 0.4;
        st.repeatRamp = 0.2;
      });
      return s;
    },
  },
  {
    id: 'machine-gun',
    name: 'Machine gun',
    group: 'Stutter & rolls',
    description: 'Every fourth step bursts into four, hard decay',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => {
        if (i % 4 === 3) {
          st.repeat = 4;
          st.repeatRamp = -0.6;
        }
      });
      return s;
    },
  },
  {
    id: 'triplet-fill',
    name: 'Triplet fill',
    group: 'Stutter & rolls',
    description: 'A three-hit burst on the last step of every bar',
    build: (ctx) => {
      const s = base(ctx);
      const per = stepsPerBar(ctx);
      s.forEach((st, i) => {
        if (i % per === per - 1) {
          st.repeat = 3;
          st.gate = 0.95;
        }
      });
      return s;
    },
  },

  // ── Motion ───────────────────────────────────────────────────────────────
  {
    id: 'alt-reverse',
    name: 'Alternate reverse',
    group: 'Motion',
    description: 'Every other slice played backwards',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => {
        if (i % 2 === 1) st.reverse = true;
      });
      return s;
    },
  },
  {
    id: 'back-half-reverse',
    name: 'Back half reversed',
    group: 'Motion',
    description: 'Runs forwards, then the whole second half plays backwards',
    build: (ctx) => {
      const s = base(ctx);
      const half = s.length / 2;
      s.forEach((st, i) => {
        if (i >= half) st.reverse = true;
      });
      return s;
    },
  },
  {
    id: 'pitch-drop',
    name: 'Pitch drop',
    group: 'Motion',
    description: 'Slides a full octave down over the length of the pattern',
    build: (ctx) => {
      const s = base(ctx);
      const last = Math.max(1, s.length - 1);
      s.forEach((st, i) => (st.pitch = -Math.round((i / last) * 12)));
      return s;
    },
  },
  {
    id: 'pitch-rise',
    name: 'Pitch rise',
    group: 'Motion',
    description: 'Climbs an octave across the pattern',
    build: (ctx) => {
      const s = base(ctx);
      const last = Math.max(1, s.length - 1);
      s.forEach((st, i) => (st.pitch = Math.round((i / last) * 12)));
      return s;
    },
  },
  {
    id: 'octave-jumps',
    name: 'Octave jumps',
    group: 'Motion',
    description: 'Every fourth step kicked up an octave',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => {
        if (i % 4 === 2) st.pitch = 12;
      });
      return s;
    },
  },
  {
    id: 'random-pitch',
    name: 'Random pitch',
    group: 'Motion',
    description: 'Scattered semitone shifts, most steps left alone',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st) => {
        if (Math.random() < 0.35) st.pitch = Math.floor(Math.random() * 11) - 5;
      });
      return s;
    },
  },
  {
    id: 'tape-stop',
    name: 'Tape stop',
    group: 'Motion',
    description: 'Playback rate winds down through the final bar',
    build: (ctx) => {
      const s = base(ctx);
      const per = stepsPerBar(ctx);
      const from = Math.max(0, s.length - per);
      for (let i = from; i < s.length; i++) {
        const t = (i - from) / Math.max(1, s.length - 1 - from);
        s[i].rate = 1 - 0.7 * t;
      }
      return s;
    },
  },
  {
    id: 'filter-rise',
    name: 'Filter rise',
    group: 'Motion',
    description: 'Low pass opens from 300 Hz to wide open across the pattern',
    build: (ctx) => {
      const s = base(ctx);
      const last = Math.max(1, s.length - 1);
      s.forEach((st, i) => {
        st.filter = 'lowpass';
        st.cutoff = 300 * Math.pow(60, i / last);
        st.resonance = 3;
      });
      return s;
    },
  },
  {
    id: 'highpass-fall',
    name: 'High pass fall',
    group: 'Motion',
    description: 'Starts thin and lets the low end back in',
    build: (ctx) => {
      const s = base(ctx);
      const last = Math.max(1, s.length - 1);
      s.forEach((st, i) => {
        st.filter = 'highpass';
        st.cutoff = 4000 * Math.pow(0.02, i / last);
        st.resonance = 2;
      });
      return s;
    },
  },
  {
    id: 'ping-pong',
    name: 'Ping pong',
    group: 'Motion',
    description: 'Alternates hard left and hard right',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => (st.pan = i % 2 === 0 ? -0.7 : 0.7));
      return s;
    },
  },
  {
    id: 'pan-drift',
    name: 'Pan drift',
    group: 'Motion',
    description: 'One slow sweep across the stereo field',
    build: (ctx) => {
      const s = base(ctx);
      const last = Math.max(1, s.length - 1);
      s.forEach((st, i) => (st.pan = Math.sin((i / last) * Math.PI * 2) * 0.8));
      return s;
    },
  },

  // ── Feel ─────────────────────────────────────────────────────────────────
  {
    id: 'swing-feel',
    name: 'Swing',
    group: 'Feel',
    description: 'Offbeats pushed late for a shuffled feel',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => {
        if (i % 2 === 1) st.nudge = 0.22;
      });
      return s;
    },
  },
  {
    id: 'drunk',
    name: 'Drunk',
    group: 'Feel',
    description: 'Timing wanders either side of the grid',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st) => (st.nudge = (Math.random() - 0.5) * 0.3));
      return s;
    },
  },
  {
    id: 'humanize-gain',
    name: 'Loose dynamics',
    group: 'Feel',
    description: 'Small level and timing variation, nothing structural',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st) => {
        st.gain = Math.max(0, Math.min(2, 1 + (Math.random() - 0.5) * 0.3));
        st.nudge = (Math.random() - 0.5) * 0.08;
      });
      return s;
    },
  },
  {
    id: 'maybe',
    name: 'Maybe',
    group: 'Feel',
    description: 'Offbeats fire 60% of the time — different every pass',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => {
        if (i % 2 === 1) st.probability = 0.6;
      });
      return s;
    },
  },
  {
    id: 'thin-out',
    name: 'Thin out',
    group: 'Feel',
    description: 'Probability falls across the pattern, emptying as it goes',
    build: (ctx) => {
      const s = base(ctx);
      const last = Math.max(1, s.length - 1);
      s.forEach((st, i) => (st.probability = 1 - (i / last) * 0.7));
      return s;
    },
  },
];

/** The one preset that must always be reachable. */
export const STRAIGHT_PRESET_ID = 'straight';

export const PRESET_GROUPS = [...new Set(PATTERN_PRESETS.map((p) => p.group))];

