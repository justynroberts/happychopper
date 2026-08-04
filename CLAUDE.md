# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install
npm run dev          # Vite dev server on http://localhost:5921
npm run build        # tsc -b && vite build — run after editing anything in src/
npm run typecheck    # tsc -b --noEmit
npm run preview      # serve dist/ on 5922
```

There is no test runner. The DSP is verified by driving it from the browser console
against synthesised material — see "Testing the audio path" below.

## What this is

A browser-only beat-slicing and arrangement tool. Load a WAV/MP3, detect its tempo,
chop it to a grid, rearrange the slices into a pattern, point that pattern at a
different loop, stack four tracks and bounce the result. No server, no backend, no
uploads — everything runs in Web Audio.

## Architecture

### The one idea everything hangs off

A `Step` never references audio. It references a **slice index** into whatever
source its track happens to be pointing at (`src/types.ts`). Swapping
`track.sourceId` re-chops a completely different loop through the same
arrangement of steps. Preserve this — "apply this pattern to another loop" is the
product, and it only works because patterns are audio-agnostic.

### Where state lives

- **`src/store/useStore.ts`** — one zustand store. `project` is plain serialisable
  data; `past`/`future` hold whole-project snapshots for undo. Every mutation goes
  through the internal `mutate()` helper, which clones, applies, records history
  and pushes the new snapshot into the engine. Adding an action that mutates
  `project` outside `mutate()` will silently break undo and live playback sync.
- **`src/audio/registry.ts`** — everything that *isn't* serialisable. Decoded
  `AudioBuffer`s per source, plus a memo cache of chopped/warped/reversed/pitched
  slice buffers keyed by the parameters that produced them. Anything that changes
  a source's chop grid must call `invalidateSource(id)` or you will hear stale audio.

### The audio pipeline

```
file ──▶ decode.ts ──▶ analysis.ts (onset envelope → tempo, downbeat, transients)
                   └─▶ slice.ts    (bpm + offset + bars + division → sliceEdges)

playback:  sequencer.ts (project + beat range → VoiceEvent[])
                   │
                   ├─▶ engine.ts  lookahead scheduler on the live AudioContext
                   └─▶ render.ts  same events, scheduled up-front in an
                                  OfflineAudioContext, for export and bouncing
                   │
                   └─▶ graph.ts   the mixer: per-track filter/drive/pan/sends,
                                  master reverb + delay + limiter
```

`sequencer.ts` is a pure function of `(project, beat range)`. That is deliberate:
live playback and offline bounce run the *same* code, so an export can't drift from
what you heard. If you add a playback feature, add it there, not in `engine.ts`.

### Warp modes

Set per track. They decide how a slice is made to fit its step:

- `stretch` — WSOLA time-stretch, baked offline into the cached slice buffer, so
  pitch is preserved. Pitch knobs are compensated by adjusting the stretch factor.
- `repitch` — tape style: `playbackRate = projectBpm / sourceBpm`.
- `slice` / `off` — play at natural rate, cut at the step's gate.

WSOLA and pitch-shift live in `src/audio/warp.ts` and operate on raw
`Float32Array` channel data, never on nodes.

### Tempo detection

`analysis.ts` runs spectral flux → biased autocorrelation → comb filter, then
weights each candidate by two priors:

1. a resonance curve centred on 120 BPM, and
2. **`loopFit`** — how cleanly the tempo divides the file into whole bars.

The second prior is the one doing the heavy lifting and it is an assumption a
general tempo tracker isn't allowed to make: WavChop only ever sees loops.
Autocorrelation alone cannot separate a beat from a 1.5-beat lag on steady
material; whole-bar fit can. Both priors are soft — misdetection is expected
occasionally, which is why the UI puts ×2, ÷2, tap tempo and re-detect one click
from the BPM field.

The onset envelope pads the front of the signal with `FFT_SIZE` zeros. Without it,
a loop starting on a kick loses its most important onset, because spectral flux has
nothing to difference the first frame against. `OnsetEnvelope.origin` converts frame
indices back to real time and must be applied everywhere frames become seconds.

### Scenes and clips

A scene's `clips` map has three states, and the distinction matters:

- key absent → follow the track's current pattern
- `{ patternId: null }` → deliberately silent
- `{ patternId: 'pat_x' }` → play that pattern

Never pre-fill `clips` when creating scenes or tracks; an absent key is meaningful.

## Testing the audio path

`src/main.tsx` exposes `window.__wavchop` in dev only (`useStore`, `engine`,
`registerBuffer`, `renderProject`, `makeDemoLoop`, `renderKit`, `DEMO_KITS`,
`analyse`). `lib/demo.ts` synthesises drum breaks from scratch — a small voice set
plus patterns written as one velocity string per drum lane at sixteenth
resolution — so the whole chain (detection, chop, warp, sequence, offline render)
can be exercised from the console without shipping a single sample:

```js
const { makeDemoLoop, analyse, registerBuffer, renderProject, useStore } = window.__wavchop;
const buf = makeDemoLoop(140, 2, 4);
analyse.detectTempo(analyse.onsetEnvelope(analyse.toMono(buf), buf.sampleRate),
                    { beatsPerBar: 4, duration: buf.duration });
```

Verify tempo changes against several tempos and bar counts — a change that fixes one
tempo frequently breaks another octave. `DEMO_KITS` is the wider regression set; the
detector should land on all eight kits' declared BPM:

```js
DEMO_KITS.map(k => { const b = renderKit(k);
  const t = analyse.detectTempo(analyse.onsetEnvelope(analyse.toMono(b), b.sampleRate),
                                { beatsPerBar: 4, duration: b.duration });
  return [k.name, k.bpm, Math.round(t.bpm * 10) / 10]; });
```

Note the kits themselves are imported with their BPM passed in explicitly — they are
generated, so guessing would be theatre. Detection only runs on real imports.

## UI conventions

Dark Uber-style theme, Space Grotesk for text, Spline Sans Mono for anything
numeric. Tailwind v4 with the palette defined in `@theme` in `src/index.css`; use
the `ink-*` / `acid-*` tokens and the `.btn` / `.field` / `.label` / `.panel`
component classes rather than re-deriving colours. Knobs are vertical-drag
(`components/ui/Knob.tsx`), shift for fine, double-click to reset.
