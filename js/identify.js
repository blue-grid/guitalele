/* Chord identifier: tap notes on the neck (one per string), name the closest chord. */
(function () {
  'use strict';
  const GT = window.GT, R = window.GTRender, A = window.GTAudio;
  const $ = s => document.querySelector(s);
  const narrow = window.matchMedia('(max-width: 640px)');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const STRUM_GAP = 0.028, ARP_GAP = 0.2;

  const store = {
    get(k, d) { try { const v = localStorage.getItem('gt.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('gt.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  const state = {
    frets: [null, null, null, null, null, null],
    labelMode: store.get('idLabelMode', 'notes'),
    playMode: store.get('playMode', 'strum') === 'arpeggio' ? 'arpeggio' : 'strum',
    choice: 0,
    cursor: { s: 0, f: 0 },
  };
  let results = [];

  const notes = () => state.frets
    .map((f, s) => (f == null ? null : { s, f, pc: GT.noteAt(s, f), midi: GT.midiAt(s, f) }))
    .filter(Boolean);

  /* ---------------- Hash: #x32010 or #x-10-12-12-12-10 ---------------- */
  function toHash() {
    if (state.frets.every(f => f == null)) return '';
    const big = state.frets.some(f => f != null && f >= 10);
    return '#' + state.frets.map(f => (f == null ? 'x' : f)).join(big ? '-' : '');
  }
  function fromHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (!h) return;
    const parts = h.includes('-') ? h.split('-') : h.split('');
    if (parts.length !== 6) return;
    const frets = parts.map(p => (p === 'x' || p === 'X' ? null : Number(p)));
    if (frets.some(f => f !== null && !(Number.isInteger(f) && f >= 0 && f <= 15))) return;
    state.frets = frets;
  }

  /* ---------------- Render ---------------- */
  function render(animate) {
    const ns = notes();
    const distinct = new Set(ns.map(n => n.pc)).size;
    results = distinct >= 2 ? GT.identify(ns).slice(0, 8) : [];
    if (state.choice >= results.length) state.choice = 0;
    const best = results[state.choice] || null;

    renderBoard(ns, best, animate);
    renderResult(ns, best, distinct);

    const open = $('#openFinder');
    if (best) {
      open.href = `index.html#${best.chord.root.id}/${encodeURIComponent(best.chord.type.id)}`;
      open.removeAttribute('aria-disabled');
      open.classList.remove('is-disabled');
    } else {
      open.href = 'index.html';
      open.setAttribute('aria-disabled', 'true');
      open.classList.add('is-disabled');
    }
    $('#playBtn').disabled = ns.length === 0;
    $('#progAdd').disabled = !best;
    $('#clearBtn').disabled = ns.length === 0;
    const h = toHash();
    if (location.hash !== h) history.replaceState(null, '', h || location.pathname + location.search);
    document.title = best ? `${best.symbol} — Guitalele Chord Identifier` : 'Guitalele Chord Identifier — name any chord shape';
  }

  function toneFor(best, pc) {
    if (!best) return null;
    return best.notes.find(n => n.pc === pc) || null;
  }

  function renderBoard(ns, best, animate) {
    const dots = ns.map(n => {
      const t = toneFor(best, n.pc);
      let fill = 'fill-plain', textCls = 'svg-text text-plain', text = GT.ROOTS.find(r => r.pc === n.pc).label;
      if (t) {
        text = state.labelMode === 'intervals' ? t.label : t.note;
        if (t.role === 'extra') { fill = 'fill-extra'; textCls = 'svg-text text-role'; }
        else { const c = R.roleClasses(t); fill = c.fill; textCls = 'svg-text ' + c.text; }
      }
      return { s: n.s, f: n.f, text, fill, textCls };
    });
    const muted = ns.length ? state.frets.map((f, s) => (f == null ? s : -1)).filter(s => s >= 0) : [];
    $('#board').innerHTML = R.neck({
      orientation: narrow.matches ? 'v' : 'h',
      dots, muted, interactive: true,
      animate: animate && !reduceMotion.matches,
      label: 'Guitalele fretboard. Use arrow keys to move and Enter to place or remove a note.',
    });
    // roving focus: one cell in the tab order
    const cell = cellAt(state.cursor.s, state.cursor.f);
    if (cell) cell.setAttribute('tabindex', '0');
    $('.board-card').classList.toggle('has-notes', ns.length > 0);

    const roles = best ? [...new Set(best.notes.map(n => n.role))] : [];
    const roleName = { root: 'Root', third: 'Third', fifth: 'Fifth', seventh: 'Seventh', color: 'Colour tone', extra: 'Not in chord' };
    $('#legend').innerHTML = roles.map(r => `<span><i class="role-${r}"></i>${roleName[r]}</span>`).join('') +
      `<span style="margin-left:auto">Tap a fret to place a note · tap it again to remove · one note per string</span>`;
  }

  function chips(list) {
    return list.map(n => `
      <div class="tone"><span class="tone-dot role-${n.role}">${n.label}</span><span class="tone-note">${n.note}</span></div>`).join('');
  }

  function describe(r) {
    if (r.exact) return r.missing.length ? `Match · no ${r.missing.join(', ')}` : 'Exact match';
    const bits = [];
    if (r.missing.length) bits.push('no ' + r.missing.join(', '));
    if (r.extras.length) bits.push('extra ' + r.extras.join(', '));
    return 'Close match · ' + bits.join(' · ');
  }

  function renderResult(ns, best, distinct) {
    const el = $('#result');
    if (!ns.length || distinct < 2) {
      const one = ns.length ? GT.ROOTS.find(r => r.pc === ns[0].pc).label : null;
      el.innerHTML = `
        <div class="id-empty">
          <p class="id-empty-title">${one ? `That's ${one}. Add another note.` : 'Tap at least two notes on the fretboard'}</p>
          <p class="muted">Place one note per string, just as you'd fret it. Leave strings empty to mute them.</p>
        </div>`;
      return;
    }
    if (!best) {
      el.innerHTML = `<div class="id-empty"><p class="id-empty-title">No common chord matches these notes</p>
        <p class="muted">Try removing a note: clusters and unusual voicings may not have a standard name.</p></div>`;
      return;
    }
    const others = results.map((r, i) => ({ r, i })).filter(x => x.i !== state.choice);
    el.innerHTML = `
      <div class="id-main">
        <span class="badge ${best.exact ? 'badge-exact' : ''}">${describe(best)}</span>
        <h2 class="chord-symbol">${best.chord.root.label}<span class="suffix">${best.chord.type.suffix}${best.slash}</span></h2>
        <p class="chord-fullname">${best.chord.fullName}${best.slash ? ` over ${best.slash.slice(1)}` : ''}</p>
        <div class="tones">${chips(best.notes)}</div>
      </div>
      ${others.length ? `
      <div class="id-alts">
        <h3 class="caption muted">Could also be</h3>
        <ul>${others.map(({ r, i }) => `
          <li><button class="alt" data-choice="${i}">
            <span class="alt-symbol">${r.symbol}</span>
            <span class="alt-desc">${describe(r)}</span>
          </button></li>`).join('')}</ul>
      </div>` : ''}`;
  }

  /* ---------------- Interaction ---------------- */
  function cellAt(s, f) { return document.querySelector(`#board .cell[data-s="${s}"][data-f="${f}"]`); }

  function toggle(s, f) {
    state.frets[s] = state.frets[s] === f ? null : f;
    state.choice = 0;
    state.cursor = { s, f };
    if (state.frets[s] != null) A.play([GT.midiAt(s, f)]);
    render(true);
    const best = results[0];
    $('#announce').textContent = best ? `${best.symbol}. ${describe(best)}.` : '';
  }

  function play(toggle = false) {
    const ms = notes().sort((a, b) => a.s - b.s).map(n => n.midi);
    if (ms.length) A.playButton($('#playBtn'), ms, { strum: state.playMode === 'arpeggio' ? ARP_GAP : STRUM_GAP }, { toggle });
  }

  function bind() {
    const board = $('#board');
    board.addEventListener('click', e => {
      const c = e.target.closest('.cell');
      if (c) toggle(+c.dataset.s, +c.dataset.f);
    });
    board.addEventListener('pointerdown', e => {
      const g = e.target.closest('g.string-name');
      if (g) A.play([GT.midiAt(+g.dataset.s, 0)]);
    });
    board.addEventListener('keydown', e => {
      const c = e.target.closest('.cell');
      if (!c) return;
      let { s, f } = state.cursor;
      const h = !narrow.matches;
      const N = h ? 15 : 12;
      const k = e.key;
      if (k === 'Enter' || k === ' ') { e.preventDefault(); toggle(s, f); cellAt(state.cursor.s, state.cursor.f)?.focus(); return; }
      if (h) {
        if (k === 'ArrowRight') f++; else if (k === 'ArrowLeft') f--; else if (k === 'ArrowUp') s++; else if (k === 'ArrowDown') s--; else return;
      } else {
        if (k === 'ArrowDown') f++; else if (k === 'ArrowUp') f--; else if (k === 'ArrowRight') s++; else if (k === 'ArrowLeft') s--; else return;
      }
      e.preventDefault();
      s = Math.max(0, Math.min(5, s)); f = Math.max(0, Math.min(N, f));
      c.setAttribute('tabindex', '-1');
      state.cursor = { s, f };
      const next = cellAt(s, f);
      if (next) { next.setAttribute('tabindex', '0'); next.focus(); }
    });

    $('#labelMode').addEventListener('click', e => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      state.labelMode = b.dataset.mode;
      store.set('idLabelMode', state.labelMode);
      syncSegs();
      render(false);
    });
    $('#playMode').addEventListener('click', e => {
      const b = e.target.closest('[data-play]');
      if (!b) return;
      state.playMode = b.dataset.play;
      store.set('playMode', state.playMode);
      syncSegs();
      play();
    });
    $('#playBtn').addEventListener('click', () => play(true));
    $('#clearBtn').addEventListener('click', () => {
      state.frets = [null, null, null, null, null, null];
      state.choice = 0;
      A.stop();
      render(false);
      $('#announce').textContent = 'Fretboard cleared.';
    });
    $('#result').addEventListener('click', e => {
      const b = e.target.closest('[data-choice]');
      if (!b) return;
      state.choice = +b.dataset.choice;
      render(false);
    });
    $('#openFinder').addEventListener('click', e => {
      if (e.currentTarget.getAttribute('aria-disabled') === 'true') e.preventDefault();
    });
    narrow.addEventListener('change', () => render(false));
    window.addEventListener('hashchange', () => {
      if (location.hash === toHash()) return; // our own replaceState
      fromHash(); state.choice = 0; render(true);
    });
  }

  function syncSegs() {
    document.querySelectorAll('#labelMode [data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === state.labelMode)));
    document.querySelectorAll('#playMode [data-play]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.play === state.playMode)));
  }

  fromHash();
  bind();
  syncSegs();
  render(true);

  // Shared progression (same list as the chord finder, stored in localStorage)
  window.GTProgression.init({
    current: () => {
      const best = results[state.choice];
      if (!best) return null;
      return {
        rootId: best.chord.root.id, typeId: best.chord.type.id,
        frets: state.frets.map(f => (f == null ? -1 : f)),
        symbol: best.symbol,
      };
    },
    // Load a progression chord's shape back onto the identifier board
    open: (rootId, typeId, vIndex, frets) => {
      if (!frets) return;
      state.frets = frets.map(f => (f < 0 ? null : f));
      state.choice = 0;
      render(true);
    },
    play: (frets, token) => A.play(frets.map((f, s) => (f < 0 ? null : GT.midiAt(s, f))).filter(m => m !== null),
      { strum: state.playMode === 'arpeggio' ? ARP_GAP : STRUM_GAP, token }),
    chordMs: () => (state.playMode === 'arpeggio' ? 1900 : 1300),
    announce: msg => { $('#announce').textContent = msg; },
  });
})();
