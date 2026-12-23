// Music theory helpers. Everything here is pure, so it can be tested in Node.

export const KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// `chords` is the seven-note scale that chords are built from. Five-note
// scales borrow their parent scale, because stacking thirds needs seven notes.
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
export const SCALES = {
  minor: { name: 'Minor', feel: 'Serious', steps: MINOR, chords: MINOR },
  major: { name: 'Major', feel: 'Happy', steps: MAJOR, chords: MAJOR },
  minorPenta: { name: 'Minor pentatonic', feel: 'Always sounds good', steps: [0, 3, 5, 7, 10], chords: MINOR },
  majorPenta: { name: 'Major pentatonic', feel: 'Bright and easy', steps: [0, 2, 4, 7, 9], chords: MAJOR },
  dorian: { name: 'Dorian', feel: 'Funky', steps: [0, 2, 3, 5, 7, 9, 10], chords: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { name: 'Phrygian', feel: 'Spooky', steps: [0, 1, 3, 5, 7, 8, 10], chords: [0, 1, 3, 5, 7, 8, 10] },
};

export const NOTE_ROWS = 10;
export const CHORD_ROWS = 7;
const BASE = { bass: 36, lead: 60 };

/** Midi note for a step of the scale. Degrees above the scale length move up an octave. */
export function degreeToMidi(root, steps, degree) {
  const n = steps.length;
  const oct = Math.floor(degree / n);
  return root + 12 * oct + steps[((degree % n) + n) % n];
}

/** The midi notes that one row of a track plays. Chord rows give several notes. */
export function rowNotes(project, track, row, octave = 0) {
  const scale = SCALES[project.scale];
  if (track === 'chords') return chordNotes(project, row, octave);
  // Keys above G drop an octave, so that every key stays in a good range.
  const root = BASE[track] + project.key - (project.key > 7 ? 12 : 0);
  return [degreeToMidi(root, scale.steps, row) + 12 * ((project.tracks[track].oct || 0) + octave)];
}

function chordTones(project, degree) {
  const steps = SCALES[project.scale].chords;
  const add = project.tracks.chords.seventh ? [0, 2, 4, 6] : [0, 2, 4];
  return add.map((d) => degreeToMidi(project.key, steps, degree + d));
}

function chordNotes(project, degree, octave) {
  const tones = chordTones(project, degree);
  // Fold every note into one octave. Neighbouring chords then move smoothly.
  const lo = 55;
  const notes = tones.map((m) => lo + ((((m - lo) % 12) + 12) % 12));
  notes.push(notes[0] - 12);
  return notes.map((m) => m + 12 * ((project.tracks.chords.oct || 0) + octave)).sort((a, b) => a - b);
}

export function chordName(project, degree) {
  const t = chordTones(project, degree);
  const third = t[1] - t[0];
  const fifth = t[2] - t[0];
  const root = KEYS[t[0] % 12];
  let q = third === 4 ? '' : 'm';
  if (fifth === 6) q = 'dim';
  if (fifth === 8) q = 'aug';
  if (t.length > 3) {
    const sev = t[3] - t[0];
    if (q === 'dim') return `${root}${sev === 9 ? 'dim7' : 'm7b5'}`;
    return `${root}${q}${sev === 11 ? 'maj7' : '7'}`;
  }
  return root + q;
}

export const noteName = (midi) => KEYS[((midi % 12) + 12) % 12];

const A = ['Neon', 'Midnight', 'Turbo', 'Electric', 'Cosmic', 'Golden', 'Thunder', 'Robot', 'Laser', 'Hyper', 'Secret', 'Crystal', 'Rocket', 'Shadow', 'Super', 'Frozen', 'Lucky', 'Velvet', 'Volcano', 'Pixel'];
const B = ['Tiger', 'Arcade', 'Skyline', 'Machine', 'Jungle', 'Galaxy', 'Dragon', 'Parade', 'Signal', 'Drop', 'Runner', 'Castle', 'Storm', 'Echo', 'Shark', 'Planet', 'Kickflip', 'Falcon', 'Subway', 'Comet'];
export function randomTitle(rand = Math.random) {
  return `${A[Math.floor(rand() * A.length)]} ${B[Math.floor(rand() * B.length)]}`;
}

export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
