// The live engine: clock, clip launching, hold effects, decks and recording.
import { clamp, SCALES } from './theory.js';
import { TRACKS, noteAt, addNote, rowsFor } from './project.js';
import { Rack, limiter, toBuffer, stepSeconds, swingDelay } from './rack.js';
import { renderHit } from './drums.js';

const AHEAD = 0.12;
export const MAX_SECONDS = 360;

export class Engine extends EventTarget {
  constructor(project) {
    super();
    this.p = project;
    this.playing = false;
    this.clips = { ...project.clips };
    this.queued = {};
    this.clipStart = Object.fromEntries(TRACKS.map((t) => [t, 0]));
    this.queue = [];
    this.now = { step: -1, clips: this.clips, start: this.clipStart };
    this.skip = new Set();
    this.held = new Map();
    this.slotBuffers = Array(8).fill(null);
    this.metronome = false;
    this.overdub = false;
    this.repeat = 0; // steps between repeated hits. 0 is off
    this.level = 0;
    this.decks = [];
  }

  /** Call from a tap, because iPadOS only lets sound start from one. */
  async start() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older iPadOS */ }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    const woke = ctx.resume();
    await this.#loadWorklets(ctx);
    this.rack = new Rack(ctx, this.p, (i) => this.slotBuffers[i]);

    // Everything he plays goes through the sweep filters, the hold effects and the limiter.
    this.sum = ctx.createGain();
    this.hp = ctx.createBiquadFilter(); this.hp.type = 'highpass'; this.hp.frequency.value = 10;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000;
    this.fx = new AudioWorkletNode(ctx, 'hold-fx', { numberOfInputs: 1, outputChannelCount: [2] });
    this.xyEcho = ctx.createGain(); this.xyEcho.gain.value = 0;
    this.rack.out.connect(this.sum);
    this.sum.connect(this.hp).connect(this.lp).connect(this.fx);
    // Taken before the echo returns, so that the echo cannot feed itself and run away.
    this.rack.dry.connect(this.xyEcho).connect(this.rack.echoIn);
    const lim = limiter(ctx);
    this.fx.connect(lim.in);
    this.master = lim.out;
    this.master.connect(ctx.destination);
    this.recorder = new AudioWorkletNode(ctx, 'recorder', { numberOfInputs: 1, outputChannelCount: [2] });
    this.master.connect(this.recorder);
    // The recorder has to reach the output to keep running, but it passes no sound on.
    this.recorder.connect(ctx.destination);
    this.recorder.port.onmessage = ({ data }) => this.#fromRecorder(data);
    this.click = ctx.createGain(); this.click.gain.value = 0.35; this.click.connect(ctx.destination);
    this.hits = {};

    for (let i = 0; i < 2; i++) this.decks.push(new DeckChannel(this, i));
    this.crossfade(0.5);
    await woke;
    this.timer = setInterval(() => this.#tick(), 25);
    const wake = () => { if (ctx.state !== 'running') ctx.resume().catch(() => {}); };
    document.addEventListener('pointerdown', wake, true);
    document.addEventListener('visibilitychange', wake);
  }

  async #loadWorklets(ctx) {
    const url = new URL('./worklets.js', import.meta.url);
    try { await ctx.audioWorklet.addModule(url); } catch {
      // Some preview frames only allow scripts that the page itself made.
      const blob = URL.createObjectURL(new Blob([await (await fetch(url)).text()], { type: 'text/javascript' }));
      await ctx.audioWorklet.addModule(blob);
    }
  }

  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  setProject(p, keepClips = false) {
    this.p = p;
    if (!keepClips) { this.clips = { ...p.clips }; this.queued = {}; }
    this.rack?.setProject(p);
    this.#gateClock();
  }

  setBpm(bpm) { this.p.bpm = clamp(Math.round(bpm), 50, 200); this.rack?.applyMix(); this.#gateClock(); }

  // ---- clock ----
  play() {
    if (this.playing) return;
    this.playing = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.05;
    this.ref = { step: 0, time: this.nextTime };
    for (const t of TRACKS) this.clipStart[t] = 0;
    Object.assign(this.clips, this.queued); this.queued = {};
    if (this.rec && this.rec.offset === null) this.rec.offset = this.nextTime - this.rec.t0;
    this.#gateClock();
    this.#tick();
    this.emit('transport');
  }
  stop() {
    if (!this.playing) return;
    this.playing = false;
    this.queue = []; this.skip.clear();
    this.now = { step: -1, clips: { ...this.clips }, start: { ...this.clipStart } };
    Object.assign(this.clips, this.queued); this.queued = {};
    this.p.clips = { ...this.clips };
    this.rack.silence();
    this.emit('transport'); this.emit('clips');
  }
  toggle() { this.playing ? this.stop() : this.play(); }

  #gateClock() {
    if (!this.fx) return;
    this.fx.port.postMessage({ origin: this.ref?.time || 0, step: stepSeconds(this.p.bpm) });
  }

  #tick() {
    const now = this.ctx.currentTime;
    // Browsers slow timers down in the background, so look further ahead there.
    const until = now + (document.hidden ? 1.4 : AHEAD);
    if (this.playing) {
      if (this.nextTime < now - 0.2) { this.nextTime = now + 0.03; }
      while (this.nextTime < until) this.#schedule();
    }
    this.#repeats(until);
    if (this.rec && this.recordedSeconds() > MAX_SECONDS) this.emit('recordlimit');
  }

  #schedule() {
    const { step } = this;
    const dur = stepSeconds(this.p.bpm);
    const time = this.nextTime + swingDelay(this.p, step);
    if (step % 16 === 0 && Object.keys(this.queued).length) {
      for (const [t, v] of Object.entries(this.queued)) { this.clips[t] = v; this.clipStart[t] = step; }
      this.queued = {};
      this.p.clips = { ...this.clips };
      setTimeout(() => this.emit('clips'), Math.max(0, (time - this.ctx.currentTime) * 1000));
    }
    const skip = (track, row) => this.skip.delete(`${track}:${row}:${step}`);
    for (const t of TRACKS) {
      const i = this.clips[t];
      if (i < 0) continue;
      this.rack.step(t, this.p.tracks[t].pats[i], step - this.clipStart[t], time, dur, skip);
    }
    if (this.metronome && step % 4 === 0) this.#beep(time, step % 16 === 0);
    this.queue.push({ time, step, clips: { ...this.clips }, start: { ...this.clipStart } });
    this.ref = { step: step + 1, time: this.nextTime + dur };
    this.nextTime += dur;
    this.step++;
  }

  #beep(t, strong) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = strong ? 1600 : 1000;
    g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(g).connect(this.click); o.start(t); o.stop(t + 0.08);
  }

  /** The step that is sounding right now, for drawing. */
  position() {
    if (!this.ctx) return this.now;
    const t = this.ctx.currentTime - (this.ctx.outputLatency || 0);
    while (this.queue.length && this.queue[0].time <= t) this.now = this.queue.shift();
    return this.now;
  }
  localStep(track, pat, now = this.now) {
    const i = now.clips[track];
    if (now.step < 0 || i < 0 || i === undefined) return -1;
    return (now.step - now.start[track]) % this.p.tracks[track].pats[i].len;
  }
  /** Position in steps, with fractions, at a given time. */
  stepAt(time) { return this.ref.step + (time - this.ref.time) / stepSeconds(this.p.bpm); }

  // ---- clips ----
  /** Plays a clip from the next bar, or straight away when the beat is stopped. */
  launch(track, i, start = true) {
    if (!this.playing) {
      this.clips[track] = i;
      this.p.clips = { ...this.clips };
      if (start && i >= 0) this.play();
    } else if (this.clips[track] === i) delete this.queued[track];
    else this.queued[track] = i;
    this.emit('clips');
  }

  // ---- playing by hand ----
  /** Starts a drum, sound or note by hand. Returns a function that lets go of it. */
  press(track, row, { octave = 0, vel = 1 } = {}) {
    const id = Symbol(row);
    if (this.repeat) {
      const now = this.ctx.currentTime;
      if (![...this.held.values()].some((h) => h.track === track)) {
        // With the beat running, repeats line up with it.
        let s = this.playing ? Math.ceil((this.stepAt(now + 0.01)) / this.repeat) * this.repeat : 0;
        this.rep = { free: !this.playing, time: this.playing ? 0 : now + 0.005, s, i: 0 };
        if (this.playing && s - this.stepAt(now) > this.repeat * 0.5) { this.#fire({ track, row, octave, vel }, now, this.repeat, null); }
      }
      this.held.set(id, { track, row, octave, vel });
      this.#repeats(now + AHEAD);
      return () => this.held.delete(id);
    }
    const now = this.ctx.currentTime;
    const v = track === 'drums' ? this.rack.drum(row, now, vel) : track === 'sounds' ? this.slot(row, now, vel) : this.rack.note(track, row, now, null, vel, octave);
    const mark = this.#recordStart(track, this.#gridRow(track, row, octave), now);
    return () => {
      const t = this.ctx.currentTime;
      if (track !== 'drums' && track !== 'sounds') v?.release(t);
      this.#recordEnd(mark, t);
    };
  }
  slot(i, time, vel = 1) {
    const b = this.slotBuffers[i];
    return b ? this.rack.play(b, 'sounds', time, vel, `own${i + 8}`) : null;
  }

  #fire(h, time, steps, step) {
    if (h.track === 'drums') this.rack.drum(h.row, time, h.vel);
    else if (h.track === 'sounds') this.slot(h.row, time, h.vel);
    else this.rack.note(h.track, h.row, time, steps * stepSeconds(this.p.bpm) * 0.85, h.vel, h.octave);
    if (step !== null && Number.isInteger(step)) this.#write(h.track, this.#gridRow(h.track, h.row, h.octave), step, Math.max(1, steps));
  }
  #repeats(until) {
    if (!this.held.size || !this.rep || !this.repeat) return;
    const r = this.rep, d = stepSeconds(this.p.bpm);
    if (r.free && this.playing) { r.free = false; r.s = Math.ceil(this.stepAt(this.ctx.currentTime) / this.repeat) * this.repeat; }
    if (!r.free && !this.playing) { r.free = true; r.time = this.ctx.currentTime; }
    for (let guard = 0; guard < 64; guard++) {
      const time = r.free ? r.time : this.ref.time + (r.s - this.ref.step) * d + swingDelay(this.p, r.s);
      if (time >= until) return;
      const list = [...this.held.values()];
      if (time > this.ctx.currentTime - 0.05) {
        const at = Math.max(time, this.ctx.currentTime);
        // Drums repeat together. Notes take turns, low to high, which makes an arpeggio.
        const drums = list.filter((h) => h.track === 'drums' || h.track === 'sounds');
        const tuned = list.filter((h) => !drums.includes(h)).sort((a, b) => a.octave - b.octave || a.row - b.row);
        for (const h of drums) this.#fire(h, at, this.repeat, r.free ? null : r.s);
        if (tuned.length) this.#fire(tuned[r.i++ % tuned.length], at, this.repeat, r.free ? null : r.s);
      }
      if (r.free) r.time += this.repeat * d; else r.s += this.repeat;
    }
  }

  /** The pattern that loop recording writes to. */
  #target(track) {
    const t = track === 'sounds' ? 'drums' : track;
    const i = this.clips[t];
    return i < 0 ? null : { t, pat: this.p.tracks[t].pats[i], start: this.clipStart[t] };
  }
  /** Pads reach higher and lower than the grid, so fold those notes into its range. */
  #gridRow(track, row, octave) {
    if (track !== 'bass' && track !== 'lead') return row;
    const n = SCALES[this.p.scale].steps.length;
    let r = row + octave * n;
    while (r >= rowsFor(track)) r -= n;
    while (r < 0) r += n;
    return r;
  }
  #recordStart(track, row, time) {
    if (!this.overdub || !this.playing) return null;
    const at = Math.max(0, Math.round(this.stepAt(time - (this.ctx.outputLatency || 0.01))));
    return this.#write(track, row, at, 1);
  }
  #write(track, row, abs, len) {
    if (!this.overdub || !this.playing) return null;
    const g = this.#target(track);
    if (!g || (track === 'sounds' && row > 3)) return null;
    this.emit('beforerecord');
    const pat = g.pat;
    const s = (((abs - g.start) % pat.len) + pat.len) % pat.len;
    // He just heard this note, so the clock must not play it a second time.
    const lane = track === 'sounds' ? row + 8 : row;
    if (abs >= this.step) this.skip.add(`${g.t}:${lane}:${abs}`);
    let note = null;
    if (g.t === 'drums') pat.grid[lane][s] ||= 1;
    else { const old = noteAt(pat, s, row); if (!old || old.s !== s) note = addNote(pat, s, row, len); }
    this.emit('recorded', { track: g.t });
    return note && { note, abs, pat, track: g.t };
  }
  #recordEnd(mark, time) {
    if (!mark) return;
    const len = Math.round(this.stepAt(time) - mark.abs);
    mark.note.l = clamp(len, 1, mark.pat.len - mark.note.s);
    this.emit('recorded', { track: mark.track });
  }

  /** One-tap performance sounds. */
  hit(name) {
    this.hits[name] ??= toBuffer(this.ctx, renderHit(name, this.ctx.sampleRate), this.ctx.sampleRate);
    let rate = 1;
    if (name === 'riser') {
      // Stretch it so that it lands on the start of a bar.
      let left = stepSeconds(this.p.bpm) * 16;
      if (this.playing) { const s = this.stepAt(this.ctx.currentTime); left = (16 - (s % 16)) * stepSeconds(this.p.bpm); if (left < 0.6) left += stepSeconds(this.p.bpm) * 16; }
      rate = 2 / left;
    }
    this.rack.play(this.hits[name], 'sounds', this.ctx.currentTime, 0.8, `hit-${name}`, rate);
  }

  // ---- effects ----
  hold(fx, on) {
    const d = stepSeconds(this.p.bpm);
    const len = { stutter8: 2 * d, stutter16: d, stutter32: d / 2, reverse: 4 * d }[fx] || d;
    this.fx.port.postMessage({ fx, on, len });
  }
  /** x sweeps the filter: left takes the highs away, right takes the lows away. y adds echo. */
  xy(x, y) {
    const t = this.ctx.currentTime;
    const f = clamp(x * 2 - 1, -1, 1);
    const dead = Math.max(0, Math.abs(f) - 0.08) / 0.92;
    this.lp.frequency.setTargetAtTime(f < 0 ? 20000 * (150 / 20000) ** dead : 20000, t, 0.02);
    this.hp.frequency.setTargetAtTime(f > 0 ? 10 * (4500 / 10) ** dead : 10, t, 0.02);
    const q = 0.8 + dead * 5;
    this.lp.Q.setTargetAtTime(f < 0 ? q : 0.7, t, 0.03);
    this.hp.Q.setTargetAtTime(f > 0 ? q : 0.7, t, 0.03);
    this.xyEcho.gain.setTargetAtTime(y * 0.75, t, 0.02);
    this.rack.feedback.gain.setTargetAtTime(0.45 + y * 0.3, t, 0.05);
  }
  crossfade(x) {
    this.xf = x;
    const t = this.ctx.currentTime;
    this.decks[0].fade.gain.setTargetAtTime(Math.cos((x * Math.PI) / 2), t, 0.008);
    this.decks[1].fade.gain.setTargetAtTime(Math.sin((x * Math.PI) / 2), t, 0.008);
  }

  // ---- recording ----
  startRecording() {
    if (this.rec) return;
    this.rec = { chunks: [], frames: 0, t0: this.ctx.currentTime, offset: null, bpm: this.p.bpm };
    this.recorder.port.postMessage('start');
    this.emit('recording');
  }
  recordedSeconds() { return this.rec ? this.rec.frames / this.ctx.sampleRate : 0; }
  stopRecording() {
    if (!this.rec) return Promise.resolve(null);
    return new Promise((ok) => { this.recDone ??= ok; this.recorder.port.postMessage('stop'); });
  }
  #fromRecorder(d) {
    if (d.peak !== undefined) { this.level = Math.max(d.peak, this.level * 0.8); return; }
    if (!this.rec) return;
    if (d.started !== undefined) {
      this.rec.t0 = d.started;
      if (this.playing) {
        // Where the first beat falls in the recording. The decks use it to line songs up.
        const next = Math.ceil(this.stepAt(d.started) / 16) * 16;
        this.rec.offset = this.ref.time + (next - this.ref.step) * stepSeconds(this.p.bpm) - d.started;
      }
    }
    if (d.chunk) { this.rec.chunks.push(d.chunk); this.rec.frames += d.chunk.length / 2; }
    if (d.stopped) {
      const r = this.rec; this.rec = null;
      this.emit('recording');
      this.recDone?.({ ...r, offset: Math.max(0, r.offset || 0), sampleRate: this.ctx.sampleRate });
      this.recDone = null;
    }
  }
}

class DeckChannel {
  constructor(engine, i) {
    const { ctx } = engine;
    this.engine = engine; this.i = i;
    this.node = new AudioWorkletNode(ctx, 'deck', { numberOfInputs: 0, outputChannelCount: [2] });
    this.low = ctx.createBiquadFilter(); this.low.type = 'lowshelf'; this.low.frequency.value = 220;
    this.high = ctx.createBiquadFilter(); this.high.type = 'highshelf'; this.high.frequency.value = 3200;
    this.fade = ctx.createGain();
    this.node.connect(this.low).connect(this.high).connect(this.fade).connect(engine.sum);
    this.fade.connect(engine.xyEcho);
    this.rate = 1; this.pos = 0; this.playing = false; this.item = null; this.cues = [null, null, null, null]; this.loop = false; this.lo = 0; this.hi = 0;
    this.node.port.onmessage = ({ data }) => { this.pos = data.pos; this.t = data.t; this.playing = data.playing; this.v = data.v; };
  }
  send(m) { this.node.port.postMessage(m); }
  /** item: { name, channels (Int16 or Float32), sampleRate, bpm, offset, wrap } */
  load(item) {
    const ch = item.channels.map((c) => (c instanceof Int16Array ? c.slice() : Int16Array.from(c, (v) => clamp(v, -1, 1) * 32767)));
    this.item = { ...item, seconds: ch[0].length / item.sampleRate, channels: null };
    this.preview = ch[0].slice();
    this.cues = [null, null, null, null]; this.loop = false; this.pos = 0; this.playing = false;
    this.send({ load: ch, sr: item.sampleRate, wrap: !!item.wrap });
    this.setRate(1);
  }
  play(on = !this.playing) { if (!this.item) return; if (on && !this.item.wrap && this.pos >= this.item.seconds - 0.05) this.send({ seek: 0 }); this.playing = on; this.send({ play: on }); }
  seek(s) { this.pos = clamp(s, 0, this.item?.seconds || 0); this.send({ seek: this.pos }); }
  setRate(r) { this.rate = r; this.send({ rate: r }); }
  eq(which, v) { this[which === 'low' ? 'lo' : 'hi'] = v; this[which].gain.setTargetAtTime(v < 0 ? v * 32 : v * 7, this.engine.ctx.currentTime, 0.02); }
  toggleLoop() {
    if (!this.item) return;
    this.loop = !this.loop;
    const bar = 240 / (this.item.bpm || 120);
    const o = this.item.offset || 0;
    const from = this.item.bpm ? Math.max(0, o + Math.floor((this.pos - o) / bar) * bar) : this.pos;
    this.send({ loop: this.loop ? [from, Math.min(this.item.seconds, from + bar)] : null });
  }
  /** Matches speed and beat to the other deck, or to his own beat when that is playing. */
  sync() {
    const other = this.engine.decks[1 - this.i];
    const me = this.item;
    if (!me?.bpm) return null;
    let bpm, beat;
    if (other.playing && other.item?.bpm) { bpm = other.item.bpm * other.rate; beat = ((other.pos - (other.item.offset || 0)) * other.item.bpm) / 60; if (this.t && other.t) beat += ((this.t - other.t) * bpm) / 60; }
    else if (this.engine.playing) { bpm = this.engine.p.bpm; beat = this.engine.stepAt(this.t || this.engine.ctx.currentTime) / 4; }
    else return null;
    let r = bpm / me.bpm;
    // Half or double time keeps the speed natural when the tempos are far apart.
    while (r > 1.42) r /= 2;
    while (r < 0.71) r *= 2;
    this.setRate(r);
    if (r >= 0.5 && r <= 2) {
      const mine = ((this.pos - (me.offset || 0)) * me.bpm) / 60;
      let diff = (((beat - mine) % 4) + 4) % 4;
      if (diff > 2 && this.pos > 2) diff -= 4;
      this.send({ nudge: (diff * 60) / me.bpm });
    }
    return Math.round(bpm);
  }
}
