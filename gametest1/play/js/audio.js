/**
 * Sound.
 *
 * Every sound is an audio slot in the manifest ("audio.reelStop", ...). A slot
 * with a file plays that file. A slot without one plays a small WebAudio
 * synthesiser patch of the same id, so the game is never silent while the real
 * sounds are being made.
 *
 * The AudioContext is created on the first key or pointer press, because
 * browsers do not allow sound before that.
 */

const STORE_KEY = 'vault-tumblers.sound';

function readStoredMute() {
  try { return globalThis.localStorage?.getItem(STORE_KEY) === 'off'; } catch { return false; }
}
function storeMute(muted) {
  try { globalThis.localStorage?.setItem(STORE_KEY, muted ? 'off' : 'on'); } catch { /* storage is optional */ }
}

/* ------------------------------------------------------------------ *
 * Synth building blocks. Each takes the context, a destination node and
 * a start time, and schedules everything it needs.
 * ------------------------------------------------------------------ */

let noiseBuffer = null;
function noise(ctx) {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  // A fixed, cheap pseudo-random sequence: the same noise every session.
  let seed = 22222;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647;
    data[i] = (seed / 2147483647) * 2 - 1;
  }
  return noiseBuffer;
}

function tone(ctx, out, when, { type = 'sine', from, to = from, dur = 0.2, gain = 0.2, attack = 0.004 }) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, when);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), when + dur);
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.exponentialRampToValueAtTime(gain, when + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  osc.connect(amp).connect(out);
  osc.start(when);
  osc.stop(when + dur + 0.02);
}

function burst(ctx, out, when, { dur = 0.03, gain = 0.2, type = 'bandpass', freq = 2000, q = 1 }) {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(gain, when);
  amp.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  src.connect(filter).connect(amp).connect(out);
  src.start(when, (when * 7919) % 0.9);
  src.stop(when + dur + 0.02);
}

const NOTE = { C4: 261.63, E4: 329.63, G4: 392, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, G6: 1568 };

function arpeggio(ctx, out, when, notes, { step = 0.09, dur = 0.28, gain = 0.16, type = 'triangle' } = {}) {
  notes.forEach((freq, i) => {
    tone(ctx, out, when + i * step, { type, from: freq, dur, gain });
    tone(ctx, out, when + i * step, { type: 'sine', from: freq * 2, dur: dur * 0.6, gain: gain * 0.3 });
  });
}

/** One-shot patches, by slot id. */
const SHOTS = {
  'audio.buttonClick'(ctx, out, t) {
    burst(ctx, out, t, { dur: 0.02, gain: 0.25, freq: 3200, q: 2 });
    tone(ctx, out, t, { type: 'square', from: 900, to: 500, dur: 0.035, gain: 0.05 });
  },
  'audio.reelStop'(ctx, out, t) {
    tone(ctx, out, t, { from: 170, to: 55, dur: 0.14, gain: 0.5 });
    burst(ctx, out, t, { dur: 0.03, gain: 0.35, type: 'highpass', freq: 1800 });
    tone(ctx, out, t + 0.01, { type: 'triangle', from: 620, to: 540, dur: 0.09, gain: 0.07 });
  },
  'audio.dialTick'(ctx, out, t) {
    burst(ctx, out, t, { dur: 0.012, gain: 0.3, freq: 4200, q: 3 });
    tone(ctx, out, t, { type: 'triangle', from: 1900, to: 1500, dur: 0.02, gain: 0.05 });
  },
  'audio.dialStop'(ctx, out, t) {
    tone(ctx, out, t, { from: 240, to: 95, dur: 0.16, gain: 0.4 });
    burst(ctx, out, t, { dur: 0.025, gain: 0.3, type: 'highpass', freq: 2500 });
    tone(ctx, out, t + 0.02, { type: 'triangle', from: 1320, dur: 0.5, gain: 0.07 });
    tone(ctx, out, t + 0.02, { type: 'sine', from: 1980, dur: 0.35, gain: 0.03 });
  },
  'audio.keyTurn'(ctx, out, t) {
    burst(ctx, out, t, { dur: 0.05, gain: 0.25, freq: 2600, q: 1.5 });
    for (let i = 0; i < 5; i++) burst(ctx, out, t + 0.16 + i * 0.045, { dur: 0.018, gain: 0.22, freq: 3400 - i * 250, q: 4 });
    tone(ctx, out, t + 0.42, { from: 150, to: 60, dur: 0.2, gain: 0.5 });
    burst(ctx, out, t + 0.42, { dur: 0.04, gain: 0.35, type: 'highpass', freq: 1500 });
  },
  'audio.symbolFlip'(ctx, out, t) {
    tone(ctx, out, t, { type: 'triangle', from: 520, to: 1040, dur: 0.12, gain: 0.1 });
    burst(ctx, out, t, { dur: 0.05, gain: 0.1, freq: 5000, q: 1 });
  },
  'audio.lineWin'(ctx, out, t) {
    tone(ctx, out, t, { type: 'sine', from: NOTE.A5, dur: 0.32, gain: 0.16 });
    tone(ctx, out, t, { type: 'sine', from: NOTE.E6, dur: 0.24, gain: 0.07 });
    burst(ctx, out, t, { dur: 0.02, gain: 0.08, freq: 6000, q: 2 });
  },
  'audio.countTick'(ctx, out, t) {
    tone(ctx, out, t, { type: 'square', from: 1400, dur: 0.022, gain: 0.035 });
  },
  'audio.winSmall'(ctx, out, t) {
    arpeggio(ctx, out, t, [NOTE.C5, NOTE.E5, NOTE.G5]);
  },
  'audio.winMedium'(ctx, out, t) {
    arpeggio(ctx, out, t, [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6], { step: 0.08, dur: 0.34 });
  },
  'audio.winBig'(ctx, out, t) {
    arpeggio(ctx, out, t, [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], { step: 0.1, dur: 0.4, gain: 0.17 });
    for (const f of [NOTE.C4, NOTE.E4, NOTE.G4]) tone(ctx, out, t + 0.8, { type: 'sawtooth', from: f, dur: 0.9, gain: 0.05, attack: 0.03 });
    tone(ctx, out, t + 0.8, { type: 'triangle', from: NOTE.C6, dur: 1.0, gain: 0.12 });
  },
  'audio.error'(ctx, out, t) {
    tone(ctx, out, t, { type: 'triangle', from: 330, dur: 0.16, gain: 0.14 });
    tone(ctx, out, t + 0.16, { type: 'triangle', from: 247, dur: 0.26, gain: 0.14 });
  },
};

/** Looping patches, by slot id. Each returns a function that stops it. */
const LOOPS = {
  'audio.reelSpin'(ctx, out) {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 520;
    band.Q.value = 0.8;
    const amp = ctx.createGain();
    amp.gain.value = 0.1;
    // A fast flutter makes the hiss sound like something mechanical turning.
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 17;
    const depth = ctx.createGain();
    depth.gain.value = 0.06;
    lfo.connect(depth).connect(amp.gain);
    src.connect(band).connect(amp).connect(out);
    src.start();
    lfo.start();
    return () => {
      const now = ctx.currentTime;
      amp.gain.cancelScheduledValues(now);
      amp.gain.setTargetAtTime(0, now, 0.03);
      depth.gain.setTargetAtTime(0, now, 0.03);
      src.stop(now + 0.2);
      lfo.stop(now + 0.2);
    };
  },
  'audio.ambience'(ctx, out) {
    const amp = ctx.createGain();
    amp.gain.value = 0;
    amp.gain.setTargetAtTime(1, ctx.currentTime, 1.5);
    const nodes = [];
    for (const [freq, level] of [[55, 0.05], [82.6, 0.028], [110.4, 0.014]]) {
      const osc = ctx.createOscillator();
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = level;
      osc.connect(g).connect(amp);
      osc.start();
      nodes.push(osc);
    }
    const air = ctx.createBufferSource();
    air.buffer = noise(ctx);
    air.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 240;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.05;
    air.connect(low).connect(airGain).connect(amp);
    air.start();
    nodes.push(air);
    amp.connect(out);
    return () => {
      const now = ctx.currentTime;
      amp.gain.cancelScheduledValues(now);
      amp.gain.setTargetAtTime(0, now, 0.15);
      for (const node of nodes) node.stop(now + 0.8);
    };
  },
};

/* ------------------------------------------------------------------ */

export function createAudio(assets) {
  let ctx = null;
  let master = null;
  let muted = readStoredMute();
  const buffers = new Map(); // slot id -> AudioBuffer, for slots that have a file
  const loops = new Map(); // slot id -> stop function
  const wanted = new Set(); // loops that should be running
  const lastPlayed = new Map();

  const volumeOf = (id) => {
    const v = assets.slot(id)?.volume;
    return typeof v === 'number' ? v : 1;
  };

  async function loadFiles() {
    for (const slot of assets.all()) {
      if (slot.kind !== 'audio' || !slot.url) continue;
      try {
        const response = await fetch(slot.url);
        if (!response.ok) continue;
        buffers.set(slot.id, await ctx.decodeAudioData(await response.arrayBuffer()));
        if (wanted.has(slot.id) && loops.has(slot.id)) restartLoop(slot.id);
      } catch { /* the synth patch stays in place */ }
    }
  }

  function ensureContext() {
    if (ctx || muted) return ctx;
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      ctx = null;
      return null;
    }
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
    loadFiles();
    return ctx;
  }

  function beginLoop(id) {
    if (!ctx || muted || loops.has(id)) return;
    const out = ctx.createGain();
    out.gain.value = volumeOf(id);
    out.connect(master);
    const buffer = buffers.get(id);
    if (buffer) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(out);
      src.start();
      loops.set(id, () => {
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
        src.stop(ctx.currentTime + 0.25);
      });
    } else if (LOOPS[id]) {
      loops.set(id, LOOPS[id](ctx, out));
    }
  }

  function endLoop(id) {
    const stop = loops.get(id);
    if (!stop) return;
    loops.delete(id);
    try { stop(); } catch { /* already stopped */ }
  }

  function restartLoop(id) {
    endLoop(id);
    beginLoop(id);
  }

  function resume() {
    if (!ctx || muted) return;
    if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {});
    for (const id of wanted) beginLoop(id);
  }

  function pause() {
    if (!ctx) return;
    for (const id of Array.from(loops.keys())) endLoop(id);
    if (ctx.state === 'running') ctx.suspend().catch(() => {});
  }

  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));

  return {
    get muted() {
      return muted;
    },

    /** Call from a key or pointer press. Starts the audio context if sound is on. */
    unlock() {
      if (muted) return;
      ensureContext();
      resume();
    },

    setMuted(value) {
      muted = Boolean(value);
      storeMute(muted);
      if (muted) pause();
      else {
        ensureContext();
        resume();
      }
    },

    /** Play a one-shot. `minGap` (seconds) drops repeats that come too fast. */
    play(id, { minGap = 0, rate = 1 } = {}) {
      if (!ctx || muted || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (minGap && now - (lastPlayed.get(id) || -1) < minGap) return;
      lastPlayed.set(id, now);
      const out = ctx.createGain();
      out.gain.value = volumeOf(id);
      out.connect(master);
      const buffer = buffers.get(id);
      if (buffer) {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = rate;
        src.connect(out);
        src.start();
      } else if (SHOTS[id]) {
        SHOTS[id](ctx, out, now + 0.001);
      }
    },

    /** Start a looping sound. It keeps running until stopLoop(id). */
    startLoop(id) {
      wanted.add(id);
      if (!document.hidden) beginLoop(id);
    },

    stopLoop(id) {
      wanted.delete(id);
      endLoop(id);
    },
  };
}
