/* SVG renderers for chord diagrams and the fretboard. Exposes window.GTRender. */
(function () {
  'use strict';
  const GT = window.GT;

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function toneAt(chord, s, f) {
    return chord.byPc.get(GT.noteAt(s, f)) || null;
  }

  function dotLabel(tone, mode, finger) {
    if (mode === 'intervals') return tone.label;
    if (mode === 'fingers') return finger ? String(finger) : (tone.role === 'root' ? 'R' : '');
    return tone.note;
  }

  function roleClasses(tone) {
    return tone.role === 'root'
      ? { fill: 'fill-root', text: 'text-root' }
      : { fill: 'fill-' + tone.role, text: 'text-role' };
  }

  /* ---------------------------------------------------------------------
     Chord diagram (vertical, nut on top, low A string on the left)
     --------------------------------------------------------------------- */
  function diagram(chord, v, opts = {}) {
    const lg = opts.size === 'lg';
    const mode = opts.labelMode || 'notes';
    const anim = opts.animate !== false;
    const gap = 22, fretH = 26, rows = 5;
    const padL = 40, padR = 14, padTop = 30, padBot = lg ? 28 : 8;
    const W = padL + gap * 5 + padR;
    const H = padTop + fretH * rows + padBot;

    const fretted = v.frets.filter(f => f > 0);
    const maxF = fretted.length ? Math.max(...fretted) : 0;
    const base = maxF <= rows ? 1 : v.position;
    const sx = s => padL + s * gap;
    const fy = f => padTop + (f - base + 0.5) * fretH;

    let out = '';
    // frets
    for (let i = 0; i <= rows; i++) {
      const y = padTop + i * fretH;
      out += `<line class="svg-fret" x1="${sx(0)}" x2="${sx(5)}" y1="${y}" y2="${y}" stroke-width="1.2"/>`;
    }
    // strings (bass strings a touch thicker)
    for (let s = 0; s < 6; s++) {
      out += `<line class="svg-string" x1="${sx(s)}" x2="${sx(s)}" y1="${padTop}" y2="${padTop + rows * fretH}" stroke-width="${s < 3 ? 1.5 : 1}"/>`;
    }
    if (base === 1) {
      out += `<rect class="svg-nut" x="${sx(0) - 1}" y="${padTop - 4}" width="${gap * 5 + 2}" height="5" rx="1.5"/>`;
    } else {
      out += `<text class="svg-num" x="${padL - 9}" y="${padTop + fretH / 2 + 4}" text-anchor="end" style="font-size:11px;font-weight:600;fill:var(--ink)">${base}fr</text>`;
    }
    // open / muted markers
    v.frets.forEach((f, s) => {
      const x = sx(s), y = padTop - 15;
      if (f === -1) out += `<path class="svg-mute" d="M${x - 4} ${y - 4}L${x + 4} ${y + 4}M${x + 4} ${y - 4}L${x - 4} ${y + 4}"/>`;
      else if (f === 0) out += `<circle class="svg-open" cx="${x}" cy="${y}" r="4.5"/>`;
    });
    // barre
    if (v.barre) {
      const { fret, from, to } = v.barre;
      out += `<rect class="fill-plain" x="${sx(from) - 10}" y="${fy(fret) - 10}" width="${sx(to) - sx(from) + 20}" height="20" rx="10" opacity="${lg ? 0.14 : 0.9}"/>`;
    }
    // dots
    let i = 0;
    v.frets.forEach((f, s) => {
      if (f <= 0) return;
      const tone = toneAt(chord, s, f);
      const cx = sx(s), cy = fy(f);
      if (lg) {
        const c = roleClasses(tone);
        out += `<g class="note${anim ? ' pop' : ''}" style="--i:${i++}" data-s="${s}" data-f="${f}">` +
          `<circle class="${c.fill}" cx="${cx}" cy="${cy}" r="10"/>` +
          `<text class="svg-text ${c.text}" x="${cx}" y="${cy + 4}" text-anchor="middle">${esc(dotLabel(tone, mode, v.fingers[s]))}</text></g>`;
      } else {
        out += `<circle class="${tone.role === 'root' ? 'fill-root' : 'fill-plain'}" cx="${cx}" cy="${cy}" r="8"/>`;
        if (tone.role === 'root') out += `<circle cx="${cx}" cy="${cy}" r="3" fill="var(--canvas)"/>`;
      }
    });
    // note names under strings
    if (lg) {
      v.frets.forEach((f, s) => {
        if (f < 0) return;
        const tone = toneAt(chord, s, f);
        const label = mode === 'intervals' ? tone.label : tone.note;
        out += `<text class="svg-label" x="${sx(s)}" y="${H - 8}" text-anchor="middle">${esc(label)}</text>`;
      });
    }

    const shape = v.frets.map(f => (f < 0 ? 'x' : f)).join(' ');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(chord.symbol)} chord diagram, strings low to high: ${shape}" xmlns="http://www.w3.org/2000/svg">${out}</svg>`;
  }

  /* ---------------------------------------------------------------------
     Fretboard. 'h' = horizontal (nut left, high A on top, like tab).
     'v' = vertical (nut on top, low A on the left, like a chord chart).
     --------------------------------------------------------------------- */
  const LAYOUT = {
    h: { frets: 15, nut: 54, end: 946, open: 31, label: 10, across0: 24, acrossStep: 26, flip: true, numAcross: 180, w: 960, h: 192, r: 11, gr: 9 },
    v: { frets: 12, nut: 66, end: 610, open: 40, label: 14, across0: 56, acrossStep: 36, flip: false, numAcross: 22, w: 268, h: 624, r: 13, gr: 10 },
  };
  const INLAYS = [5, 7, 10, 12, 15];

  /* Shared neck geometry + skeleton (surface, inlays, frets, nut, strings, names). */
  function frame(orientation) {
    const o = orientation === 'v' ? 'v' : 'h';
    const L = LAYOUT[o];
    const N = L.frets;
    const taper = n => 1 - Math.pow(2, -n / 20);
    const wire = n => L.nut + (L.end - L.nut) * (taper(n) / taper(N));
    const mid = f => (f === 0 ? L.open : (wire(f - 1) + wire(f)) / 2);
    const across = s => L.across0 + (L.flip ? 5 - s : s) * L.acrossStep;
    const xy = (along, acr) => (o === 'h' ? [along, acr] : [acr, along]);
    const line = (a1, c1, a2, c2, cls, extra = '') => {
      const [x1, y1] = xy(a1, c1), [x2, y2] = xy(a2, c2);
      return `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra}/>`;
    };
    const text = (along, acr, str, cls, extra = '') => {
      const [x, y] = xy(along, acr);
      return `<text class="${cls}" x="${x}" y="${y + 4}" text-anchor="middle" ${extra}>${esc(str)}</text>`;
    };
    const circle = (along, acr, r, cls) => {
      const [x, y] = xy(along, acr);
      return `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;
    };
    const aMin = Math.min(across(0), across(5)), aMax = Math.max(across(0), across(5));

    function skeleton() {
      let out = '';
      {
        const [x, y] = xy(L.nut, aMin - 14);
        const [w, h] = o === 'h' ? [L.end - L.nut, aMax - aMin + 28] : [aMax - aMin + 28, L.end - L.nut];
        out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="var(--surface-soft)"/>`;
      }
      const midAcross = (aMin + aMax) / 2;
      INLAYS.filter(n => n <= N).forEach(n => {
        if (n === 12) {
          out += circle(mid(n), (across(1) + across(2)) / 2, 5, 'svg-inlay');
          out += circle(mid(n), (across(3) + across(4)) / 2, 5, 'svg-inlay');
        } else out += circle(mid(n), midAcross, 5, 'svg-inlay');
      });
      for (let n = 1; n <= N; n++) {
        out += line(wire(n), aMin - 14, wire(n), aMax + 14, 'svg-fret', 'stroke-width="1.5"');
        const strong = INLAYS.includes(n);
        out += text(mid(n), L.numAcross, n, 'svg-num', strong ? 'style="fill:var(--ink);font-weight:600"' : '');
      }
      {
        const [x, y] = xy(L.nut - 3, aMin - 14);
        const [w, h] = o === 'h' ? [6, aMax - aMin + 28] : [aMax - aMin + 28, 6];
        out += `<rect class="svg-nut" x="${x}" y="${y}" width="${w}" height="${h}" rx="2"/>`;
      }
      for (let s = 0; s < 6; s++) {
        out += line(L.nut, across(s), L.end, across(s), 'svg-string', `stroke-width="${s < 3 ? 1.8 : 1.1}"`);
        const [lx, ly] = xy(L.label, across(s));
        out += `<g class="string-name" data-s="${s}" data-f="0" aria-label="Play open ${GT.TUNING[s].name} string">` +
          `<circle cx="${lx}" cy="${ly}" r="11" fill="transparent"/>` +
          text(L.label, across(s), GT.TUNING[s].name, 'svg-label') + '</g>';
      }
      return out;
    }

    const mute = s => {
      const [x, y] = xy(L.open, across(s));
      return `<path class="svg-mute" d="M${x - 5} ${y - 5}L${x + 5} ${y + 5}M${x + 5} ${y - 5}L${x - 5} ${y + 5}"/>`;
    };

    return { o, L, N, wire, mid, across, xy, skeleton, mute };
  }

  function fretboard(chord, v, opts = {}) {
    const F = frame(opts.orientation);
    const { o, L, N, mid, across, xy } = F;
    const mode = opts.labelMode || 'notes';
    const showAll = !!opts.showAll;
    const anim = opts.animate !== false;
    let out = F.skeleton();

    // ghost tones
    let gi = 0;
    if (showAll) {
      for (let s = 0; s < 6; s++) {
        for (let f = 0; f <= N; f++) {
          if (v && v.frets[s] === f) continue;
          const tone = toneAt(chord, s, f);
          if (!tone) continue;
          const isRoot = tone.role === 'root' ? ' is-root' : '';
          const [x, y] = xy(mid(f), across(s));
          const label = mode === 'intervals' ? tone.label : tone.note;
          out += `<g class="note ghost${anim ? ' pop' : ''}" style="--i:${gi++}" data-s="${s}" data-f="${f}">` +
            `<circle class="ghost-dot${isRoot}" cx="${x}" cy="${y}" r="${L.gr}"/>` +
            `<text class="ghost-text${isRoot}" x="${x}" y="${y + 3.5}" text-anchor="middle">${esc(label)}</text></g>`;
        }
      }
    }

    // voicing
    if (v) {
      let i = 0;
      [0, 1, 2, 3, 4, 5].forEach(s => {
        const f = v.frets[s];
        if (f < 0) { out += F.mute(s); return; }
        if (f > N) return;
        const tone = toneAt(chord, s, f);
        const c = roleClasses(tone);
        const [x, y] = xy(mid(f), across(s));
        out += `<g class="note${anim ? ' pop' : ''}" style="--i:${i++}" data-s="${s}" data-f="${f}" tabindex="-1">` +
          `<circle class="${c.fill}" cx="${x}" cy="${y}" r="${L.r}"/>` +
          `<text class="svg-text ${c.text}" x="${x}" y="${y + 4}" text-anchor="middle"${o === 'v' ? ' style="font-size:12px"' : ''}>${esc(dotLabel(tone, mode, v.fingers[s]))}</text></g>`;
      });
    }

    const desc = v ? `${chord.fullName} on the guitalele fretboard, strings low to high: ${v.frets.map(f => (f < 0 ? 'muted' : f === 0 ? 'open' : 'fret ' + f)).join(', ')}` : chord.fullName;
    return `<svg class="board${o === 'v' ? ' board-vertical' : ''}" viewBox="0 0 ${L.w} ${L.h}" role="img" aria-label="${esc(desc)}" xmlns="http://www.w3.org/2000/svg">${out}</svg>`;
  }


  /* Generic neck for the identifier and scales pages.
     opts.dots: [{ s, f, text, fill, textCls, ghost }]
     opts.muted: [stringIndex]   opts.interactive: add tappable cells (class "cell") */
  function neck(opts = {}) {
    const F = frame(opts.orientation);
    const { o, L, N, wire, mid, across, xy } = F;
    const anim = opts.animate !== false;
    let out = F.skeleton();

    (opts.muted || []).forEach(s => { out += F.mute(s); });

    let i = 0;
    (opts.dots || []).forEach(d => {
      if (d.f > N) return;
      const [x, y] = xy(mid(d.f), across(d.s));
      const r = d.ghost ? L.gr : L.r;
      out += `<g class="note${d.ghost ? ' ghost' : ''}${anim ? ' pop' : ''}" style="--i:${i++}" data-s="${d.s}" data-f="${d.f}">` +
        `<circle class="${d.fill}" cx="${x}" cy="${y}" r="${r}"/>` +
        `<text class="${d.textCls}" x="${x}" y="${y + (d.ghost ? 3.5 : 4)}" text-anchor="middle"${o === 'v' && !d.ghost ? ' style="font-size:12px"' : ''}>${esc(d.text)}</text></g>`;
    });

    if (opts.interactive) {
      const step = L.acrossStep;
      for (let s = 0; s < 6; s++) {
        for (let f = 0; f <= N; f++) {
          const a0 = f === 0 ? L.open - 16 : wire(f - 1), a1 = f === 0 ? L.nut - 4 : wire(f);
          const c0 = across(s) - step / 2;
          const [x, y] = xy(a0, c0);
          const [w, h] = o === 'h' ? [a1 - a0, step] : [step, a1 - a0];
          const label = `${GT.TUNING[s].name} string, ${f === 0 ? 'open' : 'fret ' + f}`;
          out += `<rect class="cell" data-s="${s}" data-f="${f}" x="${x}" y="${y}" width="${w}" height="${h}" tabindex="-1" role="button" aria-label="${label}"/>`;
        }
      }
    }

    return `<svg class="board${o === 'v' ? ' board-vertical' : ''}" viewBox="0 0 ${L.w} ${L.h}" role="${opts.interactive ? 'group' : 'img'}" aria-label="${esc(opts.label || 'Guitalele fretboard')}" xmlns="http://www.w3.org/2000/svg">${out}</svg>`;
  }

  window.GTRender = { diagram, fretboard, neck, roleClasses };
})();
