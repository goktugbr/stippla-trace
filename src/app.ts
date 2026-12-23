// Araçların ve arayüzün paylaştığı durum.
import type { Dash, Nib, Pt } from './types';
import type { Store } from './store';
import type { View } from './view';

export interface Pen { id: string; nib: Nib; color: string; w: number; o: number; dash: Dash; smooth: number; pressure: boolean }
export type ToolId = 'select' | 'pen' | 'eraser' | 'line' | 'wall' | 'shape' | 'dim' | 'fill' | 'stencil' | 'text' | 'scale' | 'hand';
export type AidKind = 'ruler' | 'square45' | 'square30' | 'compass';
/** Cetvel ve gönye ekranda durur (css px, radyan); pergel sayfaya bağlıdır (mm). */
export interface Aid { kind: AidKind; x: number; y: number; rot: number; r: number }
export interface Prefs {
  pens: Pen[]; pen: number; tools: ToolId[]; swatches: string[];
  eraser: { size: number; whole: boolean };
  line: { color: string; w: number; dash: Dash };
  wall: { th: number; fill: string | null }; // gerçek mm
  shape: { kind: 'rect' | 'ellipse' | 'triangle' | 'cloud' | 'arrow' };
  dim: { kind: 'lin' | 'chain' | 'ang'; dir: 'a' | 'h' | 'v'; size: number; color: string };
  fill: { hatch: string | null; color: string; o: number; hs: number; gap: number; label: boolean; islands: boolean };
  text: { size: number; color: string };
  grid: { on: boolean; kind: 'ortho' | 'iso' | 'dots'; step: number }; // gerçek mm
  snap: boolean; gridSnap: boolean; angle: number; hold: boolean; showLen: boolean; touchDraw: boolean;
  theme: '' | 'system' | 'light' | 'dark'; lang: '' | 'en' | 'tr' | 'de';
}
export const TOOLS: ToolId[] = ['select', 'pen', 'eraser', 'line', 'wall', 'shape', 'dim', 'fill', 'stencil', 'text'];
const pen = (id: string, nib: Nib, color: string, w: number, o = 1, smooth = 35, pressure = true): Pen => ({ id, nib, color, w, o, dash: 'solid', smooth, pressure });
export const defaults = (): Prefs => ({
  pens: [pen('a', 'tech', '#1d1d1f', 0.25), pen('b', 'tech', '#1d1d1f', 0.5), pen('c', 'marker', '#d6402b', 0.6, 1, 35, false), pen('d', 'pencil', '#4a4a4f', 0.7, 0.9), pen('e', 'highlight', '#ffd84d', 5, 0.55, 45, false)],
  pen: 0, tools: [...TOOLS], swatches: ['#1d1d1f', '#6b6b70', '#b4b4ba', '#d6402b', '#e8822e', '#ffd84d', '#4d9a4f', '#9fcf8a', '#2f78ea', '#8fc2f5', '#7a55c7', '#b98a5a'],
  eraser: { size: 4, whole: false }, line: { color: '#1d1d1f', w: 0.35, dash: 'solid' }, wall: { th: 200, fill: '#6b6b70' }, shape: { kind: 'rect' },
  dim: { kind: 'lin', dir: 'a', size: 2.5, color: '#1d1d1f' }, fill: { hatch: null, color: '#8fc2f5', o: 0.5, hs: 1, gap: 1, label: true, islands: false }, text: { size: 3.5, color: '#1d1d1f' },
  grid: { on: false, kind: 'ortho', step: 1000 }, snap: true, gridSnap: false, angle: 0, hold: true, showLen: true, touchDraw: false, theme: '', lang: '',
});
const KEY = 'stippla-trace-prefs';
export function loadPrefs(): Prefs {
  const d = defaults(); try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); for (const k of Object.keys(d) as (keyof Prefs)[]) if (s[k] !== undefined) (d as unknown as Record<string, unknown>)[k] = typeof d[k] === 'object' && !Array.isArray(d[k]) ? { ...(d[k] as object), ...s[k] } : s[k]; } catch { /* bozuk ayar: varsayılan */ }
  if (!d.pens.length) d.pens = defaults().pens; d.pen = Math.min(d.pen, d.pens.length - 1); d.tools = d.tools.filter(t => TOOLS.includes(t)); return d;
}
let timer = 0;
export interface App {
  s: Store; v: View; p: Prefs; tool: ToolId; aid: Aid | null; stencil: string; penSeen: boolean;
  save(): void; ui(): void; hud(text: string | null, at?: Pt): void; toast(t: string, bad?: boolean): void;
  setTool(t: ToolId): void; ensureLayer(): boolean; editText(at: Pt, id: string | null): void; askScale(paperMm: number, done: () => void): void; editDim(id: string, i: number): void; nameFill(id: string): void; busy(on: boolean): void;
  region(at: Pt): Promise<void>; stencilMenu(open?: boolean): void;
}
export const persist = (p: Prefs) => { clearTimeout(timer); timer = window.setTimeout(() => localStorage.setItem(KEY, JSON.stringify(p)), 200); };
