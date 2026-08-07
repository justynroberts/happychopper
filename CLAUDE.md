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

### Presets are generators, not data

`src/store/presets.ts` holds each preset as a `build(ctx)` function over the
track's current slice count, not as a stored `Pattern`. That is what makes
`straight` a dependable return point: there is no stored copy to corrupt, rename
or delete, and it fits whatever loop the track holds — 16 slices or 128. Don't
"optimise" this into seeded pattern objects; the immutability is the feature.

**Mix mode lives entirely in `base(ctx)`.** With `layer` off it returns a straight
chop, so a preset is predictable and repeatable; with `layer` on it returns the
current pattern, so the preset stacks. Every preset starts from `base(ctx)` and
therefore needs no knowledge of which mode it's in — that's the whole mechanism,
so a new preset gets mix support for free as long as it starts there. `straight`
is the exception and always rebuilds; the store forces `layer: false` for it.

**Recipes compose other presets.** `chain(ctx, ids)` runs several presets back to
back with `layer: true` — the Mix toggle used from the inside. That's how the
Characters group works, and it means a recipe inherits any fix to the presets it's
built from, and still honours the user's own Mix setting, because `base(ctx)`
decides whether the chain starts from a straight chop or from what's already there.
`chain` reads `PATTERN_PRESETS` at build time, not at module init, so a recipe
referencing a preset declared later in the array is fine.

**Block reordering is the workhorse.** Nearly every "move things around" preset is
the same operation at a different scale: chop the pattern into equal blocks — bars,
half bars, beats, single steps — and play them in a different order.
`reorderBlocks(ctx, size, order)` does that, `store/presetOrders.ts` holds the
order functions (`swapBlocks`, `rotateBlocks`, `mirrorBlocks`, `outsideIn`,
`lockTo`, `doubleUp`, …), and `bars()` / `halves()` / `beats()` are the three
scales. A new variation is a name and an order function, not another hand-rolled
loop — that's why Bars, Half bars and Beats have 43 presets between them.

Reorders go through `permute`, which moves **whole steps** rather than just slice
numbers. That's what makes them compose: layer "backwards" over a pattern with
rolls at the end and the rolls travel to the front with their steps. Bar-level
presets are `reorderBars` / `reorderWithinBars` on top of `permute`, taking an
order array — `[0, 1, 3, 2]` swaps bars 3 and 4. `junglify` composes both: swap
the middle quarters of every bar, reverse the last sixteenth of alternate beats,
ghost the offbeats, roll out of the final bar.

### Top bar width

It has to hold transport, position, tempo, view tabs and every project action on
one line. Measured at 1280 it overflowed by 58px, with the right-hand cluster
alone at 411px. The fix, in order of how much it bought:

- Five icon buttons of file and help actions folded into one `Popover` menu
  (`compact` mode, icon only). That cluster is now 171px, and the actions are
  more findable with labels on them than they were as bare icons.
- Progressive disclosure by breakpoint rather than shrinking everything: swing
  above 2xl, master meter above xl, loop-length hint above lg, full view labels
  above xl ("Seq" below), Play/Stop wording above lg.

Fits with room to spare at 1280, 1024 and 900 (878px intrinsic). If you add
anything here, measure `header.scrollWidth - header.clientWidth` at 1024 before
calling it done.

### Sequence view chrome

Presets get one toolbar button per group — Steps, Mutes, Bars, Half bars, Beats,
Rolls, Motion, Feel — each opening a palette of just that group. `PRESET_MENUS` is
derived from the data, so adding a preset in a new group adds its button. Straight
and the Mix toggle sit outside as their own controls; Shape (transforms) and Order
follow.
Popovers deliberately **stay open when you click inside them**: these are used in
bursts, and a menu that closes on every click doubles the click count.

### Slice crossfades — do not "simplify" this

Each slice buffer carries `SLICE_XFADE` (3 ms) of the audio *before* it, reported
as `SliceAudio.preroll`. The sequencer schedules the voice that much early and
`playVoice` fades in across exactly that window while the previous slice fades out
across the same window, **linearly**.

Every part of that is load-bearing, and each was arrived at by breaking it:

- **Lead-in, not a fade from silence.** Fading each slice up from zero eats the
  transient. Measured: hits arrived 5.9 ms soft and late, and a 1:1 chop
  correlated **−0.375** with its own source. That is what "jittery" was.
- **Linear, not equal-power.** Across a 1:1 chop both sides of the crossfade hold
  *identical* audio, and `a + (1 − a)` is the only pair that sums back to the
  original. Equal-power would bump every boundary by 3 dB.
- **Fixed length, not adaptive.** An earlier attempt scaled the fade by how loud
  the signal was at the cut. Sustained material is loud at every cut, so it got
  the maximum fade every time — a −2.3 dB notch at every sixteenth, an 8.5 Hz
  ripple.
- **Uniform slice lengths.** Another attempt snapped cuts to nearby quiet points.
  That made slice *lengths* vary while grid spacing stayed fixed, so slices
  overlapped by up to 2 ms of identical audio — audible as doubling.

The regression test is reconstruction: a 1:1 chop at matching tempo must
reproduce its source. Currently correlation 0.9998 on a sine (−34 dB residual),
0.9994 on a saw bass, 0.935 on drums, with 1 sample of lag. If a change to slicing
or the voice envelope moves those numbers, it is wrong.

### Offline render latency

`DynamicsCompressorNode` has ~6 ms of internal lookahead that the API doesn't
expose. `renderProject` measures it (`measureGraphLatency` pushes an impulse
through an identical graph), renders that much extra, and trims it off the front.
Without it every bounce and export lands 6 ms late with its tail clipped, and
bouncing twice drifts 12 ms.

### Warp modes

Set per track. They decide how a slice is made to fit its step:

- `stretch` — WSOLA time-stretch, baked offline into the cached slice buffer, so
  pitch is preserved. Pitch knobs are compensated by adjusting the stretch factor.
- `repitch` — tape style: `playbackRate = projectBpm / sourceBpm`.
- `slice` / `off` — play at natural rate, cut at the step's gate.

WSOLA and pitch-shift live in `src/audio/warp.ts` and operate on raw
`Float32Array` channel data, never on nodes.

### Two tempo paths, and why they differ

**Loops** (`detectTempo`, `src/audio/analysis.ts`) — a few seconds of audio, so
autocorrelation plus priors is enough.

**Whole tracks** (`lockTempo`) — a different problem, solved differently, because
autocorrelation reliably finds *a* pulse and routinely picks the wrong multiple of
it. Three things make it work, and all three are load-bearing:

1. **Geometric mean, short window.** `gridScore` averages onset strength at grid
   points in the log domain. An arithmetic mean cannot tell 128 BPM from 102.4 on
   sixteenth-note material — a grid four fifths too slow still lands on the
   sixteenth grid forever, it just cycles through positions. The geometric mean
   punishes a grid that sometimes lands on nothing, which is exactly what a wrong
   ratio does. It's also very sensitive to tempo error, so candidate ratios are
   judged on a 30-second window where drift can't accumulate.
2. **Hierarchical refinement, arithmetic.** `refineTempo` starts on 20 seconds with
   a ±3% span, then triples the window and shrinks the span to twice the previous
   step size, until the window is the whole file. The score surface gets sharper
   the more beats it covers — a peak 0.01% wide over four minutes — so one flat
   sweep would step straight over it. This is what gets the error down to
   ~0.001 BPM, which is what keeps a bar grid aligned across a five-minute track.
3. **Phase oversampled 4× per frame.** Onsets are only a few frames wide; a
   one-frame phase grid makes a correct tempo score like a wrong one.

`OnsetEnvelope.low` is a second envelope from bins under 200 Hz, used only to pick
which beat of the bar is the downbeat. Snares generate more spectral flux than
kicks, so choosing the "accented" beat from the full-band envelope finds the
backbeat every time.

Expect the octave to be wrong sometimes on genuinely ambiguous material (a 174 BPM
break reads as 87). The grid spacing is still coherent, and ×2/÷2 is in the UI.

Opening the finder stops the transport and closing it puts it back — the preview
shares the master bus with the sequencer, so tracks running over the top make
auditioning pointless. That lives in `App`, not in the finder: StrictMode invokes
mount effects twice, and the cleanup in between restarted playback the instant it
had been stopped. Anything else that needs "do this once per open" belongs at the
modal's owner for the same reason.

`findLoopCandidates` (`src/audio/loops.ts`) answers "is this a good four-bar loop?"
as "does this four bars repeat?" — the primary signal is correlation between a
bar-aligned window and the window straight after it. Suggestions are then spaced at
least eight bars apart, because eight variations on the same passage is not a list
of suggestions.

Analysis runs in `trackAnalysis.worker.ts`; a five-minute file is tens of thousands
of FFTs and would freeze the page on the main thread. Audio is downmixed and
decimated to 22 kHz first (`monoForAnalysis`) — onset detection doesn't need
bandwidth, and a 96 kHz decode makes four times the frames it needs.

### The loop prior in `detectTempo`

`analysis.ts` runs spectral flux → biased autocorrelation → comb filter, then
weights each candidate by two priors:

1. a resonance curve centred on 120 BPM, and
2. **`loopFit`** — how cleanly the tempo divides the file into whole bars.

The second prior is the one doing the heavy lifting and it is an assumption a
general tempo tracker isn't allowed to make: Happy Chopper only ever sees loops.
Autocorrelation alone cannot separate a beat from a 1.5-beat lag on steady
material; whole-bar fit can. Both priors are soft — misdetection is expected
occasionally, which is why the UI puts ×2, ÷2, tap tempo and re-detect one click
from the BPM field.

The onset envelope pads the front of the signal with `FFT_SIZE` zeros. Without it,
a loop starting on a kick loses its most important onset, because spectral flux has
nothing to difference the first frame against. `OnsetEnvelope.origin` converts frame
indices back to real time and must be applied everywhere frames become seconds.

### Deleting and clearing tracks

Three things have to happen together, and missing any one of them produces the
symptom "it goes weird":

1. **Selection must follow.** `selectedTrackId` pointing at a deleted track is the
   worst state to be in — `TrackStrip` highlights nothing while `SequenceView`
   silently falls back to `tracks[0]`, so edits land on a track you aren't looking
   at. `removeTrack` moves the selection to whatever took the deleted track's index.
2. **Stale step ids must go.** `selectedSteps` holds ids, and patterns outlive the
   tracks that used them, so a leftover selection can reappear on another track
   that happens to share the pattern. Cleared on removal, and on `clearTrack` only
   when the cleared track is the selected one — clearing track 3 shouldn't wipe
   your selection on track 1.
3. **Graph nodes must be released.** `syncGraph` prunes `graph.tracks` entries with
   no matching project track. They're silent once nothing routes to them but stay
   wired to the master bus for the life of the session. Teardown ramps the volume
   down and disconnects on a timer, because voices are scheduled a lookahead window
   ahead and a track deleted mid-bar has notes already committed to it.

Neither operation deletes patterns or sources — both live in shared pools that
scenes and other tracks reference. The cost is orphans, so `unusedPatternIds`
(nothing in `tracks[].patternId` or any `scene.clips[*].patternId` points at it)
backs a collect button in the sequence header. Collection is explicit rather than
automatic: a pattern you just unassigned is very often one you are about to
reassign.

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

Dark theme on an electric-violet accent. Fredoka throughout for UI text and the
`.display` class, DM Mono for anything numeric — numerics need a real mono so
tabular columns line up in the transport and step badges.

Accent lives entirely in the `volt-*` tokens in `src/index.css` — changing the
theme is three values there plus the handful of canvas fill strings that can't
read CSS variables (`TrackOverview`, `Meter`, `Knob`, `Waveform`). Track and
source colours are separate palettes in `store/defaults.ts` and `audio/decode.ts`,
deliberately kept clear of the accent so a selected track never reads as "active
UI".

`ui/Spectrum.tsx` spaces bars logarithmically rather than one per FFT bin —
linear bins give half the display to 10–20 kHz, where there's rarely anything,
while the kick and snare fight over two pixels. There's also a gentle upward tilt
with frequency, or the right-hand side never moves on real material. Bars fall
slower than they rise and the peak caps slower still, because a display that
tracks the signal exactly is unreadable at 60fps.

Animation classes are all in `index.css` (`pop`, `rise`, `hit`, `breathe`,
`shimmer`, `slide-in`, `zoom-in`, `fade-in`, `spotlight`, `wiggle`), transform and
opacity only so nothing can cost a frame while the scheduler is running, and all
disabled under `prefers-reduced-motion`.

### The breaks are synthesised, deliberately

`lib/demo.ts` generates every kit from a small drum voice set rather than
shipping samples. That is a licensing decision as much as a size one: the famous
breaks are copyrighted recordings, and the repo can't redistribute them. The
Amen-style kit reproduces the *rhythm* — which is not copyrightable — with the
canonical four-bar structure: two identical bars, bar 3 pushing its second snare
a sixteenth late, bar 4 dropping the downbeat kick. That asymmetry is why the
original chops so well, and it's what makes bar-level presets worth having.

`kit.room` adds early reflections and a short dark tail. Those breaks were cut
live in a room, and that bleed is part of why slices sit together when you
rearrange them.

### Splash

`components/Splash.tsx` shows **once per visit**, tracked in sessionStorage —
opening the app should greet you, reloading twenty times while you work should
not. Closing the tab resets it. The flag is written when the splash *mounts*, not
when it finishes, so reloading mid-splash doesn't bring it straight back.

It doubles as the boot screen when it does show: session restore runs underneath,
so the two-second hold does real work rather than stalling, and it won't leave
until `ready`. Click or any key skips the remaining hold, but not the wait for
`ready`. On the loads where it's skipped, `App` still renders a quiet cover while
`booting` — without it the empty default project shows and is replaced a moment
later, which reads as data loss.

`.fade-out` needs `forwards`, or the element snaps back to full opacity for the
frame between the animation ending and React unmounting it.

Testing it through the browser tools is awkward: an `evaluate` call lands ~10–15 s
after page load, long past a 2 s splash. Raise `MIN_VISIBLE_MS` temporarily to
inspect it, and put the whole timeline inside a single `evaluate` that awaits
across the transition rather than making several calls.

### Chop-screen playhead

A pattern doesn't run through the sample, it jumps around it, so the marker in
`ChopView` isn't a linear playhead — it's "where in the source the sound you're
hearing comes from". Resolved through whichever track is playing that source:
current step → that step's slice → the region to light up, with the fraction
running backwards for reversed steps. It teleports between slices, which is the
honest picture of what a chopped pattern is doing.

### Two kinds of saving

- **`store/session.ts`** — invisible autosave to IndexedDB, restored on refresh.
  IndexedDB rather than localStorage because the audio has to come with it and two
  loops blow the 5 MB budget. Audio is stored as 16-bit WAV bytes (structured
  cloneable, no base64 inflation) and encodings are cached per source id, since
  samples never change after import — only their metadata does. `App` restores
  before its first render: showing the empty default project and swapping it a
  moment later reads as data loss.
- **`store/persist.ts`** — the explicit "save a `.chop` file" flow. Reads the old
  `wavchop-project` magic as well as the current one.

Autosave means the app can never be empty again unless something clears it, which
is why **New project** exists in the top bar. Removing it would trap people.

### Tutorial

`components/Tutorial.tsx`. Steps carry a `done` predicate and completion
**latches** — two reasons. Some conditions stop holding (the loop finder's fails
the moment you close it), and people don't follow instructions in order: load a
break from the library instead of opening the finder and the tour has to notice
you're already past that step rather than waiting forever. Steps with no `done`
are things to read and wait for Next; Back sets `paused` so auto-advance stops
fighting you. Anchors are `data-tour` attributes — grep before renaming one. Tailwind v4 with the palette defined in `@theme` in `src/index.css`; use
the `ink-*` / `acid-*` tokens and the `.btn` / `.field` / `.label` / `.panel`
component classes rather than re-deriving colours. Knobs are vertical-drag
(`components/ui/Knob.tsx`), shift for fine, double-click to reset.
