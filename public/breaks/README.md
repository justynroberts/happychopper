# Breaks pack

Audio dropped in this folder shows up in the **Breaks library** in the left rail,
alongside the synthesised kits. Two steps: put the file here, add a line to
`manifest.json`.

```json
{
  "breaks": [
    {
      "id": "my-break",
      "name": "Some Break",
      "file": "some-break.wav",
      "bpm": 136,
      "bars": 4,
      "description": "Four bars, live room",
      "licence": "CC0",
      "credit": "Recorded by …",
      "source": "https://…"
    }
  ]
}
```

`id`, `name` and `file` are required. Everything else is optional:

- **`bpm`** — a declared tempo is trusted over detection, which is worth setting
  because the analyser occasionally picks the wrong octave on ambiguous material.
  Leave it out and WavChop works it out on load.
- **`bars`** — likewise inferred from tempo and duration if omitted.
- **`licence` / `credit`** — shown in the library. Several licences that allow
  redistribution require attribution to travel with the file, so this isn't
  decoration.

WAV, MP3, FLAC, OGG and M4A all decode. WAV is the obvious choice for loops —
no encoder delay to knock the downbeat out.

## What's safe to put here

This folder gets committed and redistributed with the app, which is a higher bar
than using a sample in a track of your own. Safe:

- **CC0 / public domain** — no conditions.
- **CC BY** — fine, as long as the `credit` field is filled in.
- **Your own recordings**, or anything you hold the rights to.
- Material explicitly licensed for **redistribution** by whoever made it.

Not safe, however widely available it is:

- Commercial sample packs. Almost all of them license you to *use* the sounds in
  your music while explicitly forbidding redistribution of the raw samples —
  which is what putting them here does.
- Breaks lifted from records. The Amen break is the obvious one: the most sampled
  recording in history is still a copyrighted recording.
- Anything where "free to download" is doing the work. That is not the same
  permission as "free to redistribute".

If you want a specific break and can't clear it, the loop finder is the answer —
load the record you own and lift the bars out locally. Nothing leaves the browser.
