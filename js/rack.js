// The instruments, mixer and sends. It works on a live or an offline audio context,
// so the same code plays a beat and renders it to a loop for the turntables.
import { rowNotes } from './theory.js';
import { HITS, LANES, MIX, TRACKS } from './project.js';
import { renderKit } from './drums.js';
import { SOUNDS, startVoice } from './voices.js';

const kits = new Map(); // decoded once and shared by every rack

export function toBuffer(ctx, data, sr) {
  const b = ctx.createBuffer(1, data.length, sr);
  b.getChannelData(0).set(data);
  return b;
}
function kitBuffers(ctx, name) {
  const id = `${name}@${ctx.sampleRate}`;
  if (!kits.has(id)) kits.set(id, renderKit(name, ctx.sampleRate).map((d) => toBuffer(ctx, d, ctx.sampleRate)));
  return kits.get(id);
}
function impulse(ctx, secs) {
  const n = Math.floor(ctx.sampleRate * secs);
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let y = 0;
    for (let i = 0; i < n; i++) { const k = 0.75 - 0.6 * (i / n); y += k * (Math.random() * 2 - 1 - y); d[i] = y * (1 - i / n) ** 3; }
  }
  return b;
}

const MAX_VOICES = 28;

export class Rack {
  constructor(ctx, project, samples = () => null) {
    this.ctx = ctx;
    this.samples = samples; // slot number -> AudioBuffer or null
    this.voices = new Set();
    this.out = ctx.createGain();
    this.dry = ctx.createGain(); // everything before echo and reverb
    this.dry.connect(this.out);
    const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };

    this.echoIn = g();
    this.delay = ctx.createDelay(2);
    const tone = ctx.createBiquadFilter();
    tone.type = 'bandpass'; tone.frequency.value = 1400; tone.Q.value = 0.4;
    this.feedback = g(0.45);
    this.echoIn.connect(this.delay).connect(tone);
    tone.connect(this.feedback).connect(this.delay);
    tone.connect(this.out);

    this.verbIn = g();
    const conv = ctx.createConvolver();
    conv.buffer = impulse(ctx, 2.2);
    const low = ctx.createBiquadFilter();
    low.type = 'highpass'; low.frequency.value = 220;
    this.verbIn.connect(low).connect(conv).connect(this.out);

    this.ch = {};
    for (const t of MIX) {
      const c = { vol: g(), pump: g(), echo: g(0), verb: g(0) };
      c.in = c.vol;
      c.vol.connect(c.pump).connect(this.dry);
      c.pump.connect(c.echo).connect(this.echoIn);
      c.pump.connect(c.verb).connect(this.verbIn);
      this.ch[t] = c;
    }
    this.setProject(project);
  }

  setProject(p) {
    this.p = p;
    this.kit = kitBuffers(this.ctx, p.tracks.drums.kit);
    this.applyMix();
  }

  applyMix() {
    const t = this.ctx.currentTime;
    const set = (param, v) => param.setTargetAtTime(v, t, 0.015);
    for (const k of MIX) {
      const m = this.p.tracks[k];
      set(this.ch[k].vol.gain, m.mute ? 0 : m.vol ** 1.5 * 1.1);
      set(this.ch[k].echo.gain, m.echo * 0.8);
      set(this.ch[k].verb.gain, m.verb * 0.9);
    }
    this.delay.delayTime.setTargetAtTime((60 / this.p.bpm) * 0.75, t, 0.05);
  }

  drum(lane, time, vel = 1) {
    const own = lane >= LANES.length;
    const buffer = own ? this.samples(lane - LANES.length) : this.kit[lane];
    if (!buffer) return null;
    if (lane === 0) this.duck(time, vel);
    return this.play(buffer, own ? 'sounds' : 'drums', time, vel, lane === 3 || lane === 4 ? 'hat' : own ? `own${lane}` : null);
  }

  /** Plays a buffer. A new sound in the same choke group cuts off the last one. */
  play(buffer, track, time, vel = 1, choke = null, rate = 1) {
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = buffer; s.playbackRate.value = rate; g.gain.value = vel;
    s.connect(g).connect(this.ch[track].in);
    s.start(time);
    s.onended = () => g.disconnect();
    const stop = (t) => { g.gain.setTargetAtTime(0, t, 0.006); s.stop(t + 0.06); };
    if (choke) { this.chokes ??= {}; try { this.chokes[choke]?.(time); } catch { /* already ended */ } this.chokes[choke] = stop; }
    return { release: stop };
  }

  duck(time, vel) {
    const amt = this.p.pump * vel;
    if (amt < 0.02) return;
    for (const t of ['bass', 'chords', 'lead']) {
      const g = this.ch[t].pump.gain;
      const k = t === 'lead' ? 0.6 : 1;
      g.setTargetAtTime(1 - amt * 0.92 * k, time, 0.006);
      g.setTargetAtTime(1, time + 0.05, (60 / this.p.bpm) * 0.16);
    }
  }

  /** Plays one row of a track: one note, or a whole chord. */
  note(track, row, time, dur = null, vel = 1, octave = 0) {
    const list = rowNotes(this.p, track, row, octave);
    const def = SOUNDS[track][this.p.tracks[track].sound];
    const vs = list.map((m, i) => startVoice(this.ctx, this.ch[track].in, def, m, time, vel * (i === 0 && track === 'chords' ? 0.7 : 1), this.p.bpm));
    for (const v of vs) {
      this.voices.add(v);
      if (dur !== null) v.release(time + dur);
    }
    for (const v of this.voices) if (v.done) this.voices.delete(v);
    let extra = this.voices.size - MAX_VOICES;
    for (const v of this.voices) { if (extra-- <= 0) break; v.release(Math.max(time, this.ctx.currentTime), 0.03); this.voices.delete(v); }
    return { release: (t) => vs.forEach((v) => v.release(t)) };
  }

  /** Plays everything that starts on one 16th step of the given pattern. */
  step(track, pat, local, time, stepDur, skip) {
    const s = local % pat.len;
    if (track === 'drums') {
      pat.grid.forEach((row, lane) => {
        const hit = HITS[row[s]];
        if (!hit || skip?.(track, lane)) return;
        for (let i = 0; i < hit.n; i++) this.drum(lane, time + (i * stepDur) / hit.n, hit.v * (1 - 0.08 * i));
      });
    } else {
      for (const n of pat.notes) if (n.s === s && !skip?.(track, n.r)) this.note(track, n.r, time, n.l * stepDur * 0.96);
    }
  }

  silence() {
    const t = this.ctx.currentTime;
    for (const v of this.voices) { v.end = Infinity; v.release(t, 0.06); }
    this.voices.clear();
  }
}

export const stepSeconds = (bpm) => 60 / bpm / 4;
export const swingDelay = (p, step) => (step % 2 ? p.swing * 0.5 * stepSeconds(p.bpm) : 0);

/** Renders a beat to audio that loops without a gap. `clips` picks a pattern for each track. */
export async function renderLoop(project, clips, bars, sampleRate, samples) {
  const dur = stepSeconds(project.bpm);
  const steps = bars * 16;
  const secs = steps * dur;
  // Play it twice and keep the second pass, so that echoes from the end carry over the start.
  const ctx = new OfflineAudioContext(2, Math.ceil(secs * 2 * sampleRate), sampleRate);
  const rack = new Rack(ctx, project, samples);
  const glue = limiter(ctx);
  rack.out.connect(glue.in);
  glue.out.connect(ctx.destination);
  for (let s = 0; s < steps * 2; s++) {
    for (const t of TRACKS) if (clips[t] >= 0) rack.step(t, project.tracks[t].pats[clips[t]], s % steps, s * dur + swingDelay(project, s) + 0.001, dur);
  }
  const buf = await ctx.startRendering();
  const from = Math.round(secs * sampleRate);
  return { channels: [0, 1].map((c) => buf.getChannelData(c).slice(from, from + Math.round(secs * sampleRate))), sampleRate, bpm: project.bpm };
}

/** Keeps the output loud but never harsh, and never above full scale. */
export function limiter(ctx) {
  const input = ctx.createGain(); input.gain.value = 0.62;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -9; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.004; comp.release.value = 0.16;
  const clip = ctx.createWaveShaper();
  clip.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1, a = Math.abs(x); return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); });
  input.connect(comp).connect(clip);
  return { in: input, out: clip };
}
