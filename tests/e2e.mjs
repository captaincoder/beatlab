// Drives the real app in Chromium and listens to what it plays. Run: npm run e2e
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('..', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (q, r) => {
  const path = normalize(new URL(q.url, 'http://x').pathname);
  try { const f = join(root, path === '/' ? 'index.html' : path); const d = await readFile(f); r.writeHead(200, { 'content-type': types[extname(f)] || 'text/plain' }).end(d); } catch { r.writeHead(404).end(); }
}).listen(0);
await new Promise((ok) => server.on('listening', ok));
const base = process.env.BASE_URL || `http://localhost:${server.address().port}/`; // BASE_URL tests a live site

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
let failed = 0;
const only = process.argv[2]; // part of a scene name, to run just that one
async function scene(name, fn) {
  if (only && !name.includes(only)) return;
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 740 }, hasTouch: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try {
    await page.goto(base);
    await page.click('.starters button >> nth=0');
    await page.waitForSelector('.app');
    await fn(page, ctx);
    assert.deepEqual(errors, []);
    console.log(`ok   ${name}`);
  } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.stack}`); }
  await ctx.close();
}
const ev = (page, fn, arg) => page.evaluate(fn, arg);
const go = (page, v) => page.click(`[data-v=${v}]`);
const loudness = (page, ms) => ev(page, async (t) => { let m = 0; const end = performance.now() + t; while (performance.now() < end) { m = Math.max(m, beatlab.engine.level); await new Promise((r) => setTimeout(r, 20)); } return m; }, ms);

await Promise.all([
  scene('every starter beat renders loud, clean and in time', async (page) => {
    const out = await ev(page, async () => {
      const { STARTERS, PATS } = await import('./js/project.js');
      const { renderLoop } = await import('./js/rack.js');
      const res = [];
      for (const s of STARTERS.slice(0, 5)) for (const i of [0, 1]) {
        const r = await renderLoop(s.build(), { drums: i, bass: i, chords: i, lead: i }, 4, 44100);
        let peak = 0, sum = 0, bad = 0; for (const v of r.channels[0]) { peak = Math.max(peak, Math.abs(v)); sum += v * v; if (!Number.isFinite(v)) bad++; }
        res.push({ name: s.name + PATS[i], peak, rms: Math.sqrt(sum / r.channels[0].length), bad, secs: r.channels[0].length / 44100, want: 960 / r.bpm });
      }
      return res;
    });
    for (const r of out) { assert.equal(r.bad, 0); assert.ok(r.peak <= 1 && r.peak > 0.4 && r.rms > 0.06, JSON.stringify(r)); assert.ok(Math.abs(r.secs - r.want) < 0.001); }
    console.log('     ' + out.map((r) => `${r.name} ${r.rms.toFixed(2)}`).join(', '));
  }),

  scene('clips launch on the next bar', async (page) => {
    await page.click('.transport');
    await page.waitForTimeout(400);
    await page.locator('.col >> nth=1').locator('.clip >> nth=1').dispatchEvent('pointerdown');
    assert.equal(await ev(page, () => beatlab.engine.queued.bass), 1);
    await page.waitForFunction(() => beatlab.engine.clips.bass === 1);
    assert.equal(await ev(page, () => beatlab.engine.clipStart.bass % 16), 0);
    await page.click('[aria-label="Mute Drums"]');
    assert.equal(await ev(page, () => beatlab.p.tracks.drums.mute), true);
  }),

  scene('drawing in the grid, undo, and note lengths', async (page) => {
    await go(page, 'make');
    const box = await page.locator('.pad').boundingBox();
    const cell = (c, r, rows) => [box.x + (box.width * (c + 0.5)) / 16, box.y + (box.height * (r + 0.5)) / rows];
    await page.mouse.click(...cell(1, 5, 12));
    assert.equal(await ev(page, () => beatlab.p.tracks.drums.pats[0].grid[5][1]), 1);
    await page.click('[aria-label=Undo]');
    assert.equal(await ev(page, () => beatlab.p.tracks.drums.pats[0].grid[5][1]), 0);
    await page.click('[aria-label=Redo]');
    assert.equal(await ev(page, () => beatlab.p.tracks.drums.pats[0].grid[5][1]), 1);
    await page.click('.make [data-t=lead]');
    await page.click('[aria-label="Pattern D"]');
    await page.mouse.move(...cell(2, 9, 10)); await page.mouse.down(); await page.mouse.move(...cell(5, 9, 10), { steps: 4 }); await page.mouse.up();
    assert.deepEqual(await ev(page, () => beatlab.p.tracks.lead.pats[3].notes), [{ s: 2, r: 0, l: 4 }]);
    await page.click('[aria-label="Make it twice as long"]');
    assert.equal(await ev(page, () => beatlab.p.tracks.lead.pats[3].notes.length), 2);
    await page.mouse.click(...cell(3, 9, 10));
    assert.equal(await ev(page, () => beatlab.p.tracks.lead.pats[3].notes.length), 1);
    for (const t of ['drums', 'bass', 'chords', 'lead']) { await page.click(`.make [data-t=${t}]`); await page.click('text=Surprise me'); }
  }),

  scene('record, title, reload, play back, delete and undo', async (page) => {
    await page.click('.transport');
    await page.waitForTimeout(700);
    await page.click('.record');
    await page.waitForTimeout(6500);
    await page.click('.record');
    assert.match(await page.inputValue('#song-title'), /^\w+ \w+$/);
    await page.fill('#song-title', 'My <b>first</b> song');
    await page.click('.sheet >> text=Save');
    await page.waitForSelector('.sheet', { state: 'detached' });
    const wav = await ev(page, async () => {
      const store = await import('./js/store.js'); const { decodeWav } = await import('./js/wav.js');
      const [s] = await store.all('songs'); const w = decodeWav(await store.get('audio', s.id));
      // Kick onsets: jumps in low-passed energy, measured every 4 ms.
      const x = w.channels[0], sr = w.sampleRate, hop = Math.round(sr * 0.004), e = []; let y = 0, m = 0;
      for (let i = 0; i < x.length; i++) { y += 0.012 * (x[i] / 32768 - y); m = Math.max(m, Math.abs(y)); if (i % hop === hop - 1) { e.push(m); m = 0; } }
      return { title: s.title, seconds: s.seconds, frames: w.frames / sr, peak: x.reduce((a, b) => Math.max(a, Math.abs(b)), 0) / 32768, offset: s.offset, e };
    });
    assert.equal(wav.title, 'My <b>first</b> song');
    assert.ok(wav.seconds > 6 && Math.abs(wav.frames - wav.seconds) < 0.01 && wav.peak > 0.3 && wav.peak <= 1, `${wav.seconds} ${wav.peak}`);
    // The beat repeats every 60/124 s, so the energy lines up with itself at that distance.
    const corr = (lag) => { let s = 0; const k = lag / 0.004, mean = wav.e.reduce((a, b) => a + b) / wav.e.length; for (let i = 0; i + k + 1 < wav.e.length; i++) s += (wav.e[i] - mean) * (wav.e[Math.round(i + k)] - mean); return s; };
    let best = 0, at = 0; for (let l = 0.35; l < 0.7; l += 0.004) if (corr(l) > best) { best = corr(l); at = l; }
    assert.ok(Math.abs(at - 60 / 124) < 0.006, `beat found every ${at.toFixed(3)} s`);

    await page.reload();
    await page.click('.go');
    await go(page, 'songs');
    assert.equal(await page.locator('article .what b').first().textContent(), 'My <b>first</b> song');
    await page.click('.playcover');
    await page.waitForFunction(() => document.querySelector('audio').currentTime > 0.5);
    await page.click('article >> text=Open beat');
    assert.equal(await page.locator('.beatname').textContent(), 'My <b>first</b> song');
    await go(page, 'songs');
    await page.click('[aria-label^="Delete My"]');
    await page.waitForSelector('text=No songs yet');
    await page.click('.toast button');
    await page.waitForSelector('article');
  }),

  scene('loop recording writes what is played', async (page) => {
    await go(page, 'play');
    await page.click('.play [data-t=lead]');
    await ev(page, () => { beatlab.p.tracks.lead.pats[0].notes = []; });
    await page.click('text=Loop record');
    await page.waitForTimeout(700);
    const b = await page.locator('.pads button >> nth=9').boundingBox();
    await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.waitForTimeout(420); await page.mouse.up();
    const n = await ev(page, () => beatlab.p.tracks.lead.pats[0].notes);
    assert.equal(n.length, 1); assert.ok(n[0].l >= 2 && n[0].l <= 5, JSON.stringify(n));
    await page.click('.seg >> text=1/16');
    await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    assert.ok((await ev(page, () => beatlab.p.tracks.lead.pats[0].notes.length)) >= 4);
    assert.equal(await ev(page, () => beatlab.engine.held.size), 0);
  }),

  scene('effects change the sound and always let go', async (page) => {
    await page.click('.transport');
    await page.waitForTimeout(1500);
    for (const fx of ['stutter8', 'stutter16', 'stutter32', 'reverse', 'gate', 'crush']) {
      await ev(page, (f) => beatlab.engine.hold(f, true), fx);
      const l = await loudness(page, 600);
      await ev(page, (f) => beatlab.engine.hold(f, false), fx);
      assert.ok(l > 0.1 && l <= 1, `${fx} ${l}`);
    }
    await ev(page, () => beatlab.engine.hold('stop', true));
    await page.waitForTimeout(1500);
    assert.ok((await loudness(page, 300)) < 0.02, 'tape stop goes silent');
    await ev(page, () => beatlab.engine.hold('stop', false));
    assert.ok((await loudness(page, 600)) > 0.2, 'and comes back');
    await ev(page, () => beatlab.engine.xy(0.5, 1));
    assert.ok((await loudness(page, 2500)) <= 1);
    await ev(page, () => { beatlab.engine.xy(0.5, 0); beatlab.engine.stop(); });
    await page.waitForTimeout(3500);
    assert.ok((await loudness(page, 300)) < 0.05, 'the echo dies away');
    for (const s of ['Riser', 'Boom', 'Air horn', 'Laser']) { await page.click(`.shot >> text=${s}`); }
    assert.ok((await loudness(page, 400)) > 0.1);
  }),

  scene('turntables play, scratch and match beats', async (page) => {
    await go(page, 'decks');
    await page.waitForFunction(() => beatlab.engine.decks.every((d) => d.item));
    const deck = page.locator('.deck >> nth=0');
    await deck.locator('.big').click();
    await page.waitForTimeout(1500);
    const p1 = await ev(page, () => beatlab.engine.decks[0].pos);
    assert.ok(p1 > 1 && p1 < 2, `deck moved to ${p1}`);
    const b = await deck.locator('.platter').boundingBox();
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2, r = b.width * 0.35;
    await page.mouse.move(cx + r, cy); await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(cx + r * Math.cos(-i * 0.13), cy + r * Math.sin(-i * 0.13)); await page.waitForTimeout(16); }
    await page.waitForTimeout(120);
    const p2 = await ev(page, () => beatlab.engine.decks[0].pos);
    assert.ok(p2 < p1 + 0.2 && p2 > p1 - 0.8, `scratched back from ${p1} to ${p2}`);
    await page.waitForTimeout(200);
    assert.ok(Math.abs((await ev(page, () => beatlab.engine.decks[0].pos)) - p2) < 0.02, 'a held record stands still');
    await page.mouse.up();
    // Now a different beat on the other deck.
    const two = page.locator('.deck >> nth=1');
    await two.locator('text=Load').click();
    await page.click('.picks >> text="Trap bounce"');
    await page.waitForFunction(() => beatlab.engine.decks[1].item.name === 'Trap bounce');
    await two.locator('.big').click();
    await page.waitForTimeout(500);
    await two.locator('text=Match beat').click();
    await page.waitForTimeout(700);
    const gap = await ev(page, () => { const [a, c] = beatlab.engine.decks; const beat = (d) => ((d.pos + (beatlab.engine.ctx.currentTime - d.t) * d.rate) * d.item.bpm) / 60; return { rate: c.rate, gap: (((beat(a) - beat(c)) % 1) + 1.5) % 1 - 0.5 }; });
    assert.ok(Math.abs(gap.rate - 124 / 140) < 0.001 && Math.abs(gap.gap) < 0.06, JSON.stringify(gap));
    await two.locator('.cue >> nth=0').click();
    assert.ok(await ev(page, () => beatlab.engine.decks[1].cues[0] > 0));
  }),

  scene('his own sound goes from microphone to pad to beat', async (page) => {
    await go(page, 'sounds');
    await page.click('.recbig'); await page.waitForTimeout(1600); await page.click('.recbig');
    await page.waitForSelector('.editor:not([hidden])');
    await page.fill('#sound-name', 'Beep'); await page.press('#sound-name', 'Enter');
    await page.click('text=Backwards');
    await page.waitForTimeout(600);
    await go(page, 'make');
    assert.equal(await page.locator('.labels .own').first().textContent(), 'Beep');
    const box = await page.locator('.pad').boundingBox();
    await page.mouse.click(box.x + 10, box.y + (box.height * 8.5) / 12);
    assert.equal(await ev(page, () => beatlab.p.tracks.drums.pats[0].grid[8][0]), 1);
    await page.waitForTimeout(900);
    await page.reload(); await page.click('.go');
    await page.waitForFunction(() => beatlab.slots[0]?.name === 'Beep' && beatlab.slots[0].reverse && beatlab.engine.slotBuffers[0]);
  }),

  scene('opens without the internet', async (page, ctx) => {
    await ev(page, () => navigator.serviceWorker.ready);
    await page.waitForTimeout(500);
    await ctx.setOffline(true);
    await page.reload();
    await page.click('.go');
    await page.waitForSelector('.app');
    await page.click('.transport');
    assert.ok((await loudness(page, 800)) > 0.2);
    await ctx.setOffline(false);
  }),
]);
await browser.close();
server.close();
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
