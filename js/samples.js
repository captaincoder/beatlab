// His own recorded sounds: capture, tidy up, and change.
import { clamp } from './theory.js';
import { uid } from './project.js';

export const MAX_RECORD = 8;

/** Cuts the silence off both ends and makes it as loud as the drums. */
export function tidy(data, sr) {
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  if (peak < 0.004) return null;
  const gate = peak * 0.06;
  let a = 0, b = data.length - 1;
  while (a < b && Math.abs(data[a]) < gate) a++;
  while (b > a && Math.abs(data[b]) < gate) b--;
  a = Math.max(0, a - Math.floor(sr * 0.004));
  b = Math.min(data.length, b + Math.floor(sr * 0.08));
  const out = data.slice(a, b);
  for (let i = 0; i < out.length; i++) out[i] *= 0.9 / peak;
  return out;
}

export const newSample = (name, data, sr) => ({ id: uid(), name, data, sr, start: 0, end: 1, pitch: 0, reverse: false });

/** Applies trim, pitch and reverse. Pitch is in half steps and changes the speed too, like a record. */
export function renderSample(s) {
  const n = s.data.length;
  const from = Math.floor(clamp(s.start, 0, 0.98) * n), to = Math.max(from + 64, Math.floor(clamp(s.end, 0.02, 1) * n));
  const rate = 2 ** (s.pitch / 12);
  const len = Math.max(32, Math.floor((Math.min(n, to) - from) / rate));
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const x = from + (s.reverse ? len - 1 - i : i) * rate, k = Math.floor(x);
    out[i] = s.data[k] + ((s.data[k + 1] ?? 0) - s.data[k]) * (x - k);
  }
  const fade = Math.min(len >> 1, Math.floor(s.sr * 0.004));
  for (let i = 0; i < fade; i++) { out[i] *= i / fade; out[len - 1 - i] *= i / fade; }
  return out;
}

/** Opens the microphone. Returns { stop, level }. */
export async function openMic(ctx) {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('No microphone here'), { name: 'NotFoundError' });
  const session = navigator.audioSession;
  try { if (session) session.type = 'play-and-record'; } catch { /* older iPadOS */ }
  const reset = () => { try { if (session) session.type = 'playback'; } catch { /* older iPadOS */ } };
  let stream;
  // The speech clean-up that browsers add makes claps and beatboxing sound dull.
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); } catch (e) { reset(); throw e; }
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'recorder', { numberOfInputs: 1, outputChannelCount: [2] });
  const chunks = [];
  const mic = { level: 0 };
  let done;
  node.port.onmessage = ({ data }) => {
    if (data.peak !== undefined) mic.level = data.peak;
    if (data.chunk) chunks.push(data.chunk);
    if (data.stopped) done?.();
  };
  src.connect(node).connect(ctx.destination);
  node.port.postMessage('start');
  mic.stop = async () => {
    await new Promise((ok) => { done = ok; node.port.postMessage('stop'); setTimeout(ok, 500); });
    src.disconnect(); node.disconnect(); stream.getTracks().forEach((t) => t.stop()); reset();
    const out = new Float32Array(chunks.reduce((n, c) => n + c.length / 2, 0));
    let o = 0;
    for (const c of chunks) for (let i = 0; i < c.length; i += 2) out[o++] = c[i] / 32768;
    return out;
  };
  return mic;
}
