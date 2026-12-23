// Live: launch clips, mix, and play effects.
import { h, icon, fader, holdable } from '../ui.js';
import { MIX, PATS, TRACKS, TRACK_NAMES, isEmpty } from '../project.js';
import { HITS_FX } from '../drums.js';

const HOLDS = [['stutter8', 'Stutter'], ['stutter16', 'Fast stutter'], ['stutter32', 'Buzz'], ['reverse', 'Reverse'], ['gate', 'Chop'], ['crush', 'Crush'], ['stop', 'Tape stop']];

export function liveView(app) {
  const { engine } = app;
  const pads = {};
  const cols = TRACKS.map((t) => {
    pads[t] = PATS.map((n, i) => h('button.clip', { onpointerdown: (e) => { e.preventDefault(); tap(t, i); }, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(t, i); } } }, h('b', {}, n), h('span.minimap')));
    return h('div.col', { style: { '--c': `var(--${t})` } }, h('h3', {}, TRACK_NAMES[t]), pads[t]);
  });
  function tap(t, i) {
    const on = engine.playing && (engine.queued[t] ?? engine.clips[t]) === i;
    if (!on) app.sel[t] = i;
    engine.launch(t, on ? -1 : i);
  }
  const scenes = h('div.col.scenes', {}, h('h3', {}, 'All'), PATS.map((n, i) => h('button.clip', { label: `Play row ${n} on every track`, onpointerdown: (e) => { e.preventDefault(); scene(i); }, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); scene(i); } } }, icon('play'))));
  function scene(i) {
    const was = engine.playing;
    // An empty clip in the row leaves that track silent.
    for (const t of TRACKS) { const empty = isEmpty(app.p.tracks[t].pats[i]); engine.launch(t, empty ? -1 : i, false); if (!empty) app.sel[t] = i; }
    if (!was) engine.play();
  }

  const strips = {};
  const mixer = h('div.mixer', {}, MIX.map((t) => {
    const m = () => app.p.tracks[t];
    const set = (k) => (v) => { m()[k] = v; engine.rack.applyMix(); app.saveSoon(); };
    const mute = h('button.mute', { label: `Mute ${TRACK_NAMES[t]}`, onclick: () => { m().mute = !m().mute; engine.rack.applyMix(); app.saveSoon(); draw(); } }, 'Mute');
    const s = (strips[t] = {
      mute,
      vol: fader({ label: 'Volume', value: 0, onchange: set('vol'), vertical: true, home: 0.75, color: `var(--${t})` }),
      echo: fader({ label: 'Echo', value: 0, onchange: set('echo'), home: 0, color: `var(--${t})` }),
      verb: fader({ label: 'Space', value: 0, onchange: set('verb'), home: 0, color: `var(--${t})` }),
    });
    return h('div.strip', { style: { '--c': `var(--${t})` } }, s.vol, h('div', {}, h('h3', {}, t === 'sounds' ? 'Sounds' : TRACK_NAMES[t]), s.echo, s.verb, mute));
  }));

  const dot = h('i.dot');
  const xy = h('div.xy', { label: 'Sweep pad' }, h('span.t', {}, 'More echo'), h('span.l', {}, 'Muffled'), h('span.r', {}, 'Thin'), dot);
  const moveXY = (e) => {
    const r = xy.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    dot.style.left = `${x * 100}%`; dot.style.top = `${(1 - y) * 100}%`;
    engine.xy(x, y);
  };
  const letGo = () => { dot.style.left = '50%'; dot.style.top = '100%'; engine.xy(0.5, 0); };
  holdable(xy, moveXY, letGo);
  xy.addEventListener('pointermove', (e) => { if (xy.classList.contains('down')) moveXY(e); });
  letGoLater();
  function letGoLater() { dot.style.left = '50%'; dot.style.top = '100%'; }

  const fx = h('div.fx', {}, HOLDS.map(([k, name]) => holdable(h('button.hold', {}, name), () => engine.hold(k, true), () => engine.hold(k, false))));
  const shots = h('div.shots', {}, Object.entries(HITS_FX).map(([k, name]) => holdable(h('button.shot', {}, name), () => engine.hit(k))));

  const el = h('main.view.live', {},
    h('div.clips', {}, cols, scenes), mixer,
    h('div.perform', {}, xy, h('p.hint', {}, 'Hold for an effect'), fx, h('p.hint', {}, 'Tap for a big moment'), shots));

  /** A tiny picture of what is in each clip. */
  function mini(t, p) {
    const n = 16, out = Array(n).fill(0);
    if (p.grid) p.grid.forEach((r) => { for (let i = 0; i < p.len; i++) if (r[i]) out[Math.floor((i / p.len) * n)] += 0.3; });
    else for (const x of p.notes) for (let i = x.s; i < x.s + x.l; i++) out[Math.floor((i / p.len) * n)] = 0.25 + (x.r / 10) * 0.75;
    return out.map((v) => h('i', { style: { height: `${Math.min(1, v) * 100}%` } }));
  }
  function draw() {
    for (const t of TRACKS) pads[t].forEach((b, i) => {
      const p = app.p.tracks[t].pats[i];
      b.classList.toggle('empty', isEmpty(p));
      b.setAttribute('aria-label', `${TRACK_NAMES[t]} ${PATS[i]}${isEmpty(p) ? ', empty' : ''}`);
      b.lastChild.replaceChildren(...mini(t, p));
    });
    for (const t of MIX) { const m = app.p.tracks[t], s = strips[t]; s.vol.set(m.vol); s.echo.set(m.echo); s.verb.set(m.verb); s.mute.setAttribute('aria-pressed', String(m.mute)); s.mute.textContent = m.mute ? 'Muted' : 'Mute'; }
    clips();
  }
  function clips() {
    for (const t of TRACKS) pads[t].forEach((b, i) => {
      const on = engine.clips[t] === i, q = engine.queued[t];
      b.classList.toggle('playing', on && engine.playing);
      b.classList.toggle('armed', on && !engine.playing);
      b.classList.toggle('queued', q === i);
      b.classList.toggle('ending', on && engine.playing && q !== undefined && q !== i);
      b.setAttribute('aria-pressed', String(on));
    });
  }
  let last = -1;
  return {
    el, refresh: draw, clips, show: draw, recorded: draw,
    frame(now) {
      if (now.step === last) return;
      last = now.step;
      for (const t of TRACKS) {
        const s = engine.localStep(t, null, now), i = now.clips[t];
        if (s < 0) continue;
        const len = app.p.tracks[t].pats[i].len;
        pads[t][i].style.setProperty('--u', (s + 1) / len);
        const beat = now.step % 4 === 0;
        pads[t][i].classList.toggle('beat', beat);
      }
    },
  };
}
