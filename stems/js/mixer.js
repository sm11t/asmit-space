/* Pash showcase: the four-channel mixer.
   Every sound is synthesized here with the Web Audio API, so there are no audio files and
   no one else's music. The gain rule is the app's own: (anySolo ? solo : !muted) ? volume : 0. */
(function () {
  'use strict';

  const BPM = 100;
  const STEP = 60 / BPM / 4;          // one sixteenth note, in seconds
  const STEPS = 64;                   // four bars of 4/4
  const LOOP = STEP * STEPS;

  // Same order and dot colours as the app's stem list.
  const CHANNELS = [
    { id: 'drums', name: 'Drums', sub: 'Kick, snare, hats', color: '#4ade80', vol: 90 },
    { id: 'bass', name: 'Bass', sub: 'Saw bass', color: '#22c55e', vol: 80 },
    { id: 'vocals', name: 'Vocals', sub: 'Synth lead stand-in', color: '#16a34a', vol: 75 },
    { id: 'other', name: 'Other', sub: 'Chords', color: '#10b981', vol: 65 }
  ];

  /* ---------- The loop: an original four-bar progression in A minor ---------- */
  const ROOTS = [45, 41, 48, 43];                         // A2, F2, C3, G2
  const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 60, 64, 67], [55, 59, 62, 67]];
  const CHORD_HITS = [[0, 5], [6, 2], [10, 6]];           // [step, length in steps]
  const BASS = [[0, 0, 3], [3, 0, 1], [6, 12, 1], [8, 0, 3], [11, 0, 1], [12, 7, 2], [14, 12, 1]];
  const LEAD = [
    [0, 76, 3], [4, 74, 2], [6, 72, 2], [8, 69, 6], [14, 72, 2],
    [16, 72, 4], [20, 74, 2], [22, 76, 2], [24, 77, 6], [30, 76, 2],
    [32, 79, 3], [36, 76, 2], [38, 74, 2], [40, 72, 6], [46, 74, 2],
    [48, 74, 4], [52, 71, 2], [54, 72, 2], [56, 74, 4], [60, 76, 4]
  ];
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  const $ = (s, el) => (el || document).querySelector(s);
  const state = CHANNELS.map((c) => ({ vol: c.vol / 100, muted: false, solo: false }));
  let ctx = null, master = null, noise = null, timer = 0, raf = 0;
  let nextTime = 0, step = 0, anchor = 0, playing = false;
  const bus = {}, scopes = [], live = new Set();
  let box, strips;

  /* ---------- Audio graph ---------- */
  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3;
    master = ctx.createGain();
    master.gain.value = .8;
    master.connect(comp).connect(ctx.destination);

    CHANNELS.forEach((c, i) => {
      // input -> channel gain (mute, solo, fader) -> analyser (the scope) -> master
      const input = ctx.createGain(), gain = ctx.createGain(), an = ctx.createAnalyser();
      an.fftSize = 2048;
      input.connect(gain).connect(an).connect(master);
      bus[c.id] = { input, gain, an, data: new Float32Array(an.fftSize) };
      gain.gain.value = target(i);
    });

    // A short echo on the lead, inside the vocals channel, so muting vocals mutes its tail too.
    const v = bus.vocals, d = ctx.createDelay(1), fb = ctx.createGain(), tone = ctx.createBiquadFilter();
    d.delayTime.value = STEP * 3; fb.gain.value = .32; tone.type = 'lowpass'; tone.frequency.value = 2400;
    v.input.connect(d); d.connect(tone).connect(fb).connect(d); tone.connect(v.gain);

    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const ch = noise.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    return true;
  }

  function track(node, stopAt) {
    live.add(node);
    node.onended = () => live.delete(node);
    node.stop(stopAt);
  }

  function env(g, t, attack, peak, decay) {
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(.0001, t + attack + decay);
  }

  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + .13);
    env(g, t, .003, 1, .36);
    o.connect(g).connect(bus.drums.input);
    o.start(t); track(o, t + .45);
  }

  function noiseHit(t, type, freq, peak, decay) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type; f.frequency.value = freq;
    env(g, t, .001, peak, decay);
    s.connect(f).connect(g).connect(bus.drums.input);
    s.start(t, Math.random() * .5); track(s, t + decay + .05);
  }

  function snare(t, peak) {
    noiseHit(t, 'highpass', 1400, peak, .17);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = 185;
    env(g, t, .001, peak * .55, .08);
    o.connect(g).connect(bus.drums.input);
    o.start(t); track(o, t + .12);
  }

  function bass(t, midi, len) {
    const o = ctx.createOscillator(), sub = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), sg = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = hz(midi);
    sub.frequency.value = hz(midi - 12); sg.gain.value = .5;
    f.type = 'lowpass'; f.Q.value = 7;
    f.frequency.setValueAtTime(1500, t);
    f.frequency.exponentialRampToValueAtTime(260, t + len);
    env(g, t, .006, .42, len);
    o.connect(f); sub.connect(sg).connect(f); f.connect(g).connect(bus.bass.input);
    o.start(t); sub.start(t); track(o, t + len + .05); track(sub, t + len + .05);
  }

  function lead(t, midi, len) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g2 = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    o.type = 'triangle'; o2.type = 'square';
    o.frequency.value = o2.frequency.value = hz(midi);
    o2.detune.value = 6; g2.gain.value = .16;
    lfo.frequency.value = 5.4; depth.gain.value = 9;           // a little vibrato, in cents
    lfo.connect(depth); depth.connect(o.detune); depth.connect(o2.detune);
    f.type = 'lowpass'; f.frequency.value = 2800;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.2, t + .025);
    g.gain.setValueAtTime(.2, t + Math.max(.03, len - .05));
    g.gain.linearRampToValueAtTime(0, t + len + .09);
    o.connect(f); o2.connect(g2).connect(f); f.connect(g).connect(bus.vocals.input);
    [o, o2, lfo].forEach((n) => { n.start(t); track(n, t + len + .12); });
  }

  function chord(t, notes, len) {
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.frequency.value = 1300; f.Q.value = .7;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.075, t + .04);
    g.gain.setTargetAtTime(.05, t + .05, .2);
    g.gain.setValueAtTime(.05, t + len);
    g.gain.linearRampToValueAtTime(0, t + len + .22);
    f.connect(g).connect(bus.other.input);
    notes.forEach((m) => [-7, 7].forEach((cents) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = cents;
      o.connect(f); o.start(t); track(o, t + len + .25);
    }));
  }

  function playStep(s, t) {
    const bar = Math.floor(s / 16), b = s % 16, last = bar === 3;
    // Drums
    if (b === 0 || b === 8 || b === 10 || (last && b === 14)) kick(t);
    if (b === 4 || b === 12) snare(t, .55);
    if (last && b === 15) snare(t, .22);
    if (b % 2 === 0) noiseHit(t, 'highpass', 7600, b % 4 === 2 ? .2 : .11, (b === 14 && bar % 2) ? .22 : .045);
    // Bass
    BASS.forEach(([at, off, len]) => { if (at === b) bass(t, ROOTS[bar] + off, len * STEP * .92); });
    // Chords
    CHORD_HITS.forEach(([at, len]) => { if (at === b) chord(t, CHORDS[bar], len * STEP * .9); });
    // Lead
    LEAD.forEach(([at, m, len]) => { if (at === s) lead(t, m, len * STEP * .94); });
  }

  function schedule() {
    while (nextTime < ctx.currentTime + .12) {
      playStep(step, nextTime);
      nextTime += STEP;
      step = (step + 1) % STEPS;
    }
  }

  /* ---------- Mute, solo, fader: the app's rule ---------- */
  function target(i) {
    const anySolo = state.some((s) => s.solo), s = state[i];
    return (anySolo ? s.solo : !s.muted) ? s.vol : 0;
  }

  function apply() {
    state.forEach((s, i) => {
      const strip = strips[i];
      $('.s-m', strip).setAttribute('aria-pressed', s.muted);
      $('.s-s', strip).setAttribute('aria-pressed', s.solo);
      strip.classList.toggle('off', target(i) === 0);
      if (ctx) bus[CHANNELS[i].id].gain.gain.setTargetAtTime(target(i), ctx.currentTime, .012);
    });
    note();
  }

  function note() {
    const n = $('#mNote'), solo = state.findIndex((s) => s.solo);
    const muted = CHANNELS.filter((c, i) => state[i].muted).map((c) => c.name.toLowerCase());
    if (!playing && !ctx) { n.textContent = 'Press play. Sound starts only when you do.'; return; }
    if (solo >= 0) n.textContent = `Solo on ${CHANNELS[solo].name.toLowerCase()}. The other three keep playing at zero gain, so nothing drifts.`;
    else if (muted.length) n.textContent = `Muted: ${muted.join(', ')}. In the app, Download MP3 leaves muted stems out of the mix.`;
    else n.textContent = playing ? 'All four stems. Try S on the bass, then M on the drums.' : 'Paused.';
  }

  /* ---------- Transport ---------- */
  async function play() {
    if (!ctx && !init()) { $('#mNote').textContent = 'This browser has no Web Audio API, so the loop cannot play.'; return; }
    if (ctx.state === 'suspended') await ctx.resume();
    if (!timer) {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(.8, ctx.currentTime);
      nextTime = ctx.currentTime + .06;
      anchor = nextTime - step * STEP;
      timer = setInterval(schedule, 25);
      schedule();
    }
    playing = true;
    box.classList.add('playing');
    $('#mPlay').setAttribute('aria-label', 'Pause the demo loop');
    note();
    loop();
  }

  function pause() {
    playing = false;
    box.classList.remove('playing');
    $('#mPlay').setAttribute('aria-label', 'Play the demo loop');
    if (ctx) ctx.suspend();
    note();
  }

  function stop() {
    if (ctx) {
      clearInterval(timer); timer = 0;
      live.forEach((n) => { try { n.stop(); } catch (e) { /* already stopped */ } });
      live.clear();
    }
    step = 0;
    pause();
    position(0);
    drawScopes(true);
  }

  function position(p) {
    $('#mTime').textContent = fmt(p);
    $('#mHead').style.left = `calc(${(p / LOOP * 100).toFixed(2)}% - 1px)`;
  }
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  function loop() {
    cancelAnimationFrame(raf);
    const frame = () => {
      if (!playing) return;
      position(((ctx.currentTime - anchor) % LOOP + LOOP) % LOOP);
      drawScopes(false);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  /* ---------- Scopes: each draws its channel after the gain, so a muted stem goes flat ---------- */
  function sizeScopes() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    scopes.forEach((c) => { c.width = Math.round(c.clientWidth * dpr); c.height = Math.round(c.clientHeight * dpr); });
    drawScopes(!playing);
  }

  function drawScopes(flat) {
    scopes.forEach((c, i) => {
      const g = c.getContext('2d'), w = c.width, h = c.height, b = ctx && bus[CHANNELS[i].id];
      g.clearRect(0, 0, w, h);
      g.lineWidth = Math.max(1.5, h / 22);
      g.strokeStyle = CHANNELS[i].color;
      g.beginPath();
      if (flat || !b) { g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.globalAlpha = .45; g.stroke(); g.globalAlpha = 1; return; }
      b.an.getFloatTimeDomainData(b.data);
      const n = b.data.length;
      for (let x = 0; x < w; x += 2) {
        const v = b.data[Math.floor(x / w * n)] * 1.6;
        const y = h / 2 - Math.max(-1, Math.min(1, v)) * h * .44;
        if (x) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    });
  }

  /* ---------- Build ---------- */
  function build() {
    box = $('#mixerBox');
    if (!box) return;
    const wrap = $('#mStrips');
    $('#mLen').textContent = fmt(LOOP);
    strips = CHANNELS.map((c, i) => {
      const el = document.createElement('div');
      el.className = 'strip';
      el.style.setProperty('--c', c.color);
      el.innerHTML = `
        <div class="s-name"><i aria-hidden="true"></i><div><b>${c.name}</b><small>${c.sub}</small></div></div>
        <button class="s-m" type="button" aria-pressed="false" aria-label="Mute ${c.name.toLowerCase()}">M</button>
        <button class="s-s" type="button" aria-pressed="false" aria-label="Solo ${c.name.toLowerCase()}">S</button>
        <canvas class="s-scope" aria-hidden="true"></canvas>
        <input class="s-fader" type="range" min="0" max="100" value="${c.vol}" aria-label="${c.name} level">
        <span class="s-pct">${c.vol}%</span>`;
      wrap.appendChild(el);
      scopes.push($('.s-scope', el));
      const fader = $('.s-fader', el);
      fader.style.setProperty('--v', c.vol + '%');
      $('.s-m', el).addEventListener('click', () => {
        state[i].muted = !state[i].muted;
        state[i].solo = false;               // as in the app, muting a stem clears its solo
        apply();
      });
      $('.s-s', el).addEventListener('click', () => {
        const on = !state[i].solo;
        state.forEach((s, j) => { s.solo = j === i ? on : false; });
        apply();
      });
      fader.addEventListener('input', () => {
        const v = +fader.value;
        state[i].vol = v / 100;
        fader.style.setProperty('--v', v + '%');
        $('.s-pct', el).textContent = v + '%';
        apply();
      });
      return el;
    });

    $('#mPlay').addEventListener('click', () => (playing ? pause() : play()));
    $('#mStop').addEventListener('click', stop);
    // Leaving the tab or closing the desktop window should not leave a loop running.
    document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });
    addEventListener('resize', sizeScopes);
    sizeScopes();
    apply();
    position(0);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
