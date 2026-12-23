// Decks: two turntables with real scratching, cues and beat matching.
import { h, icon, fader, sheet, toast, drawWave, holdable } from '../ui.js';
import { mmss } from '../theory.js';
import { decodeWav, peaks } from '../wav.js';
import { renderLoop } from '../rack.js';
import { STARTERS } from '../project.js';
import { SCRATCH, renderScratch } from '../drums.js';
import * as store from '../store.js';

const SECONDS_PER_TURN = 1.8; // 33 and a third turns a minute, like a real record

export function decksView(app) {
  const { engine } = app;
  const ui = [0, 1].map(build);
  const cross = fader({ label: 'Crossfader', value: 0.5, home: 0.5, onchange: (v) => engine.crossfade(v), format: (v) => (v < 0.03 ? 'Left only' : v > 0.97 ? 'Right only' : Math.abs(v - 0.5) < 0.02 ? 'Both' : ''), color: 'var(--cream)' });
  cross.classList.add('cross');
  const el = h('main.view.decks', {}, h('div.two', {}, ui.map((u) => u.el)), cross);

  function build(i) {
    const color = i ? 'var(--lead)' : 'var(--drums)';
    const d = () => engine.decks[i];
    const name = h('b', {}, 'Empty deck'), time = h('span');
    const label = h('div.label', {}, h('b', {}, i ? 'B' : 'A'));
    const platter = h('div.platter', { label: `Turntable ${i ? 'B' : 'A'}` }, h('div.disc', {}, h('i.mark'), label));
    const wave = h('canvas'), needle = h('i.needle'), marks = h('div.marks');
    const over = h('div.overview', { label: 'Jump to a spot' }, wave, marks, needle);
    const play = h('button.big', { label: 'Play', onclick: () => { if (!d().item) return pick(); app.stopSong(); d().play(); } }, icon('play'));
    const loop = h('button.toggle', { onclick: () => { d().toggleLoop(); marksDraw(); } }, 'Loop a bar');
    const sync = h('button.toggle', { onclick: () => {
      if (!d().item) return pick();
      if (!d().item.bpm) return toast('This sound has no beat to match');
      const bpm = d().sync();
      if (!bpm) return toast('Play the other deck or your beat, then tap Match beat');
      speed.set(d().rate, false); toast(`Matched to ${bpm} BPM`);
    } }, 'Match beat');
    const speed = fader({ label: 'Speed', value: 1, min: 0.5, max: 1.5, home: 1, onchange: (v) => d().setRate(v), format: (v) => (d()?.item?.bpm ? `${Math.round(d().item.bpm * v)} BPM` : `${Math.round(v * 100)}%`), color });
    const low = fader({ label: 'Low', value: 0, min: -1, max: 1, home: 0, onchange: (v) => d().eq('low', v), format: (v) => `${Math.round(v * 100)}`, color });
    const high = fader({ label: 'High', value: 0, min: -1, max: 1, home: 0, onchange: (v) => d().eq('high', v), format: (v) => `${Math.round(v * 100)}`, color });
    let clearing = false;
    const clear = h('button.toggle.small', { label: 'Clear a cue', onclick: () => { clearing = !clearing; clear.setAttribute('aria-pressed', String(clearing)); } }, icon('trash'));
    const cues = [0, 1, 2, 3].map((n) => holdable(h('button.cue', { label: `Cue ${n + 1}` }, `Set cue ${n + 1}`), () => {
      const k = d(); if (!k.item) return;
      if (clearing) { k.cues[n] = null; clearing = false; clear.setAttribute('aria-pressed', 'false'); } else if (k.cues[n] === null) k.cues[n] = k.pos;
      else k.seek(k.cues[n]);
      marksDraw();
    }));

    // Scratching: the angle that the finger turns becomes the distance that the record moves.
    let ang = null, finger = null;
    const angle = (e) => { const r = platter.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
    platter.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!d().item) return pick();
      if (finger !== null) return;
      platter.setPointerCapture(e.pointerId); finger = e.pointerId; ang = angle(e); d().send({ hold: true });
    });
    platter.addEventListener('pointermove', (e) => {
      if (e.pointerId !== finger) return;
      for (const m of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
        const a = angle(m); let x = a - ang; if (x > Math.PI) x -= 2 * Math.PI; if (x < -Math.PI) x += 2 * Math.PI;
        ang = a; d().send({ move: (x / (2 * Math.PI)) * SECONDS_PER_TURN });
      }
    });
    const letGo = (e) => { if (e.pointerId === finger) { finger = null; d().send({ hold: false }); } };
    platter.addEventListener('pointerup', letGo); platter.addEventListener('pointercancel', letGo); platter.addEventListener('lostpointercapture', letGo);
    over.addEventListener('pointerdown', (e) => { if (!d().item) return; const r = over.getBoundingClientRect(); d().seek(((e.clientX - r.left) / r.width) * d().item.seconds); });

    function marksDraw() {
      const k = d();
      cues.forEach((b, n) => { b.classList.toggle('set', k.cues[n] !== null); b.textContent = k.cues[n] === null ? `Set cue ${n + 1}` : `Cue ${n + 1}`; });
      marks.replaceChildren(...k.cues.flatMap((c) => (c === null ? [] : [h('i', { style: { left: `${(c / k.item.seconds) * 100}%` } })])));
      loop.setAttribute('aria-pressed', String(k.loop));
    }
    function loaded() {
      const k = d();
      name.textContent = k.item.name;
      speed.set(1); marksDraw();
      requestAnimationFrame(() => paintWave());
    }
    function paintWave() { const k = engine.decks[i]; if (k?.preview) drawWave(wave, [...peaks(k.preview, 160, 32768)], getComputedStyle(platter).color); }

    async function load(fn, close) {
      close(); name.textContent = 'Loading…';
      try { d().load(await fn()); loaded(); } catch (e) { console.error(e); name.textContent = d().item?.name || 'Empty deck'; toast('That one would not load. Try another'); }
    }
    async function pick() {
      const songs = (await store.all('songs')).sort((a, b) => b.created - a.created);
      sheet(`Put something on deck ${i ? 'B' : 'A'}`, (close) => {
        const list = (title, items) => items.length > 0 && [h('h3', {}, title), h('div.picks', { style: { '--c': color } }, items.map(([text, fn]) => h('button', { onclick: () => load(fn, close) }, text)))];
        return [
          list('My songs', songs.map((s) => [s.title, async () => ({ name: s.title, ...decodeWav(await store.get('audio', s.id)), bpm: s.bpm, offset: s.offset })])),
          list('My beat', [[`${app.p.name} (loop)`, async () => ({ name: app.p.name, ...(await renderLoop(app.p, engine.clips, 4, engine.ctx.sampleRate, (n) => engine.slotBuffers[n])), wrap: true })]]),
          list('Things to scratch', Object.entries(SCRATCH).map(([k, text]) => [text, async () => ({ name: text, channels: [renderScratch(k, engine.ctx.sampleRate)], sampleRate: engine.ctx.sampleRate })])),
          list('My sounds', app.slots.flatMap((s, n) => (s ? [[s.name, async () => ({ name: s.name, channels: [engine.slotBuffers[n].getChannelData(0)], sampleRate: engine.slotBuffers[n].sampleRate })]] : []))),
          list('Loops', STARTERS.filter((s) => s.id !== 'blank').flatMap((s) => {
            const make = (clips) => async () => ({ name: s.name, ...(await renderLoop(s.build(), clips, 4, engine.ctx.sampleRate)), wrap: true });
            return [[s.name, make({ drums: 1, bass: 0, chords: 0, lead: 0 })], [`${s.name}, drums only`, make({ drums: 1, bass: -1, chords: -1, lead: -1 })]];
          })),
        ];
      }, { wide: true });
    }

    const root = h('section.deck', { style: { '--c': color } },
      h('div.title', {}, h('button.chip', { onclick: pick }, icon('load'), 'Load'), h('div', {}, name, time)),
      over,
      h('div.body', {}, h('div.disc-wrap', {}, platter), h('div.side', {}, speed, low, high, h('div.pair', {}, sync, loop))),
      h('div.under', {}, play, h('div.cues', {}, cues, clear)));

    let was = null;
    return {
      el: root, paintWave, load,
      frame() {
        const k = engine.decks[i];
        if (!k?.item) return;
        const p = k.pos;
        platter.firstChild.style.transform = `rotate(${((p / SECONDS_PER_TURN) * 360) % 360}deg)`;
        needle.style.left = `${Math.min(1, p / k.item.seconds) * 100}%`;
        const t = `${mmss(p)} of ${mmss(k.item.seconds)}`;
        if (time.textContent !== t) time.textContent = t;
        if (was !== k.playing) { was = k.playing; play.replaceChildren(icon(was ? 'pause' : 'play')); play.setAttribute('aria-label', was ? 'Pause' : 'Play'); play.classList.toggle('on', was); }
      },
    };
  }
  const waves = () => requestAnimationFrame(() => ui.forEach((u) => u.paintWave()));
  addEventListener('resize', waves);
  // The first visit starts with a beat on one side and a voice to scratch on the other.
  let filled = false;
  function show() {
    waves();
    if (filled) return;
    filled = true;
    const sampleRate = engine.ctx.sampleRate;
    ui[0].load(async () => ({ name: `${STARTERS[0].name}, drums only`, ...(await renderLoop(STARTERS[0].build(), { drums: 1, bass: -1, chords: -1, lead: -1 }, 4, sampleRate)), wrap: true }), () => {});
    ui[1].load(async () => ({ name: SCRATCH.ahh, channels: [renderScratch('ahh', sampleRate)], sampleRate }), () => {});
  }
  return { el, refresh() {}, show, clips() {}, frame() { ui.forEach((u) => u.frame()); } };
}
