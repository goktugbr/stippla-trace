// Uçtan uca deneme: `npx vite` çalışırken `node e2e/run.mjs [çıktı klasörü]`.
import { chromium } from 'playwright-core';
import { PDFDocument, rgb } from 'pdf-lib';
import { writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const out = process.argv[2] ?? '/tmp/shots'; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1400, height: 860 }, acceptDownloads: true }); const errs = []; p.on('pageerror', e => errs.push(e.stack)); p.on('console', m => m.type() === 'error' && !m.text().includes('404') && errs.push(m.text()));
const shot = n => p.screenshot({ path: `${out}/${n}.png` }), st = f => p.evaluate(f), wait = ms => p.waitForTimeout(ms);
const V = (x, y) => p.evaluate(([x, y]) => { const v = window.trace.ed.v, r = document.querySelector('.stage').getBoundingClientRect(), q = v.toView([x, y]); return [q[0] + r.left, q[1] + r.top]; }, [x, y]);
const click = async (x, y, o) => { const q = await V(x, y); await wait(380); await p.mouse.move(...q); await p.mouse.click(...q, o); };
const drag = async (...pts) => { const q = []; for (const a of pts) q.push(await V(...a)); await wait(380); await p.mouse.move(...q[0]); await p.mouse.down(); for (const a of q.slice(1)) await p.mouse.move(...a, { steps: 8 }); await p.mouse.up(); };
const els = () => st(() => window.trace.s.P.layers.flatMap(l => l.els)), ok = n => console.log('ok', n);
// 1:50 plan: 5 × 4 m oda = 100 × 80 mm
const d = await PDFDocument.create(), K = 72 / 25.4; for (let i = 0; i < 2; i++) { const g = d.addPage([297 * K, 210 * K]); g.drawRectangle({ x: 50 * K, y: 60 * K, width: 100 * K, height: 80 * K, borderColor: rgb(0, 0, 0), borderWidth: 0.7 }); g.drawText('PLAN ' + (i + 1), { x: 60 * K, y: 180 * K, size: 20 }); }
writeFileSync(`${out}/plan.pdf`, await d.save());
await p.goto('http://localhost:5199/'); await p.waitForSelector('.home');
const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('.card:nth-child(2)')]); await fc.setFiles(`${out}/plan.pdf`); await p.waitForSelector('.work'); await wait(900);
assert.equal(await st(() => window.trace.s.doc.pages.length), 2); await shot('pdf'); ok('pdf');
// iki noktadan ölçek
await p.click('.pill.warn'); await p.getByText('Measure a known length').click(); await click(50, 70); await p.mouse.move(...await V(100, 70)); await click(150, 70.2); await p.waitForSelector('dialog'); await p.keyboard.type('5.00'); await wait(100); await shot('scale'); await p.keyboard.press('Enter'); await wait(200);
const sc = await st(() => window.trace.s.P.scale); assert.equal(sc, 50, 'ölçek ' + sc); assert.equal(await st(() => window.trace.s.doc.pages[1].scale), 50); ok('scale');
// alan
await p.keyboard.press('f'); await click(80, 100); await wait(900); let f = (await els()).find(e => e.t === 'fill'); assert(f); const A = r => Math.abs(r.reduce((a, _, i) => i % 2 ? a : a + r[i] * r[(i + 3) % r.length] - r[(i + 2) % r.length] * r[i + 1], 0) / 2), m2 = A(f.rings[0]) * sc * sc / 1e6; assert(Math.abs(m2 / 20 - 1) < 0.01, 'alan ' + m2); ok('area ' + m2.toFixed(3));
await click(200, 30); await wait(500); assert.equal((await els()).length, 1, 'açık alan doldurulmamalı'); ok('leak');
// tarama
await p.click('.opts .pill'); await wait(100); await shot('hatch'); await p.getByText('Brick').click(); await p.keyboard.press('w'); await drag([170, 60], [230, 60]); await p.keyboard.press('Enter'); await p.keyboard.press('Escape');
// geri al / yinele
let n = (await els()).length; await p.keyboard.press('Control+z'); assert.equal((await els()).length, n - 1); await p.keyboard.press('Control+y'); assert.equal((await els()).length, n); ok('undo');
// kalem, silgi
await p.keyboard.press('2'); await drag([170, 90], [200, 95], [260, 90]); n = (await els()).length; await p.keyboard.press('e'); await drag([215, 80], [215, 105]); assert.equal((await els()).length, n + 1, 'silgi çizgiyi ikiye bölmeli'); ok('eraser');
// beklet → düzgün şekil
await p.keyboard.press('2'); { const q = []; for (let i = 0; i <= 24; i++) { const a = i / 24 * 2 * Math.PI; q.push(await V(220 + 18 * Math.cos(a) + 0.6 * Math.sin(5 * a), 130 + 18 * Math.sin(a))); } await wait(400); await p.mouse.move(...q[0]); await p.mouse.down(); for (const a of q) await p.mouse.move(...a, { steps: 2 }); await wait(700); await p.mouse.up(); const e = (await els()).at(-1); assert(e.closed, 'daire kapanmalı'); ok('hold'); }
// seçim: taşı, büyüt, çoğalt, sil
await p.keyboard.press('v'); await drag([195, 105], [250, 105], [250, 158], [190, 158], [195, 105]); assert.equal(await st(() => window.trace.s.sel.size), 1); await shot('select'); await drag([202, 130], [222, 140]); let e = (await els()).at(-1); assert(Math.abs(e.pts[0] - 258) < 1.5, 'taşıma ' + e.pts[0]); n = (await els()).length; await p.keyboard.press('Control+d'); assert.equal((await els()).length, n + 1); await p.keyboard.press('Delete'); assert.equal((await els()).length, n); ok('select');
// kopyala yapıştır
await click(240, 158); await p.keyboard.press('Control+c'); await p.keyboard.press('Control+v'); await wait(150); assert.equal((await els()).length, n + 1, 'yapıştır'); await p.keyboard.press('Control+z'); ok('clipboard');
// zincir ölçü, açı, çizgi, metin
await p.keyboard.press('d'); await p.getByText('Chain', { exact: true }).click(); await click(50, 150); await click(90, 150); await click(90, 160); await click(150, 150); await p.keyboard.press('Enter'); e = (await els()).at(-1); assert.equal(e.pts.length, 3); await p.getByText('Angle', { exact: true }).click(); await click(170, 190); await click(200, 190); await click(170, 170); await click(182, 178); assert.equal((await els()).at(-1).kind, 'ang'); await p.getByText('Single', { exact: true }).click();
await p.keyboard.press('t'); await click(60, 175); await p.keyboard.type('Işık çğşöü ß'); await p.keyboard.press('Control+Enter'); assert.equal((await els()).at(-1).text, 'Işık çğşöü ß'); ok('dim, text');
await p.keyboard.press('v'); const at = await V(62, 175); await wait(400); await p.mouse.dblclick(...at); await wait(100); assert.equal(await p.locator('.tedit').count(), 1); await p.keyboard.press('End'); await p.keyboard.type('!'); await p.keyboard.press('Control+Enter'); assert((await els()).some(e => e.text === 'Işık çğşöü ß!')); await p.keyboard.press('Escape'); ok('text edit');
// mahal listesi
await p.keyboard.press('f'); await p.click('[aria-label="Room schedule"]'); await p.fill('.rooms input', 'Salon'); await shot('rooms'); await p.getByText('Insert on page').click(); await wait(200); assert((await els()).some(e => e.t === 'text' && e.text === 'Salon')); ok('rooms'); await p.keyboard.press('Escape');
// katmanlar
await p.click('[aria-label="New tracing sheet"]'); assert.equal(await st(() => window.trace.s.P.layers.length), 2); await p.click('[aria-label="New group"]'); await p.click('[aria-label="Lock: Layer 2"]'); await p.keyboard.press('2'); n = (await els()).length; await drag([20, 20], [40, 40]); assert.equal((await els()).length, n, 'kilitli katman'); await p.click('[aria-label="Unlock: Layer 2"]'); await wait(200); await p.keyboard.press('r'); await wait(200); await shot('layers'); await p.keyboard.press('r'); ok('layers');
// kaydırıcı tek geri alma adımı
await wait(150); const u0 = await st(() => window.trace.s.undoS.length); { const r = await p.locator('.props input[type=range]').first().boundingBox(); await p.mouse.move(r.x + r.width - 8, r.y + 9); await p.mouse.down(); await p.mouse.move(r.x + 60, r.y + 9, { steps: 9 }); await p.mouse.up(); } assert.equal(await st(() => window.trace.s.undoS.length), u0 + 1); await p.keyboard.press('Control+z'); ok('slider');
// menüler
await p.click('[aria-label="Drawing aids"]'); await wait(100); await shot('aids'); await p.keyboard.press('Escape'); await p.click('[aria-label="Pages"]'); await wait(700); await shot('pages'); await p.keyboard.press('Escape'); await p.keyboard.press('2'); await p.click('[aria-label="Pen settings"]'); await wait(100); await shot('pen'); await p.keyboard.press('Escape');
// dışa aktarma ve kaydetme
for (const [t, x] of [['PDF', 'pdf'], ['PNG', 'png'], ['DXF', 'dxf']]) { await p.keyboard.press('Control+e'); await p.waitForSelector('dialog'); await p.locator('dialog .segment button', { hasText: t }).first().click(); if (t === 'PDF') await shot('export'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('dialog .primary')]); await dl.saveAs(`${out}/out.${x}`); ok(x); }
{ const [dl] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Control+s')]); await dl.saveAs(`${out}/out.stptrace`); await wait(200); assert.equal(await st(() => window.trace.s.dirty), false); const same = await st(async () => { const { s, pack, unpack } = window.trace, r = unpack(await pack(s.doc, s.assets)); return r.doc.pages.length === s.doc.pages.length && r.assets.size === s.assets.size && JSON.stringify(r.doc.pages[0].layers.map(l => l.els.length)) === JSON.stringify(s.doc.pages[0].layers.map(l => l.els.length)); }); assert(same); ok('save'); }
// ayarlar: koyu + dil
await p.click('[aria-label="Settings"]'); await p.getByText('Dark', { exact: true }).click(); await p.getByText('Türkçe').click(); await wait(300); await shot('settings-tr'); await p.keyboard.press('Escape'); await wait(300); await shot('dark-tr'); await p.click('[aria-label="Ayarlar"]'); await p.getByText('Deutsch').click(); await wait(200); await p.keyboard.press('Escape'); await wait(200); await p.keyboard.press('f'); await wait(200); await shot('dark-de'); await p.keyboard.press('Control+z'); await p.click('[aria-label="Startseite"]'); await p.waitForSelector('dialog'); await p.getByText('Nicht sichern').click(); await p.waitForSelector('.home'); await wait(200); await shot('home-de'); ok('settings');
await p.getByText('Neue Skizze…').click(); await wait(150); await shot('new-de'); await p.keyboard.press('Escape');
assert.deepEqual(errs, []); await b.close(); console.log('hepsi geçti');
