# Guitalele Chords

A free chord library for the six-string guitalele (tuned A · D · G · C · E · A).

**Live site: https://blue-grid.github.io/guitalele/**

Pick a root and a chord type to see every playable shape on the fretboard, with notes, intervals and fingerings — and hear it strummed or arpeggiated.

## Features

- **Chord finder** — 12 roots × 20 chord types (triads, sevenths, sixths, add9, ninths), or search by name (`Am7`, `F#m7b5`, `Bbmaj7`).
- **Fretboard view** — the selected voicing across 15 frets, dots coloured by chord role. Switch labels between notes, fingers and intervals, or show every chord tone on the neck. Tap any dot or string name to hear it.
- **Diagram view** — every voicing as a full chord diagram in a swipeable row.
- **Playback** — strum or arpeggio, with optional autoplay when you change chord or voicing.
- **Progression builder** — add chords, drag to reorder, play the whole progression, and export it as a PNG or PDF chart.
- **Shareable links** — every chord has its own URL, e.g. `#A/m7`.

Voicings aren't hand-entered: they're generated for the guitalele tuning and filtered for playability (≤ 4 fingers, 4-fret span, root in the bass).

## Run locally

No build step. Serve the folder with any static server:

```sh
python -m http.server
```

Then open http://localhost:8000.

## Project structure

```
index.html          page markup
css/styles.css      design tokens and styles
js/theory.js        chord theory and the voicing generator
js/render.js        SVG chord diagrams and fretboard
js/audio.js         plucked-string synth (Web Audio)
js/progression.js   progression builder and PNG/PDF export
js/app.js           page controller
```

---

Created by [Omid Akbari](https://omid-akbari.com).
