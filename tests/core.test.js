import test from 'node:test';
import assert from 'node:assert/strict';
import { SCALES, KEYS, rowNotes, chordName, degreeToMidi, randomTitle } from '../js/theory.js';
import { encodeWav, decodeWav, peaks } from '../js/wav.js';
import { STARTERS, TRACKS, PATS, surprise, addNote, noteAt, History, rowsFor, emptyNotes, MAX_STEPS } from '../js/project.js';
import { KITS, renderKit, SCRATCH, renderScratch, HITS_FX, renderHit } from '../js/drums.js';
import { SOUNDS } from '../js/voices.js';

const beat = (id = 'blank') => STARTERS.find((s) => s.id === id).build();

test('every row of every key and scale plays notes that belong to the scale', () => {
  const p = beat();
  for (const scale of Object.keys(SCALES)) for (let key = 0; key < KEYS.length; key++) {
    Object.assign(p, { scale, key });
    for (const [track, set] of [['bass', 'steps'], ['lead', 'steps'], ['chords', 'chords']]) {
      const allowed = new Set(SCALES[scale][set].map((s) => (s + key) % 12));
      for (let r = 0; r < rowsFor(track); r++) for (const m of rowNotes(p, track, r)) assert.ok(allowed.has(m % 12), `${track} ${scale} ${key} ${r}: ${m}`);
    }
  }
});

test('chord names', () => {
  const p = Object.assign(beat(), { key: 9, scale: 'minor' });
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((d) => chordName(p, d)), ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G']);
  p.tracks.chords.seventh = true;
  assert.deepEqual([0, 1, 2, 6].map((d) => chordName(p, d)), ['Am7', 'Bm7b5', 'Cmaj7', 'G7']);
  assert.equal(degreeToMidi(60, SCALES.major.steps, 7), 72);
});

test('WAV files survive a round trip', () => {
  const a = Int16Array.from([1, -1, 32767, -32768]), b = Int16Array.from([5, 6]);
  const w = decodeWav(encodeWav([a, b], 48000));
  assert.equal(w.sampleRate, 48000);
  assert.deepEqual([...w.channels[0]], [1, 32767, 5]);
  assert.deepEqual([...w.channels[1]], [-1, -32768, 6]);
  assert.equal(peaks(new Float32Array(1000).fill(0.5), 10)[9], 0.5);
});

test('starter beats and random patterns stay inside the grid', () => {
  const check = (track, pat, what) => {
    assert.ok(pat.len % 16 === 0 && pat.len <= MAX_STEPS, what);
    if (track === 'drums') { assert.equal(pat.grid.length, rowsFor(track)); return; }
    for (const n of pat.notes) assert.ok(n.r >= 0 && n.r < rowsFor(track) && n.s >= 0 && n.l > 0 && n.s + n.l <= pat.len, `${what} ${JSON.stringify(n)}`);
  };
  for (const s of STARTERS) {
    const p = s.build();
    assert.ok(KITS[p.tracks.drums.kit]);
    for (const t of TRACKS) {
      if (t !== 'drums') assert.ok(SOUNDS[t][p.tracks[t].sound], `${s.id} ${t}`);
      assert.equal(p.tracks[t].pats.length, PATS.length);
      p.tracks[t].pats.forEach((x, i) => check(t, x, `${s.id} ${t} ${PATS[i]}`));
    }
  }
  for (let i = 0; i < 300; i++) for (const t of TRACKS) check(t, surprise(t), `surprise ${t}`);
});

test('adding a note cuts the one it lands on', () => {
  const p = emptyNotes();
  addNote(p, 0, 3, 8); addNote(p, 4, 3, 100);
  assert.deepEqual(p.notes, [{ s: 0, r: 3, l: 4 }, { s: 4, r: 3, l: 12 }]);
  assert.equal(noteAt(p, 3, 3).s, 0);
  assert.equal(noteAt(p, 3, 2), undefined);
});

test('undo and redo', () => {
  const h = new History(); let p = { a: 1 };
  h.push(p); p = { a: 2 }; h.push(p); p = { a: 3 };
  p = h.undo(p); assert.equal(p.a, 2);
  p = h.undo(p); assert.equal(p.a, 1);
  assert.equal(h.undo(p), null);
  p = h.redo(p); p = h.redo(p); assert.equal(p.a, 3);
});

test('every built-in sound is audible, finite and not clipped', () => {
  const ok = (d, name) => {
    let m = 0; for (const v of d) { assert.ok(Number.isFinite(v), name); m = Math.max(m, Math.abs(v)); }
    assert.ok(m > 0.2 && m <= 1.001, `${name} peak ${m}`);
  };
  for (const k of Object.keys(KITS)) { const kit = renderKit(k, 44100); assert.equal(kit.length, 8); kit.forEach((d, i) => ok(d, `${k} ${i}`)); }
  for (const k of Object.keys(SCRATCH)) ok(renderScratch(k, 44100), k);
  for (const k of Object.keys(HITS_FX)) ok(renderHit(k, 44100), k);
});

test('titles', () => assert.match(randomTitle(), /^\w+ \w+$/));
