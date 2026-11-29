/* Plucked guitalele synth (Karplus–Strong). Exposes window.GTAudio.
   A guitalele is a small-bodied, short-scale nylon instrument: compared with a
   guitar it has little low-end boom, a quicker decay and a brighter, "plinky"
   attack. The voice below is shaped for that rather than for a full guitar. */
(function () {
  'use strict';
  let ctx = null, input = null;
  const cache = new Map();

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();

    // Small body: cut the low boom, add a little nasal body resonance and presence.
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 140; hp.Q.value = 0.7;
    const body = ctx.createBiquadFilter();
    body.type = 'peaking'; body.frequency.value = 520; body.Q.value = 1.4; body.gain.value = 3;
    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking'; presence.frequency.value = 2600; presence.Q.value = 0.9; presence.gain.value = 5;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 7000;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    const out = ctx.createGain();
    out.gain.value = 1.6;

    input = ctx.createGain();
    input.connect(hp).connect(body).connect(presence).connect(lp).connect(comp).connect(out).connect(ctx.destination);
    return ctx;
  }

  function buffer(midi) {
    if (cache.has(midi)) return cache.get(midi);
    const sr = ctx.sampleRate;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const period = Math.max(2, Math.round(sr / freq));
    const len = Math.floor(sr * 3.4);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);

    // Bright excitation, plucked near the bridge (comb notch from pluck position).
    const exc = new Float32Array(period);
    let prev = 0;
    for (let i = 0; i < period; i++) {
      const n = Math.random() * 2 - 1;
      prev = prev * 0.2 + n * 0.8;
      exc[i] = prev;
    }
    const pluckPos = Math.max(1, Math.round(period * 0.13));
    for (let i = 0; i < period; i++) d[i] = exc[i] - 0.6 * exc[(i + pluckPos) % period];

    // Sustain: ~2.8 s on the low A, ~1.9 s on the high A.
    const t60 = Math.max(1.6, 2.8 - (midi - 45) * 0.038);
    const loss = Math.pow(10, -3 / (freq * t60));
    for (let i = period; i < len; i++) {
      d[i] = loss * (0.5 * d[i - period] + 0.5 * d[i - period - 1 < 0 ? i - period : i - period - 1]);
    }

    // Normalise each note so high and low strings sit at the same level.
    let peak = 0;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
    const g = peak ? 0.9 / peak : 1;
    const fade = Math.floor(sr * 0.5);
    for (let i = 0; i < len; i++) {
      d[i] *= g;
      if (i > len - fade) d[i] *= (len - i) / fade;
    }
    cache.set(midi, buf);
    return buf;
  }

  /* Only one thing plays at a time. Whoever starts a sound "claims" the audio; a new
     claim fades out every ringing note and tells the previous owner (a button or a
     sequence) that it was stopped, so its UI can flip back from Stop to Play. */
  let voices = [];
  let owner = null;
  const RING_MS = 2400;

  function cut() {
    if (!ctx) { voices = []; return; }
    const t = ctx.currentTime;
    voices.forEach(({ src, g }) => {
      try {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.linearRampToValueAtTime(0, t + 0.06);
        src.stop(t + 0.08);
      } catch { /* already stopped */ }
    });
    voices = [];
  }

  function claim(onStop) {
    const prev = owner;
    owner = { onStop };
    cut();
    if (prev && prev.onStop) prev.onStop();
    return owner;
  }

  function stop() {
    const prev = owner;
    owner = null;
    cut();
    if (prev && prev.onStop) prev.onStop();
  }

  // Let a finished sequence or button go without cutting what is still ringing.
  function release(token) { if (owner === token) owner = null; }
  const isOwner = token => !!token && owner === token;

  // Play notes. Without a token this is a new, exclusive sound; with a token it is
  // part of the owner's sequence (and is ignored once that owner has been stopped).
  // Returns roughly how long the sound rings, in ms.
  function play(midis, { strum = 0.028, level: levelOverride, token } = {}) {
    if (!midis.length || !ensure()) return 0;
    if (token) { if (owner !== token) return 0; }
    else claim(null);
    if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime + 0.02;
    const level = levelOverride != null ? levelOverride : 0.55 / Math.sqrt(Math.max(1, midis.length / 2));
    midis.forEach((m, i) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer(m);
      const g = ctx.createGain();
      // Bass strings slightly softer so the chord doesn't sound boomy.
      g.gain.value = level * (m < 55 ? 0.75 : 1);
      src.connect(g).connect(input);
      src.start(t0 + i * strum);
      const v = { src, g };
      voices.push(v);
      src.onended = () => { voices = voices.filter(x => x !== v); };
    });
    return (midis.length - 1) * strum * 1000 + RING_MS;
  }

  /* A play button that becomes Stop while its sound rings.
     setUI(on) updates the button; toggle=false restarts instead of stopping
     (used when a chord is re-played by autoplay or a voicing change). */
  function playButton(btn, midis, opts = {}, { toggle = true, setUI } = {}) {
    const ui = setUI || (on => toggleButton(btn, on));
    if (toggle && btn && isOwner(btn._gtToken)) { stop(); return; }
    let timer = null;
    const token = claim(() => { clearTimeout(timer); ui(false); });
    if (btn) btn._gtToken = token;
    const ms = play(midis, { ...opts, token });
    if (!ms) { release(token); return; }
    ui(true);
    timer = setTimeout(() => { if (owner === token) { owner = null; ui(false); } }, ms);
  }

  // Standard Play ⇄ Stop button: aria-pressed drives the icon; [data-play-label] holds the text.
  function toggleButton(btn, on) {
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(on));
    const l = btn.querySelector('[data-play-label]');
    if (l) l.textContent = on ? 'Stop' : l.dataset.playLabel;
  }

  window.GTAudio = { play, claim, stop, release, isOwner, playButton, toggleButton };
})();
