import type { App, Pen } from './app';
import type { Dim, El, Fill, Lines, Mat, Pt, Stroke, Wall } from './types';
import { uid } from './types';
import { about, ap, area, dist, inside, project, rdp, ringArea, rotM, segDist, snapAngle, transform, unite, wallRings, hits, type Box } from './geom';
import { box, dimGeo, explode, flatten, strokeXY } from './prims';
import { drawEl } from './view';
import { cloud, ellipse, recognise } from './shapes';
import { fmtArea, fmtLen, parseLen } from './units';
import { opening, STENCILS, stencilBox, type Stencil } from './stencils';

export interface PE { p: Pt; v: Pt; pressure: number; pen: boolean; shift: boolean; alt: boolean; ctrl: boolean; dbl?: boolean }
export interface Tool { cursor: string; down(e: PE): void; move(e: PE, all?: PE[]): void; up(e: PE): void; hover?(e: PE): void; key?(k: KeyboardEvent): boolean; draw?(c: CanvasRenderingContext2D): void; cancel(): void; active(): boolean }
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const none = () => null;
export const mkStroke = (pts: number[], p: Pick<Pen, 'nib' | 'color' | 'w' | 'o' | 'dash'>, smooth: boolean, closed = false): Stroke => ({ t: 'stroke', id: uid(), pts, nib: p.nib, color: p.color, w: p.w, o: p.o, dash: p.dash, smooth, ...(closed ? { closed } : {}) });
const flat3 = (P: Pt[], pr = 0.5) => P.flatMap(p => [p[0], p[1], pr]);

// ---------- yakalama ----------
const anchors = new WeakMap<El, Pt[]>();
const anchorsOf = (e: El): Pt[] => {
  let a = anchors.get(e); if (a) return a; a = [];
  if (e.t === 'stroke') { const n = e.pts.length; if (!e.smooth && n <= 60) for (let i = 0; i < n; i += 3) a.push([e.pts[i], e.pts[i + 1]]); else a.push([e.pts[0], e.pts[1]], [e.pts[n - 3], e.pts[n - 2]]); }
  else if (e.t === 'wall') { a.push(...e.pts); for (const r of wallRings(e.pts, e.th, e.closed)) for (let i = 0; i < r.length; i += 2) a.push([r[i], r[i + 1]]); }
  else if (e.t === 'lines') { for (const l of e.lines) if (l.length <= 12) for (let i = 0; i < l.length; i += 2) a.push([l[i], l[i + 1]]); }
  else if (e.t === 'fill') { const r = e.rings[0]; if (r.length <= 80) for (let i = 0; i < r.length; i += 2) a.push([r[i], r[i + 1]]); }
  else if (e.t === 'dim') a.push(...e.pts);
  anchors.set(e, a); return a;
};
export const snapState: { at: Pt | null } = { at: null };
export function snapPt(A: App, p: Pt, extra: Pt[] = []): Pt {
  snapState.at = null; const tol = 9 / A.v.z; let best: Pt | null = null, bd = tol;
  const t = (q: Pt) => { const d = dist(p, q); if (d < bd) { bd = d; best = q; } };
  if (A.p.snap) { extra.forEach(t); const b: Box = [p[0] - tol, p[1] - tol, p[0] + tol, p[1] + tol]; for (const l of A.s.P.layers) if (A.s.layerOn(l)) for (const e of l.els) if (hits(box(e), b)) anchorsOf(e).forEach(t); }
  if (!best && A.p.gridSnap && A.p.grid.on) { const g = A.p.grid.step / A.s.P.scale; if (A.p.grid.kind !== 'iso') { best = [Math.round(p[0] / g) * g, Math.round(p[1] / g) * g]; } else { const h = g * Math.cos(Math.PI / 6), j = Math.round(p[0] / h), off = j % 2 ? g / 2 : 0; best = [j * h, Math.round((p[1] - off) / g) * g + off]; } }
  if (best) { snapState.at = best; return best; } return p;
}
const step = (A: App, e: PE) => e.shift ? (A.p.angle || 45) : A.p.angle;
const ang = (A: App, a: Pt, b: Pt, e: PE) => { const s = step(A, e); return s ? snapAngle(a, b, s * Math.PI / 180, A.aid && A.aid.kind !== 'compass' ? pageAngle(A, A.aid.rot) : 0) : b; };
/** Eksene 3° yakın çizgi düz kabul edilir (Alt ile kapanır). */
const nearAxis = (a: Pt, b: Pt) => { const x = Math.abs(b[0] - a[0]), y = Math.abs(b[1] - a[1]); return Math.min(x, y) < 0.053 * Math.max(x, y); };
const viewRot = (A: App) => Math.atan2(A.v.m[1], A.v.m[0]);
const pageAngle = (A: App, r: number) => r - viewRot(A);

// ---------- cetvel, gönye, pergel ----------
export const RULER: Pt = [560, 54];
export function aidEdges(A: App): [Pt, Pt][] {
  const a = A.aid; if (!a || a.kind === 'compass') return []; const T = (x: number, y: number): Pt => { const c = Math.cos(a.rot), s = Math.sin(a.rot); return [a.x + x * c - y * s, a.y + x * s + y * c]; };
  if (a.kind === 'ruler') { const [w, h] = RULER; return [[T(-w / 2, -h / 2), T(w / 2, -h / 2)], [T(-w / 2, h / 2), T(w / 2, h / 2)]]; }
  const [p, q, r] = squarePts(a.kind).map(v => T(v[0], v[1])); return [[p, q], [q, r], [r, p]];
}
export const squarePts = (k: string): Pt[] => k === 'square45' ? [[-110, 110], [190, 110], [-110, -190]] : [[-90, 130], [120, 130], [-90, -233.7]];
/** Çizgi bir yardımcının kenarında başladıysa o kenara kilitler. */
export function aidLock(A: App, v: Pt): ((p: Pt) => Pt) | null {
  const a = A.aid; if (!a) return null;
  if (a.kind === 'compass') { const c: Pt = [a.x, a.y], p = A.v.toPage(v[0], v[1]); if (Math.abs(dist(p, c) - a.r) * A.v.z < 16) return q => { const l = dist(q, c) || 1; return [c[0] + (q[0] - c[0]) * a.r / l, c[1] + (q[1] - c[1]) * a.r / l]; }; return null; }
  for (const [x, y] of aidEdges(A)) if (segDist(v, x, y) < 14) { const X = A.v.toPage(...x), Y = A.v.toPage(...y), l = dist(X, Y), u: Pt = [(Y[0] - X[0]) / l, (Y[1] - X[1]) / l]; return q => project(q, X, u); }
  return null;
}

// ---------- kalem ----------
export class PenTool implements Tool {
  cursor = 'crosshair'; private pts: number[] = []; private on = false; private lock: ((p: Pt) => Pt) | null = null; private straight = false; private last: Pt = [0, 0]; private held = 0; private holdAt: Pt = [0, 0]; private shape: Stroke | null = null; private raw: Pt = [0, 0]; private compass = false;
  constructor(private A: App) { }
  private get pen(): Pen { return this.A.p.pens[this.A.p.pen]; }
  active() { return this.on; }
  private pr(e: PE) { const p = this.pen; return p.pressure && e.pen && p.nib !== 'marker' && p.nib !== 'highlight' ? Math.max(0.02, e.pressure) : 0.5; }
  down(e: PE) {
    if (!this.A.ensureLayer()) return; const s = this.A.p.snap && (e.shift || this.A.p.angle) ? snapPt(this.A, e.p) : e.p;
    this.lock = aidLock(this.A, e.v); this.compass = !!this.lock && this.A.aid?.kind === 'compass'; const p = this.lock ? this.lock(e.p) : s;
    this.on = true; this.shape = null; this.straight = !!this.lock && !this.compass || e.shift || this.A.p.angle > 0; this.pts = [p[0], p[1], this.pr(e)]; this.last = p; this.raw = p; this.arm(e.v);
  }
  private arm(v: Pt) { clearTimeout(this.held); this.holdAt = v; if (this.A.p.hold && !this.lock) this.held = window.setTimeout(() => this.hold(), 480); }
  private hold() {
    if (!this.on || this.straight || this.shape) return; const r = recognise(this.xy()); if (!r) return;
    this.shape = mkStroke(flat3(r.pts), this.pen, r.kind === 'ellipse', r.closed); this.A.v.tick();
  }
  private xy() { const o: number[] = []; for (let i = 0; i < this.pts.length; i += 3) o.push(this.pts[i], this.pts[i + 1]); return o; }
  move(_e: PE, all: PE[] = [_e]) {
    if (!this.on) return; const last = all[all.length - 1];
    if (this.shape) { if (this.shape.pts.length === 6) { const a: Pt = [this.shape.pts[0], this.shape.pts[1]], b = ang(this.A, a, last.p, last); this.shape = { ...this.shape, pts: [...a, 0.5, ...b, 0.5] }; this.A.v.tick(); } return; }
    if (this.straight) { const a: Pt = [this.pts[0], this.pts[1]], b = this.lock ? this.lock(last.p) : ang(this.A, a, snapPt(this.A, last.p), last); this.pts = [a[0], a[1], this.pts[2], b[0], b[1], this.pts[2]]; this.len(a, b, last.v); this.A.v.tick(); return; }
    const k = 1 - this.pen.smooth / 100 * 0.93, min = 0.6 / this.A.v.z;
    for (const e of all) { let q = this.lock ? this.lock(e.p) : e.p; this.raw = q; if (!this.compass) q = [this.last[0] + (q[0] - this.last[0]) * k, this.last[1] + (q[1] - this.last[1]) * k]; if (dist(q, this.last) < min) continue; this.last = q; this.pts.push(q[0], q[1], this.pr(e)); }
    if (dist(last.v, this.holdAt) > 5) this.arm(last.v); this.A.v.tick();
  }
  private len(a: Pt, b: Pt, v: Pt) { if (this.A.p.showLen) this.A.hud(fmtLen(dist(a, b) * this.A.s.P.scale, this.A.s.doc.unit), v); }
  up(e: PE) {
    if (!this.on) return; clearTimeout(this.held); this.on = false; this.A.hud(null); snapState.at = null; let s = this.shape;
    if (!s) {
      let p = this.pts;
      if (!this.straight && p.length > 3) { if (dist(this.raw, this.last) > 1e-3) p.push(this.raw[0], this.raw[1], this.pr(e)); const w = this.pen.w * 2; const q = p.map((v, i) => v); // basınç da sadeleştirmede hesaba katılır
        p = simplify(q, Math.min(0.08, 0.3 / this.A.v.z), w); }
      if (this.straight && p.length < 6) p = [p[0], p[1], p[2]];
      s = mkStroke(p, this.pen, !this.straight);
    }
    this.shape = null; this.pts = []; this.A.s.add(s); this.A.v.tick();
  }
  cancel() { clearTimeout(this.held); this.on = false; this.pts = []; this.shape = null; this.A.hud(null); this.A.v.tick(); }
  draw(c: CanvasRenderingContext2D) { if (!this.on) return; const s = this.shape ?? mkStroke(this.pts, this.pen, !this.straight); c.save(); this.A.v.pageSpace(c); drawEl(c, s, 1, 'mm', none, this.A.v.z); c.restore(); }
}
/** RDP, basıncı üçüncü boyut sayar: kalınlık değişimi kaybolmaz. */
function simplify(p: number[], eps: number, w: number): number[] {
  const n = p.length / 3; if (n < 3) return p; const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [0, n - 1];
  while (st.length) { const b = st.pop()!, a = st.pop()!, A: Pt = [p[3 * a], p[3 * a + 1]], B: Pt = [p[3 * b], p[3 * b + 1]]; let m = 0, k = -1; for (let i = a + 1; i < b; i++) { const t = (i - a) / (b - a), d = Math.max(segDist([p[3 * i], p[3 * i + 1]], A, B), 0.35 * w * Math.abs(p[3 * i + 2] - p[3 * a + 2] - (p[3 * b + 2] - p[3 * a + 2]) * t)); if (d > m) { m = d; k = i; } } if (m > eps) { keep[k] = 1; st.push(a, k, k, b); } }
  const o: number[] = []; for (let i = 0; i < n; i++) if (keep[i]) o.push(p[3 * i], p[3 * i + 1], p[3 * i + 2]); return o;
}

// ---------- silgi ----------
export class EraserTool implements Tool {
  cursor = 'none'; private on = false; private at: Pt | null = null; private last: Pt = [0, 0]; private tag = '';
  constructor(private A: App) { }
  active() { return this.on; }
  down(e: PE) { if (!this.A.ensureLayer()) return; this.on = true; this.last = e.p; this.tag = 'erase' + uid(); this.hit(e.p); }
  hover(e: PE) { this.at = e.v; this.A.v.tick(); }
  move(e: PE, all: PE[] = [e]) { this.at = e.v; if (this.on) this.hit(...all.map(q => q.p)); this.A.v.tick(); }
  up() { this.on = false; this.A.s.seal(); }
  cancel() { this.on = false; }
  private hit(...path: Pt[]) {
    const L = this.A.s.L!, r = this.A.p.eraser.size / 2, whole = this.A.p.eraser.whole, all = [this.last, ...path], xs = all.map(p => p[0]), ys = all.map(p => p[1]), B: Box = [Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r]; let ch = false;
    const one = (e: El): El[] => {
      let left: El[] = [e];
      for (let i = 1; i < all.length && left.length; i++) left = left.flatMap(x => { if (!touches(x, all[i - 1], all[i], r)) return [x]; if (whole || x.t !== 'stroke') { if (!whole && (x.t === 'fill' || x.t === 'img' || x.t === 'text')) return [x]; ch = true; return []; } ch = true; return cut(x, all[i - 1], all[i], r); });
      return left;
    };
    const els: El[] = []; for (const e of L.els) if (hits(box(e), B)) els.push(...one(e)); else els.push(e);
    this.last = path[path.length - 1]; if (ch) this.A.s.setLayer(L.id, { els }, this.tag);
  }
  draw(c: CanvasRenderingContext2D) { if (!this.at) return; c.beginPath(); c.arc(this.at[0], this.at[1], Math.max(3, this.A.p.eraser.size / 2 * this.A.v.z), 0, 7); c.fillStyle = '#ffffff66'; c.fill(); c.strokeStyle = '#0008'; c.lineWidth = 1; c.stroke(); }
}
const poly = (e: El): number[][] => explodeLines(e);
function explodeLines(e: El): number[][] { return explode(e, 1, 'mm').flatMap(p => p.k === 'line' ? [p.closed ? [...(p.smooth ? flatten(p.p) : p.p), p.p[0], p.p[1]] : p.p] : p.k === 'poly' ? (p.centre ? [p.centre] : p.r.map(r => [...r, r[0], r[1]])) : p.k === 'segs' ? [] : []); }
const segSeg = (a: Pt, b: Pt, c: Pt, d: Pt) => { const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0 ? 0 : Math.min(segDist(a, c, d), segDist(b, c, d), segDist(c, a, b), segDist(d, a, b)); };
function touches(e: El, a: Pt, b: Pt, r: number): boolean {
  const w = e.t === 'stroke' ? e.w / 2 : 0.1; if (e.t === 'text' || e.t === 'img') return true;
  if (e.t === 'fill' && inside(e.rings, b[0], b[1])) return true;
  return poly(e).some(l => { if (l.length === 2) return segDist([l[0], l[1]], a, b) < r + w; for (let i = 2; i < l.length; i += 2) if (segSeg(a, b, [l[i - 2], l[i - 1]], [l[i], l[i + 1]]) < r + w) return true; return false; });
}
/** Silginin değdiği kısmı çıkarır; kalan parçalar ayrı çizgi olur. */
export function cut(e: Stroke, a: Pt, b: Pt, r: number): Stroke[] {
  const src = e.closed ? [...e.pts, e.pts[0], e.pts[1], e.pts[2]] : e.pts, d: number[] = [], st = Math.max(0.1, r / 5);
  for (let i = 0; i < src.length; i += 3) { if (i) { const L = Math.hypot(src[i] - src[i - 3], src[i + 1] - src[i - 2]), n = Math.min(400, Math.ceil(L / st)); for (let k = 1; k < n; k++) { const t = k / n; d.push(src[i - 3] + (src[i] - src[i - 3]) * t, src[i - 2] + (src[i + 1] - src[i - 2]) * t, src[i - 1] + (src[i + 2] - src[i - 1]) * t); } } d.push(src[i], src[i + 1], src[i + 2]); }
  const out: number[][] = [[]]; for (let i = 0; i < d.length; i += 3) if (segDist([d[i], d[i + 1]], a, b) < r + e.w / 2) { if (out.at(-1)!.length) out.push([]); } else out.at(-1)!.push(d[i], d[i + 1], d[i + 2]);
  if (e.closed && out.length > 1 && out[0].length && out.at(-1)!.length) out[0] = [...out.pop()!, ...out[0]];
  return out.filter(p => p.length >= 6).map(p => { const { closed: _c, ...o } = e; return { ...o, id: uid(), pts: simplify(p, 0.01, e.w) }; });
}

// ---------- çizgi, duvar: tıkla ya da sürükle, ölçüyü yaz ----------
abstract class Typed implements Tool {
  cursor = 'crosshair'; protected pts: Pt[] = []; protected cur: Pt | null = null; protected buf = ''; protected dragging = false; protected dv: Pt = [0, 0]; protected ev: PE | null = null;
  constructor(protected A: App) { }
  active() { return this.pts.length > 0; }
  abstract finish(closed?: boolean): void;
  protected place(e: PE): Pt { const a = this.pts.at(-1), s = snapPt(this.A, e.p, this.pts.length > 2 ? [this.pts[0]] : []); if (snapState.at || !a) return s; const l = aidLock(this.A, e.v); if (l) return l(e.p); return !step(this.A, e) && !e.alt && nearAxis(a, s) ? snapAngle(a, s, Math.PI / 2) : ang(this.A, a, s, e); }
  down(e: PE) { if (!this.A.ensureLayer()) return; this.ev = e; const p = this.place(e); this.dv = e.v; this.dragging = true; if (this.pts.length && dist(p, this.pts.at(-1)!) < 1e-6) return; this.push(p); }
  protected push(p: Pt) { this.pts.push(p); this.buf = ''; this.cur = p; this.A.v.tick(); }
  move(e: PE) { this.ev = e; this.cur = this.place(e); this.show(e.v); this.A.v.tick(); }
  hover(e: PE) { this.move(e); }
  up(e: PE) { if (!this.dragging) return; this.dragging = false; if (dist(e.v, this.dv) > 6 && this.pts.length) { const p = this.place(e); if (dist(p, this.pts.at(-1)!) > 1e-6) this.push(p); } }
  protected show(v: Pt) { const a = this.pts.at(-1); if (!a || !this.cur) { this.A.hud(null); return; } this.A.hud(this.buf ? this.buf + '▏' + ({ in: '"', ft: "'" } as Record<string, string>)[this.A.s.doc.unit] || this.buf + '▏ ' + this.A.s.doc.unit : this.info(a, this.cur), v); }
  protected info(a: Pt, b: Pt) { return `${fmtLen(dist(a, b) * this.A.s.P.scale, this.A.s.doc.unit)}  ∠${Math.round((-Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + 360) % 360)}°`; }
  key(k: KeyboardEvent) {
    if (!this.pts.length) return false;
    if (k.key === 'Escape') { this.finish(); return true; }
    if (/^[0-9.,'"/]$/.test(k.key) || (this.buf && /^[ mcinft]$/.test(k.key))) { this.buf += k.key; this.show(this.ev?.v ?? [0, 0]); return true; }
    if (k.key === 'Backspace') { if (this.buf) this.buf = this.buf.slice(0, -1); else { this.pts.pop(); if (!this.pts.length) this.cancel(); } this.show(this.ev?.v ?? [0, 0]); this.A.v.tick(); return true; }
    if (k.key === 'Enter') { const a = this.pts.at(-1)!; if (this.buf && this.cur) { const mm = parseLen(this.buf, this.A.s.doc.unit), l = dist(a, this.cur); if (mm === null) { this.buf = ''; } else { const L = mm / this.A.s.P.scale, u: Pt = l > 1e-9 ? [(this.cur[0] - a[0]) / l, (this.cur[1] - a[1]) / l] : [1, 0]; this.push([a[0] + u[0] * L, a[1] + u[1] * L]); } this.show(this.ev?.v ?? [0, 0]); } else this.finish(); return true; }
    return false;
  }
  cancel() { this.pts = []; this.buf = ''; this.cur = null; this.dragging = false; this.A.hud(null); snapState.at = null; this.A.v.tick(); }
}
export class LineTool extends Typed {
  protected push(p: Pt) { super.push(p); if (this.pts.length > 2 && dist(p, this.pts[0]) < 1e-6) this.finish(true); }
  finish(closed = false) { const p = closed ? this.pts.slice(0, -1) : this.pts; const o = this.A.p.line; if (p.length > 1) this.A.s.add(mkStroke(flat3(p), { nib: 'tech', color: o.color, w: o.w, o: 1, dash: o.dash }, false, closed)); this.cancel(); }
  down(e: PE) { if (e.dbl) { this.finish(); return; } super.down(e); }
  up(e: PE) { const n = this.pts.length; super.up(e); if (n === 1 && this.pts.length === 2) this.finish(); } // tek sürükleme = tek çizgi
  draw(c: CanvasRenderingContext2D) { if (!this.pts.length || !this.cur) return; const o = this.A.p.line; c.save(); this.A.v.pageSpace(c); drawEl(c, mkStroke(flat3([...this.pts, this.cur]), { nib: 'tech', color: o.color, w: o.w, o: 1, dash: o.dash }, false), 1, 'mm', none, this.A.v.z); c.restore(); }
}
export class WallTool extends Typed {
  private mk(pts: Pt[], closed: boolean): Wall { const o = this.A.p.wall; return { t: 'wall', id: uid(), pts, th: o.th / this.A.s.P.scale, closed, color: this.A.p.line.color, w: 0.35, fill: o.fill }; }
  protected push(p: Pt) { super.push(p); if (this.pts.length > 2 && dist(p, this.pts[0]) < 1e-6) this.finish(true); }
  down(e: PE) { if (e.dbl) { this.finish(); return; } super.down(e); }
  finish(closed = false) { const p = closed ? this.pts.slice(0, -1) : this.pts; if (p.length > 1) this.A.s.add(this.mk(p, closed)); this.cancel(); }
  draw(c: CanvasRenderingContext2D) { if (!this.pts.length || !this.cur) return; const p = dist(this.cur, this.pts.at(-1)!) > 1e-6 ? [...this.pts, this.cur] : this.pts; if (p.length < 2) return; c.save(); this.A.v.pageSpace(c); c.globalAlpha = 0.8; drawEl(c, this.mk(p, false), 1, 'mm', none, this.A.v.z); c.restore(); }
}
// ---------- şekil ----------
export class ShapeTool implements Tool {
  cursor = 'crosshair'; private a: Pt | null = null; private b: Pt = [0, 0];
  constructor(private A: App) { }
  active() { return !!this.a; }
  down(e: PE) { if (!this.A.ensureLayer()) return; this.a = this.b = snapPt(this.A, e.p); }
  hover(e: PE) { snapPt(this.A, e.p); this.A.v.tick(); }
  move(e: PE) { if (!this.a) return; let b = snapPt(this.A, e.p); const k = this.A.p.shape.kind, a = this.a; if (k === 'arrow') b = ang(this.A, a, b, e); else if (e.shift) { const s = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); b = [a[0] + Math.sign(b[0] - a[0] || 1) * s, a[1] + Math.sign(b[1] - a[1] || 1) * s]; } this.b = b; const S = this.A.s.P.scale, U = this.A.s.doc.unit; this.A.hud(k === 'arrow' ? fmtLen(dist(a, b) * S, U) : `${fmtLen(Math.abs(b[0] - a[0]) * S, U, false)} × ${fmtLen(Math.abs(b[1] - a[1]) * S, U)}`, e.v); this.A.v.tick(); }
  private mk(): El[] {
    const a = this.a!, b = this.b, o = { nib: 'tech' as const, o: 1, ...this.A.p.line }, k = this.A.p.shape.kind, c: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (k === 'rect') return [mkStroke(flat3([a, [b[0], a[1]], b, [a[0], b[1]]]), o, false, true)];
    if (k === 'triangle') return [mkStroke(flat3([[c[0], a[1]], b, [a[0], b[1]]]), o, false, true)];
    if (k === 'ellipse') return [mkStroke(flat3(ellipse(c, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2)), o, false, true)];
    if (k === 'cloud') return [mkStroke(flat3(cloud(a, b, 6)), o, false, true)];
    const r = Math.atan2(b[1] - a[1], b[0] - a[0]), h = 3.2, w = (s: number): Pt => [b[0] - h * Math.cos(r + s), b[1] - h * Math.sin(r + s)];
    return [mkStroke(flat3([a, b]), o, false), mkStroke(flat3([w(0.4), b, w(-0.4)]), { ...o, dash: 'solid' }, false)];
  }
  up() { if (!this.a) return; if (dist(this.a, this.b) * this.A.v.z > 4) this.A.s.add(...this.mk()); this.cancel(); }
  cancel() { this.a = null; snapState.at = null; this.A.hud(null); this.A.v.tick(); }
  draw(c: CanvasRenderingContext2D) { if (!this.a) return; c.save(); this.A.v.pageSpace(c); for (const e of this.mk()) drawEl(c, e, 1, 'mm', none, this.A.v.z); c.restore(); }
}
// ---------- ölçü ----------
export class DimTool implements Tool {
  cursor = 'crosshair'; private pts: Pt[] = []; private cur: Pt = [0, 0]; private off: number | null = null;
  constructor(private A: App) { }
  active() { return this.pts.length > 0; }
  private base(pts: Pt[], off: number): Dim { const o = this.A.p.dim; return { t: 'dim', id: uid(), kind: o.kind === 'ang' ? 'ang' : 'lin', pts, off, dir: o.dir, color: o.color, size: o.size, text: pts.slice(1).map(() => null) }; }
  private offset(p: Pt) { const o = this.A.p.dim; if (o.kind === 'ang') return Math.max(2, dist(p, this.pts[0])); const [a, b] = this.pts, l = dist(a, b) || 1, u: Pt = o.dir === 'h' ? [1, 0] : o.dir === 'v' ? [0, 1] : [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return -(p[0] - a[0]) * u[1] + (p[1] - a[1]) * u[0]; }
  private get need() { return this.A.p.dim.kind === 'ang' ? 3 : 2; }
  down(e: PE) {
    if (!this.A.ensureLayer()) return; if (e.dbl && this.off !== null) { this.done(); return; }
    if (this.pts.length < this.need) { const q = this.at(e); if (this.pts.length && dist(q, this.pts.at(-1)!) < 1e-6) return; this.pts.push(q); return; }
    if (this.off === null) { this.off = this.offset(e.p); if (this.A.p.dim.kind !== 'chain') this.done(); return; }
    const q = this.at(e); if (dist(q, this.pts.at(-1)!) > 1e-6) this.pts.push(q);
  }
  private at(e: PE): Pt { const q = snapPt(this.A, e.p), a = this.pts.at(-1); return a && !snapState.at && !e.alt && this.need === 2 && nearAxis(a, q) ? snapAngle(a, q, Math.PI / 2) : q; }
  private done() { if (this.off !== null) this.A.s.add(this.base(this.pts, this.off)); this.cancel(); }
  move(e: PE) { this.cur = this.pts.length < this.need || this.off !== null ? this.at(e) : e.p; if (this.pts.length >= this.need && this.off === null) snapState.at = null; if (this.pts.length === 1 && this.need === 2) this.A.hud(fmtLen(dist(this.pts[0], this.cur) * this.A.s.P.scale, this.A.s.doc.unit), e.v); else this.A.hud(null); this.A.v.tick(); }
  hover(e: PE) { this.move(e); }
  up(e: PE) { if (this.pts.length === 1 && this.need === 2 && dist(this.at(e), this.pts[0]) * this.A.v.z > 6) this.pts.push(this.at(e)); }
  key(k: KeyboardEvent) { if (!this.pts.length) return false; if (k.key === 'Enter') { this.done(); return true; } if (k.key === 'Escape') { if (this.off !== null) this.done(); else this.cancel(); return true; } return false; }
  cancel() { this.pts = []; this.off = null; snapState.at = null; this.A.hud(null); this.A.v.tick(); }
  draw(c: CanvasRenderingContext2D) {
    if (!this.pts.length) return; const P = this.A.s.P; c.save(); this.A.v.pageSpace(c);
    if (this.pts.length < this.need) { c.strokeStyle = css('--accent'); c.lineWidth = 1.2 / this.A.v.z; c.beginPath(); c.moveTo(...this.pts[0]); for (const p of this.pts.slice(1)) c.lineTo(...p); if (this.pts.length === 2) c.moveTo(...this.pts[0]); c.lineTo(...this.cur); c.stroke(); }
    else drawEl(c, this.off === null ? this.base(this.pts, this.offset(this.cur)) : this.base(dist(this.cur, this.pts.at(-1)!) > 1e-6 ? [...this.pts, this.cur] : this.pts, this.off), P.scale, this.A.s.doc.unit, none, this.A.v.z);
    c.restore();
  }
}
// ---------- alan ----------
export const mkFill = (A: App, rings: number[][], lp: Pt): Fill => { const o = A.p.fill; return { t: 'fill', id: uid(), rings, color: o.color, o: o.o, hatch: o.hatch, hs: o.hs, name: '', label: o.label, lp, size: 2.5 }; };
export class FillTool implements Tool {
  cursor = 'crosshair'; private pts: number[] = []; private v0: Pt = [0, 0]; private drag = false; private on = false;
  constructor(private A: App, private add: (rings: number[][]) => void) { }
  active() { return this.on; }
  down(e: PE) { if (!this.A.ensureLayer()) return; this.on = true; this.drag = false; this.pts = [...e.p]; this.v0 = e.v; }
  move(e: PE, all: PE[] = [e]) { if (!this.on) return; if (dist(e.v, this.v0) > 8) this.drag = true; for (const q of all) this.pts.push(...q.p); if (this.drag) this.A.hud(fmtArea(Math.abs(ringArea(this.pts)) * this.A.s.P.scale ** 2, this.A.s.doc.unit), e.v); this.A.v.tick(); }
  up(e: PE) { if (!this.on) return; this.on = false; this.A.hud(null); if (this.drag) { const r = rdp(this.pts, 0.1); if (r.length >= 6) this.add([r]); } else void this.A.region(e.p); this.A.v.tick(); }
  cancel() { this.on = false; this.pts = []; this.A.hud(null); this.A.v.tick(); }
  draw(c: CanvasRenderingContext2D) { if (!this.on || !this.drag) return; c.save(); this.A.v.pageSpace(c); c.beginPath(); for (let i = 0; i < this.pts.length; i += 2) c.lineTo(this.pts[i], this.pts[i + 1]); c.closePath(); c.fillStyle = this.A.p.fill.color; c.globalAlpha = 0.35; c.fill(); c.globalAlpha = 1; c.strokeStyle = css('--accent'); c.lineWidth = 1.3 / this.A.v.z; c.stroke(); c.restore(); }
}
// ---------- şablon ----------
export const myStencils = { list: [] as Stencil[] };
export const findStencil = (id: string) => STENCILS.find(s => s.id === id) ?? myStencils.list.find(s => s.id === id) ?? STENCILS[0];
export class StencilTool implements Tool {
  cursor = 'none'; private at: Pt | null = null; private rot = 0; private flip = 1; private from: Pt | null = null; private fv: Pt = [0, 0];
  constructor(private A: App) { }
  active() { return false; }
  private wallTh = 0; private wallRot = 0;
  private mk(p: Pt): Lines { const o = findStencil(this.A.stencil), s = o.cut ? opening(o, this.wallTh || this.A.p.wall.th) : o, k = 1 / this.A.s.P.scale, r = this.rot + this.wallRot, m: Mat = [k * this.flip * Math.cos(r), k * this.flip * Math.sin(r), -k * Math.sin(r), k * Math.cos(r), p[0], p[1]]; return transform({ t: 'lines', id: uid(), lines: s.lines, color: this.A.p.line.color, w: 0.18, ...(s.mask ? { mask: s.mask } : {}) }, m) as Lines; }
  /** Kapı ve pencere en yakın duvarın eksenine oturur, kalınlığını ondan alır. */
  private seat(p: Pt): Pt {
    this.wallTh = this.wallRot = 0; if (!findStencil(this.A.stencil).cut) return snapPt(this.A, p); snapState.at = null; let bd = Infinity, at = p;
    for (const l of this.A.s.P.layers) if (this.A.s.layerOn(l)) for (const e of l.els) if (e.t === 'wall') { const q = e.closed ? [...e.pts, e.pts[0]] : e.pts; for (let i = 1; i < q.length; i++) { const d = segDist(p, q[i - 1], q[i]); if (d < bd && d < e.th / 2 + 12 / this.A.v.z) { const L = dist(q[i - 1], q[i]) || 1; bd = d; at = project(p, q[i - 1], [(q[i][0] - q[i - 1][0]) / L, (q[i][1] - q[i - 1][1]) / L]); this.wallTh = e.th * this.A.s.P.scale; this.wallRot = Math.atan2(q[i][1] - q[i - 1][1], q[i][0] - q[i - 1][0]); } } }
    return at;
  }
  hover(e: PE) { this.at = this.seat(e.p); this.A.v.tick(); }
  down(e: PE) { if (!this.A.ensureLayer()) return; this.from = this.at = this.seat(e.p); this.fv = e.v; }
  move(e: PE) { if (!this.from) return this.hover(e); if (!this.wallTh && dist(e.v, this.fv) > 14) { let r = Math.atan2(e.v[1] - this.fv[1], e.v[0] - this.fv[0]) + Math.PI / 2 - viewRot(this.A); const s = Math.PI / 12; if (!e.alt) r = Math.round(r / s) * s; this.rot = r; } this.A.v.tick(); }
  up() { if (this.from) this.A.s.add(this.mk(this.from)); this.from = null; this.A.v.tick(); }
  key(k: KeyboardEvent) { if (k.key === 'r' || k.key === 'R') { this.rot += (k.shiftKey ? -1 : 1) * Math.PI / (this.wallTh ? 1 : 4); this.A.v.tick(); return true; } if (k.key === 'x' || k.key === 'X') { this.flip *= -1; this.A.v.tick(); return true; } return false; }
  cancel() { this.from = null; this.at = null; this.A.v.tick(); }
  draw(c: CanvasRenderingContext2D) { const p = this.from ?? this.at; if (!p) return; c.save(); this.A.v.pageSpace(c); c.globalAlpha = 0.75; const e = this.mk(p); drawEl(c, e, 1, 'mm', none, this.A.v.z); c.restore(); }
}
/** Seçimden kendi şablonu: çizgiler gerçek ölçüye çevrilir. */
export function stencilFrom(els: El[], S: number, name: string): Stencil | null {
  const lines = els.flatMap(poly).filter(l => l.length >= 4); if (!lines.length) return null; const s: Stencil = { id: uid(), cat: 'mine', lines, name }, b = stencilBox(s), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  s.lines = lines.map(l => l.map((v, i) => Math.round((v - (i % 2 ? cy : cx)) * S * 10) / 10)); return s;
}
// ---------- metin, ölçek ----------
export class TextTool implements Tool { cursor = 'text'; constructor(private A: App) { } active() { return false; } down() { } move() { } up(e: PE) { if (!this.A.ensureLayer()) return; const h = pick(this.A, e.p); this.A.editText(e.p, h?.t === 'text' ? h.id : null); } cancel() { } }
export class ScaleTool implements Tool {
  cursor = 'crosshair'; a: Pt | null = null; b: Pt | null = null; private grab = 0; private wait = false; private v0: Pt = [0, 0];
  constructor(private A: App) { }
  active() { return !!this.a; }
  down(e: PE) { if (this.wait) return; const near = (p: Pt | null) => p && dist(this.A.v.toView(p), e.v) < 14; this.v0 = e.v; if (this.a && this.b && near(this.a)) this.grab = 1; else if (this.a && this.b && near(this.b)) this.grab = 2; else if (!this.a || this.b) { this.a = snapPt(this.A, e.p); this.b = null; this.grab = 2; } else { this.b = this.sn(e); this.grab = 2; } this.A.v.tick(); }
  private sn(e: PE) { const p = snapPt(this.A, e.p); return e.shift && this.a ? snapAngle(this.a, p, Math.PI / 4) : p; }
  move(e: PE) { if (this.grab === 1) this.a = snapPt(this.A, e.p); else if (this.grab === 2) this.b = this.sn(e); this.A.v.tick(); }
  hover(e: PE) { if (this.a && !this.wait && this.grab === 3) { this.b = this.sn(e); this.A.v.tick(); } }
  up(e: PE) { if (this.wait) return; if (this.a && (!this.b || dist(e.v, this.v0) < 6 && this.grab === 2 && dist(this.a, this.b) * this.A.v.z < 8)) { this.grab = 3; this.b = null; return; } this.grab = 0; if (this.a && this.b && dist(this.a, this.b) * this.A.v.z > 8) { this.wait = true; this.A.askScale(dist(this.a, this.b), () => { this.cancel(); }); } }
  key(k: KeyboardEvent) { if (k.key === 'Escape') { this.cancel(); this.A.setTool('pen'); return true; } return false; }
  cancel() { this.a = this.b = null; this.wait = false; this.grab = 0; snapState.at = null; this.A.v.tick(); }
  draw(c: CanvasRenderingContext2D) { if (!this.a) return; const a = this.A.v.toView(this.a), b = this.b && this.A.v.toView(this.b); c.strokeStyle = css('--accent'); c.lineWidth = 1.7; for (const p of b ? [a, b] : [a]) { c.beginPath(); c.moveTo(p[0] - 12, p[1]); c.lineTo(p[0] + 12, p[1]); c.moveTo(p[0], p[1] - 12); c.lineTo(p[0], p[1] + 12); c.stroke(); } if (b) { c.setLineDash([6, 4]); c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); c.setLineDash([]); } }
}
export class HandTool implements Tool { cursor = 'grab'; active() { return false; } down() { } move() { } up() { } cancel() { } }

// ---------- seçim ----------
export function pick(A: App, p: Pt): El | null {
  const tol = 6 / A.v.z, B: Box = [p[0] - tol, p[1] - tol, p[0] + tol, p[1] + tol]; let soft: El | null = null;
  for (const l of [...A.s.P.layers].reverse()) { if (l.locked || !A.s.layerOn(l)) continue; for (let i = l.els.length - 1; i >= 0; i--) { const e = l.els[i]; if (!hits(box(e), B)) continue; if (e.t === 'text') return e; if (e.t === 'dim' && dimHit(A, e, p) >= 0) return e; if (e.t === 'img') { soft ??= e; continue; } if (poly(e).some(q => { for (let k = 2; k < q.length; k += 2) if (segDist(p, [q[k - 2], q[k - 1]], [q[k], q[k + 1]]) < tol + (e.t === 'stroke' ? e.w / 2 : 0)) return true; return q.length === 2 && dist(p, [q[0], q[1]]) < tol; })) return e; if (e.t === 'fill' && inside(e.rings, p[0], p[1])) soft ??= e; if (e.t === 'wall' && e.fill && inside(wallRings(e.pts, e.th, e.closed), p[0], p[1])) return e; } }
  return soft;
}
const dimHit = (A: App, d: Dim, p: Pt) => { const g = dimGeo(d, A.s.P.scale, A.s.doc.unit); if (g.ang) return dist(p, g.at) < d.size * 1.5 ? 0 : -1; return g.texts.findIndex(t => dist(p, t.at) < d.size * 2); };
export class SelectTool implements Tool {
  cursor = 'default'; private mode: '' | 'lasso' | 'move' | 'size' | 'rot' = ''; private path: Pt[] = []; private p0: Pt = [0, 0]; private v0: Pt = [0, 0]; private m: Mat = [1, 0, 0, 1, 0, 0]; private box0: Box | null = null; private h = 0; private ghosts: El[] = []; private moved = false; private add = false;
  constructor(private A: App) { }
  active() { return !!this.mode; }
  bounds(): Box | null { const e = this.A.s.picked; return e.length ? e.map(box).reduce(unite) : null; }
  private handles(b: Box): Pt[] { const v = (x: number, y: number) => this.A.v.toView([x, y]), c = [v(b[0], b[1]), v(b[2], b[1]), v(b[2], b[3]), v(b[0], b[3])], t = v((b[0] + b[2]) / 2, b[1]), k = v((b[0] + b[2]) / 2, (b[1] + b[3]) / 2), l = dist(t, k) || 1; return [...c, [t[0] + (t[0] - k[0]) / l * 28, t[1] + (t[1] - k[1]) / l * 28]]; }
  down(e: PE) {
    this.p0 = e.p; this.v0 = e.v; this.m = [1, 0, 0, 1, 0, 0]; this.moved = false; const b = this.bounds();
    if (e.dbl) { const h = pick(this.A, e.p); if (h?.t === 'text') return this.A.editText([h.x, h.y], h.id); if (h?.t === 'dim') { const i = dimHit(this.A, h, e.p); return this.A.editDim(h.id, Math.max(0, i)); } if (h?.t === 'fill') return this.A.nameFill(h.id); }
    if (b) { const H = this.handles(b); this.h = H.findIndex(q => dist(q, e.v) < 11); this.box0 = b; if (this.h === 4) { this.begin('rot'); return; } if (this.h >= 0) { this.begin('size'); return; } }
    const h = pick(this.A, e.p); this.add = e.shift;
    if (h) { if (e.shift) { const s = new Set(this.A.s.sel); s.has(h.id) ? s.delete(h.id) : s.add(h.id); this.A.s.select(s); return; } if (!this.A.s.sel.has(h.id)) this.A.s.select([h.id]); this.box0 = this.bounds(); this.begin('move'); return; }
    if (b && !e.shift && e.p[0] > b[0] && e.p[0] < b[2] && e.p[1] > b[1] && e.p[1] < b[3]) { this.begin('move'); return; }
    this.mode = 'lasso'; this.path = [e.p];
  }
  private begin(m: 'move' | 'size' | 'rot') { this.mode = m; this.ghosts = this.A.s.picked; }
  move(e: PE, all: PE[] = [e]) {
    if (!this.mode) return; if (!this.moved && dist(e.v, this.v0) < 4) return;
    if (this.mode === 'lasso') { this.moved = true; for (const q of all) this.path.push(q.p); this.A.v.tick(); return; }
    if (!this.moved) { this.moved = true; this.A.v.hide = new Set(this.A.s.sel); this.A.v.refresh(); }
    const b = this.box0!;
    if (this.mode === 'move') { let d: Pt = [e.p[0] - this.p0[0], e.p[1] - this.p0[1]]; if (e.shift) d = Math.abs(d[0]) > Math.abs(d[1]) ? [d[0], 0] : [0, d[1]]; this.m = [1, 0, 0, 1, ...d]; this.A.hud(`${fmtLen(Math.hypot(...d) * this.A.s.P.scale, this.A.s.doc.unit)}`, e.v); }
    else if (this.mode === 'rot') { const c: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; let r = Math.atan2(e.p[1] - c[1], e.p[0] - c[0]) - Math.atan2(this.p0[1] - c[1], this.p0[0] - c[0]); const s = Math.PI / 180 * (e.shift ? 15 : 1); r = Math.round(r / s) * s; this.m = about(c, rotM(r)); this.A.hud(`${Math.round(r * 180 / Math.PI)}°`, e.v); }
    else { const C: Pt[] = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], o = C[(this.h + 2) % 4], q = C[this.h]; let sx = (e.p[0] - o[0]) / ((q[0] - o[0]) || 1), sy = (e.p[1] - o[1]) / ((q[1] - o[1]) || 1); if (!e.shift) { const k = ((e.p[0] - o[0]) * (q[0] - o[0]) + (e.p[1] - o[1]) * (q[1] - o[1])) / (dist(q, o) ** 2 || 1); sx = sy = k; } const f = (v: number) => Math.abs(v) < 0.02 ? 0.02 : v; this.m = about(o, [f(sx), 0, 0, f(sy), 0, 0]); this.A.hud(`${Math.round(Math.abs(sx) * 100)}%`, e.v); }
    this.A.v.tick();
  }
  up() {
    const m = this.mode; this.mode = ''; this.A.hud(null);
    if (m === 'lasso') { if (!this.moved) { if (!this.add) this.A.s.select([]); } else this.lasso(); this.path = []; }
    else if (this.moved) { this.A.v.hide = null; const M = this.m; this.A.s.mapSel(e => transform(e, M)); this.A.v.refresh(); }
    this.ghosts = []; this.moved = false; this.A.v.tick();
  }
  private lasso() {
    const r = this.path.flat(), L = [r], bx: Box = [Math.min(...this.path.map(p => p[0])), Math.min(...this.path.map(p => p[1])), Math.max(...this.path.map(p => p[0])), Math.max(...this.path.map(p => p[1]))], out = new Set(this.add ? this.A.s.sel : []);
    for (const l of this.A.s.P.layers) { if (l.locked || !this.A.s.layerOn(l)) continue; for (const e of l.els) { if (!hits(box(e), bx)) continue; const P = e.t === 'text' || e.t === 'img' ? [(() => { const b = box(e); return [b[0], b[1], b[2], b[1], b[2], b[3], b[0], b[3]]; })()] : e.t === 'stroke' ? [strokeXY(e)] : poly(e); let n = 0, i = 0; for (const q of P) for (let k = 0; k < q.length; k += 2) { n++; if (inside(L, q[k], q[k + 1])) i++; } if (n && i / n > 0.5) out.add(e.id); } }
    this.A.s.select(out);
  }
  cancel() { this.mode = ''; this.path = []; this.A.v.hide = null; this.A.hud(null); this.A.v.refresh(); this.A.v.tick(); }
  draw(c: CanvasRenderingContext2D) {
    const col = css('--accent');
    if (this.mode === 'lasso' && this.path.length > 1) { c.beginPath(); this.path.forEach(p => c.lineTo(...this.A.v.toView(p))); c.closePath(); c.fillStyle = col; c.globalAlpha = 0.1; c.fill(); c.globalAlpha = 1; c.strokeStyle = col; c.lineWidth = 1.4; c.setLineDash([5, 4]); c.stroke(); c.setLineDash([]); return; }
    if (this.moved && this.ghosts.length) { c.save(); this.A.v.pageSpace(c); c.transform(...this.m); for (const e of this.ghosts) drawEl(c, e, this.A.s.P.scale, this.A.s.doc.unit, none, this.A.v.z); c.restore(); }
    const b = this.moved ? this.box0 : this.bounds(); if (!b) return; const M = this.moved ? this.m : [1, 0, 0, 1, 0, 0] as Mat;
    const C = ([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]] as Pt[]).map(p => this.A.v.toView(ap(M, ...p)));
    c.strokeStyle = col; c.lineWidth = 1.4; c.beginPath(); C.forEach(p => c.lineTo(...p)); c.closePath(); c.stroke(); if (this.moved) return;
    const H = this.handles(b); c.beginPath(); c.moveTo((C[0][0] + C[1][0]) / 2, (C[0][1] + C[1][1]) / 2); c.lineTo(...H[4]); c.stroke();
    for (const h of H) { c.beginPath(); c.arc(h[0], h[1], 5, 0, 7); c.fillStyle = '#fff'; c.fill(); c.stroke(); }
  }
}
export const fillArea = (f: Fill, S: number) => area(f.rings) * S * S;
