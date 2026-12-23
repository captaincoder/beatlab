// Puts the engine, the screens and the saved work together.
import { h, icon, sheet, toast, seg, fader } from './ui.js';
import { KEYS, SCALES, mmss, randomTitle } from './theory.js';
import { STARTERS, History, TRACKS, SLOTS, clone, uid } from './project.js';
import { Engine, MAX_SECONDS } from './engine.js';
import { encodeWav } from './wav.js';
import { renderSample } from './samples.js';
import * as store from './store.js';
import { makeView } from './views/make.js';
import { liveView } from './views/live.js';
import { playView } from './views/play.js';
import { decksView } from './views/decks.js';
import { soundsView } from './views/sounds.js';
import { songsView, titleSheet, newBeat, cover } from './views/songs.js';

const history = new History();
const app = {
  p: STARTERS[0].build(),
  sel: { drums: 0, bass: 0, chords: 0, lead: 0 },
  samples: new Map(),
  slots: Array(SLOTS).fill(null),
  nowPlaying: null,

  // ---- changing the beat ----
  checkpoint() { history.push(app.p); drawUndo(); },
  edit(fn) { app.checkpoint(); fn(); app.changed(); app.engine.setProject(app.p, true); app.loadSlots(); app.view.refresh(); },
  changed() { app.p.updated = Date.now(); app.saveSoon(); drawUndo(); },
  saveSoon() { clearTimeout(app.saver); app.saver = setTimeout(app.save, 500); },
  save() {
    clearTimeout(app.saver); app.saver = null;
    return Promise.all([store.put('beats', app.p.id, clone(app.p)), store.put('meta', 'last', app.p.id)]).catch(cantSave);
  },
  undo() { swap(history.undo(app.p)); },
  redo() { swap(history.redo(app.p)); },
  openBeat(p) {
    if (app.saver) app.save();
    app.engine.stop();
    app.p = clone(p);
    history.clear();
    app.sel = Object.assign(app.sel, Object.fromEntries(TRACKS.map((t) => [t, Math.max(0, app.p.clips[t])])));
    app.engine.setProject(app.p);
    app.loadSlots(); app.save(); drawHead(); drawUndo(); app.view?.refresh();
  },

  // ---- his own sounds ----
  storeSample(s) { return store.put('samples', s.id, s).catch(cantSave); },
  loadSlots() {
    app.slots = app.p.slots.map((id) => app.samples.get(id) || null);
    if (!app.engine.ctx) return;
    app.slots.forEach((s, i) => { if (app.loaded?.[i] !== s?.id || !s) app.engine.setSlot(i, s && renderSample(s), s?.sr); });
    app.loaded = app.slots.map((s) => s?.id);
  },

  // ---- screens ----
  go(name, arg) {
    if (app.name === name && arg === undefined) return;
    app.view?.hide?.();
    app.name = name; app.view = views[name];
    stage.replaceChildren(app.view.el);
    for (const b of rail.children) b.setAttribute('aria-pressed', String(b.dataset.v === name));
    app.view.show(arg);
  },

  // ---- songs ----
  async playSong(s) {
    if (app.nowPlaying?.id === s.id) { audio.paused ? audio.play() : audio.pause(); return; }
    app.stopSong();
    app.engine.stop(); app.engine.decks.forEach((d) => d.play(false));
    // Safari only allows playback that starts inside the tap, so prime the player before reading the file.
    audio.play().catch(() => {});
    const data = await store.get('audio', s.id);
    if (!data) return toast('The sound for this song is missing');
    app.nowPlaying = s;
    audio.src = URL.createObjectURL(new Blob([data], { type: 'audio/wav' }));
    player.hidden = false; pTitle.textContent = s.title; pCover.replaceChildren(cover(s.id));
    try { await audio.play(); } catch (e) { if (e.name !== 'AbortError') toast('Tap play to listen'); }
    views.songs.mark();
  },
  stopSong() {
    if (!app.nowPlaying) return;
    app.nowPlaying = null; audio.pause();
    URL.revokeObjectURL(audio.src); audio.removeAttribute('src'); audio.load();
    player.hidden = true; views.songs?.mark();
  },
  async dropSong(s) {
    if (app.nowPlaying?.id === s.id) app.stopSong();
    const data = await store.get('audio', s.id);
    await store.del('songs', s.id); await store.del('audio', s.id);
    app.view.refresh();
    toast(`Deleted “${s.title}”`, 'Undo', async () => { await store.put('audio', s.id, data); await store.put('songs', s.id, s); app.view.refresh(); });
  },
  async shareSong(s) {
    const data = await store.get('audio', s.id);
    const filename = `${s.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'song'}.wav`;
    const f = new File([data], filename, { type: 'audio/wav' });
    try {
      if (window.claude?.use) {
        const d = await window.claude.use('downloads');
        if (!d) return toast('Saving a file is not available here');
        await d.save({ filename, data: f });
      } else if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: s.title });
      else { const a = h('a', { href: URL.createObjectURL(f), download: filename }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    } catch (e) { if (e.name !== 'AbortError') { console.warn(e); toast('That did not save. Try again'); } }
  },
};
window.beatlab = app; // handy in the browser console and used by the tests

function cantSave(e) { console.error(e); toast(e?.name === 'QuotaExceededError' ? 'This iPad is full. Delete some songs to make room' : 'Saving is not working right now'); }
function swap(p) {
  if (!p) return;
  app.p = p; app.engine.setProject(p, true); app.loadSlots(); app.changed(); drawHead(); app.view.refresh();
}

const engine = (app.engine = new Engine(app.p));
engine.setSlot = (i, data, sr) => {
  if (!data) { engine.slotBuffers[i] = null; return; }
  const b = engine.ctx.createBuffer(1, data.length, sr);
  b.getChannelData(0).set(data);
  engine.slotBuffers[i] = b;
};

// ---- the frame around every screen ----
const playBtn = h('button.transport', { label: 'Play', onclick: () => { app.stopSong(); engine.toggle(); } }, icon('play'));
const recTime = h('span', {}, 'Record');
const recBtn = h('button.record', { label: 'Record a song', onclick: () => record() }, icon('rec'), recTime);
const beatName = h('button.beatname', { label: 'Beat name', onclick: renameBeat });
const groove = h('button.chip', { onclick: grooveSheet });
const undo = h('button.round', { label: 'Undo', onclick: () => app.undo() }, icon('undo'));
const redo = h('button.round', { label: 'Redo', onclick: () => app.redo() }, icon('redo'));
const meter = h('div.vu', { 'aria-hidden': 'true' }, Array.from({ length: 10 }, () => h('i')));
const top = h('header.top', {}, playBtn, recBtn, beatName, groove, h('div.spring'), meter, undo, redo);
const SCREENS = [['live', 'Live', 'live'], ['make', 'Make', 'make'], ['play', 'Play', 'keys'], ['decks', 'Decks', 'decks'], ['sounds', 'Sounds', 'mic'], ['songs', 'Songs', 'songs']];
const rail = h('nav.rail', { label: 'Screens' }, SCREENS.map(([k, n, i]) => h('button', { 'data-v': k, onclick: () => app.go(k) }, icon(i), n)));
const stage = h('div.stage');

const audio = h('audio', { preload: 'auto' });
const pTitle = h('b'), pCover = h('div'), pTime = h('span');
const pPlay = h('button.round', { label: 'Pause', onclick: () => (audio.paused ? audio.play() : audio.pause()) }, icon('pause'));
const seek = h('input', { type: 'range', id: 'song-seek', min: 0, max: 1, step: 0.001, value: 0, label: 'Song position', oninput: () => { if (audio.duration) audio.currentTime = seek.value * audio.duration; } });
const player = h('div.player', { hidden: true }, pCover, pPlay, pTitle, seek, pTime, h('button.round', { label: 'Close player', onclick: () => app.stopSong() }, icon('close')), audio);
for (const t of ['play', 'pause', 'ended']) audio.addEventListener(t, () => { const p = audio.paused; pPlay.replaceChildren(icon(p ? 'play' : 'pause')); pPlay.setAttribute('aria-label', p ? 'Play' : 'Pause'); });
audio.addEventListener('timeupdate', () => { if (!audio.duration) return; if (document.activeElement !== seek || !seek.matches(':active')) seek.value = audio.currentTime / audio.duration; pTime.textContent = `${mmss(audio.currentTime)} of ${mmss(audio.duration)}`; });

const views = {};

function drawHead() {
  beatName.textContent = app.p.name;
  groove.textContent = `${app.p.bpm} BPM, ${KEYS[app.p.key]} ${SCALES[app.p.scale].name.toLowerCase()}`;
}
function drawUndo() { undo.disabled = !history.past.length; redo.disabled = !history.future.length; }

function renameBeat() {
  const input = h('input.name.big', { id: 'beat-name', value: app.p.name, maxLength: 40, label: 'Beat name', autocomplete: 'off', enterKeyHint: 'done', onkeydown: (e) => { if (e.key === 'Enter') save(); } });
  const save = () => { app.p.name = input.value.trim() || app.p.name; app.changed(); drawHead(); close(); app.view.refresh(); };
  const close = sheet('This beat', () => [input, h('div.row', {}, h('button.chip', { onclick: () => { input.value = randomTitle(); } }, icon('dice'), 'Random name'), h('button.chip', { onclick: () => { close(); newBeat(app); } }, icon('plus'), 'New beat'), h('div.spring'), h('button.chip.main', { onclick: save }, 'Save'))]);
}

function grooveSheet() {
  const p = app.p;
  app.checkpoint();
  let taps = [];
  const done = () => { app.changed(); drawHead(); app.view.refresh(); };
  const bpm = fader({ label: 'Speed', value: p.bpm, min: 50, max: 200, onchange: (v) => { engine.setBpm(v); app.saveSoon(); drawHead(); }, format: (v) => `${Math.round(v)} BPM`, color: 'var(--drums)' });
  const nudge = (d) => { engine.setBpm(p.bpm + d); bpm.set(p.bpm); drawHead(); app.saveSoon(); };
  const tap = h('button.chip', { onpointerdown: (e) => {
    e.preventDefault();
    const t = performance.now();
    if (taps.length && t - taps.at(-1) > 1800) taps = [];
    taps.push(t); taps = taps.slice(-6);
    if (taps.length > 2) { engine.setBpm(60000 / ((taps.at(-1) - taps[0]) / (taps.length - 1))); bpm.set(p.bpm); drawHead(); }
  } }, 'Tap the beat');
  const pickKey = seg(KEYS.map((k, i) => [i, k]), p.key, (v) => { p.key = v; done(); });
  const scales = h('div.picks.scales', { style: { '--c': 'var(--chords)' } }, Object.entries(SCALES).map(([k, s]) => h('button', { 'aria-pressed': String(p.scale === k), onclick: (e) => { p.scale = k; for (const b of scales.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); done(); } }, h('b', {}, s.name), h('span', {}, s.feel))));
  const met = h('button.toggle', { 'aria-pressed': String(engine.metronome), onclick: () => { engine.metronome = !engine.metronome; met.setAttribute('aria-pressed', String(engine.metronome)); } }, 'Click track');
  sheet('Groove', () => [
    h('div.row', {}, h('button.round', { label: 'Slower', onclick: () => nudge(-1) }, '−'), bpm, h('button.round', { label: 'Faster', onclick: () => nudge(1) }, icon('plus')), tap, met),
    h('div.row', {}, fader({ label: 'Swing', value: p.swing, home: 0, onchange: (v) => { p.swing = v; app.saveSoon(); }, color: 'var(--bass)' }), fader({ label: 'Pump', value: p.pump, home: 0.4, onchange: (v) => { p.pump = v; app.saveSoon(); }, color: 'var(--lead)' })),
    h('p.hint', {}, 'Swing makes the beat bounce. Pump makes the music dip every time the kick hits.'),
    h('h3', {}, 'Key'), pickKey, h('h3', {}, 'Scale'), scales,
  ], { onclose: done, wide: true });
}

let stopping = false;
async function record() {
  app.stopSong();
  if (!engine.rec) {
    engine.startRecording();
    if (!engine.playing) toast('Recording. Press play, or hit some pads');
    return;
  }
  if (stopping) return;
  stopping = true;
  try {
    const r = await engine.stopRecording();
    engine.stop();
    const seconds = r.frames / r.sampleRate;
    if (seconds < 0.5) { toast('That was too short to keep'); return; }
    const song = { id: uid(), title: randomTitle(), created: Date.now(), seconds, bpm: r.bpm, offset: r.offset, beat: clone(app.p) };
    // Save first and ask for the title second, so a recording is never lost.
    try { await store.put('audio', song.id, encodeWav(r.chunks, r.sampleRate)); await store.put('songs', song.id, song); } catch (e) { cantSave(e); return; }
    app.view.refresh();
    titleSheet(app, song, true);
  } finally { stopping = false; }
}

engine.addEventListener('transport', () => { playBtn.replaceChildren(icon(engine.playing ? 'stop' : 'play')); playBtn.classList.toggle('on', engine.playing); playBtn.setAttribute('aria-label', engine.playing ? 'Stop' : 'Play'); app.view?.clips(); });
engine.addEventListener('clips', () => { app.view?.clips(); app.saveSoon(); });
engine.addEventListener('recording', () => { recBtn.classList.toggle('on', !!engine.rec); recBtn.setAttribute('aria-label', engine.rec ? 'Stop recording' : 'Record a song'); if (!engine.rec) recTime.textContent = 'Record'; });
engine.addEventListener('recordlimit', () => { if (!stopping) { toast(`That is ${MAX_SECONDS / 60} minutes, the longest a song can be`); record(); } });
let lastHit = 0;
engine.addEventListener('beforerecord', () => { const t = performance.now(); if (t - lastHit > 1500) app.checkpoint(); lastHit = t; });
engine.addEventListener('recorded', ({ detail }) => { app.view.recorded?.(detail.track); app.changed(); });

function frame() {
  const now = engine.position();
  app.view.frame(now);
  if (engine.rec) recTime.textContent = mmss(engine.recordedSeconds());
  const lit = Math.round(Math.min(1, engine.level) * 10);
  if (lit !== meter.lit) { meter.lit = lit; [...meter.children].forEach((b, i) => b.classList.toggle('on', i < lit)); }
  playBtn.classList.toggle('beat', now.step >= 0 && now.step % 4 === 0);
  requestAnimationFrame(frame);
}

document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input,button,[role=slider],[role=dialog]') || !app.view) return;
  if (e.key === ' ') { e.preventDefault(); engine.toggle(); }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? app.redo() : app.undo(); }
});
// Stop iPadOS from zooming the page or opening menus in the middle of a performance.
for (const t of ['gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(t, (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden && app.saver) app.save(); });

async function boot() {
  await store.openStore();
  let last = null, first = true;
  try {
    for (const s of await store.all('samples')) app.samples.set(s.id, s);
    const [beats, songs, id] = await Promise.all([store.all('beats'), store.all('songs'), store.get('meta', 'last')]);
    last = beats.find((b) => b.id === id) || beats.sort((a, b) => b.updated - a.updated)[0];
    first = !last;
    // Forget recorded sounds that nothing uses any more.
    const used = new Set([...beats, ...songs.map((s) => s.beat)].flatMap((b) => b?.slots || []));
    for (const s of app.samples.keys()) if (!used.has(s)) { app.samples.delete(s); store.del('samples', s); }
  } catch (e) { console.error(e); }

  const status = h('p.status', { role: 'status' });
  let going = false;
  const begin = async (p) => {
    if (going) return;
    going = true; status.textContent = 'Warming up the speakers…';
    try {
      app.p = p; engine.p = p; engine.clips = { ...p.clips };
      await engine.start();
      for (const [k, make] of Object.entries({ live: liveView, make: makeView, play: playView, decks: decksView, sounds: soundsView, songs: songsView })) views[k] = make(app);
      splash.remove();
      document.body.append(h('div.app', {}, top, rail, stage, player));
      app.openBeat(p);
      app.go(p.name === 'New beat' && first ? 'make' : 'live');
      requestAnimationFrame(frame);
      if (!store.saving) toast('Private browsing is on, so nothing will be saved');
    } catch (e) { console.error(e); going = false; status.textContent = 'The sound did not start. Tap to try again. If it keeps happening, update iPadOS'; }
  };
  const lights = h('div.lights', { 'aria-hidden': 'true' }, Array.from({ length: 64 }, (_, i) => h('i', { style: { '--c': `var(--${['drums', 'bass', 'chords', 'lead', 'sounds'][(i * 7 + (i >> 3) * 3) % 5]})`, '--d': `${((i % 8) * 0.12 + (i >> 3) * 0.31) % 1.9}s` } })));
  const splash = h('div.splash', {}, lights, h('div.pick', {},
    h('h1', {}, 'beatlab'), h('p', {}, last ? 'Welcome back.' : 'Pick a beat to start with. You can change everything in it.'),
    last && h('button.go', { onclick: () => begin(last) }, icon('play'), `Keep going with ${last.name}`),
    h('div.starters', {}, STARTERS.map((s, i) => h('button', { style: { '--c': `var(--${['drums', 'bass', 'chords', 'lead', 'sounds', 'cream'][i]})` }, onclick: () => { const p = s.build(); if (last) p.slots = [...last.slots]; begin(p); } }, h('b', {}, s.name), h('span', {}, s.about)))), status));
  document.body.append(splash);
  document.getElementById('loading')?.remove();
}
boot();
// Offline use. A failure is harmless: the app then needs the internet to open.
if ('serviceWorker' in navigator && !window.claude) navigator.serviceWorker.register('./sw.js').catch(() => {});
