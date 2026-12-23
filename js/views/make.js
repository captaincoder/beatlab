// Make: the beat grid, where he builds patterns step by step.
import { h, icon, seg, sheet, toast } from '../ui.js';
import { chordName, noteName, rowNotes } from '../theory.js';
import { LANES, PATS, TRACKS, TRACK_NAMES, rowsFor, noteAt, addNote, emptyPattern, surprise, isEmpty, clone } from '../project.js';
import { KITS } from '../drums.js';
import { SOUNDS } from '../voices.js';

const TOOLS = [[1, 'Hit'], [2, 'Soft'], [3, '×2', 'Roll of 2'], [4, '×3', 'Roll of 3'], [5, '×4', 'Roll of 4']];

export function makeView(app) {
  const { engine } = app;
  let track = 'drums', page = 0, tool = 1, clip = null, cells = [], lastStep = -1, cols = [];
  const sel = app.sel;
  const pat = () => app.p.tracks[track].pats[sel[track]];

  const tabs = h('div.tracks', { role: 'group', label: 'Track' }, TRACKS.map((t) => h('button', { 'data-t': t, style: { '--c': `var(--${t})` }, onclick: () => { track = t; page = 0; render(); } }, TRACK_NAMES[t])));
  const pats = h('div.pats', { role: 'group', label: 'Pattern' }, PATS.map((n, i) => h('button', { label: `Pattern ${n}`, onclick: () => { sel[track] = i; page = 0; engine.launch(track, i, false); render(); } }, n)));
  const bars = h('div.bars', { role: 'group', label: 'Bar' });
  const soundBtn = h('button.chip', { onclick: pickSound });
  const labels = h('div.labels');
  const cellBox = h('div.cells');
  const noteBox = h('div.notes');
  const head = h('div.playhead');
  const pad = h('div.pad', { label: 'Beat grid' }, cellBox, noteBox, head);
  const tools = seg(TOOLS, tool, (v) => { tool = v; });
  const seventh = h('button.toggle', { onclick: () => app.edit(() => { const c = app.p.tracks.chords; c.seventh = !c.seventh; }) }, 'Jazzy 7ths');
  const octave = h('div.step', {}, h('button', { label: 'Octave down', onclick: () => shift(-1) }, icon('down')), h('span'), h('button', { label: 'Octave up', onclick: () => shift(1) }, icon('up')));

  const el = h('main.view.make', {},
    h('div.row', {}, tabs, pats, bars),
    h('div.gridbox', {}, labels, pad),
    h('div.row.tools', {}, soundBtn, tools, seventh, octave, h('div.spring'),
      h('button.chip', { onclick: () => { app.edit(() => { app.p.tracks[track].pats[sel[track]] = surprise(track); page = 0; }); } }, icon('dice'), 'Surprise me'),
      h('button.round', { label: 'Copy pattern', onclick: () => { clip = { track, pat: clone(pat()) }; toast(`Copied ${TRACK_NAMES[track]} ${PATS[sel[track]]}`); } }, icon('copy')),
      h('button.round', { label: 'Paste pattern', onclick: paste }, icon('paste')),
      h('button.round', { label: 'Clear pattern', onclick: () => { if (isEmpty(pat())) return; app.edit(() => { app.p.tracks[track].pats[sel[track]] = emptyPattern(track); page = 0; }); toast('Pattern cleared', 'Undo', app.undo); } }, icon('trash'))));

  function paste() {
    if (!clip) return toast('Copy a pattern first');
    if ((clip.track === 'drums') !== (track === 'drums')) return toast(clip.track === 'drums' ? 'Drum patterns only fit the drums' : 'That pattern does not fit the drums');
    app.edit(() => {
      const c = clone(clip.pat);
      if (c.notes) c.notes = c.notes.filter((n) => n.r < rowsFor(track));
      app.p.tracks[track].pats[sel[track]] = c;
      page = 0;
    });
  }
  function shift(d) { app.edit(() => { const t = app.p.tracks[track]; t.oct = Math.max(-2, Math.min(2, (t.oct || 0) + d)); }); audition(0); }

  function pickSound() {
    const isKit = track === 'drums';
    const list = isKit ? KITS : Object.fromEntries(Object.entries(SOUNDS[track]).map(([k, v]) => [k, v.name]));
    const key = isKit ? 'kit' : 'sound';
    sheet(isKit ? 'Pick a drum kit' : `Pick a ${TRACK_NAMES[track].toLowerCase()} sound`, () => {
      const box = h('div.picks', { style: { '--c': `var(--${track})` } }, Object.entries(list).map(([k, name]) => h('button', {
        'aria-pressed': String(app.p.tracks[track][key] === k),
        onclick: (e) => {
          app.edit(() => { app.p.tracks[track][key] = k; });
          for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
          if (!engine.playing) demo();
        },
      }, name)));
      return box;
    });
  }
  function demo() {
    const t = engine.ctx.currentTime + 0.02;
    if (track === 'drums') [0, 3, 1, 3].forEach((l, i) => engine.rack.drum(l, t + i * 0.16));
    else if (track === 'chords') engine.rack.note(track, 0, t, 0.9);
    else [0, 2, 4, 7].forEach((r, i) => engine.rack.note(track, r, t + i * 0.17, 0.15));
  }
  function audition(row) {
    if (engine.playing) return;
    const t = engine.ctx.currentTime;
    if (track === 'drums') engine.rack.drum(row, t); else engine.rack.note(track, row, t, 0.22);
  }

  function setLength(len) {
    app.edit(() => {
      const p = pat();
      const old = p.len;
      // A longer pattern starts as a repeat of what is there, ready to change.
      if (len > old) {
        if (p.grid) p.grid.forEach((r) => { for (let i = old; i < len; i++) r[i] = r[i % old]; });
        else { const base = p.notes; for (let o = old; o < len; o += old) p.notes = p.notes.concat(base.map((n) => ({ ...n, s: n.s + o }))); }
      } else if (p.grid) p.grid.forEach((r) => r.fill(0, len));
      else p.notes = p.notes.filter((n) => n.s < len).map((n) => ({ ...n, l: Math.min(n.l, len - n.s) }));
      p.len = len;
      page = Math.min(page, len / 16 - 1);
    });
  }

  // ---- drawing on the grid ----
  const active = new Map();
  const at = (e) => {
    const r = pad.getBoundingClientRect(), rows = rowsFor(track);
    return { c: Math.max(0, Math.min(15, Math.floor(((e.clientX - r.left) / r.width) * 16))), r: rows - 1 - Math.max(0, Math.min(rows - 1, Math.floor(((e.clientY - r.top) / r.height) * rows))) };
  };
  // Drum lanes read from the top down. Note rows read from low at the bottom to high at the top.
  const lane = (r) => rowsFor(track) - 1 - r;
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    const { c, r } = at(e), s = page * 16 + c, p = pat();
    if (track === 'drums') {
      const l = lane(r);
      if (l >= LANES.length && !engine.slotBuffers[l - LANES.length]) { app.go('sounds', l - LANES.length); return; }
      app.checkpoint();
      const v = p.grid[l][s] === tool ? 0 : tool;
      active.set(e.pointerId, { l, v });
      p.grid[l][s] = v;
      if (v) audition(l);
    } else {
      app.checkpoint();
      const old = noteAt(p, s, r);
      const note = old || addNote(p, s, r, 1);
      active.set(e.pointerId, { note, old: !!old, c0: c, moved: false });
      if (!old) audition(r);
    }
    paint();
  });
  pad.addEventListener('pointermove', (e) => {
    const a = active.get(e.pointerId);
    if (!a) return;
    const { c, r } = at(e), s = page * 16 + c, p = pat();
    if (track === 'drums') { if (lane(r) === a.l && p.grid[a.l][s] !== a.v) { p.grid[a.l][s] = a.v; paint(); } return; }
    if (c !== a.c0) a.moved = true;
    if (!a.moved) return;
    // Stop at the next note on the same row.
    const next = Math.min(p.len, ...p.notes.filter((n) => n.r === a.note.r && n.s > a.note.s).map((n) => n.s));
    const l = Math.max(1, Math.min(next, s + 1) - a.note.s);
    if (l !== a.note.l) { a.note.l = l; paint(); }
  });
  const end = (e) => {
    const a = active.get(e.pointerId);
    if (!a) return;
    active.delete(e.pointerId);
    if (a.old && !a.moved) { const p = pat(); p.notes = p.notes.filter((n) => n !== a.note); paint(); }
    app.changed();
  };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);

  function render() {
    lastStep = -1;
    el.style.setProperty('--c', `var(--${track})`);
    const rows = rowsFor(track);
    el.style.setProperty('--rows', rows);
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.t === track));
    const len = pat().len;
    page = Math.min(page, len / 16 - 1);
    bars.replaceChildren(...[
      ...Array.from({ length: len / 16 }, (_, i) => h('button', { label: `Bar ${i + 1}`, 'aria-pressed': String(i === page), onclick: () => { page = i; render(); } }, `${i + 1}`)),
      len < 64 && h('button.more', { label: 'Make it twice as long', onclick: () => setLength(len * 2) }, icon('plus')),
      len > 16 && h('button.more', { label: 'Make it half as long', onclick: () => setLength(len / 2) }, '−')].filter(Boolean));
    tools.hidden = track !== 'drums';
    seventh.hidden = track !== 'chords';
    octave.hidden = track === 'drums';
    if (track !== 'drums') { seventh.setAttribute('aria-pressed', String(app.p.tracks.chords.seventh)); octave.children[1].textContent = `Octave ${app.p.tracks[track].oct > 0 ? '+' : ''}${app.p.tracks[track].oct || 0}`; }
    soundBtn.textContent = track === 'drums' ? KITS[app.p.tracks.drums.kit] : SOUNDS[track][app.p.tracks[track].sound].name;

    labels.replaceChildren(...Array.from({ length: rows }, (_, i) => {
      const r = track === 'drums' ? i : rows - 1 - i;
      let text, cls = '';
      if (track === 'drums') { const own = r - LANES.length; text = own < 0 ? LANES[r] : app.slots[own]?.name || '+ My sound'; if (own >= 0) cls = '.own'; } else if (track === 'chords') text = chordName(app.p, r);
      else { const m = rowNotes(app.p, track, r)[0]; text = noteName(m); if (m % 12 === app.p.key) cls = '.home'; }
      return h(`button${cls}`, {
        onpointerdown: (e) => {
          e.preventDefault();
          if (track === 'drums') { const own = r - LANES.length; if (own >= 0 && !engine.slotBuffers[own]) return app.go('sounds', own); engine.rack.drum(r, engine.ctx.currentTime); } else engine.rack.note(track, r, engine.ctx.currentTime, 0.3);
        },
      }, text);
    }));
    cells = []; cols = Array.from({ length: 16 }, () => []);
    cellBox.replaceChildren(...Array.from({ length: rows * 16 }, (_, i) => {
      const c = h(`i${Math.floor((i % 16) / 4) % 2 ? '.alt' : ''}${track === 'drums' && i >= 16 * LANES.length ? '.own' : ''}`);
      cells.push(c); cols[i % 16].push(c);
      return c;
    }));
    paint();
    clips();
  }
  const MARK = ['', '', '', '2', '3', '4'];
  function paint() {
    const p = pat();
    if (track === 'drums') {
      noteBox.replaceChildren();
      cells.forEach((c, i) => {
        const v = p.grid[Math.floor(i / 16)][page * 16 + (i % 16)];
        if (c.v !== v) { c.v = v; c.classList.toggle('on', v > 0); c.classList.toggle('soft', v === 2); c.textContent = MARK[v]; }
      });
      return;
    }
    const rows = rowsFor(track), from = page * 16;
    noteBox.replaceChildren(...p.notes.filter((n) => n.s < from + 16 && n.s + n.l > from).map((n) => {
      const a = Math.max(0, n.s - from), b = Math.min(16, n.s + n.l - from);
      return h('i', { style: { left: `${a * 6.25}%`, width: `${(b - a) * 6.25}%`, top: `${((rows - 1 - n.r) / rows) * 100}%`, height: `${100 / rows}%` } });
    }));
  }
  function clips() {
    [...pats.children].forEach((b, i) => {
      b.setAttribute('aria-pressed', String(sel[track] === i));
      b.classList.toggle('playing', engine.playing && engine.clips[track] === i);
      b.classList.toggle('queued', engine.queued[track] === i);
      b.classList.toggle('empty', isEmpty(app.p.tracks[track].pats[i]));
    });
  }

  return {
    el, refresh: render, clips,
    recorded(t) { if (t === track) paint(); },
    show() { engine.clips[track] >= 0 && (sel[track] = engine.queued[track] >= 0 ? engine.queued[track] : engine.clips[track]); render(); },
    frame(now) {
      const same = now.clips[track] === sel[track];
      const s = engine.playing && same ? engine.localStep(track, null, now) : -1;
      if (s === lastStep) return;
      if (lastStep >= 0) for (const c of cols[lastStep % 16]) c.classList.remove('now');
      lastStep = s;
      const on = s >= 0 && Math.floor(s / 16) === page;
      head.hidden = !on;
      if (on) { head.style.transform = `translateX(${(s % 16) * 100}%)`; for (const c of cols[s % 16]) c.classList.add('now'); }
      const bar = s < 0 ? -1 : Math.floor(s / 16);
      [...bars.children].forEach((b, i) => b.classList.toggle('playing', i === bar));
    },
  };
}
