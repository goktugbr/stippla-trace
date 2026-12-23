// Kendi çizdiğimiz ölçekli semboller. Koordinatlar gerçek mm, merkez (0,0).
import { boxOf, unite, type Box } from './geom';
export interface Stencil { id: string; cat: 'furniture' | 'bath' | 'kitchen' | 'openings' | 'people' | 'site' | 'mine'; lines: number[][]; /** duvarda açtığı boşluk */ cut?: number; mask?: number[]; name?: string }
const R = (x: number, y: number, w: number, h: number, r = 0): number[] => {
  if (!r) return [x, y, x + w, y, x + w, y + h, x, y + h, x, y];
  const o: number[] = []; const q = (cx: number, cy: number, a: number) => { for (let i = 0; i <= 5; i++) { const t = a + i / 5 * Math.PI / 2; o.push(cx + r * Math.cos(t), cy + r * Math.sin(t)); } };
  q(x + w - r, y + r, -Math.PI / 2); q(x + w - r, y + h - r, 0); q(x + r, y + h - r, Math.PI / 2); q(x + r, y + r, Math.PI); o.push(o[0], o[1]); return o;
};
const E = (cx: number, cy: number, rx: number, ry = rx, a = 0, b = 360, n = 36): number[] => { const o: number[] = []; for (let i = 0; i <= n; i++) { const t = (a + (b - a) * i / n) * Math.PI / 180; o.push(cx + rx * Math.cos(t), cy + ry * Math.sin(t)); } return o; };
const L = (...p: number[]) => p;
/** Tekrarlanabilir rastgele sayı: semboller her açılışta aynı görünsün. */
const rnd = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const chair = (x: number, y: number, a: number): number[][] => [R(-210, -210, 420, 400, 60), L(-210, -170, 210, -170)].map(l => l.map((_, i) => { if (i % 2) return 0; return 0; }).map((_, i) => { const k = i - i % 2, px = l[k], py = l[k + 1], c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)); return i % 2 ? y + px * s + py * c : x + px * c - py * s; }));
const P = Math.PI;
const tree = (r: number, seed: number, kind: number): number[][] => {
  const q = rnd(seed), out: number[][] = [];
  if (kind === 0) { const ring: number[] = []; for (let i = 0; i <= 72; i++) { const a = i / 72 * 2 * P, k = i === 72 ? 0 : i; const w = r * (1 - 0.07 * Math.abs(Math.sin(k / 72 * 2 * P * 6 + seed))); ring.push(w * Math.cos(a), w * Math.sin(a)); } out.push(ring, E(0, 0, r * 0.04, r * 0.04, 0, 360, 10)); }
  if (kind === 1) { out.push(E(0, 0, r)); for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * P + q() * 0.25, l = r * (0.7 + q() * 0.25); out.push(L(0, 0, l * Math.cos(a), l * Math.sin(a))); for (const s of [0.35, -0.35]) { const b = l * 0.55; out.push(L(b * Math.cos(a), b * Math.sin(a), b * Math.cos(a) + l * 0.3 * Math.cos(a + s), b * Math.sin(a) + l * 0.3 * Math.sin(a + s))); } } }
  if (kind === 2) { const star: number[] = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * 2 * P, w = i % 2 ? r * 0.78 : r; star.push(w * Math.cos(a), w * Math.sin(a)); } out.push(star, E(0, 0, r * 0.05, r * 0.05, 0, 360, 10)); }
  return out;
};
const elevTree = (): number[][] => { const q = rnd(77), o: number[][] = [L(-90, 0, -60, -1900), L(90, 0, 60, -1900), L(-20, -1500, -700, -2700), L(20, -1600, 750, -2900), L(0, -1800, -60, -3700)]; const c: number[] = []; for (let i = 0; i <= 60; i++) { const a = i / 60 * 2 * P, w = 1 + 0.09 * Math.sin(a * 9) + (i % 60 ? 0.05 * (q() - 0.5) : 0); c.push(1700 * w * Math.cos(a), -3400 + 1750 * w * Math.sin(a)); } o.push(c); return o; };
const person = (h: number, walk: number): number[][] => { const k = h / 1750; const s = (p: number[]) => p.map(v => v * k); return [
  s(E(0, -1640, 95, 115)),
  s([-60, -1500, -210, -1430, -240, -1150, -230, -800, -190, -790, -165, -1130, -140, -900, -150 - walk, -20, -60 - walk, 0, -10, -780, 20, -780, 80 + walk, 0, 170 + walk, -20, 140, -900, 165, -1130, 190, -790, 230, -800, 240, -1150, 210, -1430, 60, -1500, -60, -1500])]; };
const treads = (n: number, w: number, g: number) => { const o: number[][] = [R(0, 0, n * g, w)]; for (let i = 1; i < n; i++) o.push(L(i * g, 0, i * g, w)); o.push(L(g / 2, w / 2, n * g - g / 2, w / 2), L(n * g - g, w / 2 - 80, n * g - g / 2, w / 2, n * g - g, w / 2 + 80)); return o.map(l => l.map((v, i) => i % 2 ? v - w / 2 : v - n * g / 2)); };
const door = (w: number): number[][] => [L(-w / 2, 0, -w / 2, -w), L(-w / 2 + 40, 0, -w / 2 + 40, -w, -w / 2, -w), E(-w / 2, 0, w, w, -90, 0, 24)];
const slide = (w: number): number[][] => [R(-w / 2, -45, w / 2 + 40, 40), R(-40, 5, w / 2 + 40, 40)];
const win = (w: number): number[][] => [R(-w / 2, -50, w, 100), L(-w / 2, 0, w / 2, 0)];
const bed = (w: number, l: number, two: boolean): number[][] => [R(-w / 2, -l / 2, w, l, 30), ...(two ? [R(-w / 2 + 60, -l / 2 + 70, w / 2 - 100, 380, 60), R(40, -l / 2 + 70, w / 2 - 100, 380, 60)] : [R(-w / 2 + 80, -l / 2 + 70, w - 160, 380, 60)]), L(-w / 2, -l / 2 + 620, w / 2, -l / 2 + 620), L(w / 2 - 350, -l / 2 + 620, w / 2, -l / 2 + 950)];
const sofa = (w: number, n: number): number[][] => { const o = [R(-w / 2, -450, w, 900, 60), L(-w / 2 + 160, 450, -w / 2 + 160, -230, w / 2 - 160, -230, w / 2 - 160, 450)]; for (let i = 1; i < n; i++) { const x = -w / 2 + 160 + (w - 320) * i / n; o.push(L(x, -230, x, 450)); } return o; };

export const STENCILS: Stencil[] = [
  { id: 'bed2', cat: 'furniture', lines: bed(1600, 2000, true) }, { id: 'bed1', cat: 'furniture', lines: bed(900, 2000, false) },
  { id: 'sofa3', cat: 'furniture', lines: sofa(2200, 3) }, { id: 'sofa2', cat: 'furniture', lines: sofa(1600, 2) }, { id: 'armchair', cat: 'furniture', lines: sofa(900, 1) },
  { id: 'dining4', cat: 'furniture', lines: [R(-600, -400, 1200, 800, 20), ...chair(-300, -560, 0), ...chair(300, -560, 0), ...chair(-300, 560, P), ...chair(300, 560, P)] },
  { id: 'dining6', cat: 'furniture', lines: [R(-900, -450, 1800, 900, 20), ...[-600, 0, 600].flatMap(x => [...chair(x, -610, 0), ...chair(x, 610, P)])] },
  { id: 'round4', cat: 'furniture', lines: [E(0, 0, 500), ...chair(0, -660, 0), ...chair(0, 660, P), ...chair(660, 0, P / 2), ...chair(-660, 0, -P / 2)] },
  { id: 'desk', cat: 'furniture', lines: [R(-700, -350, 1400, 700, 15), R(-280, -290, 560, 60), ...chair(0, 480, P)] },
  { id: 'wardrobe', cat: 'furniture', lines: [R(-900, -300, 1800, 600), L(-900, 0, 900, 0), ...Array.from({ length: 11 }, (_, i) => L(-780 + i * 155, -220, -740 + i * 155, 220))] },
  { id: 'wc', cat: 'bath', lines: [R(-190, -340, 380, 170, 25), E(0, 60, 180, 260), E(0, 70, 130, 200)] },
  { id: 'basin', cat: 'bath', lines: [R(-300, -230, 600, 460, 50), E(0, 25, 210, 150), E(0, -150, 22, 22, 0, 360, 12)] },
  { id: 'bath', cat: 'bath', lines: [R(-850, -375, 1700, 750, 20), R(-780, -305, 1560, 610, 230), E(640, 0, 30, 30, 0, 360, 12)] },
  { id: 'shower', cat: 'bath', lines: [R(-450, -450, 900, 900), L(-450, -450, 450, 450), L(450, -450, -450, 450), E(0, 0, 45, 45, 0, 360, 14)] },
  { id: 'hob', cat: 'kitchen', lines: [R(-300, -300, 600, 600), E(-140, -140, 95), E(140, -140, 75), E(-140, 130, 75), E(140, 130, 95)] },
  { id: 'sink', cat: 'kitchen', lines: [R(-500, -250, 1000, 500, 20), R(-440, -190, 420, 380, 50), L(60, -180, 440, -180), L(60, -60, 440, -60), L(60, 60, 440, 60), L(60, 180, 440, 180)] },
  { id: 'fridge', cat: 'kitchen', lines: [R(-300, -325, 600, 650), L(-300, 265, 300, 265), L(-300, -325, 300, 265)] },
  { id: 'counter', cat: 'kitchen', lines: [R(-300, -300, 600, 600)] },
  { id: 'door900', cut: 900, cat: 'openings', lines: door(900) }, { id: 'door800', cut: 800, cat: 'openings', lines: door(800) },
  { id: 'door2', cut: 1600, cat: 'openings', lines: [...door(800).map(l => l.map((v, i) => i % 2 ? v : v - 400)), ...door(800).map(l => l.map((v, i) => i % 2 ? v : 400 - v))] },
  { id: 'slide', cut: 1800, cat: 'openings', lines: slide(1800) }, { id: 'window', cut: 1200, cat: 'openings', lines: win(1200) }, { id: 'stair', cat: 'openings', lines: treads(13, 900, 250) },
  { id: 'personPlan', cat: 'people', lines: [E(0, 0, 100, 120), E(0, 10, 250, 130)] },
  { id: 'personA', cat: 'people', lines: person(1750, 20) }, { id: 'personB', cat: 'people', lines: person(1650, 150) }, { id: 'child', cat: 'people', lines: person(1150, 60) },
  { id: 'treeA', cat: 'site', lines: tree(2000, 5, 0) }, { id: 'treeB', cat: 'site', lines: tree(2500, 9, 1) }, { id: 'treeC', cat: 'site', lines: tree(1500, 13, 2) }, { id: 'shrub', cat: 'site', lines: tree(600, 21, 0) },
  { id: 'treeElev', cat: 'site', lines: elevTree() },
  { id: 'car', cat: 'site', lines: [R(-2200, -900, 4400, 1800, 350), R(-1050, -760, 2200, 1520, 180), L(-1050, -600, -1500, -720), L(-1050, 600, -1500, 720), L(1150, -600, 1550, -700), L(1150, 600, 1550, 700)] },
  { id: 'bike', cat: 'site', lines: [E(-520, 0, 340, 25), E(520, 0, 340, 25), L(-520, 0, 520, 0), L(380, -300, 380, 300)] },
  { id: 'north', cat: 'site', lines: [E(0, 0, 900), L(0, -1250, 420, 780, 0, 450, -420, 780, 0, -1250), L(0, -1250, 0, 450)] },
];
export const stencilBox = (s: Stencil): Box => s.lines.map(l => boxOf(l)).reduce(unite);
/** Kapı ya da pencereyi verilen duvar kalınlığına uydurur: boşluk, kasalar, kanat duvar yüzünde. */
export function opening(s: Stencil, th: number): Stencil {
  const w = s.cut!, a = w / 2, h = th / 2, jamb = [L(-a, -h, -a, h), L(a, -h, a, h)];
  const lines = s.id === 'window' ? [R(-a, -h, w, th), L(-a, -th / 8, a, -th / 8), L(-a, th / 8, a, th / 8)] : s.id === 'slide' ? [...s.lines, ...jamb] : [...s.lines.map(l => l.map((v, i) => i % 2 ? v - h : v)), ...jamb];
  return { ...s, lines, mask: [-a, -h, a, -h, a, h, -a, h] };
}
