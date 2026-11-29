/* Chord finder controller. */
(function () {
  'use strict';
  const GT = window.GT, R = window.GTRender, A = window.GTAudio;
  const $ = (s, el = document) => el.querySelector(s);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = window.matchMedia('(max-width: 640px)');

  const store = {
    get(k, d) { try { const v = localStorage.getItem('gt.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('gt.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  const STRUM_GAP = 0.028, ARP_GAP = 0.2; // seconds between strings
  const state = {
    rootId: 'C',
    typeId: 'maj',
    vIndex: 0,
    // On small screens the vertical neck is tall, so start on the compact diagram row.
    labelMode: store.get('labelMode', narrow.matches ? 'diagram' : 'notes'),
    showAll: store.get('showAll', false),
    playMode: store.get('playMode', 'strum') === 'arpeggio' ? 'arpeggio' : 'strum',
    autoplay: store.get('autoplay', false),
  };
  let chord, voicings;

  const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
  const shapeText = v => {
    const big = v.frets.some(f => f >= 10);
    return v.frets.map(f => (f < 0 ? 'x' : f)).join(big ? '-' : '');
  };
  const positionText = v => (v.frets.some(f => f === 0) ? 'Open' : ordinal(v.position) + ' fret');

  /* ---------------- Controls ---------------- */
  function buildControls() {
    $('#roots').innerHTML = GT.ROOTS.map(r =>
      `<button class="seg" data-root="${r.id}" aria-pressed="false" aria-label="Root ${r.label}">${r.label}</button>`).join('');

    const groups = [...new Set(GT.TYPES.map(t => t.group))];
    $('#types').innerHTML = groups.map(g => `
      <div class="type-group">
        <span class="type-group-name">${g}</span>
        <div class="chip-set">${GT.TYPES.filter(t => t.group === g).map(t =>
          `<button class="chip" data-type="${t.id}" aria-pressed="false" title="${t.name}">${t.suffix ? t.suffix : 'maj'}</button>`).join('')}</div>
      </div>`).join('');

    $('#roots').addEventListener('click', e => {
      const b = e.target.closest('[data-root]');
      if (!b) return;
      select(b.dataset.root, state.typeId);
      if (state.autoplay) playCurrent();
    });
    $('#types').addEventListener('click', e => {
      const b = e.target.closest('[data-type]');
      if (!b) return;
      select(state.rootId, b.dataset.type);
      if (state.autoplay) playCurrent();
    });
    $('#labelMode').addEventListener('click', e => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      state.labelMode = b.dataset.mode;
      store.set('labelMode', state.labelMode);
      renderVoicing(false);
    });
    $('#autoplay').checked = state.autoplay;
    $('#autoplay').addEventListener('change', e => {
      state.autoplay = e.target.checked;
      store.set('autoplay', state.autoplay);
    });
    $('#showAll').checked = state.showAll;
    $('#showAll').addEventListener('change', e => {
      state.showAll = e.target.checked;
      store.set('showAll', state.showAll);
      renderBoard(true);
    });
    $('#prevV').addEventListener('click', () => step(-1));
    $('#nextV').addEventListener('click', () => step(1));
    $('#playBtn').addEventListener('click', playCurrent);
    const syncPlayMode = () => document.querySelectorAll('#playMode [data-play]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.play === state.playMode)));
    syncPlayMode();
    $('#playMode').addEventListener('click', e => {
      const b = e.target.closest('[data-play]');
      if (!b) return;
      state.playMode = b.dataset.play;
      store.set('playMode', state.playMode);
      syncPlayMode();
      playCurrent();
    });

    $('#board').addEventListener('click', e => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      state.vIndex = +b.dataset.v;
      renderVoicing(false);
      playCurrent();
    });
    $('#voicings').addEventListener('click', e => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      state.vIndex = +b.dataset.v;
      renderVoicing(true);
      playCurrent();
    });

    // Tap a dot to hear that note.
    document.addEventListener('pointerdown', e => {
      const g = e.target.closest && e.target.closest('g.note[data-s], g.string-name');
      if (!g || g.closest('.board-diagrams, .prog-list')) return;
      const s = +g.dataset.s, f = +g.dataset.f;
      A.play([GT.midiAt(s, f)]);
      g.classList.remove('ring'); void g.getBBox(); g.classList.add('ring');
      // An open string also lights up its dot on the neck, if it's shown.
      if (g.classList.contains('string-name')) {
        const dot = document.querySelector(`#board g.note[data-s="${s}"][data-f="0"]`);
        if (dot) { dot.classList.remove('ring'); void dot.getBBox(); dot.classList.add('ring'); }
      }
    });

    // Search
    const input = $('#search'), hint = $('#searchHint');
    let t;
    const tryParse = (commit) => {
      const val = input.value.trim();
      if (!val) { hint.textContent = ''; hint.classList.remove('is-error'); return; }
      const p = GT.parseChord(val);
      if (p) {
        hint.classList.remove('is-error');
        const c = GT.getChord(p.rootId, p.typeId);
        hint.textContent = commit ? '' : `Press Enter for ${c.symbol}`;
        if (commit) { select(p.rootId, p.typeId); input.blur(); }
      } else if (commit || val.length > 2) {
        hint.classList.add('is-error');
        hint.textContent = 'Try a name like Am, G7, Cmaj7 or F#m7b5';
      }
    };
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => tryParse(false), 160); });
    $('#searchForm').addEventListener('submit', e => { e.preventDefault(); tryParse(true); });

    document.addEventListener('keydown', e => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
      if (e.key === '/' && !typing) { e.preventDefault(); input.focus(); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight' && isFinderVisible()) { step(1); e.preventDefault(); }
      if (e.key === 'ArrowLeft' && isFinderVisible()) { step(-1); e.preventDefault(); }
    });

    narrow.addEventListener('change', () => renderBoard(false));
    window.addEventListener('hashchange', fromHash);
  }

  function isFinderVisible() {
    const r = $('#finder').getBoundingClientRect();
    return r.top < window.innerHeight && r.bottom > 0;
  }

  /* ---------------- State changes ---------------- */
  function select(rootId, typeId, vIndex = 0) {
    const changed = rootId !== state.rootId || typeId !== state.typeId;
    state.rootId = rootId; state.typeId = typeId; state.vIndex = vIndex;
    if (changed) rowScroll = 0;
    chord = GT.getChord(rootId, typeId);
    voicings = GT.generateVoicings(chord);
    renderChord();
    renderVoicing(true);
    renderGallery();
    const hash = `#${rootId}/${encodeURIComponent(typeId)}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
    document.title = `${chord.symbol} guitalele chord — Guitalele Chords`;
    if (changed) $('#announce').textContent = `${chord.fullName}. ${voicings.length} voicings.`;
  }

  function step(d) {
    if (!voicings.length) return;
    state.vIndex = (state.vIndex + d + voicings.length) % voicings.length;
    renderVoicing(true);
    $('#announce').textContent = `Voicing ${state.vIndex + 1} of ${voicings.length}, ${positionText(voicings[state.vIndex])}`;
    if (state.autoplay) playCurrent();
  }

  function fromHash() {
    const m = location.hash.match(/^#([A-G][sb]?)\/(.+)$/);
    if (!m) return false;
    const root = GT.ROOTS.find(r => r.id === m[1]);
    const type = GT.TYPES.find(t => t.id === decodeURIComponent(m[2]));
    if (!root || !type) return false;
    if (root.id !== state.rootId || type.id !== state.typeId || !chord) select(root.id, type.id);
    return true;
  }

  /* ---------------- Rendering ---------------- */
  function renderChord() {
    document.querySelectorAll('#roots [data-root]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.root === state.rootId)));
    document.querySelectorAll('#types [data-type]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.type === state.typeId)));

    $('#boardTitle').innerHTML = `${chord.symbol} <span class="muted">· ${chord.fullName.replace(/^./, c => c.toUpperCase())}</span>`;

    const roles = [...new Set(chord.tones.map(t => t.role))];
    const roleName = { root: 'Root', third: 'Third', fifth: 'Fifth', seventh: 'Seventh', color: 'Colour tone' };
    $('#legend').innerHTML = roles.map(r => `<span><i class="role-${r}"></i>${roleName[r]}</span>`).join('') +
      `<span class="board-only"><i class="ghost"></i>Other chord tones</span><span class="board-only" style="margin-left:auto">Tap a dot to hear it</span>` +
      `<span class="diagram-only" style="margin-left:auto">Numbers are fingers · tap a shape to select and hear it</span>`;
  }

  function renderVoicing(animateDots) {
    const v = voicings[state.vIndex];
    document.querySelectorAll('#labelMode [data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === state.labelMode)));

    if (!v) {
      $('#vCount').textContent = '';
      renderBoard(animateDots);
      return;
    }
    $('#vCount').innerHTML = `<span class="vc-word">Voicing </span><b>${state.vIndex + 1}</b> of ${voicings.length}`;
    $('#prevV').disabled = $('#nextV').disabled = voicings.length < 2;


    document.querySelectorAll('#voicings [data-v]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v === state.vIndex)));
    renderBoard(animateDots);
  }

  // Horizontal diagram row: keep its scroll position across re-renders,
  // and let mouse users drag or use the wheel to slide it.
  let rowScroll = 0;
  function bindDiagramRow() {
    const board = $('#board');
    let drag = null;
    board.addEventListener('scroll', e => {
      if (e.target.classList && e.target.classList.contains('board-diagrams')) rowScroll = e.target.scrollLeft;
    }, true);
    board.addEventListener('wheel', e => {
      const row = e.target.closest('.board-diagrams');
      if (!row || Math.abs(e.deltaX) > Math.abs(e.deltaY) || row.scrollWidth <= row.clientWidth) return;
      const max = row.scrollWidth - row.clientWidth;
      if ((e.deltaY < 0 && row.scrollLeft <= 0) || (e.deltaY > 0 && row.scrollLeft >= max - 1)) return;
      e.preventDefault();
      row.scrollLeft += e.deltaY;
    }, { passive: false });
    board.addEventListener('pointerdown', e => {
      const row = e.target.closest('.board-diagrams');
      if (!row || e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { row, x: e.clientX, left: row.scrollLeft, moved: false };
    });
    window.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; drag.row.classList.add('is-dragging'); }
      if (drag.moved) drag.row.scrollLeft = drag.left - dx;
    });
    window.addEventListener('pointerup', () => {
      if (!drag) return;
      const { row, moved } = drag;
      drag = null;
      if (!moved) return;
      row.classList.remove('is-dragging');
      // swallow the click that follows a drag
      const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
      row.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => row.removeEventListener('click', stop, { capture: true }), 0);
    });
  }

  function renderBoard(animateDots) {
    const v = voicings[state.vIndex];
    const diagramMode = state.labelMode === 'diagram';
    $('#showAllSwitch').hidden = diagramMode;
    $('.board-card').classList.toggle('is-diagrams', diagramMode);
    if (diagramMode) {
      $('#board').innerHTML = voicings.length
        ? `<div class="board-diagrams">${voicings.map((vv, i) => `
            <button class="voicing" data-v="${i}" aria-pressed="${i === state.vIndex}" aria-label="Voicing ${i + 1}: ${positionText(vv)}, ${shapeText(vv)}">
              ${R.diagram(chord, vv, { size: 'lg', labelMode: 'fingers', animate: animateDots && i === state.vIndex && !reduceMotion.matches })}
              <span class="voicing-label"><span>${positionText(vv)}</span><b>${shapeText(vv)}</b></span>
            </button>`).join('')}</div>`
        : '<p class="empty">No playable shapes for this chord.</p>';
      const row = $('#board .board-diagrams');
      if (row) {
        row.scrollLeft = rowScroll;
        const sel = row.querySelector('[aria-pressed="true"]');
        if (sel) {
          const left = sel.offsetLeft - row.offsetLeft, right = left + sel.offsetWidth;
          if (left < row.scrollLeft || right > row.scrollLeft + row.clientWidth) {
            row.scrollTo({ left: left - 24, behavior: reduceMotion.matches || !rowScroll ? 'auto' : 'smooth' });
          }
        }
      }
      return;
    }
    $('#board').innerHTML = R.fretboard(chord, v, {
      orientation: narrow.matches ? 'v' : 'h',
      labelMode: state.labelMode,
      showAll: state.showAll,
      animate: animateDots && !reduceMotion.matches,
    });
  }

  function renderGallery() {
    $('#voicingsMeta').textContent = `${voicings.length} shape${voicings.length === 1 ? '' : 's'} · ordered by neck position`;
    if (!voicings.length) { $('#voicings').innerHTML = '<p class="empty">No playable shapes for this chord.</p>'; return; }
    $('#voicings').innerHTML = voicings.map((v, i) => `
      <button class="voicing" data-v="${i}" aria-pressed="${i === state.vIndex}" aria-label="Voicing ${i + 1}: ${positionText(v)}, ${shapeText(v)}">
        ${i === 0 ? '<span class="voicing-tag">Easiest</span>' : ''}
        ${R.diagram(chord, v, { size: 'sm', animate: false })}
        <span class="voicing-label"><span>${positionText(v)}</span><b>${shapeText(v)}</b></span>
      </button>`).join('');
  }

  function playCurrent() {
    const v = voicings[state.vIndex];
    if (!v) return;
    A.play(v.frets.map((f, s) => (f < 0 ? null : GT.midiAt(s, f))).filter(m => m !== null), { strum: state.playMode === 'arpeggio' ? ARP_GAP : STRUM_GAP });
    document.querySelectorAll(state.labelMode === 'diagram' ? '#board .voicing[aria-pressed="true"] g.note' : '#board g.note:not(.ghost)').forEach((g, i) => {
      setTimeout(() => { g.classList.remove('ring'); void g.getBBox(); g.classList.add('ring'); }, i * 1000 * (state.playMode === 'arpeggio' ? ARP_GAP : STRUM_GAP));
    });
  }

  /* ---------------- Guide + footer ---------------- */
  function buildGuide() {
    const cMaj = GT.getChord('C', 'maj');
    $('#guideDiagram').innerHTML = R.diagram(cMaj, GT.generateVoicings(cMaj)[0], { size: 'sm', animate: false });

    const pairs = [['G', 'C'], ['C', 'F'], ['D', 'G'], ['A', 'D'], ['E', 'A']];
    $('#transposeRows').innerHTML = pairs.map(([g, u]) =>
      `<tr><td>${g}</td><td>→</td><td><button data-go="${u}">${u}</button></td></tr>`).join('');
    $('#transposeRows').addEventListener('click', e => {
      const b = e.target.closest('[data-go]');
      if (!b) return;
      select(b.dataset.go, 'maj');
      $('#finder').scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    });

  }

  /* ---------------- Nav ---------------- */
  function buildNav() {
    const nav = $('#nav'), toggle = $('#navToggle'), sheet = $('#sheet');
    const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    const setOpen = open => {
      sheet.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      toggle.innerHTML = open
        ? '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>'
        : '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2.5 5h11M2.5 11h11"/></svg>';
      document.body.style.overflow = open ? 'hidden' : '';
    };
    toggle.addEventListener('click', () => setOpen(!sheet.classList.contains('is-open')));
    sheet.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
    window.matchMedia('(min-width: 768px)').addEventListener('change', e => { if (e.matches) setOpen(false); });
  }

  /* ---------------- Boot ---------------- */
  buildNav();
  buildControls();
  bindDiagramRow();
  window.GTProgression.init({
    current: () => (voicings && voicings[state.vIndex]
      ? { rootId: state.rootId, typeId: state.typeId, frets: voicings[state.vIndex].frets.slice() }
      : null),
    open: (rootId, typeId, vIndex) => select(rootId, typeId, vIndex),
    play: frets => A.play(frets.map((f, s) => (f < 0 ? null : GT.midiAt(s, f))).filter(m => m !== null),
      { strum: state.playMode === 'arpeggio' ? ARP_GAP : STRUM_GAP }),
    // Time per chord when playing the whole progression.
    chordMs: () => (state.playMode === 'arpeggio' ? 1900 : 1300),
    announce: msg => { $('#announce').textContent = msg; },
  });
  if (!fromHash()) select('C', 'maj');
  buildGuide();
})();
