// Small building blocks for the screens.
import { clamp } from './theory.js';

/** h('button.big', { onclick }, 'Text', child) makes an element. Text is never read as HTML. */
export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (name === 'button') el.type = 'button';
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'style') for (const [a, b] of Object.entries(v)) a.startsWith('--') ? el.style.setProperty(a, b) : (el.style[a] = b);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'label') el.setAttribute('aria-label', v);
    else if (k in el && !k.includes('-')) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

const ICONS = {
  play: '<path d="M7 4.5v15l13-7.5z" fill="currentColor" stroke="none"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none"/>',
  pause: '<path d="M7 5h3.5v14H7zM13.500 5H17v14h-3.500z" fill="currentColor" stroke="none"/>',
  rec: '<circle cx="12" cy="12" r="7" fill="currentColor" stroke="none"/>',
  live: '<rect x="3" y="3" width="7.500" height="7.500" rx="2"/><rect x="13.500" y="3" width="7.500" height="7.500" rx="2" fill="currentColor"/><rect x="3" y="13.500" width="7.500" height="7.500" rx="2" fill="currentColor"/><rect x="13.500" y="13.500" width="7.500" height="7.500" rx="2"/>',
  make: '<path d="M3 6h5M11 6h10M3 12h11M17 12h4M3 18h3M9 18h12" stroke-width="3.500"/>',
  keys: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/><path d="M9 4v8.500M15 4v8.500" stroke-width="4.500"/>',
  decks: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.500" fill="currentColor"/><path d="M12 6a6 6 0 0 1 6 6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
  songs: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  undo: '<path d="M8 4 3.500 8.500 8 13M4 8.500h10a6 6 0 0 1 0 12h-4"/>',
  redo: '<path d="m16 4 4.500 4.500L16 13M20 8.500H10a6 6 0 0 0 0 12h4"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><g fill="currentColor" stroke="none"><circle cx="8.500" cy="8.500" r="1.600"/><circle cx="15.500" cy="8.500" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="8.500" cy="15.500" r="1.600"/><circle cx="15.500" cy="15.500" r="1.600"/></g>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13"/>',
  share: '<path d="M12 15V3.500M7.500 7.500 12 3l4.500 4.500M6 11H4.500v9.500h15V11H18"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  paste: '<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 3h6v4H9zM12 11v6M9.500 14.500 12 17l2.500-2.500"/>',
  pen: '<path d="m4 20 1-4L16.500 4.500l3 3L8 19z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  load: '<path d="M12 3v11M7.500 10 12 14.500 16.500 10M4 18.500h16"/>',
};
export function icon(name) {
  const s = document.createElement('span');
  s.className = 'icon';
  s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return s;
}

/** A row of choices where one is on. */
export function seg(options, value, onpick, props = {}) {
  const el = h('div.seg', { role: 'group', ...props });
  const set = (v) => { for (const b of el.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); };
  for (const [v, text, label] of options) el.append(h('button', { 'data-v': v, label, onclick: () => { set(v); onpick(v); } }, text));
  set(value);
  el.set = set;
  return el;
}

/** A slider made for fingers. Drag anywhere on it. A double tap puts it back to `home`. */
export function fader({ label, value, min = 0, max = 1, home, vertical, format, onchange, color }) {
  const fill = h('i'), read = h('b'), name = h('span', {}, label);
  const el = h(`div.fader${vertical ? '.vert' : ''}`, { tabIndex: 0, role: 'slider', label, 'aria-valuemin': min, 'aria-valuemax': max, 'aria-orientation': vertical ? 'vertical' : 'horizontal', style: color ? { '--c': color } : {} }, fill, name, read);
  let v = value, last = 0;
  const draw = () => {
    const u = (v - min) / (max - min);
    el.style.setProperty('--u', u);
    if (min < 0) { fill.style.setProperty('--from', Math.min(u, 0.5)); fill.style.setProperty('--size', Math.abs(u - 0.5)); }
    read.textContent = format ? format(v) : `${Math.round(u * 100)}`;
    el.setAttribute('aria-valuenow', v.toFixed(2));
    el.setAttribute('aria-valuetext', read.textContent);
  };
  if (min < 0) el.classList.add('both');
  const set = (x, tell = true) => { v = clamp(x, min, max); draw(); if (tell) onchange(v); };
  let from = null;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    if (home !== undefined && e.timeStamp - last < 300) { set(home); last = 0; from = null; return; }
    last = e.timeStamp;
    from = { p: vertical ? e.clientY : e.clientX, v };
  });
  el.addEventListener('pointermove', (e) => {
    if (!from || !el.hasPointerCapture(e.pointerId)) return;
    const r = el.getBoundingClientRect();
    const d = vertical ? (from.p - e.clientY) / r.height : (e.clientX - from.p) / r.width;
    let x = from.v + d * (max - min);
    if (home !== undefined && Math.abs(x - home) < (max - min) * 0.02) x = home;
    set(x);
  });
  el.addEventListener('lostpointercapture', () => { from = null; });
  el.addEventListener('keydown', (e) => {
    const k = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (k) { e.preventDefault(); set(v + (k * (max - min)) / 20); }
  });
  el.set = (x) => { if (!from) set(x, false); };
  draw();
  return el;
}

/** Calls down when a finger lands and up when it leaves, even if it slides off. */
export function holdable(el, down, up) {
  const ids = new Set();
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ }
    ids.add(e.pointerId); el.classList.add('down'); down(e);
  });
  const end = (e) => { if (ids.delete(e.pointerId)) { if (!ids.size) el.classList.remove('down'); up?.(e); } };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
  el.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); el.classList.add('down'); down(e); } });
  el.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { el.classList.remove('down'); up?.(e); } });
  return el;
}

/** A panel over the screen. Returns a function that closes it. */
export function sheet(title, build, { onclose, wide } = {}) {
  const before = document.activeElement;
  const close = () => { if (!wrap.isConnected) return; wrap.remove(); document.removeEventListener('keydown', esc); onclose?.(); before?.focus?.({ preventScroll: true }); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const body = h('div.sheet-body');
  const box = h(`section.sheet${wide ? '.wide' : ''}`, { role: 'dialog', 'aria-modal': 'true', label: title },
    h('header', {}, h('h2', {}, title), h('button.round', { label: 'Close', onclick: close }, icon('close'))), body);
  const wrap = h('div.shade', { onpointerdown: (e) => { if (e.target === wrap) close(); } }, box);
  body.append(...[build(close)].flat(Infinity).filter(Boolean));
  document.body.append(wrap);
  document.addEventListener('keydown', esc);
  (body.querySelector('[autofocus]') || box.querySelector('button')).focus({ preventScroll: true });
  return close;
}

let toastTimer;
export function toast(text, action, fn) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = h('div.toast', { role: 'status' }, h('span', {}, text), action && h('button', { onclick: () => { el.remove(); fn(); } }, action));
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), action === 'Undo' ? 7000 : 3600);
}

export function drawWave(canvas, data, color, from = 0, to = 1) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = canvas.clientWidth, ht = canvas.clientHeight;
  if (!w || !ht) return;
  canvas.width = w * dpr; canvas.height = ht * dpr;
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  const n = data.length, bw = w / n;
  data.forEach((v, i) => {
    const u = (i + 0.5) / n, len = Math.max(2, Math.min(1, v) * ht * 0.92);
    g.globalAlpha = u < from || u > to ? 0.25 : 1;
    g.fillStyle = color;
    g.fillRect(i * bw, (ht - len) / 2, Math.max(1, bw - 1), len);
  });
}
