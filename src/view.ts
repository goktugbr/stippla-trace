// Ekran çizimi: her katman kendi önbellek tuvalinde durur. Kaydırırken önbellek taşınır,
// görüntü durunca parça parça yeniden çizilir; binlerce çizgide bile arayüz takılmaz.
import type { El, Mat, Page, Pt } from './types';
import type { Store } from './store';
import { ap, hits, inv, mul, unite, type Box } from './geom';
import { box, DASHES, explode, type Prim } from './prims';

let grain: CanvasPattern | null = null;
const grainOf = (c: CanvasRenderingContext2D) => {
  if (grain) return grain; const n = 128, k = document.createElement('canvas'); k.width = k.height = n; const g = k.getContext('2d')!, d = g.createImageData(n, n);
  let s = 7; for (let i = 0; i < n * n; i++) { s = (s * 16807) % 2147483647; d.data[4 * i + 3] = 95 + 160 * Math.sqrt(s / 2147483647); }
  g.putImageData(d, 0, 0); return (grain = c.createPattern(k, 'repeat')!);
};
type Ready = { p: Prim; path?: Path2D }[];
const cache = new WeakMap<El, { k: string; r: Ready }>();
const pathOf = (p: Prim): Path2D | undefined => {
  if (p.k === 'line') { const d = new Path2D(), q = p.p; d.moveTo(q[0], q[1]); if (q.length === 2) d.lineTo(q[0] + 1e-4, q[1]); if (p.smooth && q.length > 4) { const n = q.length; for (let i = 2; i < n - 4; i += 2) d.quadraticCurveTo(q[i], q[i + 1], (q[i] + q[i + 2]) / 2, (q[i + 1] + q[i + 3]) / 2); d.quadraticCurveTo(q[n - 4], q[n - 3], q[n - 2], q[n - 1]); } else for (let i = 2; i < q.length; i += 2) d.lineTo(q[i], q[i + 1]); if (p.closed) d.closePath(); return d; }
  if (p.k === 'poly') { const d = new Path2D(); for (const r of p.r) { d.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) d.lineTo(r[i], r[i + 1]); d.closePath(); } return d; }
  if (p.k === 'segs') { const d = new Path2D(); for (let i = 0; i < p.s.length; i += 4) { d.moveTo(p.s[i], p.s[i + 1]); d.lineTo(p.s[i + 2], p.s[i + 3]); } return d; }
};
export const FONT = 'Inter, "Segoe UI", sans-serif';
export type Images = (asset: string) => CanvasImageSource | null;

export function drawEl(c: CanvasRenderingContext2D, e: El, S: number, unit: Store['doc']['unit'], imgs: Images, pxmm: number) {
  const key = e.t === 'dim' || e.t === 'fill' ? S + unit + document.documentElement.lang : '';
  let h = cache.get(e); if (!h || h.k !== key) cache.set(e, h = { k: key, r: explode(e, S, unit).map(p => ({ p, path: pathOf(p) })) });
  for (const { p, path } of h.r) {
    if (p.k === 'img') { const im = imgs(p.asset); if (im) { c.save(); c.transform(...p.m); c.drawImage(im, 0, 0, p.w, p.h); c.restore(); } continue; }
    if (p.k === 'text') {
      if (p.size * pxmm < 2.5) continue;
      c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.scale(p.size / 20, p.size / 20); c.font = `20px ${FONT}`; c.textBaseline = 'middle'; c.textAlign = p.align === 'c' ? 'center' : 'left';
      if (p.halo) { c.strokeStyle = '#ffffffd9'; c.lineWidth = 6; c.lineJoin = 'round'; c.strokeText(p.text, 0, 0); }
      c.fillStyle = p.c; c.fillText(p.text, 0, 0); c.restore(); continue;
    }
    c.globalAlpha = p.o; if (p.k === 'line' && p.mul) c.globalCompositeOperation = 'multiply';
    if (p.k === 'poly') {
      if (p.grain) grainFill(c, path!, p.c, p.o, pxmm);
      else { c.fillStyle = p.c; c.fill(path!, p.nz ? 'nonzero' : 'evenodd'); }
    } else {
      c.strokeStyle = p.c; c.lineCap = 'round'; c.lineJoin = 'round';
      c.lineWidth = Math.max(p.w, 0.6 / pxmm); // uzaktan bakınca ince çizgi kaybolmasın
      if (p.k === 'line' && p.dash !== 'solid') { const k = Math.max(0.5, p.w / 0.35); c.setLineDash(DASHES[p.dash].map(v => v * k)); c.lineCap = p.dash === 'dot' ? 'round' : 'butt'; }
      c.stroke(path!); c.setLineDash([]);
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
}
/** Kurşun kalem dokusu: gren deseni ekran pikseline oturur. */
const tints = new Map<string, CanvasPattern>();
function grainFill(c: CanvasRenderingContext2D, path: Path2D, color: string, o: number, pxmm: number) {
  let t = tints.get(color);
  if (!t) { const k = document.createElement('canvas'); k.width = k.height = 128; const g = k.getContext('2d')!; g.fillStyle = grainOf(g); g.fillRect(0, 0, 128, 128); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, 128, 128); tints.set(color, t = c.createPattern(k, 'repeat')!); }
  t.setTransform(new DOMMatrix([1 / pxmm, 0, 0, 1 / pxmm, 0, 0])); c.fillStyle = t; c.globalAlpha = o; c.fill(path, 'nonzero');
}

export type BaseDrawer = (c: CanvasRenderingContext2D, page: Page, m: Mat, stale: () => boolean) => Promise<boolean>;
interface Slot { cv: HTMLCanvasElement; m: Mat; key: unknown; ok: boolean }
const blank = (): Slot => ({ cv: document.createElement('canvas'), m: [1, 0, 0, 1, 0, 0], key: null, ok: false });

export class View {
  m: Mat = [3, 0, 0, 3, 0, 0]; // sayfa mm → css px
  w = 0; h = 0; dpr = 1;
  private slots = new Map<string, Slot>(); private base = blank(); private baseBusy = false; private baseGen = 0;
  private job: { id: string; s: Slot; key: unknown; m: Mat; it: Generator<void> } | null = null;
  private moved = 0; private req = 0; private c: CanvasRenderingContext2D; private o: CanvasRenderingContext2D;
  /** Geçici katman: canlı çizgi, tutamaçlar, cetvel. */
  overlay: (c: CanvasRenderingContext2D) => void = () => { };
  /** Taşınırken yerinde çizilmeyecek öğeler. */
  hide: Set<string> | null = null;
  onmove = () => { };
  constructor(private s: Store, private cv: HTMLCanvasElement, private ov: HTMLCanvasElement, private imgs: Images, private drawBase: BaseDrawer) {
    this.c = cv.getContext('2d', { alpha: false })!; this.o = ov.getContext('2d', { desynchronized: true })!;
  }
  resize() {
    const r = this.cv.parentElement!.getBoundingClientRect(); this.dpr = window.devicePixelRatio || 1; const first = !this.w; this.w = r.width; this.h = r.height;
    for (const k of [this.cv, this.ov]) { k.width = Math.round(this.w * this.dpr); k.height = Math.round(this.h * this.dpr); k.style.width = this.w + 'px'; k.style.height = this.h + 'px'; }
    if (first || this.fitted) this.fit(); this.refresh();
  }
  get z() { return Math.hypot(this.m[0], this.m[1]); }
  toPage(x: number, y: number): Pt { return ap(inv(this.m), x, y); }
  toView(p: Pt): Pt { return ap(this.m, p[0], p[1]); }
  setM(m: Mat) { const z = Math.hypot(m[0], m[1]); if (z < 0.02 || z > 400) return; this.m = m; this.fitted = false; this.moved = performance.now(); this.onmove(); this.kick(); }
  /** Sayfa sığdırılmışsa pencere boyutu değişince de sığar. */
  private fitted = false;
  fit() { if (!this.w || !this.s.doc) return; const p = this.s.P, pad = 28, top = 56, bot = 92, z = Math.min((this.w - 2 * pad) / p.w, (this.h - top - bot) / p.h); this.setM([z, 0, 0, z, (this.w - p.w * z) / 2, top + (this.h - top - bot - p.h * z) / 2]); this.fitted = true; }
  zoomAt(x: number, y: number, k: number) { this.setM(mul([k, 0, 0, k, x - k * x, y - k * y], this.m)); }
  refresh() { this.moved = 0; this.kick(); }
  dropBase() { this.base.ok = false; this.base.key = null; this.kick(); }
  dropImages() { for (const s of this.slots.values()) s.key = null; this.kick(); }
  kick() { if (!this.req) this.req = requestAnimationFrame(() => { this.req = 0; this.frame(); }); }
  private same(a: Mat, b: Mat) { return a.every((v, i) => v === b[i]); }
  private px(): Mat { const d = this.dpr; return this.m.map(v => v * d) as Mat; }

  private *paint(s: Slot, els: El[], m: Mat): Generator<void> {
    const c = s.cv.getContext('2d')!; c.setTransform(...m); const P = this.s.P, z = Math.hypot(m[0], m[1]), vb = this.bounds(m); let i = 0;
    for (const e of els) { if (this.hide?.has(e.id) || !hits(box(e), vb)) continue; drawEl(c, e, P.scale, this.s.doc.unit, this.imgs, z); if (++i % 24 === 0) yield; }
  }
  /** İki öğe listesi arasında değişen bölge. */
  private diff(a: El[], b: El[]): Box | null {
    let i = 0; const n = Math.min(a.length, b.length); while (i < n && a[i] === b[i]) i++; let x = a.length, y = b.length; while (x > i && y > i && a[x - 1] === b[y - 1]) { x--; y--; }
    if (x - i > 4000 || y - i > 4000) return null; const A = new Set(a.slice(i, x)), B = new Set(b.slice(i, y)); let r: Box | null = null; const add = (e: El) => { r = r ? unite(r, box(e)) : box(e); };
    for (const e of A) if (!B.has(e)) add(e); for (const e of B) if (!A.has(e)) add(e); return r;
  }
  /** Yalnız değişen dikdörtgeni yeniden çizer; bölge büyükse false. */
  private patch(s: Slot, els: El[], m: Mat, b: Box): boolean {
    const q = [ap(m, b[0], b[1]), ap(m, b[2], b[1]), ap(m, b[2], b[3]), ap(m, b[0], b[3])], W = s.cv.width, H = s.cv.height, x0 = Math.max(0, Math.floor(Math.min(...q.map(p => p[0]))) - 3), y0 = Math.max(0, Math.floor(Math.min(...q.map(p => p[1]))) - 3), x1 = Math.min(W, Math.ceil(Math.max(...q.map(p => p[0]))) + 3), y1 = Math.min(H, Math.ceil(Math.max(...q.map(p => p[1]))) + 3);
    if (x1 <= x0 || y1 <= y0) return true; if ((x1 - x0) * (y1 - y0) > W * H * 0.3) return false;
    const c = s.cv.getContext('2d')!, z = Math.hypot(m[0], m[1]), k = inv(m), g = [ap(k, x0, y0), ap(k, x1, y0), ap(k, x1, y1), ap(k, x0, y1)], r: Box = [Math.min(...g.map(p => p[0])), Math.min(...g.map(p => p[1])), Math.max(...g.map(p => p[0])), Math.max(...g.map(p => p[1]))];
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); c.clip(); c.clearRect(x0, y0, x1 - x0, y1 - y0); c.setTransform(...m);
    for (const e of els) if (!this.hide?.has(e.id) && hits(box(e), r)) drawEl(c, e, this.s.P.scale, this.s.doc.unit, this.imgs, z); c.restore(); return true;
  }
  private bounds(m: Mat): Box { const q = inv(m), k = [[0, 0], [this.cv.width, 0], [this.cv.width, this.cv.height], [0, this.cv.height]].map(([x, y]) => ap(q, x, y)); return [Math.min(...k.map(p => p[0])), Math.min(...k.map(p => p[1])), Math.max(...k.map(p => p[0])), Math.max(...k.map(p => p[1]))]; }
  /** 2B görüntü ölçümü için son karede yeniden çizimin sürüp sürmediği. */
  busy = false;
  private frame() {
    if (!this.w || !this.s.doc) return;
    const P = this.s.P, pm = this.px(), W = this.cv.width, H = this.cv.height, still = performance.now() - this.moved > 70, live = new Set<string>();
    let wait = false; const t0 = performance.now();
    // altlık
    const bk = P.base.k === 'blank' ? null : P.base;
    if (bk && P.baseVisible && !this.baseBusy && (this.base.key !== P.base || !this.same(this.base.m, pm))) {
      if (this.base.key !== P.base) this.base.ok = false;
      if (still || !this.base.ok) {
        const s = blank(), gen = ++this.baseGen; s.cv.width = W; s.cv.height = H; s.m = pm; s.key = P.base; this.baseBusy = true;
        this.drawBase(s.cv.getContext('2d')!, P, pm, () => gen !== this.baseGen).then(ok => { this.baseBusy = false; if (ok && this.s.P.base === s.key) { s.ok = true; this.base = s; } this.kick(); }, err => { this.baseBusy = false; console.error(err); });
      } else wait = true;
    }
    // katmanlar
    for (const l of P.layers) {
      if (!this.s.layerOn(l)) continue; live.add(l.id);
      let s = this.slots.get(l.id); if (!s) this.slots.set(l.id, s = blank());
      const key = l.els, vm = s.ok && s.cv.width === W && s.cv.height === H && this.same(s.m, pm), hk = this.hide;
      if (vm && s.key === key && (s as Slot & { hk?: unknown }).hk === hk) continue;
      const old = s.key as El[] | null;
      if (vm && old && (s as Slot & { hk?: unknown }).hk === hk && key.length > old.length && old[old.length - 1] === key[old.length - 1] && old[0] === key[0]) {
        for (const _ of this.paint(s, key.slice(old.length), pm)); s.key = key; continue; // yalnız sona eklenenler
      }
      if (vm && old && (s as Slot & { hk?: unknown }).hk === hk) { const d = this.diff(old, key); if (d && this.patch(s, key, pm, d)) { s.key = key; continue; } }
      if (!still && s.ok && s.key === key) { wait = true; continue; }
      if (this.job && (this.job.id !== l.id)) { if (this.job.key === P.layers.find(x => x.id === this.job!.id)?.els && this.same(this.job.m, pm)) { wait = true; continue; } this.job = null; }
      if (!this.job || this.job.key !== key || !this.same(this.job.m, pm)) { const n = blank(); n.cv.width = W; n.cv.height = H; n.m = pm; n.key = key; (n as Slot & { hk?: unknown }).hk = hk; this.job = { id: l.id, s: n, key, m: pm, it: this.paint(n, key, pm) }; }
      const J = this.job; let done = false;
      do { done = !!J.it.next().done; } while (!done && performance.now() - t0 < 9);
      if (done) { J.s.ok = true; this.slots.set(l.id, J.s); this.job = null; } else wait = true;
    }
    for (const k of this.slots.keys()) if (!live.has(k)) this.slots.delete(k);
    this.busy = wait || this.baseBusy; this.compose(pm); this.drawOverlay(); if (wait) this.kick();
  }
  private compose(pm: Mat) {
    const c = this.c, P = this.s.P, css = getComputedStyle(document.documentElement);
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.fillStyle = css.getPropertyValue('--canvas') || '#e9e9ed'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(...pm); c.fillStyle = P.base.k === 'blank' && P.baseVisible ? P.base.color : '#ffffff'; c.fillRect(0, 0, P.w, P.h);
    const put = (s: Slot) => { if (!s.ok) return; const same = this.same(s.m, pm); c.setTransform(...(same ? [1, 0, 0, 1, 0, 0] as Mat : mul(pm, inv(s.m)))); c.imageSmoothingEnabled = !same; c.drawImage(s.cv, 0, 0); };
    if (P.base.k !== 'blank' && P.baseVisible) { c.globalAlpha = P.baseO; put(this.base); }
    for (const l of P.layers) {
      if (!this.s.layerOn(l)) continue; const s = this.slots.get(l.id);
      if (l.paper) { c.setTransform(...pm); c.globalAlpha = l.paperO; c.fillStyle = l.paper; c.fillRect(0, 0, P.w, P.h); }
      if (s) { c.globalAlpha = l.opacity; if (l.multiply) c.globalCompositeOperation = 'multiply'; put(s); c.globalCompositeOperation = 'source-over'; }
    }
    c.globalAlpha = 1;
  }
  drawOverlay() { const o = this.o; o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, this.ov.width, this.ov.height); o.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.overlay(o); }
  private ovReq = 0;
  tick() { if (!this.ovReq) this.ovReq = requestAnimationFrame(() => { this.ovReq = 0; this.drawOverlay(); }); }
  /** Overlay'de sayfa koordinatına geç. */
  pageSpace(o: CanvasRenderingContext2D) { o.transform(...this.m); }
}

/** Sayfayı verilen çözünürlükte tek tuvale çizer (PNG, küçük resim, alan bulma). */
export async function rasterize(s: Store, P: Page, pxmm: number, imgs: Images, base: BaseDrawer, o: { region?: Box; walls?: boolean } = {}): Promise<HTMLCanvasElement> {
  const r = o.region ?? [0, 0, P.w, P.h], cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round((r[2] - r[0]) * pxmm)); cv.height = Math.max(1, Math.round((r[3] - r[1]) * pxmm));
  const c = cv.getContext('2d', { willReadFrequently: !!o.walls })!, m: Mat = [pxmm, 0, 0, pxmm, -r[0] * pxmm, -r[1] * pxmm];
  c.fillStyle = P.base.k === 'blank' && !o.walls ? P.base.color : '#fff'; c.fillRect(0, 0, cv.width, cv.height);
  if (P.base.k !== 'blank' && P.baseVisible) { const b = document.createElement('canvas'); b.width = cv.width; b.height = cv.height; await base(b.getContext('2d')!, P, m, () => false); c.globalAlpha = o.walls ? 1 : P.baseO; c.drawImage(b, 0, 0); c.globalAlpha = 1; }
  for (const l of P.layers) {
    const g = P.groups.find(x => x.id === l.group); if (!l.visible || (g && !g.visible)) continue;
    if (l.paper && !o.walls) { c.globalAlpha = l.paperO; c.fillStyle = l.paper; c.fillRect(0, 0, cv.width, cv.height); c.globalAlpha = 1; }
    const k = document.createElement('canvas'); k.width = cv.width; k.height = cv.height; const kc = k.getContext('2d')!; kc.setTransform(...m);
    for (const e of l.els) { if (!hits(box(e), r)) continue; if (o.walls) { if (e.t === 'fill' || e.t === 'text' || e.t === 'dim' || (e.t === 'lines' && !e.mask) || (e.t === 'stroke' && e.nib === 'highlight')) continue; const thin = 1 / pxmm, w: El = e.t === 'stroke' ? { ...e, color: '#000', o: 1, w: thin, dash: 'solid' as const, nib: 'tech' as const } : e.t === 'wall' ? { ...e, fill: '#000', color: '#000', w: thin } : e.t === 'lines' ? { t: 'fill', id: '', rings: [e.mask!], color: '#000', o: 1, hatch: null, hs: 1, name: '', label: false, lp: [0, 0], size: 1 } : e; drawEl(kc, w, P.scale, s.doc.unit, imgs, pxmm); } else drawEl(kc, e, P.scale, s.doc.unit, imgs, pxmm); }
    c.globalAlpha = o.walls ? 1 : l.opacity; if (l.multiply && !o.walls) c.globalCompositeOperation = 'multiply'; c.drawImage(k, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
  return cv;
}
