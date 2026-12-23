import { describe, expect, it } from 'vitest';
import { table } from '../src/i18n';
import { fmtArea, fmtLen, fmtScale, parseLen, setNumLang } from '../src/units';
import { flood, toRegion } from '../src/region';
import { area, labelPoint, inside, transform, wallRings } from '../src/geom';
import { cut, mkStroke } from '../src/tools';
import { recognise } from '../src/shapes';
import { pack, unpack } from '../src/io';
import { newLayer, newPage, Store } from '../src/store';
import { toDxf, toPdf } from '../src/export';
import { hatchSegs } from '../src/hatch';
import { STENCILS } from '../src/stencils';
import { PDFDocument } from 'pdf-lib';
import { readFileSync } from 'node:fs';
import type { El } from '../src/types';

const pen = { nib: 'tech' as const, color: '#1d1d1f', w: 0.25, o: 1, dash: 'solid' as const };
const make = (...els: El[]) => { const s = new Store(), P = newPage('1', 420, 297); P.layers = [{ ...newLayer('Duvar/1'), els }]; s.open({ v: 1, unit: 'm', pages: [P] }, new Map(), null, ''); return s; };

describe('birim', () => {
  it('uzunluk okur', () => { setNumLang('en-GB'); for (const [s, u, mm] of [['3,5', 'm', 3500], ['3.5 m', 'cm', 3500], ['350', 'cm', 3500], ["12'6\"", 'ft', 3810], ["12'-6 1/2\"", 'ft', 3822.7], ['5\'', 'ft', 1524], ['35cm', 'm', 350]] as const) expect(parseLen(s, u)).toBeCloseTo(mm, 3); for (const s of ['', 'abc', '-3', '0', '1.2.3']) expect(parseLen(s, 'm')).toBeNull(); });
  it('yazar', () => { expect(fmtLen(3500, 'm')).toBe('3.50 m'); expect(fmtLen(3822.7, 'ft')).toBe("12'-6 1/2\""); expect(fmtArea(20e6, 'm')).toBe('20.00 m²'); expect(fmtScale(50)).toBe('1:50'); setNumLang('de'); expect(fmtLen(3500, 'm')).toBe('3,50 m'); setNumLang('en-GB'); });
});
it('her metnin üç dili var', () => { for (const [k, v] of Object.entries(table)) { expect(v.length, k).toBe(3); v.forEach(x => expect(x.trim(), k).not.toBe('')); } });
it('her şablonun adı var', () => { for (const s of STENCILS) expect(table, s.id).toHaveProperty(s.id); });

describe('alan', () => {
  const W = 400, H = 300, room = (gap = 0) => { const w = new Uint8Array(W * H); const b = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) w[y * W + x] = 1; }; b(50, 50, 350, 52); b(50, 248, 350, 250); b(50, 50, 52, 250); b(348, 50, 350, 250); for (let y = 100; y < 100 + gap; y++) w[y * W + 348] = w[y * W + 349] = 0; return w; };
  it('kapalı oda %1 içinde', () => { const f = flood(room(), W, H, 200, 150, 0)!; expect(f.leaked).toBe(false); expect(area(toRegion(f.mask, W, H, false, false)!.rings) / (296 * 196)).toBeCloseTo(1, 2); });
  it('boşluk kapanır, büyük boşluk sızar', () => { expect(flood(room(10), W, H, 200, 150, 0)!.leaked).toBe(true); const f = flood(room(10), W, H, 200, 150, 14)!; expect(f.leaked).toBe(false); expect(area(toRegion(f.mask, W, H, false, false)!.rings) / (296 * 196)).toBeCloseTo(1, 1); expect(flood(room(40), W, H, 200, 150, 14)!.leaked).toBe(true); });
  it('etiket alanın içinde', () => { const L = [[0, 0, 100, 0, 100, 10, 10, 10, 10, 100, 0, 100]], p = labelPoint(L); expect(inside(L, p[0], p[1])).toBe(true); });
});
it('silgi çizgiyi böler', () => { const s = mkStroke([0, 0, .5, 100, 0, .5], pen, false), r = cut(s, [50, -5], [50, 5], 5); expect(r.length).toBe(2); expect(r[0].pts.at(-3)).toBeGreaterThan(43); expect(r[1].pts[0]).toBeLessThan(57); });
it('şekil tanır', () => { const c: number[] = []; for (let i = 0; i <= 40; i++) c.push(50 + 30 * Math.cos(i / 40 * 6.283) + Math.sin(i), 50 + 30 * Math.sin(i / 40 * 6.283)); expect(recognise(c)?.kind).toBe('ellipse'); const l: number[] = []; for (let i = 0; i <= 30; i++) l.push(i * 3, Math.sin(i) * 0.6); expect(recognise(l)?.kind).toBe('line'); const q: number[] = []; for (const [x, y, u, v] of [[0, 0, 60, 0], [60, 0, 60, 40], [60, 40, 0, 40], [0, 40, 0, 1]]) for (let i = 0; i < 12; i++) q.push(x + (u - x) * i / 12 + Math.sin(i) * 0.4, y + (v - y) * i / 12); expect(recognise(q)?.kind).toBe('rect'); });
it('kapalı duvar iki halka verir', () => { const r = wallRings([[0, 0], [80, 0], [80, 50], [0, 50]], 2, true); expect(area(r)).toBeCloseTo(82 * 52 - 78 * 48, 3); });
it('tarama alanın içinde kalır', () => { const r = [[0, 0, 40, 0, 40, 30, 0, 30], [10, 10, 20, 10, 20, 20, 10, 20]], h = hatchSegs(r, 'diagonal', 1); expect(h.length).toBeGreaterThan(40); for (let i = 0; i < h.length; i += 4) expect(inside(r, (h[i] + h[i + 2]) / 2, (h[i + 1] + h[i + 3]) / 2)).toBe(true); });
it('geri alma ve kaydırıcı birleşmesi', () => { const s = make(), d = s.doc; s.setPage({ baseO: .5 }, 'x'); s.setPage({ baseO: .4 }, 'x'); s.undo(); expect(s.doc).toBe(d); s.redo(); expect(s.P.baseO).toBe(.4); });
it('dosya gidiş dönüş', async () => { const s = make(mkStroke([1, 2, .5, 3.33333333, 4, .7], pen, true), { t: 'img', id: 'i', asset: 'a1', m: [1, 0, 0, 1, 0, 0], w: 5, h: 5 }); s.assets.set('a1', { mime: 'image/png', data: new Uint8Array([1, 2, 3]) }); s.assets.set('bos', { mime: 'image/png', data: new Uint8Array([9]) }); const r = unpack(await pack(s.doc, s.assets)); expect(r.doc.pages[0].layers[0].els.length).toBe(2); expect([...r.assets.keys()]).toEqual(['a1']); expect([...r.assets.get('a1')!.data]).toEqual([1, 2, 3]); expect(() => unpack(new Uint8Array([1, 2]))).toThrow(); });
it('DXF gerçek ölçüde', () => { const s = make(mkStroke([10, 10, .5, 90, 10, .5], pen, false)), t = toDxf(s.doc, s.P); expect(t).toContain('Duvar_1'); expect(t).toContain('9000'); expect(t).toContain(String((297 - 10) * 100)); });
it('PDF ölçekli', async () => { const s = make(mkStroke([10, 10, .5, 90, 10, .5], pen, false), { t: 'text', id: 't', x: 10, y: 20, rot: 0, size: 3, color: '#000000', text: 'Şırğı' }), font = new Uint8Array(readFileSync('public/Inter_400Regular.ttf')); const a = (await PDFDocument.load(await toPdf(s.doc, s.doc.pages, s.assets, font))).getPage(0).getSize(); expect(a.width / 72 * 25.4).toBeCloseTo(420, 2); const b = (await PDFDocument.load(await toPdf(s.doc, s.doc.pages, s.assets, font, { scale: 200 }))).getPage(0).getSize(); expect(b.width / 72 * 25.4).toBeCloseTo(210, 2); const c = (await PDFDocument.load(await toPdf(s.doc, s.doc.pages, s.assets, font, { sheet: [841, 594] }))).getPage(0).getSize(); expect(c.width / 72 * 25.4).toBeCloseTo(841, 2); });
it('döndürme uzunluğu korur', () => { const s = transform(mkStroke([0, 0, .5, 10, 0, .5], pen, false), [0, 1, -1, 0, 5, 5]); expect(s.t === 'stroke' && s.pts.map(v => +v.toFixed(6))).toEqual([5, 5, .5, 5, 15, .5]); });
