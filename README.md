# Happy Chopper

A browser-based beat slicer and pattern studio. Drop in a loop, and Happy Chopper works out
its tempo, finds the downbeat and cuts it to the grid. Rearrange the slices, reverse
them, stutter them, thin them out — then point that same pattern at a completely
different loop and hear it re-chopped. Stack four tracks, arrange them into scenes,
and bounce the whole thing to WAV.

Everything runs locally in Web Audio. No uploads, no server, no account.

```bash
npm install
npm run dev     # http://localhost:5921
```

It opens on a splash for a couple of seconds — once per visit, not on every refresh.
Click or press anything to skip it.

Your session is saved as you work and comes back on refresh — project, patterns,
arrangement and the loops themselves, audio included. **New project** in the top bar
clears it.

First run walks you through it: pull a loop out of a track, chop it, play it,
rearrange the slices, then let the presets loose. It follows what you actually do
rather than what it told you to, so you can wander off and it keeps up. The
mortarboard in the top bar replays it.

No audio to hand? Open **Breaks library** in the left rail — nine synthesised breaks
covering an Amen-style four-bar funk break, boom bap, jungle, house, trap, funk,
half-time, big beat and disco, from 82 to 172 BPM. Load several onto different tracks and start swapping patterns between them.

## What it does

**Find loops in a track** — the main way in. Load a whole song and Happy Chopper locks a bar grid across
the entire thing, then ranks every bar-aligned window by how strongly it repeats.
Pick 1, 2, 4, 8 or 16 bars, then drag the region along the waveform — snapping to a
bar, half a bar or a single beat — preview it looping, and send it to the library, or
take all eight suggestions in one go. Analysis runs in a worker with a progress bar,
so a five-minute file doesn't lock the page.

**Tempo from any loop** — every track strip shows its loop's own BPM as a button;
click it to make that the project tempo and let everything else warp to it. Lights up
when it already matches.

**Chop** — Import WAV, MP3, FLAC, OGG or M4A. Tempo detection, downbeat detection and
transient detection run on import. Set the grid from quarter notes down to 1/64 and
triplets, snap the cuts to transients when the source drifts, nudge the downbeat by the
millisecond, and audition every slice from the pad bank. While a pattern plays, the
waveform marks where in the sample the sound is coming from — it jumps between slices
rather than sweeping, which is exactly what a chopped pattern does — and the matching
pad lights up.

**Sequence** — The step grid is the heart of it. Drag steps to reorder, alt-drag to copy
a slice onto another step, right-click to reverse, double-click to mute. Or type the
order out by hand in the order field — `1 1 5 - 3 3 8 2` — which round-trips with the
grid, and set a step's slice number directly in the inspector. Presets, transforms
and the typed order live in palettes that stay open while you work, so the grid gets
the screen.

**A hundred and eight presets**, one toolbar button per kind of move:

| | |
|---|---|
| **Bars** (21) | Swap any two, rotate either way, mirror, outside-in, each bar twice, lock to one bar, shuffle, **Junglify** |
| **Half bars** (12) | Swap the halves of every bar, rotate by half a bar, mirror, every other half, lock to one |
| **Beats** (10) | Push or pull a beat, swap beat pairs, mirror, shuffle, lock to beat 1 |
| **Steps** (9) | Backwards, two-step, pairs swapped, odds then evens, scatter |
| **FX** (11) | Telephone, underwater, wah, radio tuning, tremolo, auto pan, riser, faller, tape warble, sub drop, air |
| **Characters** (12) | Whole recipes — Dubwise, Glitch, DnB roller, Footwork, Vaporwave, Dusty, Broken, Build and drop, Tape warp, Hyper, Ghost town, Stutter fade |
| **Mutes** (9) · **Rolls** (8) · **Motion** (11) · **Feel** (5) | Gaps, ratchets, pitch/filter/pan sweeps, swing and probability |

**Mix mode** turns presets into layers. Off, each one rebuilds from a straight chop
so it's predictable. On, they stack — mute every 4th, then reverse alternates, then
add machine-gun ratchets, then ping-pong the pan, and you have all four at once.
Reorders move whole steps, so flipping a pattern backwards takes its rolls with it.

**Straight is always one click away.** It sits outside the preset list as its own
button and rebuilds the plain 1:1 chop at the loop's full slice count, with every
per-step tweak reset. It's generated from whatever loop the track is holding rather
than stored, so there's no copy of it to edit, rename or delete — no matter how far
you take a pattern, that button brings it back. Per step you
get gain, pan, pitch, gate, retrigger count with a decay/swell ramp, trigger
probability, timing nudge, playback rate and a filter. Pattern-wide transforms cover
flip, rotate, shuffle, reverse-all, reverse-alternate, reslice, humanise, stutter, thin,
half-time and double-time.

**Apply a pattern to any loop** — Steps store slice numbers, not audio. Change a track's
loop and the pattern re-chops the new material. One click copies a pattern to another
track.

**Warp** — Per track: WSOLA time-stretch that holds pitch while conforming to the project
tempo, tape-style repitch, hard slice, or off. Pitch shifting from -24 to +24 semitones
per step, per track and per source.

**Mix** — Four tracks (add more, clear one, clear them all, or remove a track), each
with filter, drive, pan, level, and sends to a shared reverb and a tempo-synced delay.
Master bus has a limiter and metering.

**Arrange** — Scenes down the page, tracks across. Each cell follows the track, plays a
specific pattern, or stays silent.

**Bounce and export** — Resample any track's pattern back into the loop library and chop
that. Export the full arrangement or a looped pattern as 16/24-bit PCM or 32-bit float
at 44.1, 48 or 96 kHz, as a mixdown or as per-track stems. Save the project as a
self-contained `.chop` file with the audio embedded.

## Keyboard

| | |
|---|---|
| `Space` | Play / stop |
| `⌘Z` / `⇧⌘Z` | Undo / redo |
| `1`–`8` | Select track |
| `[` `]` | Previous / next view |
| `R` `M` `X` `D` | Reverse / mute / clear / duplicate the selected steps |
| `←` `→` | Move step earlier / later |
| `↑` `↓` | Next / previous slice (`⇧` for pitch) |

## Notes

Loop import and track import use different tempo detectors, because they're different
problems. For a short loop, Happy Chopper weights candidates by how cleanly they divide the
file into whole bars — that's what tells a beat from a 1.5-beat lag. For a whole track
it scores candidate tempi by how consistently a beat grid lands on onsets, refining
over a widening window until the error is around a thousandth of a BPM, which is what
keeps the grid aligned across five minutes.

Both still guess the wrong octave occasionally on genuinely ambiguous material — a
174 BPM break is a defensible 87. The spacing is right either way, and ×2, ÷2, tap
tempo and re-detect all sit next to the BPM field.

Stereo is preserved throughout; the WSOLA similarity search runs on a mono sum and
applies the same offsets to both channels, so the image stays intact.

## Adding real breaks

The built-in library is synthesised so the repo ships no audio at all. To add real
loops, drop the files into `public/breaks/` and list them in `manifest.json` —
they appear in the library above the generated kits, with their licence shown.
`public/breaks/README.md` has the field reference and, more importantly, a note on
which licences actually permit redistribution. "Free to download" is not the same
permission, and most commercial sample packs let you use the sounds in a track while
explicitly forbidding shipping the raw samples.

## Notes on the synthesised breaks

The built-in breaks are synthesised, not sampled — the repo ships no audio. The
Amen-style kit reproduces the structure that makes the original endlessly chop-able
(two identical bars, bar 3 with its second snare pushed late, bar 4 with the downbeat
kick dropped) but it is not that recording, which is copyrighted. If you own a copy,
drag it in — the loop finder exists precisely to lift a clean four or eight bars out
of a full track.

Built with React, TypeScript, Vite, Tailwind and the Web Audio API.
