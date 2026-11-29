/* Chord progression builder: add, reorder (drag or keyboard), remove, clear,
   and export the chart as PNG or PDF. Exposes window.GTProgression.init(api).

   api = {
     current(): { rootId, typeId, frets, symbol? } | null — the chord/voicing on screen
     open(rootId, typeId, vIndex, frets)           — show a chord (vIndex -1 = custom shape)
     play(frets)                                   — play a voicing
     announce(message)                             — screen-reader status
   } */
(function () {
  'use strict';
  const GT = window.GT, R = window.GTRender;
  const $ = s => document.querySelector(s);
  const KEY = 'gt.progression', OPEN_KEY = 'gt.progressionOpen';
  const MAX = 48;

  let api, items = [];

  const load = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(v) ? v.filter(i => i && i.rootId && i.typeId && Array.isArray(i.frets)) : [];
    } catch { return []; }
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* private mode */ } };
  const isOpen = () => { try { return localStorage.getItem(OPEN_KEY) === '1'; } catch { return false; } };
  const setOpenPref = v => { try { localStorage.setItem(OPEN_KEY, v ? '1' : '0'); } catch { /* ignore */ } };

  const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
  const positionText = v => (v.frets.some(f => f === 0) ? 'Open' : ordinal(v.position) + ' fret');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function resolve(item) {
    const chord = GT.getChord(item.rootId, item.typeId);
    const vs = GT.generateVoicings(chord);
    const key = item.frets.join(',');
    const vIndex = vs.findIndex(v => v.frets.join(',') === key);
    // A shape that isn't one of the generated voicings (e.g. from the identifier) keeps its own frets.
    const v = vIndex >= 0 ? vs[vIndex] : GT.shapeFromFrets(item.frets);
    return { chord, v, vIndex, symbol: item.symbol || chord.symbol };
  }

  /* ---------------- Rendering ---------------- */
  function render(focusIndex) {
    const wrap = $('#prog');
    wrap.hidden = items.length === 0;
    const resolved = items.map(resolve);

    const names = resolved.map(r => r.symbol);
    $('#progNames').textContent = names.length > 12 ? names.slice(0, 12).join(' · ') + ` · +${names.length - 12}` : names.join(' · ');

    const open = isOpen() && items.length > 0;
    $('#progPanel').hidden = !open;
    $('#progToggle').setAttribute('aria-expanded', String(open));
    $('#progToggle').textContent = open ? 'Hide progression' : `Show progression (${items.length})`;

    if (!open) return;
    $('#progList').innerHTML = resolved.map((r, i) => `
      <li class="prog-item" data-i="${i}">
        <button class="prog-grip" data-grip aria-label="Move ${esc(r.symbol)}, chord ${i + 1} of ${items.length}. Use arrow keys to reorder.">
          <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="6" cy="4" r="1.2"/><circle cx="10" cy="4" r="1.2"/><circle cx="6" cy="8" r="1.2"/><circle cx="10" cy="8" r="1.2"/><circle cx="6" cy="12" r="1.2"/><circle cx="10" cy="12" r="1.2"/></svg>
        </button>
        <button class="prog-remove" data-remove aria-label="Remove ${esc(r.symbol)} from the progression">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>
        </button>
        <button class="prog-open" data-open aria-label="Show and play ${esc(r.symbol)}">
          <span class="prog-num">${i + 1}</span>
          <span class="prog-symbol">${esc(r.symbol)}</span>
          ${r.v ? R.diagram(r.chord, r.v, { size: 'lg', labelMode: 'fingers', animate: false }) : ''}
          <span class="prog-pos">${r.v ? positionText(r.v) : ''}</span>
        </button>
      </li>`).join('');

    if (focusIndex != null) {
      const g = document.querySelector(`#progList .prog-item[data-i="${focusIndex}"] [data-grip]`);
      if (g) g.focus();
    }
  }

  /* ---------------- Actions ---------------- */
  function add() {
    const cur = api.current();
    if (!cur) return;
    if (items.length >= MAX) { api.announce(`The progression is full (${MAX} chords).`); return; }
    stop();
    items.push(cur);
    save();
    render();
    const btn = $('#progAdd span');
    btn.textContent = 'Added';
    clearTimeout(add.t);
    add.t = setTimeout(() => (btn.textContent = 'Add to progression'), 1200);
    api.announce(`${cur.symbol || GT.getChord(cur.rootId, cur.typeId).symbol} added. ${items.length} chords in the progression.`);
    if (isOpen()) {
      const last = $('#progList').lastElementChild;
      if (last) last.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function move(from, to) {
    if (to < 0 || to >= items.length || from === to) return;
    const [it] = items.splice(from, 1);
    items.splice(to, 0, it);
    save();
  }

  function remove(i) {
    stop();
    const sym = resolve(items[i]).symbol;
    items.splice(i, 1);
    save();
    render();
    api.announce(`${sym} removed.`);
  }

  let clearArmed = null;
  function clearAll() {
    const btn = $('#progClear');
    if (!clearArmed) {
      btn.textContent = 'Click again to clear';
      btn.classList.add('is-armed');
      clearArmed = setTimeout(disarm, 3000);
      return;
    }
    disarm();
    stop();
    items = [];
    save();
    render();
    api.announce('Progression cleared.');
  }
  function disarm() {
    clearTimeout(clearArmed);
    clearArmed = null;
    const btn = $('#progClear');
    btn.textContent = 'Clear all';
    btn.classList.remove('is-armed');
  }

  /* ---------------- Playback ---------------- */
  let playing = null; // { timer, i }

  function setPlayingUI(i) {
    document.querySelectorAll('#progList .prog-item').forEach(li => li.classList.toggle('is-playing', +li.dataset.i === i));
    const names = items.map(it => resolve(it).symbol);
    $('#progNames').innerHTML = names.map((n, k) => (k === i ? `<b>${esc(n)}</b>` : esc(n))).join(' · ');
  }

  // Stop the progression (and its sound). The audio owner callback does the UI reset.
  function stop() {
    if (!playing) return;
    if (window.GTAudio.isOwner(playing.token)) window.GTAudio.stop();
    else ended();
  }

  function ended() {
    if (!playing) return;
    clearTimeout(playing.timer);
    playing = null;
    const btn = $('#progPlay');
    btn.setAttribute('aria-pressed', 'false');
    btn.querySelector('span').innerHTML = 'Play<span class="long"> progression</span>';
    setPlayingUI(-1);
    render();
  }

  function playAll() {
    if (playing) { stop(); return; }
    if (!items.length) return;
    const btn = $('#progPlay');
    btn.setAttribute('aria-pressed', 'true');
    btn.querySelector('span').textContent = 'Stop';
    playing = { i: 0, timer: null, token: null };
    playing.token = window.GTAudio.claim(ended);
    const step = () => {
      if (!playing) return;
      if (playing.i >= items.length) {
        // let the last chord ring out, then reset
        const tok = playing.token;
        playing.timer = setTimeout(() => { window.GTAudio.release(tok); ended(); }, 600);
        playing.i = -1;
        return;
      }
      if (playing.i < 0) return;
      const r = resolve(items[playing.i]);
      if (r.v) api.play(r.v.frets, playing.token);
      setPlayingUI(playing.i);
      playing.i++;
      playing.timer = setTimeout(step, api.chordMs());
    };
    step();
  }

  /* ---------------- Drag to reorder ---------------- */
  function bindDrag() {
    const list = $('#progList');
    let drag = null;

    list.addEventListener('pointerdown', e => {
      const li = e.target.closest('.prog-item');
      if (!li || e.target.closest('[data-remove]')) return;
      const onGrip = !!e.target.closest('[data-grip]');
      // Touch/pen drag from the grip only (so the page can still scroll); mouse can grab the whole card.
      if (!onGrip && e.pointerType !== 'mouse') return;
      if (e.button !== 0) return;
      drag = { li, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    });

    list.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
        drag.moved = true;
        drag.li.classList.add('is-dragging');
        list.classList.add('is-sorting');
        try { drag.li.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      }
      e.preventDefault();
      const under = document.elementsFromPoint(e.clientX, e.clientY)
        .map(el => el.closest && el.closest('.prog-item'))
        .find(el => el && el !== drag.li && list.contains(el));
      if (!under) return;
      const r = under.getBoundingClientRect();
      const sameRow = e.clientY >= r.top && e.clientY <= r.bottom;
      const before = sameRow ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2;
      if (before) { if (under.previousElementSibling !== drag.li) list.insertBefore(drag.li, under); }
      else if (under.nextElementSibling !== drag.li) list.insertBefore(drag.li, under.nextElementSibling);
    });

    const end = e => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      const { li, moved } = drag;
      drag = null;
      if (!moved) return;
      li.classList.remove('is-dragging');
      list.classList.remove('is-sorting');
      stop();
      const order = [...list.children].map(el => +el.dataset.i);
      items = order.map(i => items[i]);
      save();
      // swallow the click that ends a drag
      const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
      list.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => list.removeEventListener('click', stop, { capture: true }), 0);
      render();
      api.announce('Progression reordered.');
    };
    list.addEventListener('pointerup', end);
    list.addEventListener('pointercancel', end);

    // Keyboard reordering on the grip.
    list.addEventListener('keydown', e => {
      const grip = e.target.closest('[data-grip]');
      if (!grip) return;
      const i = +grip.closest('.prog-item').dataset.i;
      const d = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : 0;
      if (!d) return;
      e.preventDefault();
      e.stopPropagation(); // don't also step the finder's voicing
      const to = i + d;
      if (to < 0 || to >= items.length) return;
      stop();
      move(i, to);
      render(to);
      api.announce(`Moved to position ${to + 1} of ${items.length}.`);
    });

    list.addEventListener('click', e => {
      const li = e.target.closest('.prog-item');
      if (!li) return;
      const i = +li.dataset.i;
      if (e.target.closest('[data-remove]')) { remove(i); return; }
      if (e.target.closest('[data-open]')) {
        const r = resolve(items[i]);
        api.open(items[i].rootId, items[i].typeId, r.vIndex, items[i].frets.slice());
        if (r.v) api.play(r.v.frets);
      }
    });
  }

  /* ---------------- Export ---------------- */
  const EXPORT_CSS = `
    text { font-family: Inter, "Segoe UI", Helvetica, Arial, sans-serif; }
    .svg-string { stroke: #8d939b; } .svg-fret { stroke: #e5e7eb; } .svg-nut { fill: #111111; }
    .svg-num { fill: #898989; font-size: 11px; font-weight: 500; } .svg-label { fill: #6b7280; font-size: 12px; font-weight: 600; }
    .svg-text { font-size: 11px; font-weight: 600; }
    .svg-mute { stroke: #6b7280; stroke-width: 1.6; stroke-linecap: round; fill: none; } .svg-open { fill: none; stroke: #111111; stroke-width: 1.6; }
    .fill-root { fill: #111111; } .text-root { fill: #ffffff; } .fill-third { fill: #fb923c; } .fill-fifth { fill: #8b5cf6; }
    .fill-seventh { fill: #ec4899; } .fill-color { fill: #34d399; } .text-role { fill: #111111; } .fill-plain { fill: #111111; } .text-plain { fill: #ffffff; }`;

  function chartSVG() {
    const resolved = items.map(resolve);
    const n = resolved.length;
    const cols = Math.min(4, n);
    const rows = Math.ceil(n / cols);
    const cellW = 196, cellH = 272, pad = 48, headH = 96, footH = 44;
    const W = Math.max(600, pad * 2 + cols * cellW);
    const H = pad + headH + rows * cellH + footH + pad;
    const gridX = (W - cols * cellW) / 2;
    const names = resolved.map(r => r.symbol).join('  ·  ');

    let out = `<rect width="${W}" height="${H}" fill="#ffffff"/>` +
      `<text x="${pad}" y="${pad + 30}" font-size="30" font-weight="700" fill="#111111" letter-spacing="-0.6">Guitalele chord progression</text>` +
      `<text x="${pad}" y="${pad + 62}" font-size="16" fill="#6b7280">${esc(names)}</text>` +
      `<line x1="${pad}" x2="${W - pad}" y1="${pad + headH - 16}" y2="${pad + headH - 16}" stroke="#e5e7eb"/>`;

    resolved.forEach((r, i) => {
      const cx = gridX + (i % cols) * cellW, cy = pad + headH + Math.floor(i / cols) * cellH;
      out += `<rect x="${cx + 6}" y="${cy + 6}" width="${cellW - 12}" height="${cellH - 12}" rx="12" fill="#f8f9fa" stroke="#e5e7eb"/>`;
      out += `<text x="${cx + 20}" y="${cy + 30}" font-size="12" fill="#898989">${i + 1}</text>`;
      out += `<text x="${cx + cellW / 2}" y="${cy + 40}" font-size="24" font-weight="700" fill="#111111" text-anchor="middle" letter-spacing="-0.4">${esc(r.symbol)}</text>`;
      if (r.v) {
        const d = R.diagram(r.chord, r.v, { size: 'lg', labelMode: 'fingers', animate: false });
        const vb = d.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
        const dw = +vb[1], dh = +vb[2];
        out += d.replace('<svg ', `<svg x="${cx + (cellW - dw) / 2}" y="${cy + 54}" width="${dw}" height="${dh}" `);
        out += `<text x="${cx + cellW / 2}" y="${cy + 54 + dh + 18}" font-size="12" fill="#6b7280" text-anchor="middle">${esc(positionText(r.v))}</text>`;
      }
    });

    out += `<text x="${pad}" y="${H - pad + 4}" font-size="12" fill="#898989">Guitalele Chords  ·  Tuning A D G C E A</text>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><style>${EXPORT_CSS}</style>${out}</svg>`;
    return { svg, W, H };
  }

  async function chartCanvas(scale = 2) {
    const { svg, W, H } = chartSVG();
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale);
    c.height = Math.round(H * scale);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  function fileName(ext) {
    const names = items.map(i => resolve(i).symbol).slice(0, 8).join('-')
      .replace(/♯/g, 's').replace(/♭/g, 'b').replace(/𝄫/g, 'bb').replace(/[^\w-]+/g, '');
    return `guitalele-progression-${names || 'chart'}.${ext}`;
  }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function savePNG() {
    if (!items.length) return;
    const c = await chartCanvas(2);
    c.toBlob(b => download(b, fileName('png')), 'image/png');
  }

  // Minimal one-page PDF with the chart embedded as a JPEG (no library needed).
  async function savePDF() {
    if (!items.length) return;
    const c = await chartCanvas(2);
    const jpeg = Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.92).split(',')[1]), ch => ch.charCodeAt(0));
    const iw = c.width, ih = c.height;
    const landscape = iw > ih;
    const pw = landscape ? 842 : 595, ph = landscape ? 595 : 842, m = 36;
    const s = Math.min((pw - 2 * m) / iw, (ph - 2 * m) / ih);
    const dw = +(iw * s).toFixed(2), dh = +(ih * s).toFixed(2);
    const x = +((pw - dw) / 2).toFixed(2), y = +(ph - m - dh).toFixed(2);

    const enc = new TextEncoder();
    const parts = [], offsets = [];
    let len = 0;
    const push = p => { const b = typeof p === 'string' ? enc.encode(p) : p; parts.push(b); len += b.length; };
    const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };

    push(new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52, 10, 37, 226, 227, 207, 211, 10])); // %PDF-1.4 + binary marker
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
    obj(3, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>`));
    const content = `q ${dw} 0 0 ${dh} ${x} ${y} cm /Im0 Do Q`;
    obj(4, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(5, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${iw} /Height ${ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
      push(jpeg);
      push('\nendstream');
    });
    const xref = len;
    let table = 'xref\n0 6\n0000000000 65535 f \n';
    for (let n = 1; n <= 5; n++) table += String(offsets[n]).padStart(10, '0') + ' 00000 n \n';
    push(table + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

    download(new Blob(parts, { type: 'application/pdf' }), fileName('pdf'));
  }

  async function withBusy(btn, fn) {
    if (btn.disabled) return;
    btn.disabled = true;
    try { await fn(); api.announce('Chart saved.'); }
    catch (err) { console.error(err); api.announce('Could not save the chart.'); }
    finally { btn.disabled = false; }
  }

  /* ---------------- Init ---------------- */
  function init(a) {
    api = a;
    items = load();
    $('#progAdd').addEventListener('click', add);
    $('#progToggle').addEventListener('click', () => { setOpenPref(!isOpen()); render(); if (playing) setPlayingUI(playing.i - 1); });
    $('#progPlay').addEventListener('click', playAll);
    $('#progClear').addEventListener('click', clearAll);
    $('#progPng').addEventListener('click', e => withBusy(e.currentTarget, savePNG));
    $('#progPdf').addEventListener('click', e => withBusy(e.currentTarget, savePDF));
    bindDrag();
    render();
  }

  window.GTProgression = { init, _chartSVG: () => chartSVG().svg };
})();
