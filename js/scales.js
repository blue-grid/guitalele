/* Scales & modes: show a scale across the neck, its formula and the chords in the key. */
(function () {
  'use strict';
  const GT = window.GT, R = window.GTRender, A = window.GTAudio;
  const $ = s => document.querySelector(s);
  const narrow = window.matchMedia('(max-width: 640px)');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const store = {
    get(k, d) { try { const v = localStorage.getItem('gt.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('gt.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  const state = { rootId: 'C', scaleId: 'major', labelMode: store.get('scLabelMode', 'notes'), pattern: -1 }; // -1 = whole neck
  let patterns = [];
  let playing = null; // { timers, current }
  let scale;

  /* ---------------- Controls ---------------- */
  function buildControls() {
    $('#roots').innerHTML = GT.ROOTS.map(r =>
      `<button class="seg" data-root="${r.id}" aria-pressed="false" aria-label="Root ${r.label}">${r.label}</button>`).join('');
    const groups = [...new Set(GT.SCALES.map(s => s.group))];
    $('#types').innerHTML = groups.map(g => `
      <div class="type-group">
        <span class="type-group-name">${g}</span>
        <div class="chip-set">${GT.SCALES.filter(s => s.group === g).map(s =>
          `<button class="chip" data-scale="${s.id}" aria-pressed="false">${s.name}</button>`).join('')}</div>
      </div>`).join('');

    $('#roots').addEventListener('click', e => {
      const b = e.target.closest('[data-root]');
      if (b) select(b.dataset.root, state.scaleId);
    });
    $('#types').addEventListener('click', e => {
      const b = e.target.closest('[data-scale]');
      if (b) select(state.rootId, b.dataset.scale);
    });
    $('#labelMode').addEventListener('click', e => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      state.labelMode = b.dataset.mode;
      store.set('scLabelMode', state.labelMode);
      renderBoard(false);
    });
    $('#playBtn').addEventListener('click', () => (playing ? stopPlayback() : playScale()));
    $('#patterns').addEventListener('click', e => {
      const b = e.target.closest('[data-pat]');
      if (!b) return;
      stopPlayback();
      state.pattern = +b.dataset.pat;
      renderBoard(true);
    });
    $('#info').addEventListener('click', e => {
      const b = e.target.closest('[data-triad]');
      if (!b) return;
      const t = scale.triads[+b.dataset.triad];
      const v = GT.generateVoicings(GT.getChord(t.rootId, t.typeId))[0];
      if (!v) return;
      A.playButton(b, v.frets.map((f, s) => (f < 0 ? null : GT.midiAt(s, f))).filter(m => m !== null), { strum: 0.028 }, {
        setUI: on => { b.classList.toggle('is-playing', on); b.setAttribute('aria-label', (on ? 'Stop ' : 'Play ') + t.symbol + ' (' + t.roman + ')'); },
      });
    });
    $('#board').addEventListener('pointerdown', e => {
      const g = e.target.closest('g.note[data-s], g.string-name');
      if (!g) return;
      A.play([GT.midiAt(+g.dataset.s, +g.dataset.f)]);
      ring(g);
    });
    narrow.addEventListener('change', () => renderBoard(false));
    window.addEventListener('hashchange', fromHash);
  }

  function ring(g) { g.classList.remove('ring'); void g.getBBox(); g.classList.add('ring'); }

  /* ---------------- State ---------------- */
  function select(rootId, scaleId) {
    stopPlayback();
    state.rootId = rootId; state.scaleId = scaleId;
    scale = GT.getScale(rootId, scaleId);
    patterns = cagedPatterns();
    state.pattern = -1;
    renderPatterns();
    document.querySelectorAll('#roots [data-root]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.root === rootId)));
    document.querySelectorAll('#types [data-scale]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scale === scaleId)));
    renderBoard(true);
    renderInfo();
    const hash = `#${rootId}/${scaleId}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
    document.title = `${cap(scale.title)} scale — Guitalele Scales & Modes`;
    $('#announce').textContent = `${cap(scale.title)}: ${scale.tones.map(t => t.note).join(', ')}.`;
  }

  function fromHash() {
    const m = location.hash.match(/^#([A-G][sb]?)\/([\w-]+)$/);
    if (!m || !GT.ROOTS.some(r => r.id === m[1]) || !GT.SCALES.some(s => s.id === m[2])) return false;
    if (m[1] !== state.rootId || m[2] !== state.scaleId || !scale) select(m[1], m[2]);
    return true;
  }

  const cap = s => s.replace(/^./, c => c.toUpperCase());

  /* ---------------- CAGED patterns ----------------
     Five positions per scale. Windows come from the parent major key, so every diatonic
     mode shares the same five boxes. Each box is played "in position": a 4-fret span
     (one finger per fret, small stretches allowed), moving to the next string when a
     note would leave the box. Shapes are named from the key's own tonic chord. */
  const PARENT = { major: 0, ionian: 0, 'major-pent': 0, minor: 3, aeolian: 3, 'harmonic-minor': 3, 'melodic-minor': 3,
    'minor-pent': 3, blues: 3, dorian: 10, phrygian: 8, lydian: 7, mixolydian: 5, locrian: 1 };
  const WINDOWS = [-1, 1, 4, 6, 9];                                   // from the parent major root
  const MAJOR_SHAPES = [[-1, 'E'], [1, 'D'], [4, 'C'], [6, 'A'], [9, 'G']];
  const MINOR_SHAPES = [[0, 'E'], [2, 'D'], [4, 'C'], [7, 'A'], [9, 'G']];

  function cagedPatterns() {
    const T = GT.TUNING, mod = GT.mod;
    const rootFret = mod(scale.root.pc - T[0].pc, 12);
    const parentFret = mod(rootFret + (PARENT[scale.scale.id] || 0), 12);
    const isMajor = scale.tones.some(t => t.semis === 4);
    const shapes = isMajor ? MAJOR_SHAPES : MINOR_SHAPES;
    const inScale = m => scale.byPc.has(mod(m, 12));
    const next = m => { do m++; while (!inScale(m)); return m; };

    return WINDOWS.map(off => mod(parentFret + off, 12)).sort((x, y) => x - y).map((lo, i) => {
      const hi = lo + 3;
      const notes = [];
      let s = 0, m = T[0].midi + lo;
      while (!inScale(m)) m++;
      while (s < 6) {
        let f = m - T[s].midi;
        if (f > hi) { s++; if (s === 6) break; f = m - T[s].midi; }
        if (s === 5 && f > hi + 1) break;
        if (f > GT.MAX_FRET) break;
        if (f >= 0) notes.push({ s, f, midi: m });
        m = next(m);
      }
      const d = mod(lo - rootFret, 12);
      const dist = o => Math.min(mod(d - o, 12), mod(o - d, 12));
      const shape = shapes.reduce((best, x) => (dist(x[0]) < dist(best[0]) ? x : best))[1];
      return { n: i + 1, lo, shape, notes, label: shape + (isMajor ? '' : 'm') + ' shape' };
    });
  }

  function renderPatterns() {
    $('#patterns').innerHTML = '<button class="seg" data-pat="-1">All</button>' +
      patterns.map((p, i) => `<button class="seg" data-pat="${i}" title="Position ${p.n}: ${p.label}, around fret ${p.lo}" aria-label="Position ${p.n}, ${p.label}">${p.shape}</button>`).join('');
  }

  /* ---------------- Rendering ---------------- */
  function renderBoard(animate) {
    document.querySelectorAll('#labelMode [data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === state.labelMode)));
    document.querySelectorAll('#patterns [data-pat]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.pat === state.pattern)));
    const N = narrow.matches ? 12 : 15;
    const pat = patterns[state.pattern];
    const inPat = pat ? new Set(pat.notes.map(n => n.s + ':' + n.f)) : null;
    const dots = [];
    for (let s = 0; s < 6; s++) {
      for (let f = 0; f <= N; f++) {
        const t = scale.byPc.get(GT.noteAt(s, f));
        if (!t) continue;
        const text = state.labelMode === 'degrees' ? t.label : t.note;
        if (inPat && !inPat.has(s + ':' + f)) {
          const r = t.role === 'root' ? ' is-root' : '';
          dots.push({ s, f, text, fill: 'ghost-dot' + r, textCls: 'ghost-text' + r, ghost: true });
          continue;
        }
        const fill = t.role === 'root' ? 'fill-root' : t.role === 'other' ? 'fill-scale' : 'fill-' + t.role;
        const textCls = 'svg-text ' + (t.role === 'root' ? 'text-root' : 'text-role');
        dots.push({ s, f, text, fill, textCls });
      }
    }
    $('#board').innerHTML = R.neck({
      orientation: narrow.matches ? 'v' : 'h',
      dots,
      animate: animate && !reduceMotion.matches,
      label: `${cap(scale.title)} scale on the guitalele fretboard${pat ? ', position ' + pat.n + ' (' + pat.label + ')' : ''}: ${scale.tones.map(t => t.note).join(', ')}`,
    });
    $('#boardTitle').innerHTML = `${cap(scale.title)} <span class="muted">· ${pat ? `position ${pat.n} · ${pat.label}` : scale.tones.length + ' notes'}</span>`;

    const roles = [...new Set(scale.tones.map(t => t.role))];
    const name = { root: 'Root', third: 'Third', fifth: 'Fifth', other: 'Other scale notes' };
    $('#legend').innerHTML = ['root', 'third', 'fifth', 'other'].filter(r => roles.includes(r))
      .map(r => `<span><i class="role-${r}"></i>${name[r]}</span>`).join('') +
      (pat ? '<span><i class="ghost"></i>Outside this pattern</span>' : '') +
      '<span style="margin-left:auto">Tap a dot to hear it</span>';
    if (playing && playing.current) markCurrent(playing.current);
  }

  function renderInfo() {
    const tones = scale.tones.map(t => `
      <div class="tone"><span class="tone-dot role-${t.role}">${t.label}</span><span class="tone-note">${t.note}</span></div>`).join('');
    const formula = scale.formula.map(x => `<span class="step step-${x === 'H' ? 'h' : x === 'W' ? 'w' : 'x'}">${x}</span>`).join('');
    const triads = scale.triads.length ? `
      <div class="info-block info-wide">
        <h3 class="info-title">${scale.chordsNote ? 'Chords to play it over' : 'Chords in this key'}</h3>
        ${scale.chordsNote ? `<p class="caption muted info-note">${scale.chordsNote}</p>` : ''}
        <ul class="triads">${scale.triads.map((t, i) => {
          const chord = GT.getChord(t.rootId, t.typeId);
          const v = GT.generateVoicings(chord)[0];
          return `
          <li class="triad-cell">
            <button class="triad" data-triad="${i}" aria-label="Play ${t.symbol} (${t.roman})">
              <span class="triad-roman">${t.roman}</span><span class="triad-symbol">${t.symbol}</span>
              ${v ? R.diagram(chord, v, { size: 'sm', labelMode: 'fingers', animate: false }) : ''}
            </button>
            <a class="triad-link" href="index.html#${t.rootId}/${t.typeId}">All shapes</a>
          </li>`;
        }).join('')}</ul>
      </div>` : '';
    $('#info').innerHTML = `
      <div class="info-block">
        <h3 class="info-title">Notes</h3>
        <div class="tones">${tones}</div>
      </div>
      <div class="info-block">
        <h3 class="info-title">Formula</h3>
        <div class="steps">${formula}</div>
        <p class="caption muted">W = whole step (2 frets) · H = half step (1 fret)${scale.formula.includes('W+H') ? ' · W+H = 3 frets' : ''}</p>
      </div>
      ${triads}`;
  }

  /* ---------------- Playback ---------------- */
  const NOTE_MS = 260, PAUSE_MS = 700;

  function setPlayingUI(on) {
    A.toggleButton($('#playBtn'), on);
    if (!on) $('#playStatus').textContent = '';
  }

  function markCurrent(n) {
    document.querySelectorAll('#board g.note.is-current').forEach(g => g.classList.remove('is-current'));
    const g = document.querySelector(`#board g.note[data-s="${n.s}"][data-f="${n.f}"]`);
    if (g) g.classList.add('is-current');
  }

  // Called when the scale run ends or is stopped (by Stop, or by any other sound starting).
  function ended() {
    if (!playing) return;
    playing.timers.forEach(clearTimeout);
    playing = null;
    document.querySelectorAll('#board g.note.is-current').forEach(g => g.classList.remove('is-current'));
    setPlayingUI(false);
  }

  function stopPlayback() {
    if (!playing) return;
    if (A.isOwner(playing.token)) A.stop(); else ended();
  }

  // A chosen pattern plays up and back down. "All" walks the five positions up the neck.
  function playScale() {
    stopPlayback();
    const single = state.pattern >= 0;
    const list = single ? [state.pattern] : patterns.map((_, i) => i);
    const steps = [];
    list.forEach((pi, k) => {
      const ns = patterns[pi].notes;
      const seq = single ? ns.concat(ns.slice(0, -1).reverse()) : ns;
      seq.forEach(n => steps.push({ pi, n }));
      if (k < list.length - 1) steps.push({ pause: true });
    });
    playing = { timers: [], current: null, token: null };
    playing.token = A.claim(ended);
    setPlayingUI(true);
    let t = 0;
    steps.forEach(st => {
      if (st.pause) { t += PAUSE_MS; return; }
      playing.timers.push(setTimeout(() => {
        if (!playing) return;
        if (state.pattern !== st.pi) { state.pattern = st.pi; renderBoard(false); }
        playing.current = st.n;
        A.play([st.n.midi], { strum: 0, level: 0.5, token: playing.token });
        markCurrent(st.n);
        const tone = scale.byPc.get(GT.mod(st.n.midi, 12));
        const p = patterns[st.pi];
        $('#playStatus').innerHTML = `<span class="muted">Position ${p.n} · ${p.label}</span><strong>${tone.note}</strong>` +
          `<span class="muted">${tone.label === 'R' ? 'root' : tone.label} · ${GT.TUNING[st.n.s].name} string, ${st.n.f === 0 ? 'open' : 'fret ' + st.n.f}</span>`;
      }, t));
      t += NOTE_MS;
    });
    playing.timers.push(setTimeout(() => {
      A.release(playing.token);
      ended();
      if (!single) { state.pattern = -1; renderBoard(false); }
    }, t + 300));
  }

  buildControls();
  if (!fromHash()) select('C', 'major');
})();
