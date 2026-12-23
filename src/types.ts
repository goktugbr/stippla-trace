// Stippla Trace. SPDX-License-Identifier: GPL-3.0-or-later
// Sayfa koordinatları kâğıt üzerindeki milimetredir; gerçek ölçü = kâğıt mm × page.scale.
export type Pt = [number, number];
export type Dash = 'solid' | 'dash' | 'dot' | 'center';
export type Nib = 'tech' | 'marker' | 'pencil' | 'highlight';
export type Unit = 'mm' | 'cm' | 'm' | 'in' | 'ft';
/** [a,b,c,d,e,f]: x' = ax + cy + e, y' = bx + dy + f */
export type Mat = [number, number, number, number, number, number];

export interface Stroke { t: 'stroke'; id: string; /** x,y,basınç üçlüleri */ pts: number[]; nib: Nib; color: string; w: number; o: number; dash: Dash; smooth: boolean; closed?: boolean }
export interface Lines { t: 'lines'; id: string; lines: number[][]; color: string; w: number; mask?: number[] }
export interface Wall { t: 'wall'; id: string; pts: Pt[]; th: number; closed: boolean; color: string; w: number; fill: string | null }
export interface Dim { t: 'dim'; id: string; kind: 'lin' | 'ang'; pts: Pt[]; off: number; dir: 'a' | 'h' | 'v'; color: string; size: number; text: (string | null)[] }
export interface Fill { t: 'fill'; id: string; rings: number[][]; color: string; o: number; hatch: string | null; hs: number; name: string; label: boolean; lp: Pt; size: number }
export interface Text { t: 'text'; id: string; x: number; y: number; rot: number; size: number; color: string; text: string }
export interface Img { t: 'img'; id: string; asset: string; m: Mat; w: number; h: number }
export type El = Stroke | Lines | Wall | Dim | Fill | Text | Img;

export interface Layer { id: string; name: string; visible: boolean; locked: boolean; opacity: number; paper: string | null; paperO: number; multiply: boolean; group: string | null; els: El[] }
export interface Group { id: string; name: string; open: boolean; visible: boolean }
export type Base = { k: 'blank'; color: string } | { k: 'img'; asset: string } | { k: 'pdf'; asset: string; n: number; rot?: number };
export interface Page { id: string; name: string; w: number; h: number; scale: number; scaleSet: boolean; base: Base; baseVisible: boolean; baseO: number; /** alttan üste */ layers: Layer[]; groups: Group[] }
export interface Doc { v: 1; unit: Unit; pages: Page[] }
export interface Asset { mime: string; data: Uint8Array }

let n = 0;
export const uid = () => Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 6);
