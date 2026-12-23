import type { Unit } from './types';
export const MM: Record<Unit, number> = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
export let numLang = 'en';
export const setNumLang = (l: string) => { numLang = l; };
const nf = (v: number, d: number, min = 0) => v.toLocaleString(numLang, { maximumFractionDigits: d, minimumFractionDigits: min, useGrouping: false });
export const DEC: Record<Unit, number> = { mm: 0, cm: 1, m: 2, in: 2, ft: 0 };
/** Gerçek mm → yazı. */
export function fmtLen(mm: number, u: Unit, unit = true): string {
  if (u === 'ft') {
    let e = Math.round(Math.abs(mm) / 25.4 * 8); const s = mm < 0 && e ? '-' : '', f = Math.floor(e / 96); e -= f * 96;
    const i = Math.floor(e / 8), r = e % 8, g = r % 4 === 0 ? 4 : r % 2 === 0 ? 2 : 1;
    return `${s}${f}'-${i}${r ? ` ${r / g}/${8 / g}` : ''}"`;
  }
  return nf(mm / MM[u], DEC[u], u === 'm' ? 2 : 0) + (unit ? (u === 'in' ? '"' : ' ' + u) : '');
}
export const fmtArea = (mm2: number, u: Unit) => u === 'in' || u === 'ft' ? `${nf(mm2 / 92903.04, 1, 1)} ft²` : `${nf(mm2 / 1e6, 2, 2)} m²`;
/** "3,5", "3.5 m", "350cm", 12'6" → gerçek mm; anlaşılmazsa null. */
export function parseLen(s: string, u: Unit): number | null {
  const q = s.trim().toLowerCase().replace(/,/g, '.');
  const fi = /^(\d+(?:\.\d+)?)\s*'\s*-?\s*(?:(\d+(?:\.\d+)?)\s*(?:(\d+)\/(\d+))?\s*"?)?$/.exec(q);
  if (fi) return (+fi[1] * 12 + +(fi[2] || 0) + (fi[3] ? +fi[3] / +fi[4] : 0)) * 25.4;
  const m = /^(\d*\.?\d+|\d+\.)\s*(mm|cm|m|in|ft|")?$/.exec(q); if (!m) return null;
  const v = parseFloat(m[1]) * MM[(m[2] === '"' ? 'in' : m[2] as Unit) || u];
  return v > 0 && isFinite(v) ? v : null;
}
export const fmtScale = (s: number) => s >= 1 ? `1:${nf(s, s < 10 ? 2 : s % 1 > 0.005 ? 1 : 0)}` : `${nf(1 / s, 2)}:1`;
