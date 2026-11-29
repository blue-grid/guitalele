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

  function play(midis, { strum = 0.028, level: levelOverride } = {}) {
    if (!ensure()) return;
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
    });
  }

  window.GTAudio = { play };
})();
