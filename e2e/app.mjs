// Kurulu uygulamayı dener. Önce: STIPPLA_WINDOW="x,y,g,y" ve WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 ile aç.
// node e2e/app.mjs <çıktı klasörü>
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
const out = resolve(process.argv[2]); mkdirSync(out, { recursive: true });
const b = await chromium.connectOverCDP('http://127.0.0.1:9333'), p = b.contexts()[0].pages()[0]; const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.waitForSelector('.home'); console.log(await p.evaluate(() => ({ url: location.href, dpr: devicePixelRatio, w: innerWidth, h: innerHeight, want: 'STIPPLA_WINDOW boyutuyla karşılaştır', theme: document.documentElement.dataset.theme, lang: document.documentElement.lang, fonts: document.fonts.check('20px Inter') })));
await p.locator('dialog button[value=no]').click({ timeout: 1500 }).catch(() => { });
await p.screenshot({ path: join(out, 'app-home.png') }); await p.click('.card'); await p.waitForSelector('.work'); await p.waitForTimeout(300);
const file = join(out, 'Deneme çğş.stptrace');
const io = await p.evaluate(async file => { const { s, ed, pack, writePath, readPath, recovery, unpack } = window.trace; s.add({ t: 'stroke', id: 'k', pts: [10, 10, .3, 60, 30, .8, 120, 20, .4], nib: 'tech', color: '#1d1d1f', w: .5, o: 1, dash: 'solid', smooth: true }); const z = await pack(s.doc, s.assets); await writePath(file, z); const r = await readPath(file); await recovery.write(z); const q = await recovery.read(); await recovery.clear(); let bad = 'izin verdi'; try { await writePath(file.replace('.stptrace', '.exe'), z); } catch (e) { bad = String(e); } return { n: r.name, same: r.data.length === z.length && q.length === z.length, els: unpack(r.data).doc.pages[0].layers[0].els.length, bad }; }, file);
console.log(io); assert(io.same && io.els === 1 && io.bad === 'type'); assert(statSync(file).size > 100);
await p.screenshot({ path: join(out, 'app-work.png') });
console.log(await p.evaluate(async () => {
  const { s, ed, pack, unpack } = window.trace, els = []; let q = 5; const R = () => (q = q * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 20000; i++) { const pts = []; let x = R() * 400, y = R() * 280, a = R() * 6; for (let k = 0; k < 24; k++) { pts.push(x, y, .3 + .4 * R()); a += (R() - .5); x += Math.cos(a) * 1.5; y += Math.sin(a) * 1.5; } els.push({ t: 'stroke', id: 'x' + i, pts, nib: i % 3 ? 'tech' : 'pencil', color: '#1d1d1f', w: .25, o: 1, dash: 'solid', smooth: true }); }
  const wait = async () => { const t = performance.now(); do await new Promise(r => requestAnimationFrame(r)); while (ed.v.busy); return Math.round(performance.now() - t); };
  s.add(...els); await new Promise(r => setTimeout(r, 50)); const first = await wait();
  const L = s.L; s.setPage({ layers: [...s.P.layers, { ...L, id: 'top', name: 'top', els: [] }] }); s.goLayer('top');
  // çizerken kare süresi
  const fr = async (n, f) => { const d = []; let l = performance.now(); for (let i = 0; i < n; i++) { f(i); await new Promise(r => requestAnimationFrame(r)); const t = performance.now(); d.push(t - l); l = t; } d.sort((a, b) => a - b); return { med: +d[n >> 1].toFixed(1), p95: +d[Math.floor(n * .95)].toFixed(1), max: +d[n - 1].toFixed(1) }; };
  const T = ed.tools.pen, e = (x, y) => ({ p: ed.v.toPage(x, y), v: [x, y], pressure: .5, pen: true, shift: false, alt: false, ctrl: false }); T.down(e(200, 200)); const draw = await fr(200, i => T.move(e(200 + i * 4, 200 + 40 * Math.sin(i / 9)))); const t0 = performance.now(); T.up(e(1000, 200)); await wait(); const commit = Math.round(performance.now() - t0);
  const pan = await fr(120, i => ed.v.setM([...ed.v.m.slice(0, 4), ed.v.m[4] + 2, ed.v.m[5] + 1])); await new Promise(r => setTimeout(r, 80)); const settle = await wait();
  const zoom = await fr(100, i => ed.v.zoomAt(600, 400, 1.01)); await new Promise(r => setTimeout(r, 80)); const settle2 = await wait();
  s.goLayer(L.id); ed.setTool('eraser'); const er = ed.tools.eraser; er.down(e(400, 300)); const erase = await fr(100, i => er.move(e(400 + i * 3, 300))); er.up();
  const t1 = performance.now(), z0 = pack(s.doc, s.assets), tS = performance.now(), z = await z0, t2 = performance.now(); unpack(z); const t3 = performance.now();
  return { packBlock: Math.round(tS - t1), first, draw, commit, pan, settle, zoom, settle2, erase, pack: Math.round(t2 - t1), unpack: Math.round(t3 - t2), mb: +(z.length / 1e6).toFixed(1) };
}));
await p.screenshot({ path: join(out, 'app-20000.png') }); assert.deepEqual(errs, []); console.log('uygulama denemesi geçti'); await b.close();
