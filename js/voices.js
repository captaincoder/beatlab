// Bass, chord and lead sounds, built from oscillators.
import { mtof } from './theory.js';

// osc: [wave, detune in cents, octave, level]. filt: [start, end, seconds, resonance].
// env: attack, decay, sustain, release.
export const SOUNDS = {
  bass: {
    round: { name: 'Round', osc: [['triangle', 0, 0, 0.8], ['square', 0, 0, 0.18]], filt: [900, 320, 0.15, 2], env: [0.004, 0.3, 0.7, 0.06], gain: 0.8 },
    sub: { name: 'Sub', osc: [['sine', 0, 0, 1], ['triangle', 0, 1, 0.12]], env: [0.005, 0.4, 0.85, 0.08], gain: 0.85 },
    boom: { name: '808 boom', osc: [['sine', 0, 0, 1]], env: [0.003, 1.1, 0.25, 0.18], bend: 14, drive: 2.2, gain: 0.8 },
    acid: { name: 'Acid', osc: [['sawtooth', 0, 0, 0.8]], filt: [2600, 260, 0.16, 14], env: [0.003, 0.25, 0.6, 0.05], drive: 1.6, gain: 0.55 },
    wobble: { name: 'Wobble', osc: [['sawtooth', -9, 0, 0.5], ['sawtooth', 9, 0, 0.5], ['sine', 0, 0, 0.6]], filt: [420, 420, 0.1, 8], wob: [2, 1900], env: [0.005, 0.3, 0.95, 0.05], drive: 2, gain: 0.5 },
    growl: { name: 'Growl', osc: [['sawtooth', -22, 0, 0.5], ['sawtooth', 17, 0, 0.5], ['square', 0, -1, 0.3]], filt: [700, 1300, 0.3, 3], env: [0.01, 0.3, 0.9, 0.08], drive: 3, gain: 0.45 },
    chip: { name: '8-bit', osc: [['square', 0, 0, 0.6]], env: [0.002, 0.15, 0.6, 0.02], gain: 0.5 },
  },
  chords: {
    pad: { name: 'Dream pad', osc: [['sawtooth', -10, 0, 0.35], ['sawtooth', 10, 0, 0.35]], filt: [500, 1500, 0.7, 1], env: [0.25, 0.5, 0.8, 0.7], gain: 0.34 },
    keys: { name: 'Electric keys', fm: [1, 1.6, 0.5], osc: [['sine', 0, 0, 0.9], ['sine', 3, 1, 0.12]], env: [0.004, 1.1, 0.25, 0.25], gain: 0.4 },
    stab: { name: 'House stab', osc: [['sawtooth', -7, 0, 0.4], ['square', 7, 0, 0.3]], filt: [3200, 500, 0.18, 4], env: [0.003, 0.25, 0.35, 0.12], gain: 0.36 },
    super: { name: 'Super saw', osc: [['sawtooth', -18, 0, 0.3], ['sawtooth', -5, 0, 0.3], ['sawtooth', 8, 0, 0.3], ['sawtooth', 20, 1, 0.16]], filt: [5000, 3400, 0.4, 0.7], env: [0.01, 0.4, 0.8, 0.25], gain: 0.3 },
    choir: { name: 'Dark choir', osc: [['triangle', -8, 0, 0.6], ['sawtooth', 8, 0, 0.18]], filt: [750, 950, 0.5, 5], vib: [5, 9], env: [0.18, 0.5, 0.85, 0.6], gain: 0.4 },
    organ: { name: 'Organ', osc: [['sine', 0, 0, 0.5], ['sine', 0, 1, 0.35], ['sine', 2, 2, 0.16]], env: [0.006, 0.1, 0.95, 0.06], gain: 0.36 },
    chip: { name: '8-bit', osc: [['square', 0, 0, 0.35]], env: [0.002, 0.3, 0.4, 0.04], gain: 0.28 },
  },
  lead: {
    pluck: { name: 'Pluck', osc: [['sawtooth', -5, 0, 0.5], ['square', 5, 0, 0.3]], filt: [4800, 500, 0.14, 3], env: [0.002, 0.3, 0.12, 0.15], gain: 0.5 },
    saw: { name: 'Stage lead', osc: [['sawtooth', -9, 0, 0.4], ['sawtooth', 9, 0, 0.4], ['square', 0, -1, 0.2]], filt: [5200, 3600, 0.3, 1.5], vib: [5.5, 7], env: [0.008, 0.2, 0.85, 0.12], gain: 0.42 },
    bell: { name: 'Bell', fm: [3.5, 2.4, 0.35], osc: [['sine', 0, 0, 0.9]], env: [0.002, 0.9, 0.05, 0.5], gain: 0.48 },
    chip: { name: '8-bit', osc: [['square', 0, 0, 0.6]], env: [0.002, 0.12, 0.5, 0.03], gain: 0.36 },
    flute: { name: 'Air flute', osc: [['triangle', 0, 0, 0.9], ['sine', 0, 1, 0.12]], vib: [5, 11], env: [0.05, 0.2, 0.85, 0.12], gain: 0.55 },
    laser: { name: 'Laser', osc: [['sawtooth', 0, 0, 0.5], ['square', 12, 0, 0.3]], filt: [6000, 900, 0.2, 9], bend: 19, env: [0.002, 0.25, 0.4, 0.1], gain: 0.42 },
    siren: { name: 'Hoover', osc: [['sawtooth', -28, 0, 0.35], ['sawtooth', 0, 0, 0.35], ['sawtooth', 28, 0, 0.35], ['square', 0, -1, 0.25]], filt: [2600, 2200, 0.3, 2], bend: -7, bendTime: 0.08, env: [0.01, 0.3, 0.85, 0.15], gain: 0.36 },
  },
};

const curves = new Map();
function curve(amount) {
  if (!curves.has(amount)) curves.set(amount, Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * amount) / Math.tanh(amount)));
  return curves.get(amount);
}

/** Starts one note. Call release(time) on the result to end it. */
export function startVoice(ctx, out, def, midi, time, vel = 1, bpm = 120) {
  const f = mtof(midi);
  const amp = ctx.createGain();
  const rel = ctx.createGain();
  const [a, d, s, r] = def.env;
  const peak = def.gain * vel;
  amp.gain.setValueAtTime(0, time);
  amp.gain.linearRampToValueAtTime(peak, time + a);
  amp.gain.setTargetAtTime(peak * s, time + a, d / 3);
  rel.gain.value = 1;

  const sources = [];
  let input = amp;
  if (def.drive) {
    const sh = ctx.createWaveShaper();
    sh.curve = curve(def.drive);
    sh.connect(amp);
    input = sh;
  }
  if (def.filt) {
    const [f0, f1, ft, q] = def.filt;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.Q.value = q;
    // Higher notes open the filter further, so the top of the range stays clear.
    const track = Math.max(1, f / 300);
    const top = ctx.sampleRate * 0.45;
    flt.frequency.setValueAtTime(Math.min(top, f0 * track), time);
    flt.frequency.setTargetAtTime(Math.min(top, f1 * track), time + a, ft);
    if (def.wob) {
      const lfo = ctx.createOscillator(), g = ctx.createGain();
      lfo.frequency.value = (bpm / 60) * def.wob[0];
      g.gain.value = def.wob[1] / 2;
      const lift = ctx.createConstantSource();
      lift.offset.value = def.wob[1] / 2;
      lfo.connect(g).connect(flt.frequency);
      lift.connect(flt.frequency);
      sources.push(lfo, lift);
    }
    flt.connect(input);
    input = flt;
  }
  const pitch = [];
  for (const [wave, det, oct, level] of def.osc) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = wave;
    o.frequency.value = f * 2 ** oct;
    o.detune.value = det;
    if (def.bend) {
      o.frequency.setValueAtTime(f * 2 ** (oct + def.bend / 12), time);
      o.frequency.exponentialRampToValueAtTime(f * 2 ** oct, time + (def.bendTime || 0.05));
    }
    g.gain.value = level;
    o.connect(g).connect(input);
    sources.push(o);
    pitch.push(o);
  }
  if (def.fm) {
    const [ratio, depth, fd] = def.fm;
    const m = ctx.createOscillator(), g = ctx.createGain();
    m.frequency.value = f * ratio;
    g.gain.setValueAtTime(f * depth, time);
    g.gain.setTargetAtTime(f * depth * 0.08, time, fd / 2);
    m.connect(g).connect(pitch[0].frequency);
    sources.push(m);
  }
  if (def.vib) {
    const v = ctx.createOscillator(), g = ctx.createGain();
    v.frequency.value = def.vib[0];
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(def.vib[1], time + 0.4);
    v.connect(g);
    for (const o of pitch) g.connect(o.detune);
    sources.push(v);
  }
  amp.connect(rel).connect(out);
  for (const o of sources) o.start(time);
  const voice = {
    end: Infinity,
    release(t, tail = r) {
      if (t >= voice.end) return;
      voice.end = t;
      rel.gain.setTargetAtTime(0, t, tail / 4);
      for (const o of sources) o.stop(t + tail * 2 + 0.03);
    },
  };
  sources[0].onended = () => { rel.disconnect(); voice.done = true; };
  return voice;
}
