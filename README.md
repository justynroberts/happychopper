# WavChop

A browser-based beat slicer and pattern studio. Drop in a loop, and WavChop works out
its tempo, finds the downbeat and cuts it to the grid. Rearrange the slices, reverse
them, stutter them, thin them out — then point that same pattern at a completely
different loop and hear it re-chopped. Stack four tracks, arrange them into scenes,
and bounce the whole thing to WAV.

Everything runs locally in Web Audio. No uploads, no server, no account.

```bash
npm install
npm run dev     # http://localhost:5921
```

No audio to hand? Open **Breaks library** in the left rail — eight synthesised breaks
covering boom bap, jungle, house, trap, funk, half-time, big beat and disco, from 82 to
172 BPM. Load several onto different tracks and start swapping patterns between them.

## What it does

**Chop** — Import WAV, MP3, FLAC, OGG or M4A. Tempo detection, downbeat detection and
transient detection run on import. Set the grid from quarter notes down to 1/64 and
triplets, snap the cuts to transients when the source drifts, nudge the downbeat by the
millisecond, and audition every slice from the pad bank.

**Sequence** — The step grid is the heart of it. Drag steps to reorder, alt-drag to copy
a slice onto another step, right-click to reverse, double-click to mute. Per step you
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

**Mix** — Four tracks (add more), each with filter, drive, pan, level, and sends to a
shared reverb and a tempo-synced delay. Master bus has a limiter and metering.

**Arrange** — Scenes down the page, tracks across. Each cell follows the track, plays a
specific pattern, or stays silent.

**Bounce and export** — Resample any track's pattern back into the loop library and chop
that. Export the full arrangement or a looped pattern as 16/24-bit PCM or 32-bit float
at 44.1, 48 or 96 kHz, as a mixdown or as per-track stems. Save the project as a
self-contained `.wavchop` file with the audio embedded.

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

Tempo detection assumes you are loading a loop — it weights candidates by how cleanly
they divide the file into whole bars, which is what lets it tell a beat from a
1.5-beat lag. It still guesses the wrong octave occasionally on ambiguous material, so
×2, ÷2, tap tempo and re-detect all sit next to the BPM field.

Stereo is preserved throughout; the WSOLA similarity search runs on a mono sum and
applies the same offsets to both channels, so the image stays intact.

Built with React, TypeScript, Vite, Tailwind and the Web Audio API.
