// Play: finger drums and keys that cannot play a wrong note.
import { h, icon, seg, toast } from '../ui.js';
import { chordName, noteName, rowNotes, SCALES, CHORD_ROWS } from '../theory.js';
import { LANES, SLOTS, TRACK_NAMES, MIX } from '../project.js';

const REPEATS = { drums: [[0, 'Off'], [2, '1/8'], [1, '1/16'], [0.5, '1/32']], notes: [[0, 'Off'], [2, '1/8'], [1, '1/16'], [0.5, '1/32']] };

export function playView(app) {
  const { engine } = app;
  let track = 'drums', octave = 0;
  const pads = h('div.pads');
  const tabs = h('div.tracks', { role: 'group', label: 'Instrument' }, MIX.map((t) => h('button', { 'data-t': t, style: { '--c': `var(--${t})` }, onclick: () => { track = t; render(); } }, TRACK_NAMES[t])));
  const repName = h('span.lab');
  const rep = seg(REPEATS.drums, 0, (v) => { engine.repeat = v; if (v && engine.held.size) engine.held.clear(); });
  const oct = h('div.step', {}, h('button', { label: 'Octave down', onclick: () => { octave = Math.max(-2, octave - 1); render(); } }, icon('down')), h('span'), h('button', { label: 'Octave up', onclick: () => { octave = Math.min(2, octave + 1); render(); } }, icon('up')));
  const over = h('button.toggle.loop', {
    onclick: () => {
      engine.overdub = !engine.overdub;
      if (engine.overdub) {
        const t = track === 'sounds' ? 'drums' : track;
        if (engine.clips[t] < 0) engine.launch(t, app.sel[t], false);
        if (!engine.playing) engine.play();
        toast('What you play goes into the pattern, right on the beat');
      }
      render();
    },
  }, icon('rec'), 'Loop record');

  const el = h('main.view.play', {}, h('div.row', {}, tabs), pads, h('div.row.tools', {}, repName, rep, oct, h('div.spring'), over));

  // Fingers can slide from pad to pad, so one listener follows every finger.
  const fingers = new Map();
  const padAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.pads > button');
  function on(id, b) {
    const { row, oct: o } = b.info;
    if (track === 'sounds' && !engine.slotBuffers[row]) { app.go('sounds', row); return; }
    b.classList.add('down');
    fingers.set(id, { b, off: engine.press(track, row, { octave: o }) });
  }
  function off(id) { const f = fingers.get(id); if (!f) return; fingers.delete(id); f.off(); if (![...fingers.values()].some((x) => x.b === f.b)) f.b.classList.remove('down'); }
  pads.addEventListener('pointerdown', (e) => { const b = padAt(e); if (!b) return; e.preventDefault(); pads.setPointerCapture(e.pointerId); on(e.pointerId, b); });
  pads.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const b = padAt(e);
    if (b && b !== f.b) { off(e.pointerId); on(e.pointerId, b); }
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pads.addEventListener(t, (e) => off(e.pointerId));
  pads.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && e.target.info) { e.preventDefault(); on('kb', e.target); } });
  pads.addEventListener('keyup', () => off('kb'));

  function render() {
    for (const id of [...fingers.keys()]) off(id);
    el.style.setProperty('--c', `var(--${track})`);
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.t === track));
    const tuned = !['drums', 'sounds'].includes(track);
    repName.textContent = tuned ? 'Arpeggio' : 'Repeat';
    oct.hidden = !tuned;
    oct.children[1].textContent = `Octave ${octave > 0 ? '+' : ''}${octave}`;
    over.setAttribute('aria-pressed', String(engine.overdub));
    let list = [];
    if (track === 'drums') list = LANES.map((n, i) => ({ row: i, name: n }));
    else if (track === 'sounds') list = Array.from({ length: SLOTS }, (_, i) => ({ row: i, name: app.slots[i]?.name || '+ Record one', empty: !app.slots[i] }));
    else if (track === 'chords') list = [0, 1].flatMap((o) => Array.from({ length: CHORD_ROWS }, (_, i) => ({ row: i, oct: o, name: chordName(app.p, i), home: i === 0 })));
    else {
      const n = SCALES[app.p.scale].steps.length;
      list = [0, 1].flatMap((o) => Array.from({ length: n + (o ? 1 : 0) }, (_, i) => ({ row: i + o * n, oct: 0, name: noteName(rowNotes(app.p, track, i)[0]), home: i % n === 0 })));
      if (n >= 7) list = list.slice(0, 14);
    }
    const perRow = track === 'drums' || track === 'sounds' ? 4 : track === 'chords' ? 7 : Math.ceil(list.length / 2);
    // Higher notes sit on the upper row, as they do in the grid.
    if (tuned) list = [...list.slice(perRow), ...list.slice(0, perRow)];
    pads.style.setProperty('--n', perRow);
    pads.replaceChildren(...list.map((i) => {
      const b = h(`button${i.home ? '.home' : ''}${i.empty ? '.empty' : ''}`, {}, i.name);
      b.info = { row: i.row, oct: (i.oct || 0) + octave };
      return b;
    }));
  }
  return { el, refresh: render, show: render, hide() { for (const id of [...fingers.keys()]) off(id); }, clips() {}, frame() {} };
}
