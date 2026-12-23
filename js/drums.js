// Drum kits and scratch sounds, made from maths. There are no sample files to download or license.

const TAU = Math.PI * 2;
export const KITS = { house: 'House', trap: 'Trap 808', heavy: 'Heavy', arcade: 'Arcade 8-bit', dusty: 'Dusty tape' };

function noise(seed) {
  let s = seed | 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 2147483648 - 1; };
}
function make(sr, dur, fn) {
  const n = Math.floor(sr * dur);
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = fn(i / sr, i);
  const fade = Math.min(n, Math.floor(sr * 0.006));
  for (let i = 0; i < fade; i++) d[n - 1 - i] *= i / fade;
  return d;
}
const env = (t, d) => Math.exp(-t / d);
function hp(sr, f) { const a = 1 / (1 + (TAU * f) / sr); let x0 = 0, y = 0; return (x) => { y = a * (y + x - x0); x0 = x; return y; }; }
function lp(sr, f) { const a = 1 - Math.exp((-TAU * f) / sr); let y = 0; return (x) => (y += a * (x - y)); }
function norm(d, peak) { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < d.length; i++) d[i] *= peak / m; return d; }

function kick(sr, { from, to, bend, dur, drive = 1, click = 0.3, square }) {
  const r = noise(7); let ph = 0;
  return norm(make(sr, dur * 5, (t) => {
    ph += (TAU * (to + (from - to) * env(t, bend))) / sr;
    let v = square ? Math.sign(Math.sin(ph)) * 0.8 : Math.sin(ph);
    v = Math.tanh(v * env(t, dur) * drive * 1.4);
    return v + r() * click * env(t, 0.003);
  }), 0.98);
}
function snare(sr, { tone, dur, noiseAmt, cut, drive = 1, tdur = 0.08 }) {
  const r = noise(11), h = hp(sr, cut);
  return norm(make(sr, dur * 6, (t) => Math.tanh(drive * (
    (Math.sin(TAU * tone * t + 3 * env(t, 0.012)) + 0.6 * Math.sin(TAU * tone * 1.6 * t)) * 0.6 * env(t, tdur)
    + h(r()) * noiseAmt * env(t, dur)))), 0.85);
}
function clap(sr, { dur, cut, spread = 0.011 }) {
  const r = noise(23), h = hp(sr, cut), l = lp(sr, 7000);
  return norm(make(sr, dur * 6, (t) => {
    let e = 0;
    for (let k = 0; k < 3; k++) if (t >= k * spread) e = Math.max(e, env(t - k * spread, 0.006));
    if (t >= 3 * spread) e = Math.max(e, env(t - 3 * spread, dur));
    return l(h(r())) * e;
  }), 0.85);
}
function metal(sr, { base, dur, cut, noiseAmt = 0.4 }, peak = 0.55) {
  const r = noise(31), h = hp(sr, cut), h2 = hp(sr, cut);
  const f = [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523].map((m) => m * base);
  return norm(make(sr, dur * 6, (t) => {
    let v = 0;
    for (const x of f) v += (x * t) % 1 < 0.5 ? 1 : -1;
    return h2(h(v / 6 + r() * noiseAmt)) * env(t, dur);
  }), peak);
}
const tom = (sr, f, dur, square) => { let ph = 0; return norm(make(sr, dur * 5, (t) => { ph += (TAU * (f + f * 0.9 * env(t, 0.03))) / sr; return (square ? Math.sign(Math.sin(ph)) : Math.sin(ph)) * env(t, dur); }), 0.85); };
const bell = (sr, a, b, dur) => { const h = hp(sr, 500); return norm(make(sr, dur * 6, (t) => h(((a * t) % 1 < 0.5 ? 1 : -1) + ((b * t) % 1 < 0.5 ? 1 : -1)) * env(t, dur)), 0.55); };

/** Low bit depth and sample rate, for arcade and dusty kits. */
function crunch(d, bits, hold) { const q = 2 ** (bits - 1); let v = 0; for (let i = 0; i < d.length; i++) { if (i % hold === 0) v = Math.round(d[i] * q) / q; d[i] = v; } return d; }

export function renderKit(name, sr) {
  const k = {
    house: () => [
      kick(sr, { from: 210, to: 50, bend: 0.028, dur: 0.13, drive: 1.5 }), snare(sr, { tone: 190, dur: 0.09, noiseAmt: 0.8, cut: 1200 }),
      clap(sr, { dur: 0.09, cut: 900 }), metal(sr, { base: 420, dur: 0.022, cut: 7500 }), metal(sr, { base: 420, dur: 0.12, cut: 7000 }),
      tom(sr, 110, 0.12), bell(sr, 540, 800, 0.07), metal(sr, { base: 330, dur: 0.45, cut: 4500, noiseAmt: 0.9 }, 0.6)],
    trap: () => [
      kick(sr, { from: 160, to: 44, bend: 0.035, dur: 0.26, drive: 1.9, click: 0.4 }), snare(sr, { tone: 230, dur: 0.12, noiseAmt: 1, cut: 2200, tdur: 0.05 }),
      clap(sr, { dur: 0.13, cut: 1400, spread: 0.013 }), metal(sr, { base: 520, dur: 0.014, cut: 9000 }), metal(sr, { base: 520, dur: 0.09, cut: 8500 }),
      tom(sr, 85, 0.2), bell(sr, 587, 845, 0.05), metal(sr, { base: 300, dur: 0.55, cut: 5000, noiseAmt: 1 }, 0.55)],
    heavy: () => [
      kick(sr, { from: 340, to: 52, bend: 0.018, dur: 0.12, drive: 3.2, click: 0.7 }), snare(sr, { tone: 175, dur: 0.15, noiseAmt: 1.1, cut: 700, drive: 2.4, tdur: 0.11 }),
      clap(sr, { dur: 0.16, cut: 700 }), metal(sr, { base: 380, dur: 0.02, cut: 6500, noiseAmt: 0.8 }), metal(sr, { base: 380, dur: 0.14, cut: 6000, noiseAmt: 0.8 }),
      tom(sr, 90, 0.16), bell(sr, 310, 467, 0.12), metal(sr, { base: 260, dur: 0.7, cut: 3000, noiseAmt: 1.2 }, 0.65)],
    arcade: () => [
      kick(sr, { from: 420, to: 60, bend: 0.03, dur: 0.07, square: true, click: 0 }), crunch(snare(sr, { tone: 260, dur: 0.07, noiseAmt: 1, cut: 300 }), 4, 6),
      crunch(clap(sr, { dur: 0.06, cut: 600 }), 4, 5), crunch(metal(sr, { base: 700, dur: 0.012, cut: 5000, noiseAmt: 1.5 }), 5, 3), crunch(metal(sr, { base: 700, dur: 0.06, cut: 5000, noiseAmt: 1.5 }), 5, 3),
      tom(sr, 180, 0.08, true), norm(make(sr, 0.35, (t) => ((t < 0.07 ? 988 : 1319) * t % 1 < 0.5 ? 1 : -1) * env(t, 0.12)), 0.45), crunch(metal(sr, { base: 500, dur: 0.25, cut: 1500, noiseAmt: 2 }), 4, 8)],
    dusty: () => [
      crunch(kick(sr, { from: 150, to: 55, bend: 0.03, dur: 0.1, drive: 1.2, click: 0.15 }), 9, 2), crunch(snare(sr, { tone: 170, dur: 0.07, noiseAmt: 0.6, cut: 500 }), 7, 3),
      crunch(clap(sr, { dur: 0.06, cut: 600 }), 7, 3), crunch(metal(sr, { base: 360, dur: 0.018, cut: 5500, noiseAmt: 0.9 }, 0.4), 8, 3), crunch(metal(sr, { base: 360, dur: 0.09, cut: 5000, noiseAmt: 0.9 }, 0.4), 8, 3),
      tom(sr, 120, 0.1), crunch(bell(sr, 1200, 1790, 0.03), 8, 2), crunch(metal(sr, { base: 300, dur: 0.4, cut: 3500, noiseAmt: 1 }, 0.45), 8, 3)],
  }[name];
  return k();
}

/** Things to scratch with, and one-tap performance hits. */
export const SCRATCH = { ahh: 'Ahhh', yeah: 'Yo-oh', zap: 'Zap', siren: 'Siren', noise: 'Chhh' };
export function renderScratch(name, sr) {
  if (name === 'zap') { let p = 0; return norm(make(sr, 0.9, (t) => { p += (90 + 2600 * env(t, 0.09)) / sr; return ((p % 1) * 2 - 1) * env(t, 0.3); }), 0.8); }
  if (name === 'siren') { let p = 0; const l = lp(sr, 3000); return norm(make(sr, 2, (t) => { p += (650 + 350 * Math.sin(TAU * 2 * t)) / sr; return l(p % 1 < 0.5 ? 1 : -1) * Math.min(1, t * 40); }), 0.6); }
  if (name === 'noise') { const r = noise(5), l = lp(sr, 5200), h = hp(sr, 700); return norm(make(sr, 0.8, (t) => l(h(r())) * Math.min(1, t * 60) * env(t, 0.35)), 0.8); }
  // A voice: a buzzing source through three resonances, the way a throat and mouth work.
  const vowels = name === 'ahh' ? [[730, 1090, 2440], [700, 1150, 2500]] : [[400, 1900, 2550], [450, 800, 2830]];
  const st = [0, 1, 2].map(() => [0, 0]);
  let p = 0;
  return norm(make(sr, name === 'ahh' ? 1.3 : 0.9, (t) => {
    const f0 = name === 'ahh' ? 165 + 5 * Math.sin(TAU * 5.5 * t) : 190 - 45 * t;
    p += f0 / sr;
    const src = (1 - (p % 1)) ** 3 - 0.25;
    const m = Math.min(1, t / 0.35);
    let v = 0;
    st.forEach((s, i) => {
      const f = vowels[0][i] + (vowels[1][i] - vowels[0][i]) * m;
      const r = Math.exp((-Math.PI * (70 + i * 45)) / sr);
      const y = src * (1 - r) + 2 * r * Math.cos((TAU * f) / sr) * s[0] - r * r * s[1];
      s[1] = s[0]; s[0] = y; v += y * [1, 0.7, 0.35][i];
    });
    return v * Math.min(1, t * 50) * Math.min(1, (name === 'ahh' ? 1.3 - t : 0.9 - t) * 8);
  }), 0.85);
}

export const HITS_FX = { riser: 'Riser', boom: 'Boom', horn: 'Air horn', laser: 'Laser' };
export function renderHit(name, sr) {
  if (name === 'boom') { let p = 0; const r = noise(3), l = lp(sr, 900); return norm(make(sr, 2.6, (t) => { p += (TAU * (30 + 90 * env(t, 0.12))) / sr; return Math.tanh(2 * Math.sin(p) * env(t, 0.6)) + l(r()) * env(t, 0.35); }), 0.95); }
  if (name === 'horn') {
    const blow = [[0, 0.13], [0.19, 0.13], [0.38, 0.75]];
    const l = lp(sr, 3600); const ph = [0, 0, 0];
    return norm(make(sr, 1.3, (t) => {
      let e = 0;
      for (const [s, d] of blow) if (t >= s && t < s + d + 0.05) e = Math.min(1, (t - s) * 90) * Math.min(1, Math.max(0, (s + d + 0.05 - t) * 20));
      let v = 0;
      [466, 587, 700].forEach((f, i) => { ph[i] += f / sr; v += (ph[i] % 1) * 2 - 1; });
      return Math.tanh(l(v) * 1.5) * e;
    }), 0.6);
  }
  if (name === 'laser') { let p = 0; return norm(make(sr, 0.5, (t) => { p += (200 + 3400 * env(t, 0.06)) / sr; return Math.sin(TAU * p) * env(t, 0.13); }), 0.7); }
  // The riser lasts one bar at 120 BPM. The engine changes its speed to fit the tempo.
  const r = noise(9); let p = 0, y = 0;
  return norm(make(sr, 2, (t) => {
    const u = t / 2;
    y += (1 - Math.exp((-TAU * (300 + 9000 * u * u)) / sr)) * (r() - y);
    p += (200 * 2 ** (u * 3)) / sr;
    return (y * 0.9 + ((p % 1) * 2 - 1) * 0.25) * u * u;
  }), 0.7);
}
