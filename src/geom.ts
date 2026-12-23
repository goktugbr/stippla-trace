import type { El, Mat, Pt } from './types';

export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mul = (a: Mat, b: Mat): Mat => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
export const inv = (m: Mat): Mat => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
export const ap = (m: Mat, x: number, y: number): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const about = (c: Pt, m: Mat): Mat => mul([1, 0, 0, 1, c[0], c[1]], mul(m, [1, 0, 0, 1, -c[0], -c[1]]));
export const rotM = (r: number): Mat => [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
export const segDist = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
export const project = (p: Pt, a: Pt, u: Pt): Pt => { const t = (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]; return [a[0] + u[0] * t, a[1] + u[1] * t]; };
/** Yönü en yakın adıma yuvarlar, uzunluğu korur. */
export const snapAngle = (a: Pt, b: Pt, step: number, base = 0): Pt => {
  const l = dist(a, b); if (!l || !step) return b;
  const r = Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) - base) / step) * step + base;
  const u: Pt = [Math.cos(r), Math.sin(r)];
  return project(b, a, u);
};

/** Ramer-Douglas-Peucker; `k` nokta başına sayı adedi. */
export function rdp(p: number[], eps: number, k = 2): number[] {
  const n = p.length / k; if (n < 3) return p.slice();
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const st: number[] = [0, n - 1];
  while (st.length) {
    const b = st.pop()!, a = st.pop()!; let m = 0, mi = -1;
    const A: Pt = [p[a * k], p[a * k + 1]], B: Pt = [p[b * k], p[b * k + 1]];
    for (let i = a + 1; i < b; i++) { const d = segDist([p[i * k], p[i * k + 1]], A, B); if (d > m) { m = d; mi = i; } }
    if (m > eps) { keep[mi] = 1; st.push(a, mi, mi, b); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) for (let j = 0; j < k; j++) out.push(p[i * k + j]);
  return out;
}

export const ringArea = (r: number[]) => { let s = 0; for (let i = 0, n = r.length; i < n; i += 2) { const j = (i + 2) % n; s += r[i] * r[j + 1] - r[j] * r[i + 1]; } return s / 2; };
export const ringLen = (r: number[], closed = true) => { let s = 0; for (let i = 0; i < r.length - (closed ? 0 : 2); i += 2) { const j = (i + 2) % r.length; s += Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]); } return s; };
/** İlk halka dış sınır, kalanlar delik. */
export const area = (rings: number[][]) => rings.reduce((s, r, i) => s + (i ? -1 : 1) * Math.abs(ringArea(r)), 0);
export const inside = (rings: number[][], x: number, y: number) => {
  let c = false;
  for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
    if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
};
/** Etiket için içeride, kenarlardan uzak bir nokta. */
export function labelPoint(rings: number[][]): Pt {
  const b = boxOf(rings[0]); let best: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], bd = -1;
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
    const x = b[0] + (b[2] - b[0]) * i / 16, y = b[1] + (b[3] - b[1]) * j / 16;
    if (!inside(rings, x, y)) continue;
    let d = Infinity;
    for (const r of rings) for (let k = 0; k < r.length; k += 2) { const n = (k + 2) % r.length; d = Math.min(d, segDist([x, y], [r[k], r[k + 1]], [r[n], r[n + 1]])); if (d <= bd) break; }
    if (d > bd) { bd = d; best = [x, y]; }
  }
  return best;
}

export type Box = [number, number, number, number];
export const boxOf = (p: number[], k = 2): Box => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < p.length; i += k) { a = Math.min(a, p[i]); b = Math.min(b, p[i + 1]); c = Math.max(c, p[i]); d = Math.max(d, p[i + 1]); } return [a, b, c, d]; };
export const unite = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
export const hits = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

/** Kalın eksenin iki yanı: gönyeli köşelerle kapalı halka(lar). */
export function wallRings(pts: Pt[], th: number, closed: boolean): number[][] {
  const p = pts.filter((q, i) => !i || dist(q, pts[i - 1]) > 1e-6); if (closed && p.length > 1 && dist(p[0], p[p.length - 1]) < 1e-6) p.pop();
  const n = p.length; if (n < 2) return [];
  const side = (s: number) => p.map((q, i) => {
    const a = i || closed ? p[(i - 1 + n) % n] : null, b = i < n - 1 || closed ? p[(i + 1) % n] : null;
    const nr = (u: Pt, v: Pt): Pt => { const l = dist(u, v); return [-(v[1] - u[1]) / l, (v[0] - u[0]) / l]; };
    const n1 = a ? nr(a, q) : nr(q, b!), n2 = b ? nr(q, b) : n1;
    const mx = n1[0] + n2[0], my = n1[1] + n2[1], l = mx * mx + my * my;
    const k = l < 0.15 ? 1 / Math.sqrt(l || 1) : 2 / l; // çok sivri köşede gönyeyi kes
    return [q[0] + mx * k * s * th / 2, q[1] + my * k * s * th / 2] as Pt;
  });
  const L = side(1), R = side(-1);
  if (closed) { const a = L.flat(), b = R.flat(); return Math.abs(ringArea(a)) > Math.abs(ringArea(b)) ? [a, b] : [b, a]; }
  return [[...L, ...R.reverse()].flat()];
}

export function transform(e: El, m: Mat): El {
  const T = (p: Pt) => ap(m, p[0], p[1]);
  const flat = (a: number[], k = 2) => { const o = a.slice(); for (let i = 0; i < a.length; i += k) { const q = ap(m, a[i], a[i + 1]); o[i] = q[0]; o[i + 1] = q[1]; } return o; };
  const det = m[0] * m[3] - m[1] * m[2], s = Math.sqrt(Math.abs(det)), r = Math.atan2(m[1], m[0]);
  switch (e.t) {
    case 'stroke': return { ...e, pts: flat(e.pts, 3) };
    case 'lines': return { ...e, lines: e.lines.map(l => flat(l)), mask: e.mask && flat(e.mask) };
    case 'wall': return { ...e, pts: e.pts.map(T), th: e.th * s };
    case 'dim': return { ...e, pts: e.pts.map(T), off: e.off * s * (e.kind === 'lin' && det < 0 ? -1 : 1), dir: e.dir !== 'a' && Math.abs(Math.sin(2 * r)) > 1e-3 ? 'a' : e.dir !== 'a' && Math.abs(Math.sin(r)) > 0.5 ? (e.dir === 'h' ? 'v' : 'h') : e.dir };
    case 'fill': return { ...e, rings: e.rings.map(l => flat(l)), lp: T(e.lp) };
    case 'text': { const q = T([e.x, e.y]); return { ...e, x: q[0], y: q[1], size: e.size * s, rot: e.rot + (det < 0 ? Math.atan2(-m[1], -m[0]) : r) }; }
    case 'img': return { ...e, m: mul(m, e.m) };
  }
}
