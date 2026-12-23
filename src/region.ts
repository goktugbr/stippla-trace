// Tıklanan noktanın çevresindeki kapalı alanı bulur; küçük boşluklardan taşmaz.
import { rdp, ringArea } from './geom';
export interface Region { rings: number[][]; leaked: boolean }

/** 1B kare uzaklık dönüşümü (Felzenszwalb). */
function edt(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) { let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); } k++; v[k] = q; z[k] = s; z[k + 1] = Infinity; }
  k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const e = q - v[k]; d[q] = e * e + f[v[k]]; }
}
export function distance(wall: Uint8Array, W: number, H: number): Float32Array {
  const N = Math.max(W, H), g = new Float32Array(W * H), f = new Float32Array(N), d = new Float32Array(N), v = new Int32Array(N), z = new Float32Array(N + 1), INF = 1e10;
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) f[y] = wall[y * W + x] ? 0 : INF; edt(f, H, d, v, z); for (let y = 0; y < H; y++) g[y * W + x] = d[y]; }
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) f[x] = g[y * W + x]; edt(f, W, d, v, z); for (let x = 0; x < W; x++) g[y * W + x] = d[x]; }
  return g;
}
/** `gap`: piksel cinsinden kapatılacak en büyük boşluk. */
export function flood(wall: Uint8Array, W: number, H: number, sx: number, sy: number, gap: number): { mask: Uint8Array; leaked: boolean } | null {
  let s = sy * W + sx; if (sx < 0 || sy < 0 || sx >= W || sy >= H || wall[s]) return null;
  const run = (r2: number, D: Float32Array | null) => {
    const mask = new Uint8Array(W * H), st = [s]; mask[s] = 1; let leaked = false;
    while (st.length) { const i = st.pop()!, x = i % W, y = (i - x) / W; if (!x || !y || x === W - 1 || y === H - 1) leaked = true; const t = (j: number) => { if (!mask[j] && !wall[j] && (!D || D[j] > r2)) { mask[j] = 1; st.push(j); } }; if (x) t(i - 1); if (x < W - 1) t(i + 1); if (y) t(i - W); if (y < H - 1) t(i + W); }
    return { mask, leaked };
  };
  const plain = run(0, null); if (gap < 1.5 || !plain.leaked) return plain;
  const D = distance(wall, W, H); let r = gap / 2; const s0 = s;
  while (r > 0.7 && D[s] <= r * r) { // tıklanan yer duvara yakınsa iç tarafa yürü
    let best = -1, bd = Infinity; const R = Math.ceil(r * 2); for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const x = sx + dx, y = sy + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const j = y * W + x, e = dx * dx + dy * dy; if (D[j] > r * r && e < bd) { bd = e; best = j; } }
    if (best >= 0) { s = best; break; } r /= 2;
  }
  if (r <= 0.7) { s = s0; return plain; }
  const a = run(r * r, D), m = a.mask; let front: number[] = [];
  for (let i = 0; i < m.length; i++) if (m[i]) front.push(i);
  for (let k = 0; k < Math.ceil(r) + 1; k++) { const nx: number[] = []; for (const i of front) { const x = i % W; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < m.length && !m[j] && !wall[j]) { m[j] = 1; nx.push(j); } } front = nx; }
  return a;
}
/** Piksel kenarlarını izleyerek halkaları çıkarır; ilk halka dış sınırdır. */
export function trace(mask: Uint8Array, W: number, H: number): number[][] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x] === 1;
  const V = W + 1, next = new Map<number, number[]>(), add = (a: number, b: number) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x]) {
    if (!at(x, y - 1)) add(y * V + x, y * V + x + 1); if (!at(x + 1, y)) add(y * V + x + 1, (y + 1) * V + x + 1);
    if (!at(x, y + 1)) add((y + 1) * V + x + 1, (y + 1) * V + x); if (!at(x - 1, y)) add((y + 1) * V + x, y * V + x);
  }
  const rings: number[][] = [];
  for (const s of [...next.keys()]) while (next.get(s)?.length) {
    const r: number[] = []; let c = s, dir = 0;
    do { r.push(c % V, Math.floor(c / V)); const l = next.get(c)!; let k = 0; if (l.length > 1 && dir) for (let i = 0; i < l.length; i++) if (l[i] - c === (dir === 1 ? V : dir === V ? -1 : dir === -1 ? -V : 1)) k = i; const n = l.splice(k, 1)[0]; dir = n - c; c = n; } while (c !== s && next.get(c)?.length);
    if (r.length >= 8) rings.push(r);
  }
  return rings.sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a)));
}
export function toRegion(mask: Uint8Array, W: number, H: number, islands: boolean, leaked: boolean): Region | null {
  const all = trace(mask, W, H); if (!all.length) return null; const A = Math.abs(ringArea(all[0]));
  const keep = all.filter((r, i) => !i || islands && Math.abs(ringArea(r)) > A * 0.0002);
  const simp = (r: number[]) => { // merdiven basamaklarını düzelt; başlangıcı köşeye al
    let k = 0, m = -1; for (let i = 0; i < r.length; i += 2) { const d = Math.hypot(r[i] - r[0], r[i + 1] - r[1]); if (d > m) { m = d; k = i; } }
    const q = [...r.slice(k), ...r.slice(0, k), r[k], r[k + 1]], mid = Math.floor(q.length / 4) * 2;
    const a = rdp(q.slice(0, mid + 2), 0.8), b = rdp(q.slice(mid), 0.8); return [...a, ...b.slice(2, -2)];
  };
  return { rings: keep.map(simp).filter(r => r.length >= 6), leaked };
}
/** Alanı duvar çizgisinin eksenine kadar bir piksel genişletir. */
export function grow(m: Uint8Array, wall: Uint8Array, W: number, H: number) { const add: number[] = []; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!m[i] && wall[i] && (m[i - 1] || m[i + 1] || m[i - W] || m[i + W])) add.push(i); } for (const i of add) m[i] = 1; }
/** Tuvalden duvar maskesi: koyu piksel duvardır. */
export function wallsOf(cv: HTMLCanvasElement): Uint8Array { const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data, o = new Uint8Array(cv.width * cv.height); for (let i = 0; i < o.length; i++) o[i] = 0.3 * d[4 * i] + 0.59 * d[4 * i + 1] + 0.11 * d[4 * i + 2] < 165 ? 1 : 0; return o; }
