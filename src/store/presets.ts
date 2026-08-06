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
 * Presets build from a straight base rather than layering onto whatever is
 * already there, so a given preset always produces the same result. Stack the
 * transform buttons on top if you want to keep going.
 */

export interface PresetContext {
  /** Steps in the pattern being replaced. */
  length: number;
  /** Slices available on the track's source. */
  slices: number;
  /** Steps per beat. */
  division: number;
  beatsPerBar: number;
}

export interface PatternPreset {
  id: string;
  name: string;
  group: string;
  description: string;
  build(ctx: PresetContext): Step[];
}

/** 1:1 steps at the pattern's current length. */
function base(ctx: PresetContext): Step[] {
  const slices = Math.max(1, ctx.slices);
  return Array.from({ length: Math.max(1, ctx.length) }, (_, i) => makeStep(i % slices));
}

const stepsPerBar = (ctx: PresetContext) => Math.max(1, ctx.division * ctx.beatsPerBar);

export const PATTERN_PRESETS: PatternPreset[] = [
  {
    id: 'straight',
    name: 'Straight',
    group: 'Basics',
    description: 'The untouched 1:1 chop, at the loop’s full slice count',
    build: (ctx) => {
      // Deliberately ignores the current length — this is the reset.
      const n = Math.max(1, Math.min(128, ctx.slices || ctx.length));
      return Array.from({ length: n }, (_, i) => makeStep(i));
    },
  },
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
  {
    id: 'half-time',
    name: 'Half time',
    group: 'Basics',
    description: 'Each slice given two steps to breathe',
    build: (ctx) => {
      const slices = Math.max(1, ctx.slices);
      return Array.from({ length: Math.max(1, ctx.length) }, (_, i) =>
        i % 2 === 0 ? makeStep(Math.floor(i / 2) % slices) : makeStep(-1),
      );
    },
  },
  {
    id: 'double-time',
    name: 'Double time',
    group: 'Basics',
    description: 'Runs the chop twice as fast, so the loop covers two passes',
    build: (ctx) => {
      const slices = Math.max(1, ctx.slices);
      return Array.from({ length: Math.max(1, ctx.length) }, (_, i) =>
        makeStep((i * 2) % slices),
      );
    },
  },
  {
    id: 'two-step',
    name: 'Two-step',
    group: 'Reorder',
    description: 'Every slice played twice in a row',
    build: (ctx) => {
      const slices = Math.max(1, ctx.slices);
      return Array.from({ length: Math.max(1, ctx.length) }, (_, i) =>
        makeStep(Math.floor(i / 2) % slices),
      );
    },
  },
  {
    id: 'backwards',
    name: 'Backwards',
    group: 'Reorder',
    description: 'Slice order flipped end to end, each slice still forwards',
    build: (ctx) => {
      const s = base(ctx);
      const order = s.map((st) => st.slice).reverse();
      s.forEach((st, i) => (st.slice = order[i]));
      return s;
    },
  },
  {
    id: 'bar-swap',
    name: 'Bar swap',
    group: 'Reorder',
    description: 'Second half of the pattern played first',
    build: (ctx) => {
      const s = base(ctx);
      const half = Math.floor(s.length / 2);
      const order = [...s.slice(half), ...s.slice(0, half)].map((st) => st.slice);
      s.forEach((st, i) => (st.slice = order[i] ?? st.slice));
      return s;
    },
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
  {
    id: 'alt-reverse',
    name: 'Alternate reverse',
    group: 'Reverse & motion',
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
    group: 'Reverse & motion',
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
  {
    id: 'pitch-drop',
    name: 'Pitch drop',
    group: 'Reverse & motion',
    description: 'Slides a full octave down over the length of the pattern',
    build: (ctx) => {
      const s = base(ctx);
      const last = Math.max(1, s.length - 1);
      s.forEach((st, i) => (st.pitch = -Math.round((i / last) * 12)));
      return s;
    },
  },
  {
    id: 'octave-jumps',
    name: 'Octave jumps',
    group: 'Reverse & motion',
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
    id: 'filter-rise',
    name: 'Filter rise',
    group: 'Reverse & motion',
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
    id: 'ping-pong',
    name: 'Ping pong',
    group: 'Reverse & motion',
    description: 'Alternates hard left and hard right',
    build: (ctx) => {
      const s = base(ctx);
      s.forEach((st, i) => (st.pan = i % 2 === 0 ? -0.7 : 0.7));
      return s;
    },
  },
];

/** The one preset that must always be reachable. */
export const STRAIGHT_PRESET_ID = 'straight';

export const PRESET_GROUPS = [...new Set(PATTERN_PRESETS.map((p) => p.group))];
