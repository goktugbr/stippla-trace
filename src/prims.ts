// Her öğe burada temel çizgilere/alanlara açılır; ekran, PDF ve DXF aynı listeyi kullanır.
import type { Dash, Dim, El, Pt, Stroke, Unit } from './types';
import { area, boxOf, dist, ringLen, unite, wallRings, type Box } from './geom';
import { hatchSegs } from './hatch';
import { fmtArea, fmtLen, numLang } from './units';

export type Prim =
  | { k: 'line'; p: number[]; smooth: boolean; closed: boolean; w: number; c: string; o: number; dash: Dash; mul?: boolean }
  /** centre: DXF'te alan yerine yazılacak eksen */
  | { k: 'poly'; r: number[][]; c: string; o: number; nz?: boolean; grain?: boolean; centre?: number[]; w?: number; solid?: boolean }
  | { k: 'segs'; s: number[]; w: number; c: string; o: number }
  | { k: 'text'; x: number; y: number; rot: number; size: number; c: string; text: string; align: 'l' | 'c'; halo?: boolean }
  | { k: 'img'; asset: string; m: [number, number, number, number, number, number]; w: number; h: number };

export const DASHES: Record<Dash, number[]> = { solid: [], dash: [3, 1.5], dot: [0.01, 1.2], center: [8, 1.5, 1, 1.5] };
export const LINE_H = 1.35;

export const strokeXY = (e: Stroke) => { const o: number[] = []; for (let i = 0; i < e.pts.length; i += 3) o.push(e.pts[i], e.pts[i + 1]); return o; };
/** Yumuşak çizgiyi kısa doğrulara açar (orta noktalardan ikinci derece eğri). */
export function flatten(p: number[], closed = false): number[] {
  const n = p.length / 2; if (n < 3) return p;
  const o = [p[0], p[1]]; let x = p[0], y = p[1];
  for (let i = 1; i < n - 1; i++) {
    const last = i === n - 2, ex = last ? p[2 * n - 2] : (p[2 * i] + p[2 * i + 2]) / 2, ey = last ? p[2 * n - 1] : (p[2 * i + 1] + p[2 * i + 3]) / 2;
    for (let s = 1; s <= 4; s++) { const t = s / 4, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; o.push(a * x + b * p[2 * i] + c * ex, a * y + b * p[2 * i + 1] + c * ey); }
    x = ex; y = ey;
  }
  if (closed) o.push(p[0], p[1]);
  return o;
}
/** Basınca göre değişen kalınlıkta dış hat. Halkalar aynı yönde sarılır, "nonzero" ile doldurulur. */
export function outline(pts: number[], w: number): number[][] {
  const n = pts.length / 3, rad = (p: number) => Math.max(0.02, w * (0.25 + p * 1.1) / 2);
  const circle = (x: number, y: number, r: number) => { const o: number[] = []; for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * Math.PI; o.push(x + r * Math.cos(a), y + r * Math.sin(a)); } return o; };
  if (n === 1) return [circle(pts[0], pts[1], rad(pts[2]))];
  // eğriyi basınçla birlikte aç
  let q: number[] = pts;
  if (n > 2) {
    const xy: number[] = [], pr: number[] = [];
    for (let i = 0; i < pts.length; i += 3) { xy.push(pts[i], pts[i + 1]); pr.push(pts[i + 2]); }
    const f = flatten(xy); q = [];
    for (let i = 0; i < f.length / 2; i++) { const u = Math.min(n - 1, i === 0 ? 0 : 0.5 + (i - 1) / 4 * (n - 1) / Math.max(1, n - 2)), a = Math.floor(u), b = Math.min(n - 1, a + 1); q.push(f[2 * i], f[2 * i + 1], pr[a] + (pr[b] - pr[a]) * (u - a)); }
  }
  const m = q.length / 3, L: number[] = [], R: number[] = [], out: number[][] = []; let px = 0, py = 0;
  for (let i = 0; i < m; i++) {
    const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1);
    let dx = q[3 * b] - q[3 * a], dy = q[3 * b + 1] - q[3 * a + 1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const x = q[3 * i], y = q[3 * i + 1], r = rad(q[3 * i + 2]);
    if (i === 0 || i === m - 1 || dx * px + dy * py < 0.6) out.push(circle(x, y, r));
    // daire artı yönde; sol kenar geri, sağ kenar ileri gidince dış hat da artı yönde olur
    L.push(x + dy * r, y - dx * r); R.push(y + dx * r, x - dy * r); px = dx; py = dy;
  }
  out.push([...L, ...R.reverse()]);
  return out;
}

/** Ölçü geometrisi: taban ekseni, kesişim noktaları, metinler. */
export function dimGeo(d: Dim, scale: number, unit: Unit) {
  const p = d.pts;
  if (d.kind === 'ang') {
    const [c, a, b] = p; const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]); let sw = Math.atan2(b[1] - c[1], b[0] - c[0]) - a0;
    while (sw > Math.PI) sw -= 2 * Math.PI; while (sw < -Math.PI) sw += 2 * Math.PI;
    const r = d.off, arc: number[] = []; for (let i = 0; i <= 32; i++) { const t = a0 + sw * i / 32; arc.push(c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)); }
    const mid = a0 + sw / 2;
    return { ang: true as const, arc, c, ends: [a0, a0 + sw], r, at: [c[0] + (r + d.size) * Math.cos(mid), c[1] + (r + d.size) * Math.sin(mid)] as Pt, text: d.text[0] ?? `${(Math.abs(sw) * 180 / Math.PI).toLocaleString(numLang, { maximumFractionDigits: 1 })}°` };
  }
  const l = dist(p[0], p[1]) || 1;
  let u: Pt = d.dir === 'h' ? [1, 0] : d.dir === 'v' ? [0, 1] : [(p[1][0] - p[0][0]) / l, (p[1][1] - p[0][1]) / l];
  const nrm: Pt = [-u[1], u[0]], o: Pt = [p[0][0] + nrm[0] * d.off, p[0][1] + nrm[1] * d.off];
  const q = p.map(v => { const t = (v[0] - o[0]) * u[0] + (v[1] - o[1]) * u[1]; return [o[0] + u[0] * t, o[1] + u[1] * t] as Pt; });
  let rot = Math.atan2(u[1], u[0]); if (rot > Math.PI / 2 + 1e-6 || rot <= -Math.PI / 2 + 1e-6) rot += rot > 0 ? -Math.PI : Math.PI;
  const up: Pt = [Math.sin(rot), -Math.cos(rot)];
  const texts = q.slice(1).map((b, i) => { const a = q[i]; return { at: [(a[0] + b[0]) / 2 + up[0] * d.size * 0.8, (a[1] + b[1]) / 2 + up[1] * d.size * 0.8] as Pt, text: d.text[i] ?? fmtLen(dist(a, b) * scale, unit, false) }; });
  return { ang: false as const, q, u, nrm, rot, texts };
}
const dimPrims = (d: Dim, S: number, U: Unit): Prim[] => {
  const W = Math.max(0.13, d.size * 0.06), line = (p: number[], w = W): Prim => ({ k: 'line', p, smooth: false, closed: false, w, c: d.color, o: 1, dash: 'solid' });
  const g = dimGeo(d, S, U), txt = (at: Pt, text: string, rot: number): Prim => ({ k: 'text', x: at[0], y: at[1], rot, size: d.size, c: d.color, text, align: 'c', halo: true });
  if (g.ang) return [line(g.arc), ...g.ends.map(a => line([g.c[0], g.c[1], g.c[0] + (g.r + 2) * Math.cos(a), g.c[1] + (g.r + 2) * Math.sin(a)])), txt(g.at, g.text, 0)];
  const out: Prim[] = [], a = g.q.reduce((m, v) => (v[0] - m[0]) * g.u[0] + (v[1] - m[1]) * g.u[1] < 0 ? v : m), b = g.q.reduce((m, v) => (v[0] - m[0]) * g.u[0] + (v[1] - m[1]) * g.u[1] > 0 ? v : m);
  out.push(line([a[0] - g.u[0] * 1.2, a[1] - g.u[1] * 1.2, b[0] + g.u[0] * 1.2, b[1] + g.u[1] * 1.2]));
  g.q.forEach((v, i) => {
    const s = d.pts[i], L = dist(s, v), k: Pt = L ? [(v[0] - s[0]) / L, (v[1] - s[1]) / L] : [0, 0];
    if (L > 1.5) out.push(line([s[0] + k[0], s[1] + k[1], v[0] + k[0] * 1.2, v[1] + k[1] * 1.2]));
    const t: Pt = [(g.u[0] - g.nrm[0]) * 0.7, (g.u[1] - g.nrm[1]) * 0.7];
    out.push(line([v[0] - t[0], v[1] - t[1], v[0] + t[0], v[1] + t[1]], W * 2.2));
  });
  g.texts.forEach(t => out.push(txt(t.at, t.text, g.rot)));
  return out;
};

export function explode(e: El, S: number, U: Unit): Prim[] {
  switch (e.t) {
    case 'stroke': {
      const varies = !e.closed && e.dash === 'solid' && (e.nib === 'pencil' || (e.nib === 'tech' && e.pts.some((v, i) => i % 3 === 2 && v !== 0.5)));
      if (varies) return [{ k: 'poly', r: outline(e.pts, e.w), c: e.color, o: e.o, nz: true, grain: e.nib === 'pencil', centre: e.smooth ? flatten(strokeXY(e)) : strokeXY(e), w: e.w }];
      return [{ k: 'line', p: strokeXY(e), smooth: e.smooth, closed: !!e.closed, w: e.w, c: e.color, o: e.o, dash: e.dash, mul: e.nib === 'highlight' }];
    }
    case 'lines': return [...(e.mask ? [{ k: 'poly', r: [e.mask], c: '#ffffff', o: 1, solid: true } as Prim] : []), ...e.lines.map(p => ({ k: 'line', p, smooth: false, closed: false, w: e.w, c: e.color, o: 1, dash: 'solid' }) as Prim)];
    case 'wall': { const r = wallRings(e.pts, e.th, e.closed); return [...(e.fill && r.length ? [{ k: 'poly', r, c: e.fill, o: 1, solid: true } as Prim] : []), ...r.map(p => ({ k: 'line', p, smooth: false, closed: true, w: e.w, c: e.color, o: 1, dash: 'solid' }) as Prim)]; }
    case 'dim': return dimPrims(e, S, U);
    case 'fill': {
      const out: Prim[] = [e.hatch ? { k: 'segs', s: hatchSegs(e.rings, e.hatch, e.hs), w: 0.13, c: e.color, o: e.o } : { k: 'poly', r: e.rings, c: e.color, o: e.o, solid: true }];
      if (e.label) { const a = fmtArea(area(e.rings) * S * S, U), t = e.name ? [e.name, a] : [a]; t.forEach((text, i) => out.push({ k: 'text', x: e.lp[0], y: e.lp[1] + (i - (t.length - 1) / 2) * e.size * LINE_H, rot: 0, size: e.size, c: '#1d1d1f', text, align: 'c', halo: true })); }
      return out;
    }
    case 'text': return e.text.split('\n').map((text, i) => ({ k: 'text', x: e.x - Math.sin(e.rot) * (i + 0.5) * e.size * LINE_H, y: e.y + Math.cos(e.rot) * (i + 0.5) * e.size * LINE_H, rot: e.rot, size: e.size, c: e.color, text, align: 'l' }));
    case 'img': return [{ k: 'img', asset: e.asset, m: e.m, w: e.w, h: e.h }];
  }
}
export const perimeter = (rings: number[][]) => ringLen(rings[0]);

export function elBox(e: El): Box {
  switch (e.t) {
    case 'stroke': { const b = boxOf(e.pts, 3), w = e.w; return [b[0] - w, b[1] - w, b[2] + w, b[3] + w]; }
    case 'lines': return e.lines.map(l => boxOf(l)).reduce(unite);
    case 'wall': return wallRings(e.pts, e.th, e.closed).map(r => boxOf(r)).reduce(unite, boxOf(e.pts.flat()));
    case 'fill': return boxOf(e.rings[0]);
    case 'text': { const L = e.text.split('\n'), w = Math.max(...L.map(l => l.length), 1) * e.size * 0.6, h = L.length * e.size * LINE_H, c = Math.cos(e.rot), s = Math.sin(e.rot); return boxOf([[0, 0], [w, 0], [w, h], [0, h]].flatMap(([x, y]) => [e.x + x * c - y * s, e.y + x * s + y * c])); }
    case 'img': return boxOf([[0, 0], [e.w, 0], [e.w, e.h], [0, e.h]].flatMap(([x, y]) => [e.m[0] * x + e.m[2] * y + e.m[4], e.m[1] * x + e.m[3] * y + e.m[5]]));
    case 'dim': { let b = boxOf(e.pts.flat()); for (const p of dimPrims(e, 1, 'mm')) if (p.k === 'line') b = unite(b, boxOf(p.p)); else if (p.k === 'text') b = unite(b, [p.x - e.size * 2, p.y - e.size, p.x + e.size * 2, p.y + e.size]); return b; }
  }
}
const boxes = new WeakMap<El, Box>();
export const box = (e: El): Box => { let b = boxes.get(e); if (!b) boxes.set(e, b = elBox(e)); return b; };
