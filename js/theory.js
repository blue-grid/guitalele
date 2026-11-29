/* Guitalele music theory + voicing engine.
   Exposes window.GT. No dependencies. Strings are indexed low → high (0 = low A). */
(function () {
  'use strict';

  // Standard guitalele tuning: A2 D3 G3 C4 E4 A4 (a guitar capoed at the 5th fret)
  const TUNING = [
    { name: 'A', pc: 9, midi: 45 },
    { name: 'D', pc: 2, midi: 50 },
    { name: 'G', pc: 7, midi: 55 },
    { name: 'C', pc: 0, midi: 60 },
    { name: 'E', pc: 4, midi: 64 },
    { name: 'A', pc: 9, midi: 69 },
  ];
  const STRINGS = TUNING.length;
  const MAX_FRET = 15;

  const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

  // Roots as players name them (one spelling per pitch class).
  const ROOTS = [
    { id: 'C',  label: 'C',  pc: 0,  letter: 0, acc: 0 },
    { id: 'Cs', label: 'C♯', pc: 1,  letter: 0, acc: 1 },
    { id: 'D',  label: 'D',  pc: 2,  letter: 1, acc: 0 },
    { id: 'Eb', label: 'E♭', pc: 3,  letter: 2, acc: -1 },
    { id: 'E',  label: 'E',  pc: 4,  letter: 2, acc: 0 },
    { id: 'F',  label: 'F',  pc: 5,  letter: 3, acc: 0 },
    { id: 'Fs', label: 'F♯', pc: 6,  letter: 3, acc: 1 },
    { id: 'G',  label: 'G',  pc: 7,  letter: 4, acc: 0 },
    { id: 'Ab', label: 'A♭', pc: 8,  letter: 5, acc: -1 },
    { id: 'A',  label: 'A',  pc: 9,  letter: 5, acc: 0 },
    { id: 'Bb', label: 'B♭', pc: 10, letter: 6, acc: -1 },
    { id: 'B',  label: 'B',  pc: 11, letter: 6, acc: 0 },
  ];

  // Interval = [degree, semitones, label, role]. role drives colour.
  const I = {
    R:   [1, 0, 'R', 'root'],
    b3:  [3, 3, '♭3', 'third'],
    M3:  [3, 4, '3', 'third'],
    b5:  [5, 6, '♭5', 'fifth'],
    P5:  [5, 7, '5', 'fifth'],
    s5:  [5, 8, '♯5', 'fifth'],
    M2:  [2, 2, '2', 'color'],
    P4:  [4, 5, '4', 'color'],
    M6:  [6, 9, '6', 'color'],
    bb7: [7, 9, '𝄫7', 'seventh'],
    b7:  [7, 10, '♭7', 'seventh'],
    M7:  [7, 11, '7', 'seventh'],
    M9:  [9, 14, '9', 'color'],
  };

  // `opt` lists interval keys that may be dropped in a voicing.
  const TYPES = [
    { id: 'maj',   suffix: '',      name: 'major',              group: 'Triads',   iv: ['R', 'M3', 'P5'] },
    { id: 'm',     suffix: 'm',     name: 'minor',              group: 'Triads',   iv: ['R', 'b3', 'P5'] },
    { id: 'dim',   suffix: 'dim',   name: 'diminished',         group: 'Triads',   iv: ['R', 'b3', 'b5'] },
    { id: 'aug',   suffix: 'aug',   name: 'augmented',          group: 'Triads',   iv: ['R', 'M3', 's5'] },
    { id: 'sus2',  suffix: 'sus2',  name: 'suspended second',   group: 'Triads',   iv: ['R', 'M2', 'P5'] },
    { id: 'sus4',  suffix: 'sus4',  name: 'suspended fourth',   group: 'Triads',   iv: ['R', 'P4', 'P5'] },
    { id: '5',     suffix: '5',     name: 'power chord',        group: 'Triads',   iv: ['R', 'P5'] },
    { id: '7',     suffix: '7',     name: 'dominant seventh',   group: 'Sevenths', iv: ['R', 'M3', 'P5', 'b7'], opt: ['P5'] },
    { id: 'maj7',  suffix: 'maj7',  name: 'major seventh',      group: 'Sevenths', iv: ['R', 'M3', 'P5', 'M7'], opt: ['P5'] },
    { id: 'm7',    suffix: 'm7',    name: 'minor seventh',      group: 'Sevenths', iv: ['R', 'b3', 'P5', 'b7'], opt: ['P5'] },
    { id: 'm7b5',  suffix: 'm7♭5',  name: 'half-diminished',    group: 'Sevenths', iv: ['R', 'b3', 'b5', 'b7'] },
    { id: 'dim7',  suffix: 'dim7',  name: 'diminished seventh', group: 'Sevenths', iv: ['R', 'b3', 'b5', 'bb7'] },
    { id: 'mmaj7', suffix: 'm(maj7)', name: 'minor major seventh', group: 'Sevenths', iv: ['R', 'b3', 'P5', 'M7'], opt: ['P5'] },
    { id: '7sus4', suffix: '7sus4', name: 'seventh suspended fourth', group: 'Sevenths', iv: ['R', 'P4', 'P5', 'b7'], opt: ['P5'] },
    { id: '6',     suffix: '6',     name: 'major sixth',        group: 'Added',    iv: ['R', 'M3', 'P5', 'M6'], opt: ['P5'] },
    { id: 'm6',    suffix: 'm6',    name: 'minor sixth',        group: 'Added',    iv: ['R', 'b3', 'P5', 'M6'], opt: ['P5'] },
    { id: 'add9',  suffix: 'add9',  name: 'added ninth',        group: 'Added',    iv: ['R', 'M3', 'P5', 'M9'] },
    { id: '9',     suffix: '9',     name: 'dominant ninth',     group: 'Added',    iv: ['R', 'M3', 'P5', 'b7', 'M9'], opt: ['P5'] },
    { id: 'maj9',  suffix: 'maj9',  name: 'major ninth',        group: 'Added',    iv: ['R', 'M3', 'P5', 'M7', 'M9'], opt: ['P5'] },
    { id: 'm9',    suffix: 'm9',    name: 'minor ninth',        group: 'Added',    iv: ['R', 'b3', 'P5', 'b7', 'M9'], opt: ['P5'] },
  ];

  // Aliases for the free-text search ("Am7", "Cmaj7", "F#-", "Bbsus").
  const TYPE_ALIASES = {
    '': 'maj', 'maj': 'maj', 'major': 'maj', 'M': 'maj',
    'm': 'm', 'min': 'm', 'minor': 'm', '-': 'm',
    'dim': 'dim', '°': 'dim', 'o': 'dim',
    'aug': 'aug', '+': 'aug',
    'sus2': 'sus2', 'sus4': 'sus4', 'sus': 'sus4',
    '5': '5',
    '7': '7', 'dom7': '7',
    'maj7': 'maj7', 'M7': 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', 'ma7': 'maj7',
    'm7': 'm7', 'min7': 'm7', '-7': 'm7',
    'm7b5': 'm7b5', 'm7♭5': 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5',
    'dim7': 'dim7', '°7': 'dim7', 'o7': 'dim7',
    'mmaj7': 'mmaj7', 'm(maj7)': 'mmaj7', 'mM7': 'mmaj7', 'minmaj7': 'mmaj7',
    '7sus4': '7sus4', '7sus': '7sus4',
    '6': '6', 'm6': 'm6', 'min6': 'm6',
    'add9': 'add9', 'add2': 'add9',
    '9': '9', 'maj9': 'maj9', 'M9': 'maj9', 'm9': 'm9', 'min9': 'm9',
  };

  const mod = (n, m) => ((n % m) + m) % m;

  function accidental(n) {
    return n === 0 ? '' : n === 1 ? '♯' : n === 2 ? '𝄪' : n === -1 ? '♭' : n === -2 ? '𝄫' : '';
  }

  // Spell an interval above a root with the correct letter (C → E♭, not D♯).
  function spell(root, ivKey) {
    const [deg, semis] = I[ivKey];
    const letter = mod(root.letter + deg - 1, 7);
    const target = mod(root.pc + semis, 12);
    let diff = mod(target - LETTER_PC[letter], 12);
    if (diff > 6) diff -= 12;
    return LETTERS[letter] + accidental(diff);
  }

  function getChord(rootId, typeId) {
    const root = ROOTS.find(r => r.id === rootId) || ROOTS[0];
    const type = TYPES.find(t => t.id === typeId) || TYPES[0];
    const tones = type.iv.map(k => ({
      key: k,
      label: I[k][2],
      role: I[k][3],
      pc: mod(root.pc + I[k][1], 12),
      note: spell(root, k),
      optional: !!(type.opt && type.opt.includes(k)),
    }));
    return {
      root, type, tones,
      symbol: root.label + type.suffix,
      fullName: root.label + ' ' + type.name,
      byPc: new Map(tones.map(t => [t.pc, t])),
    };
  }

  // ---- Voicing engine -------------------------------------------------------

  function fingersNeeded(frets) {
    const fretted = frets.map((f, s) => [f, s]).filter(([f]) => f > 0);
    if (!fretted.length) return { count: 0, barre: null };
    const minF = Math.min(...fretted.map(([f]) => f));
    const atMin = fretted.filter(([f]) => f === minF).map(([, s]) => s);
    if (atMin.length >= 2) {
      const from = atMin[0], to = atMin[atMin.length - 1];
      let ok = true;
      for (let s = from; s <= to; s++) if (frets[s] < minF) { ok = false; break; }
      if (ok) {
        const above = fretted.filter(([f]) => f > minF).length;
        return { count: 1 + above, barre: { fret: minF, from, to } };
      }
    }
    return { count: fretted.length, barre: null };
  }

  function assignFingers(frets, barre) {
    const fingers = frets.map(() => 0);
    const order = frets
      .map((f, s) => ({ f, s }))
      .filter(o => o.f > 0 && !(barre && o.f === barre.fret))
      .sort((a, b) => a.f - b.f || a.s - b.s);
    let next = 1;
    if (barre) {
      for (let s = barre.from; s <= barre.to; s++) if (frets[s] === barre.fret) fingers[s] = 1;
      next = 2;
    }
    // Leave a finger gap when the stretch jumps (e.g. fret 1 → fret 3 uses finger 3).
    let prevFret = barre ? barre.fret : null;
    for (const o of order) {
      if (prevFret !== null && o.f - prevFret >= 2 && next < 4) next = Math.min(4, next + (o.f - prevFret - 1));
      fingers[o.s] = Math.min(next, 4);
      prevFret = o.f;
      next++;
    }
    return fingers;
  }

  const cache = new Map();

  // Standard shapes from a reference guitalele chord chart (A D G C E A), low A → high A.
  // Hex digits for frets, x = muted. These lead each chord's voicing list.
  const STANDARD = {
    C: 'maj:320003 m:355333 6:320000 7:320001 9:300201 m6:xx2333 m7:353333 maj7:xx5432 dim7:xx2323 aug:xx1003 sus4:xx0013',
    Cs: 'maj:466544 m:466444 6:431111 7:xx1112 m6:xx3444 maj7:xx1113 aug:xx2110 sus4:xx1124 9:xx1312 m7:xx1102 dim7:xx0101',
    D: 'maj:x02220 m:x02210 6:x02222 7:x02223 9:x02423 m7:x02213 maj7:x02120 aug:x03221 m6:002212 dim7:xx1212 sus4:xx2230',
    Eb: 'maj:x13331 m:x13321 6:113333 7:xx3334 m6:xx3323 m7:xx3324 maj7:x1323x dim7:xx2323 aug:xx0332 sus4:xx3341 9:113111',
    E: 'maj:x24442 m:x24432 6:224444 9:x21222 m7:x24232 maj7:x2434x dim7:xx0101 aug:xx5443 sus4:xx4452 7:x21202 m6:xx4434',
    F: 'maj:332010 m:x35543 6:x02213 7:032310 9:x32333 m7:xx1313 maj7:x32000 aug:xx2110 sus4:xx3013 m6:xx1213 dim7:xx1212',
    Fs: 'maj:xx3121 m:xx2120 6:xx3324 7:xx3424 9:x43444 m6:xx2324 m7:xx2424 maj7:x43111 dim7:xx2323 aug:xx3221 sus4:xx6674',
    G: 'maj:xx0232 m:xx0231 7:xx0212 9:200210 m6:xx0201 m7:xx0211 dim7:xx0101 aug:xx0332 sus4:xx0233 6:x00202 maj7:xx0222',
    Ab: 'maj:xx5343 m:xx4342 6:xx1313 7:xx1323 m6:xx1312 m7:xx1322 maj7:xx1333 dim7:xx1212 aug:xx1003 sus4:xx1344 9:111321',
    A: 'maj:022100 m:022000 6:022120 7:022130 9:020102 m7:020000 maj7:02110x aug:xx2110 m6:022020 dim7:xx2323 sus4:022200',
    Bb: 'maj:133211 m:133111 7:131211 9:xx3243 m7:131111 aug:xx3221 sus4:xx3311 6:xx0211 m6:xx0111 maj7:xx3210 dim7:xx0101',
    B: 'maj:244322 m:244222 6:x4434x 7:xx4320 9:xx4354 m6:xx1222 m7:xx2222 maj7:xx4321 dim7:xx1212 aug:xx4332 sus4:xx4422',
  };

  function standardShape(chord) {
    const row = STANDARD[chord.root.id];
    if (!row) return null;
    const hit = row.split(' ').find(x => x.startsWith(chord.type.id + ':'));
    if (!hit) return null;
    const frets = hit.slice(chord.type.id.length + 1).split('').map(c => (c === 'x' ? -1 : parseInt(c, 16)));
    return { ...shapeFromFrets(frets), standard: true, score: -1 };
  }

  // Diagram data for any fret array (-1 = muted), e.g. a shape from the identifier.
  function shapeFromFrets(frets) {
    const fretted = frets.filter(f => f > 0);
    const { barre } = fingersNeeded(frets);
    return { frets: frets.slice(), barre, fingers: assignFingers(frets, barre), position: fretted.length ? Math.min(...fretted) : 0 };
  }

  function generateVoicings(chord, limit = 10) {
    const key = chord.root.id + '|' + chord.type.id;
    if (cache.has(key)) return cache.get(key);

    const pcs = new Set(chord.tones.map(t => t.pc));
    const required = chord.tones.filter(t => !t.optional).map(t => t.pc);
    const found = new Map();

    for (let base = 0; base <= MAX_FRET - 3; base++) {
      const lo = Math.max(1, base), hi = base + 3;
      const options = TUNING.map(str => {
        const o = [-1];
        if (base <= 3 && pcs.has(str.pc)) o.push(0);
        for (let f = lo; f <= hi; f++) if (pcs.has(mod(str.pc + f, 12))) o.push(f);
        return o;
      });

      const frets = new Array(STRINGS);
      (function walk(s) {
        if (s === STRINGS) { consider(frets.slice()); return; }
        for (const f of options[s]) { frets[s] = f; walk(s + 1); }
      })(0);
    }

    function consider(frets) {
      // Mutes only on the bass side, contiguous, at most 3.
      let mutes = 0;
      while (mutes < STRINGS && frets[mutes] === -1) mutes++;
      if (mutes > 3) return;
      for (let s = mutes; s < STRINGS; s++) if (frets[s] === -1) return;
      const sounding = STRINGS - mutes;
      if (sounding < 4 && !(chord.tones.length <= 2 && sounding >= 3)) return;

      const notes = frets.map((f, s) => (f < 0 ? null : mod(TUNING[s].pc + f, 12)));
      if (notes[mutes] !== chord.root.pc) return; // root in the bass
      const present = new Set(notes.filter(n => n !== null));
      for (const pc of required) if (!present.has(pc)) return;

      const fretted = frets.filter(f => f > 0);
      const minF = fretted.length ? Math.min(...fretted) : 0;
      const maxF = fretted.length ? Math.max(...fretted) : 0;
      if (maxF - minF > 3) return;
      const opens = frets.filter(f => f === 0).length;
      if (opens && maxF > 4) return;

      const { count, barre } = fingersNeeded(frets);
      if (count > 4) return;

      const id = frets.join(',');
      if (found.has(id)) return;

      const missingOpt = chord.tones.filter(t => t.optional && !present.has(t.pc)).length;
      const score =
        count * 1.0 +
        mutes * 0.9 +
        (maxF - minF) * 0.5 +
        missingOpt * 1.2 -
        opens * 0.35 +
        (barre ? 0.8 : 0) +
        (barre && barre.to - barre.from >= 4 ? 0.6 : 0) +
        (opens && maxF === 4 ? 0.8 : 0) +
        (opens && maxF >= 3 && frets.some((f, s) => f === 0 && frets.slice(0, s).some(g => g > 0)) ? 1.0 : 0) +
        minF * 0.04;

      found.set(id, {
        frets, barre,
        fingers: assignFingers(frets, barre),
        position: fretted.length ? minF : 0,
        score,
      });
    }

    // Keep the best voicing per neck region, then order along the neck.
    const all = [...found.values()].sort((a, b) => a.score - b.score);
    const picked = [];
    const regionTaken = new Map();
    for (const v of all) {
      const region = v.position <= 1 ? 0 : v.position;
      const n = regionTaken.get(region) || 0;
      if (n >= 2) continue;
      regionTaken.set(region, n + 1);
      picked.push(v);
      if (picked.length >= limit) break;
    }
    picked.sort((a, b) => a.position - b.position || a.score - b.score);
    // Lead with the standard chart shape when there is one, otherwise the easiest shape.
    const std = standardShape(chord);
    const easiest = picked.reduce((best, v) => (!best || v.score < best.score ? v : best), null);
    const lead = std || easiest;
    const rest = picked.filter(v => v !== easiest && (!std || v.frets.join() !== std.frets.join()));
    if (std && easiest && easiest.frets.join() !== std.frets.join()) rest.unshift(easiest);
    const result = lead ? [lead, ...rest].slice(0, Math.max(limit, 1) + (std ? 1 : 0)) : [];
    cache.set(key, result);
    return result;
  }

  function parseChord(text) {
    const m = String(text).trim().match(/^([A-Ga-g])([#♯b♭]?)(.*)$/);
    if (!m) return null;
    const letter = LETTERS.indexOf(m[1].toUpperCase());
    const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
    const pc = mod(LETTER_PC[letter] + acc, 12);
    const root = ROOTS.find(r => r.pc === pc);
    const rest = m[3].trim().replace(/\s+/g, '');
    let typeId = TYPE_ALIASES[rest];
    if (!typeId) typeId = TYPE_ALIASES[rest.toLowerCase()];
    if (!typeId) return null;
    return { rootId: root.id, typeId };
  }


  // ---- Scales & modes ---------------------------------------------------------
  // Each step is [degree, semitones]; degree drives the letter so spelling is correct.
  const D = (deg, semis) => [deg, semis];
  const SCALES = [
    { id: 'major',          name: 'Major',            group: 'Scales', steps: [D(1,0),D(2,2),D(3,4),D(4,5),D(5,7),D(6,9),D(7,11)] },
    { id: 'minor',          name: 'Natural minor',    group: 'Scales', steps: [D(1,0),D(2,2),D(3,3),D(4,5),D(5,7),D(6,8),D(7,10)] },
    { id: 'harmonic-minor', name: 'Harmonic minor',   group: 'Scales', steps: [D(1,0),D(2,2),D(3,3),D(4,5),D(5,7),D(6,8),D(7,11)] },
    { id: 'melodic-minor',  name: 'Melodic minor',    group: 'Scales', steps: [D(1,0),D(2,2),D(3,3),D(4,5),D(5,7),D(6,9),D(7,11)] },
    { id: 'major-pent',     name: 'Major pentatonic', group: 'Scales', steps: [D(1,0),D(2,2),D(3,4),D(5,7),D(6,9)] },
    { id: 'minor-pent',     name: 'Minor pentatonic', group: 'Scales', steps: [D(1,0),D(3,3),D(4,5),D(5,7),D(7,10)] },
    { id: 'blues',          name: 'Blues',            group: 'Scales', steps: [D(1,0),D(3,3),D(4,5),D(5,6),D(5,7),D(7,10)] },
    { id: 'ionian',     name: 'Ionian',     group: 'Modes', steps: [D(1,0),D(2,2),D(3,4),D(4,5),D(5,7),D(6,9),D(7,11)] },
    { id: 'dorian',     name: 'Dorian',     group: 'Modes', steps: [D(1,0),D(2,2),D(3,3),D(4,5),D(5,7),D(6,9),D(7,10)] },
    { id: 'phrygian',   name: 'Phrygian',   group: 'Modes', steps: [D(1,0),D(2,1),D(3,3),D(4,5),D(5,7),D(6,8),D(7,10)] },
    { id: 'lydian',     name: 'Lydian',     group: 'Modes', steps: [D(1,0),D(2,2),D(3,4),D(4,6),D(5,7),D(6,9),D(7,11)] },
    { id: 'mixolydian', name: 'Mixolydian', group: 'Modes', steps: [D(1,0),D(2,2),D(3,4),D(4,5),D(5,7),D(6,9),D(7,10)] },
    { id: 'aeolian',    name: 'Aeolian',    group: 'Modes', steps: [D(1,0),D(2,2),D(3,3),D(4,5),D(5,7),D(6,8),D(7,10)] },
    { id: 'locrian',    name: 'Locrian',    group: 'Modes', steps: [D(1,0),D(2,1),D(3,3),D(4,5),D(5,6),D(6,8),D(7,10)] },
  ];

  function spellDeg(root, deg, semis) {
    const letter = mod(root.letter + deg - 1, 7);
    const target = mod(root.pc + semis, 12);
    let diff = mod(target - LETTER_PC[letter], 12);
    if (diff > 6) diff -= 12;
    return LETTERS[letter] + accidental(diff);
  }

  // Degree label relative to the major scale: 1, ♭2, 2, ♭3, 3, 4, ♯4, ♭5, 5, ♭6, 6, ♭7, 7
  const MAJOR_SEMIS = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11 };
  const degreeLabel = (deg, semis) => accidental(semis - MAJOR_SEMIS[deg]) + deg;

  function getScale(rootId, scaleId) {
    const root = ROOTS.find(r => r.id === rootId) || ROOTS[0];
    const scale = SCALES.find(x => x.id === scaleId) || SCALES[0];
    const tones = scale.steps.map(([deg, semis]) => ({
      deg, semis,
      pc: mod(root.pc + semis, 12),
      note: spellDeg(root, deg, semis),
      label: deg === 1 ? 'R' : degreeLabel(deg, semis),
      role: deg === 1 ? 'root' : deg === 3 ? 'third' : (deg === 5 && semis === 7) ? 'fifth' : 'other',
    }));
    // whole/half-step formula, closing on the octave
    const semis = scale.steps.map(x => x[1]).concat(12);
    const formula = semis.slice(1).map((v, i) => {
      const d = v - semis[i];
      return d === 1 ? 'H' : d === 2 ? 'W' : d === 3 ? 'W+H' : String(d);
    });
    // Diatonic triads (7-note scales only)
    let triads = [];
    if (tones.length === 7) {
      const NUM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
      triads = tones.map((t, i) => {
        const third = mod(tones[(i + 2) % 7].pc - t.pc, 12), fifth = mod(tones[(i + 4) % 7].pc - t.pc, 12);
        const typeId = third === 4 && fifth === 7 ? 'maj' : third === 3 && fifth === 7 ? 'm'
          : third === 3 && fifth === 6 ? 'dim' : third === 4 && fifth === 8 ? 'aug' : null;
        const n = NUM[i];
        const roman = typeId === 'maj' ? n : typeId === 'm' ? n.toLowerCase()
          : typeId === 'dim' ? n.toLowerCase() + '°' : typeId === 'aug' ? n + '+' : n;
        const type = TYPES.find(x => x.id === typeId);
        return { roman, note: t.note, typeId, symbol: t.note + (type ? type.suffix : ''), rootId: ROOTS.find(r => r.pc === t.pc).id };
      }).filter(x => x.typeId);
    }
    // Pentatonic and blues scales borrow the chords they are played over.
    let chordsNote = '';
    if (scale.id === 'major-pent') {
      triads = getScale(root.id, 'major').triads; chordsNote = 'Chords of the major key, which the major pentatonic is played over.';
    } else if (scale.id === 'minor-pent') {
      triads = getScale(root.id, 'minor').triads; chordsNote = 'Chords of the natural minor key, which the minor pentatonic is played over.';
    } else if (scale.id === 'blues') {
      const seven = TYPES.find(x => x.id === '7');
      triads = [[1, 0, 'I7'], [4, 5, 'IV7'], [5, 7, 'V7']].map(([deg, semis, roman]) => {
        const note = spellDeg(root, deg, semis);
        return { roman, note, typeId: '7', symbol: note + seven.suffix, rootId: ROOTS.find(r => r.pc === mod(root.pc + semis, 12)).id };
      });
      chordsNote = 'The three dominant 7th chords of a 12-bar blues.';
    }
    return {
      root, scale, tones, formula, triads, chordsNote,
      byPc: new Map(tones.map(t => [t.pc, t])),
      title: root.label + ' ' + scale.name.toLowerCase(),
    };
  }

  // ---- Chord identification ---------------------------------------------------
  // notes: [{ pc, midi }]. Returns candidates sorted best-first.
  function identify(notes) {
    if (!notes.length) return [];
    const pcs = new Set(notes.map(n => n.pc));
    const bass = notes.reduce((a, b) => (b.midi < a.midi ? b : a)).pc;
    const rootLabel = pc => ROOTS.find(r => r.pc === pc).label;
    const out = [];
    pcs.forEach(rootPc => {
      const root = ROOTS.find(r => r.pc === rootPc);
      TYPES.forEach((type, ti) => {
        const chord = getChord(root.id, type.id);
        const chordPcs = new Set(chord.tones.map(t => t.pc));
        const missingReq = chord.tones.filter(t => !t.optional && !pcs.has(t.pc));
        const missingOpt = chord.tones.filter(t => t.optional && !pcs.has(t.pc));
        const extras = [...pcs].filter(pc => !chordPcs.has(pc));
        if (missingReq.length > 1) return;
        if (pcs.size > 1 && chord.tones.length - missingReq.length - missingOpt.length < 2) return;
        const score = missingReq.length * 3 + extras.length * 4 + missingOpt.length * 0.4 +
          (bass !== rootPc ? 0.6 : 0) + ti * 0.01 + chord.tones.length * 0.05;
        const bassTone = chord.byPc.get(bass);
        const slash = bass !== rootPc ? '/' + (bassTone ? bassTone.note : rootLabel(bass)) : '';
        const ordered = [...pcs].sort((a, b) => mod(a - rootPc, 12) - mod(b - rootPc, 12));
        out.push({
          chord, score, slash,
          symbol: chord.symbol + slash,
          exact: !missingReq.length && !extras.length,
          missing: missingReq.concat(missingOpt).map(t => t.label),
          extras: extras.map(rootLabel),
          notes: ordered.map(pc => {
            const t = chord.byPc.get(pc);
            return t ? { pc, note: t.note, label: t.label, role: t.role }
                     : { pc, note: rootLabel(pc), label: '+', role: 'extra' };
          }),
        });
      });
    });
    out.sort((a, b) => a.score - b.score);
    return out;
  }

  window.GT = {
    TUNING, STRINGS, MAX_FRET, ROOTS, TYPES, SCALES,
    getChord, generateVoicings, parseChord, mod, getScale, identify, shapeFromFrets,
    noteAt(stringIndex, fret) { return mod(TUNING[stringIndex].pc + fret, 12); },
    midiAt(stringIndex, fret) { return TUNING[stringIndex].midi + fret; },
  };
})();
