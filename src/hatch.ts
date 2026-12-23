import { boxOf } from './geom';
/** a: açı°, d: aralık (kâğıt mm), o: kayma, dash: [dolu, boş, …], sh: satır başına kayma. */
interface Family { a: number; d: number; o?: number; dash?: number[]; sh?: number }
export const HATCHES: Record<string, Family[]> = {
  diagonal: [{ a: 45, d: 2 }],
  dense: [{ a: 45, d: 1 }],
  cross: [{ a: 45, d: 2 }, { a: -45, d: 2 }],
  lines: [{ a: 0, d: 2 }],
  grid: [{ a: 0, d: 3 }, { a: 90, d: 3 }],
  tile: [{ a: 0, d: 6 }, { a: 90, d: 6 }],
  brick: [{ a: 0, d: 1.5 }, { a: 90, d: 2.25, dash: [1.5, 1.5], sh: 1.5 }],
  timber: [{ a: 0, d: 1.6 }, { a: 90, d: 5, dash: [1.6, 4.8], sh: 1.6 }],
  dots: [{ a: 0, d: 1.5, dash: [0.02, 1.48], sh: 0.75 }],
  concrete: [{ a: 17, d: 2.3, dash: [0.02, 2.9], sh: 1.1 }, { a: 63, d: 3.7, dash: [0.02, 4.1], sh: 1.7 }, { a: 40, d: 5.3, dash: [0.9, 6.7], sh: 2.9 }, { a: 100, d: 6.1, dash: [0.9, 7.7], sh: 3.3 }],
  earth: [{ a: 45, d: 5 }, { a: 45, d: 5, o: 0.7 }, { a: 45, d: 5, o: 1.4 }],
};
const MAX = 40000;
/** Taramayı halkalara kırpar: x1,y1,x2,y2 dizisi. */
export function hatchSegs(rings: number[][], name: string, scale: number): number[] {
  const out: number[] = [];
  for (const f of HATCHES[name] ?? HATCHES.diagonal) {
    const r = f.a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), d = f.d * scale, o = (f.o ?? 0) * scale;
    const R = rings.map(g => { const q = new Array<number>(g.length); for (let i = 0; i < g.length; i += 2) { q[i] = g[i] * c + g[i + 1] * s; q[i + 1] = -g[i] * s + g[i + 1] * c; } return q; });
    const b = boxOf(R[0]);
    const push = (x1: number, x2: number, y: number) => out.push(x1 * c - y * s, x1 * s + y * c, x2 * c - y * s, x2 * s + y * c);
    for (let k = Math.ceil((b[1] - o) / d); k * d + o <= b[3]; k++) {
      const y = k * d + o, xs: number[] = [];
      for (const g of R) for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2)
        if ((g[i + 1] > y) !== (g[j + 1] > y)) xs.push(g[i] + (y - g[i + 1]) * (g[j] - g[i]) / (g[j + 1] - g[i + 1]));
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        if (!f.dash) push(xs[i], xs[i + 1], y);
        else {
          const on = f.dash[0] * scale, per = on + f.dash[1] * scale, sh = (f.sh ?? 0) * scale * k;
          for (let m = Math.floor((xs[i] - sh) / per); m * per + sh < xs[i + 1]; m++) { const x1 = Math.max(xs[i], m * per + sh), x2 = Math.min(xs[i + 1], m * per + sh + on); if (x2 > x1) push(x1, x2, y); }
        }
        if (out.length > MAX * 4) return out;
      }
    }
  }
  return out;
}
