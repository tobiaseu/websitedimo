// Motore audio semplice (Web Audio): 5 strumenti a colori + 4 percussioni a forme.
// Più avanti si possono sostituire con i campioni wav della v8 del lettore.
let ctx, master;

export function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4;
    master = ctx.createGain(); master.gain.value = 0.55;
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Scala pentatonica di Do: suona sempre bene, anche con segni a caso
const PENTA = [0, 2, 4, 7, 9];
export function degreeToMidi(deg, base) {
  const o = Math.floor(deg / 5), i = ((deg % 5) + 5) % 5;
  return base + o * 12 + PENTA[i];
}
const BASE = { piano: 60, guitar: 52, violin: 64, flute: 72, bass: 36 };
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

function env(g, t, a, peak, d, sustain = 0.0001) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t + a + d);
}
function osc(type, f, t, stop, out) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  o.connect(out); o.start(t); o.stop(stop); return o;
}
let noiseBuf;
function noise(t, dur, out) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.connect(out); s.start(t); s.stop(t + dur); return s;
}

// instrument: 'piano' | 'guitar' | 'violin' | 'flute' | 'bass'; degree: grado della scala (0 = basso)
export function playNote(instrument, degree, when = 0, vel = 1) {
  audio();
  const t = ctx.currentTime + when + 0.01;
  const f = hz(degreeToMidi(degree, BASE[instrument] ?? 60));
  const g = ctx.createGain(); g.connect(master);
  const v = 0.32 * vel;
  if (instrument === 'piano') {
    env(g, t, 0.005, v, 1.4);
    osc('triangle', f, t, t + 1.5, g);
    const g2 = ctx.createGain(); g2.gain.value = 0.3; g2.connect(g); osc('sine', f * 2, t, t + 1.5, g2);
  } else if (instrument === 'guitar') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(f * 8, t); lp.frequency.exponentialRampToValueAtTime(f * 1.2, t + 0.5);
    lp.connect(g); env(g, t, 0.003, v * 0.9, 0.9);
    osc('sawtooth', f, t, t + 1, lp);
  } else if (instrument === 'violin') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * 0.6, t + 0.09);
    g.gain.setValueAtTime(v * 0.6, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    const o = osc('sawtooth', f, t, t + 0.85, lp);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.5; lg.gain.value = f * 0.008;
    lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + 0.85);
  } else if (instrument === 'flute') {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * 0.8, t + 0.06);
    g.gain.setValueAtTime(v * 0.8, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    osc('sine', f, t, t + 0.75, g);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 8;
    const ng = ctx.createGain(); ng.gain.value = 0.25; bp.connect(ng).connect(g); noise(t, 0.75, bp);
  } else { // bass
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.connect(g);
    env(g, t, 0.01, v * 1.1, 0.7);
    osc('square', f, t, t + 0.8, lp);
  }
}

// drum: 'kick' | 'snare' | 'hat' | 'tom'
export function playDrum(drum, when = 0, vel = 1) {
  audio();
  const t = ctx.currentTime + when + 0.01;
  const g = ctx.createGain(); g.connect(master);
  if (drum === 'kick') {
    env(g, t, 0.002, 0.9 * vel, 0.35);
    const o = osc('sine', 150, t, t + 0.4, g); o.frequency.exponentialRampToValueAtTime(42, t + 0.3);
  } else if (drum === 'snare') {
    env(g, t, 0.002, 0.45 * vel, 0.18);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1500; hp.connect(g); noise(t, 0.2, hp);
    const g2 = ctx.createGain(); env(g2, t, 0.002, 0.3 * vel, 0.08); g2.connect(master); osc('triangle', 190, t, t + 0.1, g2);
  } else if (drum === 'hat') {
    env(g, t, 0.001, 0.25 * vel, 0.05);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000; hp.connect(g); noise(t, 0.07, hp);
  } else {
    env(g, t, 0.003, 0.6 * vel, 0.3);
    const o = osc('sine', 220, t, t + 0.35, g); o.frequency.exponentialRampToValueAtTime(110, t + 0.3);
  }
}
