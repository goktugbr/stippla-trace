import type { Pt } from './types';
import { boxOf, dist, rdp, ringArea, segDist } from './geom';
export interface Shape { kind: 'line' | 'rect' | 'ellipse' | 'triangle'; pts: Pt[]; closed: boolean }
export const ellipse = (c: Pt, rx: number, ry: number, rot = 0, n = 72): Pt[] => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI, x = rx * Math.cos(a), y = ry * Math.sin(a); return [c[0] + x * Math.cos(rot) - y * Math.sin(rot), c[1] + x * Math.sin(rot) + y * Math.cos(rot)]; });
const snap = (a: number, step: number, tol: number) => { const r = Math.round(a / step) * step; return Math.abs(a - r) < tol ? r : a; };
const D = Math.PI / 180;

/** Elle çizilen çizgiyi düzgün şekle çevirir; benzemiyorsa null. */
export function recognise(xy: number[]): Shape | null {
  const n = xy.length / 2; if (n < 2) return null; const P: Pt[] = Array.from({ length: n }, (_, i) => [xy[2 * i], xy[2 * i + 1]]);
  let len = 0; for (let i = 1; i < n; i++) len += dist(P[i], P[i - 1]); const a = P[0], b = P[n - 1], gap = dist(a, b); if (len < 1e-6) return null;
  if (gap > len * 0.8) { const dev = Math.max(...P.map(p => segDist(p, a, b))); if (dev < gap * 0.12) { const r = snap(Math.atan2(b[1] - a[1], b[0] - a[0]), 90 * D, 4 * D); return { kind: 'line', pts: [a, [a[0] + gap * Math.cos(r), a[1] + gap * Math.sin(r)]], closed: false }; } return null; }
  if (gap > len * 0.18) return null;
  const bx = boxOf(xy), diag = Math.hypot(bx[2] - bx[0], bx[3] - bx[1]), A = Math.abs(ringArea(xy));
  // köşe sayısı: en uzak noktadan başlat ki başlangıç köşe gibi sayılmasın
  const c: Pt = [P.reduce((s, p) => s + p[0], 0) / n, P.reduce((s, p) => s + p[1], 0) / n]; let k = 0; P.forEach((p, i) => { if (dist(p, c) > dist(P[k], c)) k = i; });
  const loop = [...P.slice(k), ...P.slice(0, k), P[k]].flat(), q = rdp(loop, diag * 0.07); const V: Pt[] = []; for (let i = 0; i < q.length - 2; i += 2) V.push([q[i], q[i + 1]]);
  const dev = (R: Pt[]) => P.reduce((s, p) => s + Math.min(...R.map((v, i) => segDist(p, v, R[(i + 1) % R.length]))), 0) / n / diag;
  const cand: [number, Shape][] = [];
  // en küçük alanlı dikdörtgen
  let best = Infinity, rect: Pt[] = [], ang = 0, dims: Pt = [0, 0], mid: Pt = [0, 0];
  for (let d = 0; d < 90; d += 1) { const r = d * D, co = Math.cos(r), si = Math.sin(r); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of P) { const x = p[0] * co + p[1] * si, y = -p[0] * si + p[1] * co; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const s = (x1 - x0) * (y1 - y0); if (s < best) { best = s; ang = r; dims = [x1 - x0, y1 - y0]; const mx = (x0 + x1) / 2, my = (y0 + y1) / 2; mid = [mx * co - my * si, mx * si + my * co]; } }
  const box4 = (w: number, h: number, r: number): Pt[] => [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => [mid[0] + x / 2 * Math.cos(r) - y / 2 * Math.sin(r), mid[1] + x / 2 * Math.sin(r) + y / 2 * Math.cos(r)]);
  let r = snap(ang, 90 * D, 9 * D), [w, h] = dims; const shr = Math.min(1, Math.sqrt(A / (w * h)) * 1.02); if (Math.abs(w - h) / Math.max(w, h) < 0.08) w = h = (w + h) / 2;
  rect = box4(w * shr, h * shr, r); cand.push([dev(rect) * (V.length === 4 ? 0.7 : 1.15), { kind: 'rect', pts: rect, closed: true }]);
  let [ex, ey] = dims; const round = Math.abs(ex - ey) / Math.max(ex, ey) < 0.12; if (round) { ex = ey = (ex + ey) / 2; r = 0; }
  const el = ellipse(mid, ex / 2, ey / 2, r); cand.push([dev(el), { kind: 'ellipse', pts: el, closed: true }]);
  if (V.length === 3) cand.push([dev(V) * 0.7, { kind: 'triangle', pts: V, closed: true }]);
  cand.sort((x, y) => x[0] - y[0]); return cand[0][0] < 0.05 ? cand[0][1] : null;
}
/** Revizyon bulutu: dikdörtgen boyunca yaylar. */
export function cloud(a: Pt, b: Pt, arc: number): Pt[] {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]), C: Pt[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], o: Pt[] = [];
  C.forEach((p, i) => { const q = C[(i + 1) % 4], L = dist(p, q), n = Math.max(1, Math.round(L / arc)), u: Pt = [(q[0] - p[0]) / (L || 1), (q[1] - p[1]) / (L || 1)], r = L / n / 2; for (let k = 0; k < n; k++) { const c: Pt = [p[0] + u[0] * r * (2 * k + 1), p[1] + u[1] * r * (2 * k + 1)]; for (let t = 0; t < 8; t++) { const f = Math.PI * t / 8; o.push([c[0] - u[0] * r * Math.cos(f) + u[1] * r * Math.sin(f) * 0.8, c[1] - u[1] * r * Math.cos(f) - u[0] * r * Math.sin(f) * 0.8]); } } });
  return o;
}
