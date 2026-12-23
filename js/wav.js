// 16-bit PCM WAV. Every device plays it and nothing is lost when a song goes back on a deck.

export function wavHeader(frames, sampleRate, channels = 2) {
  const bytes = frames * channels * 2;
  const v = new DataView(new ArrayBuffer(44));
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + bytes, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * channels * 2, true);
  v.setUint16(32, channels * 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, bytes, true);
  return v.buffer;
}

/** Joins interleaved Int16 chunks into one WAV file. */
export function encodeWav(chunks, sampleRate, channels = 2) {
  const samples = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(44 + samples * 2);
  out.set(new Uint8Array(wavHeader(samples / channels, sampleRate, channels)));
  let o = 44;
  for (const c of chunks) {
    out.set(new Uint8Array(c.buffer, c.byteOffset, c.byteLength), o);
    o += c.byteLength;
  }
  return out.buffer;
}

/** Reads a WAV that encodeWav wrote. Returns one Int16Array per channel. */
export function decodeWav(buffer) {
  const v = new DataView(buffer);
  const channels = v.getUint16(22, true);
  const sampleRate = v.getUint32(24, true);
  const pcm = new Int16Array(buffer, 44, v.getUint32(40, true) / 2);
  const frames = pcm.length / channels;
  const ch = Array.from({ length: channels }, () => new Int16Array(frames));
  for (let i = 0, k = 0; i < frames; i++) for (let c = 0; c < channels; c++) ch[c][i] = pcm[k++];
  return { channels: ch, sampleRate, frames };
}

/** Loudest value in each of n slices, 0 to 1, for drawing a waveform. */
export function peaks(data, n, scale = 1) {
  const out = new Float32Array(n);
  const size = data.length / n;
  const jump = Math.max(1, Math.floor(size / 64));
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = Math.floor(i * size); j < (i + 1) * size && j < data.length; j += jump) {
      const a = Math.abs(data[j]);
      if (a > m) m = a;
    }
    out[i] = m / scale;
  }
  return out;
}
