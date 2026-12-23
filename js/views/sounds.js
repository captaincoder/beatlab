// My sounds: record anything, change it, and play it.
import { h, icon, fader, toast, drawWave, holdable } from '../ui.js';
import { peaks } from '../wav.js';
import { SLOTS, SOUND_LANES } from '../project.js';
import { openMic, tidy, newSample, renderSample, MAX_RECORD } from '../samples.js';

export function soundsView(app) {
  const { engine } = app;
  let slot = 0, mic = null, busy = false, started = 0;

  const list = h('div.slots');
  const canvas = h('canvas');
  const level = h('i.level');
  const recBtn = h('button.recbig', { onclick: () => (mic ? stop() : start()) }, icon('rec'), h('span', {}, 'Record a sound'));
  const file = h('input', { type: 'file', accept: 'audio/*', hidden: true, id: 'sound-file', onchange: () => bring(file.files[0]) });
  const name = h('input.name', { id: 'sound-name', maxLength: 18, label: 'Name of this sound', autocomplete: 'off', onchange: () => { const s = cur(); if (s && name.value.trim()) { s.name = name.value.trim(); keep(s); } } });
  const start_ = fader({ label: 'Start', value: 0, home: 0, onchange: (v) => tweak((s) => { s.start = Math.min(v, s.end - 0.02); }), color: 'var(--sounds)' });
  const end_ = fader({ label: 'End', value: 1, home: 1, onchange: (v) => tweak((s) => { s.end = Math.max(v, s.start + 0.02); }), color: 'var(--sounds)' });
  const pitch = fader({ label: 'Pitch', value: 0, min: -12, max: 12, home: 0, onchange: (v) => tweak((s) => { s.pitch = Math.round(v); }), format: (v) => (Math.round(v) > 0 ? `+${Math.round(v)}` : `${Math.round(v)}`), color: 'var(--sounds)' });
  const back = h('button.toggle', { onclick: () => { tweak((s) => { s.reverse = !s.reverse; }); hear(); } }, 'Backwards');
  const tryIt = holdable(h('button.toggle', {}, icon('play'), 'Hear it'), () => hear());
  const clear = h('button.toggle', { onclick: () => { const id = app.p.slots[slot], n = slot; app.edit(() => { app.p.slots[n] = null; }); toast('Sound taken off this button', 'Undo', () => { app.edit(() => { app.p.slots[n] = id; }); }); } }, icon('trash'), 'Remove');
  const editor = h('div.editor', {}, name, h('div.wavebox', {}, canvas), h('div.faders', {}, start_, end_, pitch), h('div.row', {}, tryIt, back, h('div.spring'), clear));
  const empty = h('div.none', {}, h('h2', {}, 'Make a sound'), h('p', {}, 'Clap, beatbox, sing, or tap a cup. You can play it on a pad, put it in your beat, or scratch it.'));
  const el = h('main.view.sounds', { style: { '--c': 'var(--sounds)' } }, list,
    h('div.work', {}, h('div.recrow', {}, recBtn, h('div.meter', { 'aria-hidden': 'true' }, level), h('button.chip', { onclick: () => file.click() }, icon('load'), 'Use a file'), file), editor, empty));

  const cur = () => app.slots[slot];
  const hear = () => engine.slot(slot, engine.ctx.currentTime);
  function keep(s) { app.storeSample(s); app.loadSlots(); }
  let t;
  function tweak(fn) {
    const s = cur(); if (!s) return;
    fn(s);
    engine.setSlot(slot, renderSample(s), s.sr);
    back.setAttribute('aria-pressed', String(s.reverse));
    wave();
    clearTimeout(t); t = setTimeout(() => app.storeSample(s), 400);
  }
  function wave() { const s = cur(); if (s) drawWave(canvas, [...peaks(s.data, 120)], getComputedStyle(el).getPropertyValue('--sounds').trim() || '#ff8fc7', s.start, s.end); }

  async function start() {
    if (busy) return;
    busy = true;
    app.stopSong(); engine.stop(); engine.decks.forEach((d) => d.play(false));
    try {
      mic = await openMic(engine.ctx);
      started = performance.now();
      recBtn.classList.add('on'); recBtn.lastChild.textContent = 'Stop';
    } catch (e) {
      console.warn(e);
      toast(e.name === 'NotFoundError' ? 'No microphone found. You can use a sound file instead' : 'The microphone is off for this app. A grown-up can allow it in Settings');
    }
    busy = false;
  }
  async function stop() {
    if (busy || !mic) return;
    busy = true;
    const m = mic; mic = null;
    recBtn.classList.remove('on'); recBtn.lastChild.textContent = 'Record a sound';
    const data = tidy(await m.stop(), engine.ctx.sampleRate);
    level.style.transform = 'scaleX(0)';
    busy = false;
    if (!data) return toast('That was too quiet. Get closer and try again');
    add(data, engine.ctx.sampleRate, `Sound ${slot + 1}`);
  }
  async function add(data, sr, title) {
    const s = newSample(title, data, sr);
    await app.storeSample(s);
    app.samples.set(s.id, s);
    app.edit(() => { app.p.slots[slot] = s.id; });
    hear();
  }
  async function bring(f) {
    file.value = '';
    if (!f) return;
    try {
      const b = await engine.ctx.decodeAudioData(await f.arrayBuffer());
      const n = Math.min(b.length, b.sampleRate * MAX_RECORD * 2);
      const d = tidy(b.getChannelData(0).slice(0, n), b.sampleRate);
      if (d) add(d, b.sampleRate, f.name.replace(/\.\w+$/, '').slice(0, 18)); else toast('That file is silent');
    } catch { toast('That file is not a sound this app can open'); }
  }

  function render() {
    list.replaceChildren(...Array.from({ length: SLOTS }, (_, i) => {
      const s = app.slots[i];
      return h(`button${s ? '' : '.empty'}`, { 'aria-pressed': String(i === slot), onpointerdown: (e) => { e.preventDefault(); if (mic) return; slot = i; engine.slot(i, engine.ctx.currentTime); render(); }, onclick: (e) => { if (e.detail === 0 && !mic) { slot = i; render(); } } },
        h('b', {}, s ? s.name : `${i + 1}`), h('span', {}, s ? (i < SOUND_LANES ? 'Also in the beat grid' : 'Pad only') : 'Empty'));
    }));
    const s = cur();
    editor.hidden = !s; empty.hidden = !!s;
    if (!s) return;
    name.value = s.name; start_.set(s.start); end_.set(s.end); pitch.set(s.pitch); back.setAttribute('aria-pressed', String(s.reverse));
    requestAnimationFrame(wave);
  }
  addEventListener('resize', () => { if (el.isConnected) wave(); });
  return {
    el, refresh: render, clips() {},
    show(i) { if (i !== undefined) slot = i; render(); },
    hide() { if (mic) stop(); },
    frame() {
      if (!mic) return;
      level.style.transform = `scaleX(${Math.min(1, mic.level * 1.3)})`;
      if (performance.now() - started > MAX_RECORD * 1000) stop();
    },
  };
}
