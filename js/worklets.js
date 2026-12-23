// Runs on the audio thread: hold effects, recorder and turntables.

class HoldFX extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = Math.floor(sampleRate * 8);
    this.ring = [new Float32Array(this.size), new Float32Array(this.size)];
    this.w = 0; this.mode = null; this.m = 0;
    this.on = {}; this.crush = 0; this.gate = 0; this.hold = [0, 0]; this.hc = 0;
    this.origin = 0; this.step = 0.125;
    this.port.onmessage = ({ data }) => {
      if (data.origin !== undefined) { this.origin = data.origin; this.step = data.step; return; }
      const { fx, on } = data;
      if (fx === 'crush' || fx === 'gate') { this.on[fx] = on; return; }
      if (!on) { if (this.on.play === fx) this.on.play = null; return; }
      this.on.play = fx; this.mode = fx.startsWith('stutter') ? 'stutter' : fx;
      this.pos = 0; this.rate = 1; this.gain = 1;
      this.len = Math.max(64, Math.floor((data.len || 0.125) * sampleRate));
      this.start = this.w - this.len;
      this.read = this.w;
    };
  }
  at(c, i) { const s = this.size; const f = Math.floor(i); const a = this.ring[c][((f % s) + s) % s]; const b = this.ring[c][(((f + 1) % s) + s) % s]; return a + (b - a) * (i - f); }
  process([input], [output]) {
    const n = output[0].length;
    const L = input[0], R = input[1] || input[0];
    for (let i = 0; i < n; i++) {
      let l = L ? L[i] : 0, r = R ? R[i] : 0;
      const live = !!this.on.play;
      // A stutter loops what is in the ring, so writing waits until it ends.
      if (!(this.mode === 'stutter' && (live || this.m > 0))) {
        this.ring[0][this.w] = l; this.ring[1][this.w] = r; this.w = (this.w + 1) % this.size;
      }
      this.m += live ? Math.min(0.005, 1 - this.m) : -Math.min(0.005, this.m);
      if (this.m > 0) {
        let p, g = 1;
        if (this.mode === 'stop') {
          p = this.read; this.read += this.rate;
          this.rate = Math.max(0, this.rate - 1 / (sampleRate * 0.9));
          g = Math.min(1, this.rate * 8);
        } else {
          p = this.mode === 'reverse' ? this.start + this.len - 1 - this.pos : this.start + this.pos;
          g = Math.min(1, this.pos / 96, (this.len - this.pos) / 96);
          if (++this.pos >= this.len) { this.pos = 0; if (this.mode === 'reverse') this.start = this.w - this.len; }
        }
        const k = this.m;
        l += (this.at(0, p) * g - l) * k; r += (this.at(1, p) * g - r) * k;
      }
      this.crush += ((this.on.crush ? 1 : 0) - this.crush) * 0.004;
      if (this.crush > 0.001) {
        if (this.hc++ % 10 === 0) { this.hold[0] = Math.round(l * 12) / 12; this.hold[1] = Math.round(r * 12) / 12; }
        l += (this.hold[0] - l) * this.crush; r += (this.hold[1] - r) * this.crush;
      }
      let want = 1;
      if (this.on.gate) { const ph = ((currentTime + i / sampleRate - this.origin) / this.step) % 1; want = (ph + 1) % 1 < 0.5 ? 1 : 0; }
      this.gate += (want - this.gate) * 0.02;
      output[0][i] = l * this.gate;
      if (output[1]) output[1][i] = r * this.gate;
    }
    return true;
  }
}

class Recorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.rec = false; this.fill = 0; this.peak = 0; this.tick = 0;
    this.port.onmessage = ({ data }) => {
      if (data === 'start') { this.rec = true; this.buf = new Int16Array(8192); this.fill = 0; this.port.postMessage({ started: currentTime }); }
      if (data === 'stop' && this.rec) { this.rec = false; this.flush(); this.port.postMessage({ stopped: true }); }
    };
  }
  flush() { if (this.fill) { const c = this.buf.slice(0, this.fill); this.port.postMessage({ chunk: c }, [c.buffer]); this.fill = 0; } }
  process([input]) {
    const L = input[0], R = input[1] || L;
    for (let i = 0; i < 128; i++) {
      const l = L ? L[i] : 0, r = R ? R[i] : 0;
      this.peak = Math.max(this.peak, Math.abs(l), Math.abs(r));
      if (this.rec) {
        this.buf[this.fill++] = Math.max(-1, Math.min(1, l)) * 32767;
        this.buf[this.fill++] = Math.max(-1, Math.min(1, r)) * 32767;
        if (this.fill === this.buf.length) this.flush();
      }
    }
    if (++this.tick % 12 === 0) { this.port.postMessage({ peak: this.peak }); this.peak = 0; }
    return true;
  }
}

class Deck extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ch = null; this.pos = 0; this.v = 0; this.rate = 1; this.playing = false; this.hold = false; this.target = 0;
    this.loop = null; this.dip = 0; this.jump = null; this.tick = 0;
    this.port.onmessage = ({ data: d }) => {
      if (d.load) { this.ch = d.load; this.sr = d.sr; this.len = d.load[0].length; this.pos = 0; this.v = 0; this.playing = false; this.loop = null; this.wrap = d.wrap; this.hold = false; }
      if (d.rate !== undefined) this.rate = d.rate;
      if (d.play !== undefined) this.playing = d.play;
      if (d.seek !== undefined) this.jump = d.seek * this.sr;
      if (d.nudge !== undefined) this.jump = this.pos + d.nudge * this.sr;
      if (d.hold !== undefined) { this.hold = d.hold; this.target = this.pos; }
      if (d.move !== undefined) this.target += d.move * this.sr;
      if (d.loop !== undefined) this.loop = d.loop && d.loop.map((x) => x * this.sr);
      this.report();
    };
  }
  report() { if (this.ch) this.port.postMessage({ pos: this.pos / this.sr, t: currentTime, playing: this.playing, v: this.v }); }
  process(_, [out]) {
    if (!this.ch) return true;
    const base = this.sr / sampleRate;
    const [A, B = A] = this.ch;
    const n = out[0].length;
    for (let i = 0; i < n; i++) {
      // The finger pulls the record like a spring. Letting go hands it back to the motor.
      if (this.hold) this.v += ((this.target - this.pos) / (sampleRate * 0.012) - this.v) * 0.02;
      else this.v += ((this.playing ? this.rate * base : 0) - this.v) * (this.playing ? 0.003 : 0.0006);
      if (this.jump !== null) {
        this.dip += 1 / 128;
        if (this.dip >= 1) { this.pos = this.jump; this.target = this.pos; this.jump = null; }
      } else if (this.dip > 0) this.dip = Math.max(0, this.dip - 1 / 128);
      this.pos += this.v;
      if (this.loop && !this.hold && this.pos >= this.loop[1]) this.pos -= this.loop[1] - this.loop[0];
      if (this.wrap) { if (this.pos >= this.len) { this.pos -= this.len; this.target -= this.len; } else if (this.pos < 0) { this.pos += this.len; this.target += this.len; } }
      else if (this.pos >= this.len) { this.pos = this.len; if (!this.hold) { this.playing = false; this.v = 0; } } else if (this.pos < 0) this.pos = 0;
      const k = Math.floor(this.pos), f = this.pos - k;
      let k2 = k + 1; if (k2 >= this.len) k2 = this.wrap ? 0 : this.len - 1;
      // A record that hardly moves makes no sound.
      const g = ((1 - Math.min(1, this.dip)) * Math.min(1, Math.abs(this.v) * 12)) / 32768;
      out[0][i] = ((A[k] || 0) * (1 - f) + (A[k2] || 0) * f) * g;
      if (out[1]) out[1][i] = ((B[k] || 0) * (1 - f) + (B[k2] || 0) * f) * g;
    }
    if (++this.tick % 6 === 0) this.report();
    return true;
  }
}

registerProcessor('hold-fx', HoldFX);
registerProcessor('recorder', Recorder);
registerProcessor('deck', Deck);
