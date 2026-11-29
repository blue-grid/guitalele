/* Scales & modes: show a scale across the neck, its formula and the chords in the key. */
(function () {
  'use strict';
  const GT = window.GT, R = window.GTRender, A = window.GTAudio;
  const $ = s => document.querySelector(s);
  const narrow = window.matchMedia('(max-width: 640px)');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const NOTE_GAP = 0.24; // seconds between scale notes

  const store = {
    get(k, d) { try { const v = localStorage.getItem('gt.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('gt.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  const state = { rootId: 'C', scaleId: 'major', labelMode: store.get('scLabelMode', 'notes') };
  let scale;
  let playTimers = [];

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
    $('#playBtn').addEventListener('click', playScale);
    $('#info').addEventListener('click', e => {
      const b = e.target.closest('[data-triad]');
      if (!b) return;
      const t = scale.triads[+b.dataset.triad];
      const v = GT.generateVoicings(GT.getChord(t.rootId, t.typeId))[0];
      if (!v) return;
      stopPlayback();
      A.play(v.frets.map((f, s) => (f < 0 ? null : GT.midiAt(s, f))).filter(m => m !== null), { strum: 0.028 });
      b.classList.remove('is-playing'); void b.offsetWidth; b.classList.add('is-playing');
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
    document.querySelectorAll('#roots [data-root]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.root === rootId)));
    document.querySelectorAll('#types [data-scale]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scale === scaleId)));
    renderBoard(true);
    renderInfo();
    const hash = `#${rootId}/${scaleId}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
    document.title = `${cap(scale.title)} scale — Guitalele Chords`;
    $('#announce').textContent = `${cap(scale.title)}: ${scale.tones.map(t => t.note).join(', ')}.`;
  }

  function fromHash() {
    const m = location.hash.match(/^#([A-G][sb]?)\/([\w-]+)$/);
    if (!m || !GT.ROOTS.some(r => r.id === m[1]) || !GT.SCALES.some(s => s.id === m[2])) return false;
    if (m[1] !== state.rootId || m[2] !== state.scaleId || !scale) select(m[1], m[2]);
    return true;
  }

  const cap = s => s.replace(/^./, c => c.toUpperCase());

  /* ---------------- Rendering ---------------- */
  function renderBoard(animate) {
    document.querySelectorAll('#labelMode [data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === state.labelMode)));
    const N = narrow.matches ? 12 : 15;
    const dots = [];
    for (let s = 0; s < 6; s++) {
      for (let f = 0; f <= N; f++) {
        const t = scale.byPc.get(GT.noteAt(s, f));
        if (!t) continue;
        const fill = t.role === 'root' ? 'fill-root' : t.role === 'other' ? 'fill-scale' : 'fill-' + t.role;
        const textCls = 'svg-text ' + (t.role === 'root' ? 'text-root' : 'text-role');
        dots.push({ s, f, text: state.labelMode === 'degrees' ? t.label : t.note, fill, textCls });
      }
    }
    $('#board').innerHTML = R.neck({
      orientation: narrow.matches ? 'v' : 'h',
      dots,
      animate: animate && !reduceMotion.matches,
      label: `${cap(scale.title)} scale on the guitalele fretboard: ${scale.tones.map(t => t.note).join(', ')}`,
    });
    $('#boardTitle').innerHTML = `${cap(scale.title)} <span class="muted">· ${scale.tones.length} notes</span>`;

    const roles = [...new Set(scale.tones.map(t => t.role))];
    const name = { root: 'Root', third: 'Third', fifth: 'Fifth', other: 'Other scale notes' };
    $('#legend').innerHTML = ['root', 'third', 'fifth', 'other'].filter(r => roles.includes(r))
      .map(r => `<span><i class="role-${r}"></i>${name[r]}</span>`).join('') +
      `<span style="margin-left:auto">Tap a dot to hear it</span>`;
  }

  function renderInfo() {
    const tones = scale.tones.map(t => `
      <div class="tone"><span class="tone-dot role-${t.role}">${t.label}</span><span class="tone-note">${t.note}</span></div>`).join('');
    const formula = scale.formula.map(x => `<span class="step step-${x === 'H' ? 'h' : x === 'W' ? 'w' : 'x'}">${x}</span>`).join('');
    const triads = scale.triads.length ? `
      <div class="info-block info-wide">
        <h3 class="info-title">Chords in this key</h3>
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
  function stopPlayback() { playTimers.forEach(clearTimeout); playTimers = []; }

  function playScale() {
    stopPlayback();
    // start from the lowest root on the neck, go up an octave and back down
    const base = GT.TUNING[0].midi + GT.mod(scale.root.pc - GT.TUNING[0].pc, 12);
    const up = scale.tones.map(t => base + t.semis).concat(base + 12);
    const seq = up.concat(up.slice(0, -1).reverse());
    A.play(seq, { strum: NOTE_GAP, level: 0.5 });
    seq.forEach((m, i) => {
      playTimers.push(setTimeout(() => {
        const pc = GT.mod(m, 12);
        document.querySelectorAll('#board g.note').forEach(g => {
          if (GT.noteAt(+g.dataset.s, +g.dataset.f) === pc && GT.midiAt(+g.dataset.s, +g.dataset.f) === m) ring(g);
        });
      }, i * NOTE_GAP * 1000));
    });
  }

  buildControls();
  if (!fromHash()) select('C', 'major');
})();
