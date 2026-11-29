# Guitalele Chords

Free chord, chord-identifier and scale tools for the six-string guitalele (tuned A · D · G · C · E · A).

**Live site: https://blue-grid.github.io/guitalele/**

## Features

### Chords
- **Chord finder:** 12 roots × 20 chord types (triads, sevenths, sixths, add9, ninths). You can also search by name (`Am7`, `F#m7b5`, `Bbmaj7`).
- **Standard shapes first:** each chord opens on the standard guitalele shape, checked against a reference chord chart. Other playable shapes for the tuning follow.
- **Fretboard view:** the selected shape across 15 frets, with dots coloured by chord role. Labels can show notes, fingers or intervals, and you can show every chord tone on the neck. Tap any dot or string name to hear it.
- **Diagram view:** every shape as a full chord diagram in a swipeable row.
- **Progression builder:** add chords, drag to reorder, play the whole progression, and save it as a PNG or PDF chart.

### Chord identifier
- Tap notes on the fretboard, one per string, and the closest chord is named as you go. Slash chords are included (`F/A`).
- Close matches show what is missing or extra, and other possible names are listed.
- Add the shape to the same progression used by the chord finder.

### Scales & modes
- Major, natural/harmonic/melodic minor, major and minor pentatonic, blues, and all seven modes, on any root.
- **CAGED patterns:** five positions per scale. Play one pattern up and down, or all five up the neck, with each note highlighted as it sounds.
- Notes and degrees, the whole/half-step formula, and the chords in the key as diagrams you can tap to hear.

### Everywhere
- **Playback:** strum or arpeggio. Only one sound plays at a time, and every play button turns into Stop while it plays.
- **Shareable links:** chords (`index.html#A/m7`), shapes (`identify.html#x32010`) and scales (`scales.html#A/dorian`).

## Use it offline

There's no build step and no server needed. Download the repository and open `index.html` in a browser. Google Fonts load when you're online; offline, the pages fall back to system fonts.

## Project structure

```
index.html          chord finder
identify.html       chord identifier
scales.html         scales & modes
css/styles.css      design tokens and styles
js/theory.js        chord and scale theory, standard shapes, voicing generator, chord identification
js/render.js        SVG chord diagrams and fretboards
js/audio.js         plucked-string synth (Web Audio), one sound at a time
js/progression.js   progression builder and PNG/PDF export
js/site.js          shared navigation
js/app.js           chord finder page
js/identify.js      chord identifier page
js/scales.js        scales page
```

---

Created by <a href="https://omid-akbari.com" target="_blank" rel="noopener noreferrer">Omid Akbari</a>.
