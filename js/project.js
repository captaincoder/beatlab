// A "beat": the patterns, sounds and mixer settings that he builds.
import { NOTE_ROWS, CHORD_ROWS } from './theory.js';

export const TRACKS = ['drums', 'bass', 'chords', 'lead'];
export const MIX = [...TRACKS, 'sounds'];
export const TRACK_NAMES = { drums: 'Drums', bass: 'Bass', chords: 'Chords', lead: 'Lead', sounds: 'My sounds' };
export const PATS = ['A', 'B', 'C', 'D'];
export const LANES = ['Kick', 'Snare', 'Clap', 'Hat', 'Open hat', 'Tom', 'Bell', 'Crash'];
export const SOUND_LANES = 4; // the first four of his own sounds also get a lane in the beat grid
export const SLOTS = 8;
export const MAX_STEPS = 64;

// What a drum cell holds: 0 off, 1 hit, 2 soft hit, 3 to 5 a roll of 2, 3 or 4 hits.
export const HITS = [null, { n: 1, v: 1 }, { n: 1, v: 0.45 }, { n: 2, v: 0.85 }, { n: 3, v: 0.8 }, { n: 4, v: 0.75 }];

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const emptyDrums = () => ({ len: 16, grid: Array.from({ length: LANES.length + SOUND_LANES }, () => Array(MAX_STEPS).fill(0)) });
export const emptyNotes = () => ({ len: 16, notes: [] });
export const emptyPattern = (track) => (track === 'drums' ? emptyDrums() : emptyNotes());
export const isEmpty = (p) => (p.grid ? !p.grid.some((r) => r.some(Boolean)) : p.notes.length === 0);
export const rowsFor = (track) => (track === 'drums' ? LANES.length + SOUND_LANES : track === 'chords' ? CHORD_ROWS : NOTE_ROWS);

function drums(len, rows) {
  const p = emptyDrums();
  p.len = len;
  for (const [lane, s] of Object.entries(rows)) {
    const src = s.replace(/ /g, '');
    for (let i = 0; i < len; i++) {
      p.grid[lane][i] = { x: 1, o: 2, 2: 3, 3: 4, 4: 5 }[src[i % src.length]] || 0;
    }
  }
  return p;
}
// Notes are written as "step:row:length".
const notes = (len, s) => ({ len, notes: s.split(' ').filter(Boolean).map((n) => { const [a, r, l] = n.split(':').map(Number); return { s: a, r, l }; }) });

const mix = (vol, echo = 0, verb = 0) => ({ vol, mute: false, echo, verb });

function make(o) {
  const pad = (track, list = []) => Array.from({ length: 4 }, (_, i) => list[i] || emptyPattern(track));
  return {
    v: 1,
    id: uid(),
    name: o.name,
    bpm: o.bpm,
    swing: o.swing || 0,
    key: o.key || 0,
    scale: o.scale || 'minor',
    pump: o.pump ?? 0.4,
    updated: Date.now(),
    tracks: {
      drums: { kit: o.kit || 'house', ...mix(0.85, 0, 0.05), pats: pad('drums', o.drums) },
      bass: { sound: o.bassSound || 'sub', oct: 0, ...mix(0.75), pats: pad('bass', o.bass) },
      chords: { sound: o.chordSound || 'pad', oct: 0, seventh: !!o.seventh, ...mix(0.6, 0.1, 0.35), pats: pad('chords', o.chords) },
      lead: { sound: o.leadSound || 'pluck', oct: 0, ...mix(0.6, 0.3, 0.2), pats: pad('lead', o.lead) },
      sounds: mix(0.85, 0.05, 0.1),
    },
    clips: { drums: 0, bass: 0, chords: 0, lead: 0 },
    slots: Array(SLOTS).fill(null),
  };
}

export const STARTERS = [
  {
    id: 'house', name: 'House party', about: '124 BPM, four on the floor',
    build: () => make({
      name: 'House party', bpm: 124, key: 9, scale: 'minor', pump: 0.6, kit: 'house', bassSound: 'round', chordSound: 'stab', leadSound: 'pluck', seventh: true,
      drums: [
        drums(16, { 0: 'x...x...x...x...', 2: '....x.......x...', 3: 'o.o.o.o.o.o.o.o.', 4: '..x...x...x...x.' }),
        drums(16, { 0: 'x...x...x...x...', 1: '.......o..o.....', 2: '....x.......x...', 3: 'o.oxo.oxo.oxo.ox', 4: '..x...x...x...x.', 6: '...x..x....x..x.' }),
        drums(16, { 2: '....x.......x...', 3: 'x.o.x.o.x.o.x.o.', 6: '...x..x....x..x.' }),
        drums(16, { 0: 'x...x...x.x.x.xx', 1: 'x...x...x.x.xxxx', 3: 'x.x.x.x.x.x.x.x.', 7: 'x...............' }),
      ],
      bass: [notes(32, '2:0:1 6:0:1 10:0:2 14:2:1 18:5:1 22:5:1 26:4:2 30:4:1'), notes(32, '0:0:1 3:0:1 6:7:1 8:0:1 11:0:1 14:4:1 16:5:1 19:5:1 22:9:1 24:4:1 27:4:1 30:2:1')],
      chords: [notes(32, '0:0:2 3:0:1 6:0:2 11:0:1 16:5:2 19:5:1 22:5:2 24:4:2 27:4:1 30:4:1'), notes(64, '0:0:16 16:5:16 32:3:16 48:4:16')],
      lead: [notes(32, '0:4:1 3:7:1 6:4:1 8:2:1 11:4:1 14:7:2 16:5:1 19:7:1 22:5:1 24:4:1 27:2:1 30:4:2'), notes(16, '0:7:1 2:4:1 4:7:1 6:9:1 8:7:1 10:4:1 12:2:1 14:4:1')],
    }),
  },
  {
    id: 'trap', name: 'Trap bounce', about: '140 BPM, big 808s and fast hats',
    build: () => make({
      name: 'Trap bounce', bpm: 140, key: 5, scale: 'minor', pump: 0.25, kit: 'trap', bassSound: 'boom', chordSound: 'choir', leadSound: 'bell',
      drums: [
        drums(32, { 0: 'x......x..x.....x.....x...x.....', 2: '........x...............x.......', 3: 'x.x.x.x.x.x.4.x.x.x.x.x.x.3.x.4.' }),
        drums(32, { 0: 'x..x......x..x..x.....x..x......', 1: '........x...............x.....2.', 2: '........x...............x.......', 3: 'x.x.4.x.x.x.x.4.x.3.x.x.x.x.4.4.', 4: '..............x.................', 6: '....o.......o.......o.......o...' }),
        drums(16, { 3: 'x...x...x...x...', 6: '......x.......x.' }),
        drums(16, { 0: 'x...............', 1: '........x.x.2234', 7: 'x...............' }),
      ],
      bass: [notes(32, '0:0:6 7:0:3 10:3:5 16:5:6 22:4:4 26:0:5'), notes(32, '0:0:3 3:0:3 10:7:3 13:5:3 16:3:6 22:2:3 25:0:6')],
      chords: [notes(64, '0:0:16 16:5:16 32:3:16 48:4:16'), notes(32, '0:0:16 16:4:16')],
      lead: [notes(32, '0:4:2 4:7:2 8:5:2 12:4:2 16:2:2 20:4:2 24:0:4'), notes(32, '0:7:1 3:7:1 6:8:2 12:7:2 16:4:1 19:4:1 22:5:2 28:4:2')],
    }),
  },
  {
    id: 'dubstep', name: 'Wobble monster', about: '140 BPM, half-time with a growling bass',
    build: () => make({
      name: 'Wobble monster', bpm: 140, key: 4, scale: 'phrygian', pump: 0.45, kit: 'heavy', bassSound: 'wobble', chordSound: 'super', leadSound: 'laser',
      drums: [
        drums(16, { 0: 'x.....x.........', 1: '........x.......', 3: 'x.x.x.x.x.x.x.x.', 4: '..............x.' }),
        drums(32, { 0: 'x..x......x.....x.....x...x.....', 1: '........x...............x.......', 2: '........x...............x.......', 3: 'x.xxx.x.x.xxx.x.x.xxx.x.x.2.x.4.', 5: '.............x...............xx.' }),
        drums(16, { 3: '..x...x...x...x.', 7: 'x...............' }),
        drums(16, { 0: 'x...x...x.x.xxxx', 1: 'x...x...x.x.xxxx', 7: 'x...............' }),
      ],
      bass: [notes(32, '0:0:6 6:0:2 8:3:4 12:1:4 16:0:6 22:5:2 24:4:4 28:1:4'), notes(32, '0:0:3 3:7:1 4:0:4 8:1:8 16:0:3 19:7:1 20:3:4 24:1:4 28:0:4')],
      chords: [notes(32, '0:0:16 16:1:16'), notes(16, '0:0:1 3:0:1 6:0:1 10:1:1 13:1:1')],
      lead: [notes(16, '0:7:1 6:8:1 12:7:1'), notes(32, '0:0:1 2:2:1 4:4:1 6:7:1 8:8:4 16:7:1 18:4:1 20:2:1 22:1:1 24:0:4')],
    }),
  },
  {
    id: 'arcade', name: 'Arcade run', about: '150 BPM, 8-bit video game sounds',
    build: () => make({
      name: 'Arcade run', bpm: 150, key: 0, scale: 'majorPenta', pump: 0.15, kit: 'arcade', bassSound: 'chip', chordSound: 'chip', leadSound: 'chip',
      drums: [
        drums(16, { 0: 'x.....x.x.......', 1: '....x.......x...', 3: 'x.x.x.x.x.x.x.x.' }),
        drums(16, { 0: 'x..x..x.x..x....', 1: '....x.......x.2.', 3: 'x.xxx.xxx.xxx.xx' }),
        drums(16, { 3: 'x.x.x.x.x.x.x.x.', 6: '....x.......x...' }),
        drums(16, { 1: 'x.x.x.x.xxxxxxxx', 5: '........x.x.x.x.' }),
      ],
      bass: [notes(32, '0:0:1 2:0:1 4:3:1 6:0:1 8:0:1 10:0:1 12:3:1 14:5:1 16:4:1 18:4:1 20:2:1 22:4:1 24:3:1 26:3:1 28:3:1 30:2:1'), notes(16, '0:0:2 4:5:1 6:3:1 8:0:2 12:5:1 14:3:1')],
      chords: [notes(32, '0:0:6 8:0:6 16:5:6 24:4:6'), notes(32, '0:0:1 2:0:1 6:0:1 8:3:1 10:3:1 14:3:1 16:5:1 18:5:1 22:5:1 24:4:1 26:4:1 30:4:1')],
      lead: [notes(32, '0:3:1 2:5:1 4:7:1 6:5:1 8:3:2 11:2:1 12:3:3 16:4:1 18:5:1 20:7:1 22:9:1 24:7:4 28:5:3'), notes(32, '0:5:1 1:7:1 2:8:1 4:5:1 5:7:1 6:8:1 8:9:3 12:8:2 16:7:1 17:8:1 18:7:1 20:5:2 24:3:2 28:5:3')],
    }),
  },
  {
    id: 'chill', name: 'Rainy window', about: '82 BPM, slow and swinging',
    build: () => make({
      name: 'Rainy window', bpm: 82, swing: 0.5, key: 2, scale: 'dorian', pump: 0.2, kit: 'dusty', bassSound: 'round', chordSound: 'keys', leadSound: 'bell', seventh: true,
      drums: [
        drums(16, { 0: 'x......x..x.....', 1: '....x.......x...', 3: 'x.o.x.o.x.o.x.o.' }),
        drums(32, { 0: 'x......x..x.....x..x......x.....', 1: '....x.......x..o....x.......x...', 3: 'x.o.x.oxx.o.x.o.x.o.x.o.x.oxx.2.', 6: '..........o...............o.....' }),
        drums(16, { 3: '..o...o...o...o.', 6: 'o.......o.......' }),
        drums(16, { 0: 'x.........x.....', 1: '....x.......x.xo', 5: '........x..x..x.' }),
      ],
      bass: [notes(32, '0:0:4 7:0:2 10:4:4 16:3:4 23:3:2 26:2:4'), notes(32, '0:0:3 4:2:2 8:4:4 16:3:3 20:5:2 24:4:4 30:1:2')],
      chords: [notes(32, '0:0:14 16:3:14'), notes(64, '0:0:14 16:3:14 32:6:14 48:4:14')],
      lead: [notes(32, '2:4:2 6:7:2 10:6:4 18:5:2 22:4:2 26:2:4'), notes(32, '0:7:1 3:8:1 6:7:3 12:4:3 19:5:1 22:4:1 25:2:5')],
    }),
  },
  {
    id: 'blank', name: 'Blank beat', about: 'Nothing in it. Build it all yourself',
    build: () => make({ name: 'New beat', bpm: 120, scale: 'minorPenta', kit: 'house', bassSound: 'round', chordSound: 'pad', leadSound: 'pluck' }),
  },
];

const RHYTHMS = [
  ['x...x...x...x...', 'x.....x...x.....', 'x..x..x...x..x..', 'x.......x.x.....'],
  ['....x.......x...', '........x.......', '....x..o.o..x...'],
  ['............x...', '....x.......x...', '................'],
  ['x.x.x.x.x.x.x.x.', '..x...x...x...x.', 'x.xxx.x.x.xxx.2.', 'x.x.4.x.x.x.x.4.', 'xoxoxoxoxoxoxoxo'],
  ['..x...x...x...x.', '..............x.', '................'],
  ['................', '.............xx.', '..........x..x..'],
  ['................', '...x..x....x..x.', '......x.......x.'],
];

/** The dice button. It fills a pattern with something that follows musical habits. */
export function surprise(track, rand = Math.random) {
  const pick = (a) => a[Math.floor(rand() * a.length)];
  if (track === 'drums') return drums(16, Object.fromEntries(RHYTHMS.map((r, i) => [i, pick(r)])));
  if (track === 'chords') {
    const prog = pick([[0, 5, 3, 4], [0, 3, 5, 4], [0, 4, 5, 3], [0, 5, 2, 6], [0, 2, 3, 4]]);
    const bars = pick([1, 2]);
    const size = bars === 2 ? 8 : 4;
    const style = pick([[[0, size]], [[0, 2], [3, 1]], [[0, size - 1]]]);
    return { len: size * 4, notes: prog.flatMap((r, i) => style.map(([o, l]) => ({ s: i * size + o, r, l }))) };
  }
  const beats = pick(track === 'bass' ? ['x..x..x.x..x..x.', 'x...x...x...x...', 'x.x...x.x.x...x.', '..x...x...x...x.'] : ['x..x..x.x..x..x.', 'x.x.x.x...x.x...', 'x...x.x.x..x....', 'x.xx..x.x.x..x..']);
  let r = pick([0, 4]);
  const list = [];
  for (let s = 0; s < 32; s++) {
    if (beats[s % 16] !== 'x') continue;
    const strong = s % 8 === 0;
    if (track === 'bass') r = strong ? pick([0, 0, 3, 4]) : rand() < 0.65 ? r : pick([0, 2, 4, 7]);
    else r = strong ? pick([0, 2, 4, 7]) : Math.min(9, Math.max(0, r + pick([-2, -1, -1, 1, 1, 2])));
    list.push({ s, r, l: rand() < 0.2 ? 2 : 1 });
  }
  return { len: 32, notes: list };
}

/** Adds a note, or takes away the one that is already there. Returns the new note, if any. */
export function addNote(pat, s, r, l = 1) {
  pat.notes = pat.notes.filter((n) => !(n.r === r && n.s === s));
  for (const n of pat.notes) if (n.r === r && n.s < s && n.s + n.l > s) n.l = s - n.s;
  const note = { s, r, l: Math.min(l, pat.len - s) };
  pat.notes.push(note);
  return note;
}
export const noteAt = (pat, s, r) => pat.notes.find((n) => n.r === r && s >= n.s && s < n.s + n.l);

export const clone = (o) => JSON.parse(JSON.stringify(o));

/** Undo and redo for one beat. */
export class History {
  constructor(max = 60) { this.max = max; this.clear(); }
  clear() { this.past = []; this.future = []; }
  push(p) {
    const s = JSON.stringify(p);
    if (this.past.at(-1) === s) return;
    this.past.push(s);
    if (this.past.length > this.max) this.past.shift();
    this.future = [];
  }
  undo(p) { return this.#step(this.past, this.future, p); }
  redo(p) { return this.#step(this.future, this.past, p); }
  #step(from, to, p) {
    const now = JSON.stringify(p);
    while (from.length) {
      const s = from.pop();
      if (s === now) continue;
      to.push(now);
      return JSON.parse(s);
    }
    return null;
  }
}
