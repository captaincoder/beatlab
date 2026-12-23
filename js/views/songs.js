// Songs: his recordings with their titles, and the beats behind them.
import { h, icon, sheet, toast } from '../ui.js';
import { mmss, randomTitle, KEYS, SCALES } from '../theory.js';
import { STARTERS, clone, uid } from '../project.js';
import * as store from '../store.js';

const HUES = ['drums', 'bass', 'chords', 'lead', 'sounds'];
/** Every song gets its own cover, drawn from its id. */
export function cover(id) {
  let s = 7; for (const c of id) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const a = Math.floor(r() * 5), b = (a + 1 + Math.floor(r() * 4)) % 5;
  const el = h('div.cover', { 'aria-hidden': 'true', style: { background: `var(--${HUES[a]})`, '--c': `var(--${HUES[b]})` } });
  const kind = Math.floor(r() * 3);
  let svg = '';
  if (kind === 0) for (let i = 0; i < 16; i++) { if (r() > 0.45) svg += `<rect x="${(i % 4) * 25 + 4}" y="${Math.floor(i / 4) * 25 + 4}" width="17" height="17" rx="4"/>`; }
  else if (kind === 1) { const cx = 20 + r() * 60, cy = 20 + r() * 60; for (let i = 4; i > 0; i--) svg += `<circle cx="${cx}" cy="${cy}" r="${i * 17}" fill="none" stroke="currentColor" stroke-width="7"/>`; } else for (let i = 0; i < 7; i++) { const t = 15 + r() * 75; svg += `<rect x="${i * 14 + 3}" y="${(100 - t) / 2}" width="8" height="${t}" rx="4"/>`; }
  el.innerHTML = `<svg viewBox="0 0 100 100" fill="currentColor">${svg}</svg>`;
  return el;
}

export function titleSheet(app, song, fresh) {
  const input = h('input.name.big', { id: 'song-title', value: song.title, maxLength: 40, label: 'Song title', autocomplete: 'off', enterKeyHint: 'done', onkeydown: (e) => { if (e.key === 'Enter') save(); } });
  let close;
  async function save() {
    song.title = input.value.trim() || song.title;
    await store.put('songs', song.id, song);
    close(); app.view.refresh();
    if (fresh) toast(`“${song.title}” is in your songs`, 'Go there', () => app.go('songs'));
  }
  close = sheet(fresh ? 'Name your song' : 'Rename', () => [
    h('div.naming', {}, cover(song.id), h('div', {}, input, h('p', {}, `${mmss(song.seconds)} long, ${song.bpm} BPM`))),
    h('div.row', {},
      h('button.chip', { onclick: () => { input.value = randomTitle(); } }, icon('dice'), 'Random name'),
      fresh && h('button.chip', { onclick: () => app.playSong(song) }, icon('play'), 'Listen'),
      h('div.spring'),
      fresh && h('button.chip', { onclick: async () => { app.stopSong(); close(); await app.dropSong(song); } }, icon('trash'), 'Throw away'),
      h('button.chip.main', { onclick: save }, 'Save'))]);
}

export function songsView(app) {
  let tab = 'songs';
  const box = h('div.list');
  const tabs = h('div.tracks', { role: 'group', label: 'Show', style: { '--c': 'var(--cream)' } }, [['songs', 'My songs'], ['beats', 'My beats']].map(([k, n]) => h('button', { 'data-t': k, onclick: () => { tab = k; render(); } }, n)));
  const el = h('main.view.songs', {}, h('div.row', {}, tabs, h('div.spring'), h('button.chip.main', { onclick: () => newBeat(app) }, icon('plus'), 'New beat')), box);
  const when = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  async function render() {
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.t === tab));
    const want = tab;
    const items = (await store.all(tab)).sort((a, b) => (b.created || b.updated) - (a.created || a.updated));
    if (want !== tab) return;
    if (!items.length) { box.replaceChildren(h('div.none', {}, h('h2', {}, 'No songs yet'), h('p', {}, 'Press the red button at the top while you play. When you stop, you name it and it lands here.'))); return; }
    box.replaceChildren(...items.map(tab === 'songs' ? song : beat));
    mark();
  }
  function song(s) {
    return h('article', { 'data-id': s.id },
      h('button.playcover', { label: `Play ${s.title}`, onclick: () => app.playSong(s) }, cover(s.id), icon('play')),
      h('div.what', {}, h('b', {}, s.title), h('span', {}, `${mmss(s.seconds)}, ${s.bpm} BPM, ${when(s.created)}`)),
      h('button.round', { label: `Rename ${s.title}`, onclick: () => titleSheet(app, s) }, icon('pen')),
      s.beat && h('button.chip', { label: `Open the beat from ${s.title}`, onclick: () => { app.openBeat({ ...clone(s.beat), id: uid(), name: s.title }); app.go('live'); toast('Here is the beat from that song. Change anything'); } }, 'Open beat'),
      h('button.round', { label: `Share ${s.title}`, onclick: () => app.shareSong(s) }, icon('share')),
      h('button.round', { label: `Delete ${s.title}`, onclick: () => app.dropSong(s) }, icon('trash')));
  }
  function beat(b) {
    const open = b.id === app.p.id;
    return h(`article${open ? '.open' : ''}`, {},
      h('button.playcover', { label: `Open ${b.name}`, onclick: () => { app.openBeat(b); app.go('live'); } }, cover(b.id)),
      h('div.what', {}, h('b', {}, b.name), h('span', {}, `${b.bpm} BPM, ${KEYS[b.key]} ${SCALES[b.scale].name.toLowerCase()}${open ? ', open now' : `, ${when(b.updated)}`}`)),
      h('button.chip', { label: `Copy ${b.name}`, onclick: async () => { const c = { ...clone(open ? app.p : b), id: uid(), name: `${b.name} 2`.slice(0, 40), updated: Date.now() }; await store.put('beats', c.id, c); render(); } }, icon('copy'), 'Copy'),
      h('button.chip', { label: `Open ${b.name}`, onclick: () => { app.openBeat(b); app.go('live'); } }, 'Open'),
      h('button.round', { label: `Delete ${b.name}`, disabled: open, onclick: async () => { await store.del('beats', b.id); render(); toast(`Deleted “${b.name}”`, 'Undo', async () => { await store.put('beats', b.id, b); render(); }); } }, icon('trash')));
  }
  function mark() { for (const a of box.children) if (a.dataset?.id) a.classList.toggle('open', app.nowPlaying?.id === a.dataset.id); }
  return { el, refresh: render, show: render, clips() {}, frame() {}, mark };
}

export function newBeat(app) {
  sheet('Start a new beat', (close) => h('div.starters', {}, STARTERS.map((s, i) => h('button', {
    style: { '--c': `var(--${HUES[i % 5]})` },
    onclick: () => { const p = s.build(); p.slots = [...app.p.slots]; close(); app.openBeat(p); app.go(s.id === 'blank' ? 'make' : 'live'); },
  }, h('b', {}, s.name), h('span', {}, s.about)))), { wide: true });
}
