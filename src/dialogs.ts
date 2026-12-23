// Ayarlar, yeni eskiz, ölçek, dışa aktarma, mahal listesi, şablon seçici.
import type { App, ToolId } from './app';
import { TOOLS } from './app';
import type { Fill, Unit } from './types';
import { uid } from './types';
import { t, lang, type Key, type Lang } from './i18n';
import { closeMenu, dialog, h, icon, pop, row, segment, select, toggle, toast } from './ui';
import type { Icon } from './icons';
import { fmtArea, fmtLen, fmtScale, parseLen } from './units';
import { fillArea, findStencil, mkStroke, myStencils } from './tools';
import { opening, STENCILS, stencilBox, type Stencil } from './stencils';
import { HATCHES } from './hatch';
import { perimeter } from './prims';
import { drawEl, rasterize } from './view';
import type { Media } from './assets';
import { csv, toDxf, toPdf } from './export';
import { saveAs } from './platform';
import { saveMine } from './files';
import { strToU8 } from 'fflate';
import logo from './logo.png';

export const SHEETS: Record<string, [number, number]> = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
export const SCALES = [1, 5, 10, 20, 25, 50, 75, 100, 125, 200, 250, 500, 1000, 1250, 2500];
export const PAPERS = ['#ffffff', '#fbf6e9', '#eef3f8', '#f1f1ef'];
const units: [Unit, string][] = [['mm', 'mm'], ['cm', 'cm'], ['m', 'm'], ['in', 'in'], ['ft', 'ft']];
export const UNITS = units;
export const TOOL_ICON: Record<ToolId, Icon> = { select: 'select', pen: 'tech', eraser: 'eraser', line: 'line', wall: 'wall', shape: 'shape', dim: 'dim', fill: 'fill', stencil: 'stencil', text: 'text', scale: 'scale', hand: 'hand' };

export function swatches(list: string[], v: string | null, set: (c: string) => void, any = true) {
  return h('div', { className: 'sws', role: 'group', 'aria-label': t('colour') }, ...list.map(c => h('button', { type: 'button', className: 'sw', style: `background:${c}`, title: c, 'aria-label': c, 'aria-pressed': String(c === v), onclick: (e: Event) => { (e.currentTarget as HTMLElement).parentElement!.querySelectorAll('.sw').forEach(x => x.setAttribute('aria-pressed', String(x === e.currentTarget))); set(c); } })),
    any && h('span', { className: 'sw any', title: t('customColour'), 'aria-pressed': String(!!v && !list.includes(v)), style: v && !list.includes(v) ? `background:${v}` : undefined }, h('input', { type: 'color', value: v ?? '#000000', 'aria-label': t('customColour'), onchange: (e: Event) => set((e.target as HTMLInputElement).value) })));
}
export async function newSketch(): Promise<{ w: number; h: number; scale: number; unit: Unit; color: string } | null> {
  let sheet = 'A3', land = true, color = PAPERS[0], scale = '100', unit: Unit = 'm';
  const r = await dialog(t('newSketch').replace('…', ''), [row(t('paperSize'), select(Object.keys(SHEETS).map(k => [k, k]), sheet, v => sheet = v, t('paperSize'))), row('', segment([['l', t('landscape')], ['p', t('portrait')]], 'l', v => land = v === 'l')), row(t('scale'), select(SCALES.map(s => [String(s), fmtScale(s)]), scale, v => scale = v, t('scale'))), row(t('unit'), segment(units, unit, v => unit = v)), row(t('background'), swatches(PAPERS, color, c => color = c))], [{ label: t('cancel'), value: '' }, { label: t('create'), value: 'ok' }]);
  if (r !== 'ok') return null; const [a, b] = SHEETS[sheet]; return { w: land ? a : b, h: land ? b : a, scale: +scale, unit, color };
}
/** İki noktadan ölçek: kâğıt uzunluğu bilinir, gerçek uzunluk sorulur. */
export async function scaleDialog(paper: number, unit: Unit, many: boolean): Promise<{ scale: number; unit: Unit; all: boolean } | null> {
  let all = many, u = unit; const i = h('input', { className: 'field', style: 'flex:1;min-width:0', autofocus: true, placeholder: { mm: '3500', cm: '350', m: '3.50', in: '138', ft: "11'6" }[u], 'aria-label': t('realLen') }), out = h('p', { 'aria-live': 'polite' }, ' ');
  const val = () => { const mm = parseLen(i.value, u); if (!mm) return null; const s = mm / paper, n = SCALES.reduce((a, b) => Math.abs(b - s) < Math.abs(a - s) ? b : a); return { s, near: Math.abs(n / s - 1) < 0.015 ? n : 0 }; };
  let snap = true; const chk = toggle('', true, v => { snap = v; }); chk.hidden = true;
  const upd = () => { const v = val(); out.textContent = v ? `${t('scale')} ${fmtScale(v.s)}` : ' '; chk.hidden = !v?.near || fmtScale(v.near) === fmtScale(v.s); if (v?.near) chk.querySelector('span')!.textContent = `${t('scale')} ${fmtScale(v.near)}`; ok.disabled = !v; };
  i.addEventListener('input', upd);
  const p = dialog(t('setScale'), [h('p', {}, t('realLen')), h('div', { className: 'frow' }, i, segment(units, u, v => { u = v; upd(); })), out, chk, many && toggle(t('allPages'), all, v => all = v)], [{ label: t('cancel'), value: '' }, { label: t('done'), value: 'ok' }]);
  const ok = p.el.querySelector<HTMLButtonElement>('.actions button:last-child')!; upd(); if (await p !== 'ok') return null; const v = val(); return v ? { scale: snap && v.near ? v.near : v.s, unit: u, all } : null;
}
export async function settings(A: App, dark: string, setTheme: (v: 'system' | 'light' | 'dark') => void, setLang: (l: Lang) => void) {
  const p = A.p, ch = () => { A.save(); A.ui(); };
  await dialog(t('settings'), [h('h3', {}, t('appearance')), segment([['system', t('system')], ['light', t('light')], ['dark', t('dark')]], dark as 'system', setTheme), h('h3', {}, t('language')), segment([['en', 'English'], ['tr', 'Türkçe'], ['de', 'Deutsch']], lang, setLang), h('h3', {}, t('drawing')), h('div', {}, toggle(t('holdS'), p.hold, v => { p.hold = v; ch(); }), toggle(t('showLen'), p.showLen, v => { p.showLen = v; ch(); }), toggle(t('snapPts'), p.snap, v => { p.snap = v; ch(); }), toggle(t('touchDraw'), p.touchDraw, v => { p.touchDraw = v; ch(); }))], [{ label: t('done'), value: 'ok' }]);
}
export const about = (version: string) => dialog(t('about'), [h('div', { className: 'aboutd' }, h('img', { src: logo, alt: '' }), h('b', {}, 'Stippla Trace'), h('span', { className: 'muted' }, `${t('version')} ${version}`)), h('p', {}, t('aboutLine')), h('p', {}, t('licence')), h('p', {}, t('credits'))], [{ label: t('thirdParty'), value: 'third' }, { label: t('done'), value: 'ok' }]).then(v => { if (v === 'third') void licences(); });
async function licences() {
  const text = await fetch('licences/THIRD-PARTY.txt').then(r => r.text());
  await dialog(t('thirdParty'), [h('pre', { className: 'lic', tabIndex: 0 }, text)], [{ label: t('done'), value: 'ok' }], 680);
}
export async function editToolbar(A: App) {
  const has = new Set(A.p.tools);
  await dialog(t('editBar'), [h('div', { className: 'tgrid' }, ...TOOLS.map(k => { const r = toggle(t(k), has.has(k), v => { v ? has.add(k) : has.delete(k); A.p.tools = TOOLS.filter(x => has.has(x)); A.save(); A.ui(); }); r.prepend(icon(TOOL_ICON[k])); return r; }))], [{ label: t('done'), value: 'ok' }], 460);
}
export async function exportDialog(A: App, media: Media, name: string) {
  const P = A.s.P, many = A.s.doc.pages.length > 1; let f: 'pdf' | 'png' | 'dxf' = 'pdf', all = many, sc = '', sheet = '', dpi = '200';
  const body = h('div', { style: 'display:grid;gap:10px;min-height:170px;align-content:start' }), note = h('p');
  const draw = () => { note.textContent = t(f === 'pdf' ? 'pdfNote' : f === 'png' ? 'pngNote' : 'dxfNote'); body.replaceChildren(...[f === 'pdf' && many && row(t('pages'), segment([['1', t('thisPage')], ['a', t('everyPage')]], all ? 'a' : '1', v => all = v === 'a')), f === 'pdf' && row(t('scale'), select([['', `${t('asDrawn')} (${fmtScale(P.scale)})`], ...SCALES.map(s => [String(s), fmtScale(s)] as [string, string])], sc, v => sc = v, t('scale'))), f === 'pdf' && row(t('paperSize'), select([['', t('fitSheet')], ...Object.keys(SHEETS).flatMap(k => [[k + 'l', `${k} ${t('landscape').toLowerCase()}`], [k + 'p', `${k} ${t('portrait').toLowerCase()}`]] as [string, string][])], sheet, v => sheet = v, t('paperSize'))), f === 'png' && row(t('resolution'), segment([['100', '100 dpi'], ['200', '200 dpi'], ['300', '300 dpi']], dpi, v => dpi = v))].filter((x): x is HTMLDivElement => !!x), note); };
  draw(); if (await dialog(t('exportT'), [segment([['pdf', 'PDF'], ['png', 'PNG'], ['dxf', 'DXF']], f, v => { f = v; draw(); }), body], [{ label: t('cancel'), value: '' }, { label: t('exportT'), value: 'ok' }]) !== 'ok') return;
  const make = async (): Promise<Uint8Array> => {
    A.busy(true); await new Promise(r => setTimeout(r, 30));
    try {
      if (f === 'dxf') return strToU8(toDxf(A.s.doc, P));
      if (f === 'png') { const cap = Math.sqrt(120e6 / (P.w * P.h)), c = await rasterize(A.s, P, Math.min(+dpi / 25.4, cap), media.image, media.base); return new Uint8Array(await (await new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('png')), 'image/png'))).arrayBuffer()); }
      const s = sheet && SHEETS[sheet.slice(0, 2)]; return await toPdf(A.s.doc, all ? A.s.doc.pages : [P], A.s.assets, new Uint8Array(await (await fetch('Inter_400Regular.ttf')).arrayBuffer()), { scale: +sc || undefined, sheet: s ? sheet.endsWith('p') ? [s[1], s[0]] : s : undefined });
    } finally { A.busy(false); }
  };
  try { if (await saveAs(name, f, f.toUpperCase(), make)) toast(t('saved')); } catch (e) { console.error(e); toast(t('errSave'), true); }
}
// ---------- mahal listesi ----------
export async function rooms(A: App, name: string) {
  const P = A.s.P, U = A.s.doc.unit, fills = P.layers.flatMap(l => l.els.filter((e): e is Fill => e.t === 'fill' && e.label)), per = (f: Fill) => perimeter(f.rings) * P.scale, tot = fills.reduce((s, f) => s + fillArea(f, P.scale), 0);
  const names = new Map(fills.map((f, i) => [f.id, f.name || `${t('room')} ${i + 1}`]));
  const r = await dialog(t('rooms'), [fills.length ? h('div', { style: 'max-height:380px;overflow:auto' }, h('table', { className: 'rooms' }, h('thead', {}, h('tr', {}, h('th', {}, t('room')), h('th', {}, t('areaT')), h('th', {}, t('perim')))), h('tbody', {}, ...fills.map(f => h('tr', {}, h('td', {}, h('input', { value: names.get(f.id), 'aria-label': t('roomName'), oninput: (e: Event) => names.set(f.id, (e.target as HTMLInputElement).value) })), h('td', {}, fmtArea(fillArea(f, P.scale), U)), h('td', {}, fmtLen(per(f), U)))), h('tr', {}, h('td', {}, t('total')), h('td', {}, fmtArea(tot, U)), h('td'))))) : h('p', {}, t('noRooms'))],
    fills.length ? [{ label: t('cancel'), value: '' }, { label: t('saveCsv'), value: 'csv' }, { label: t('insertTable'), value: 'ins' }] : [{ label: t('done'), value: '' }], 480);
  if (r !== 'csv' && r !== 'ins') return;
  const rows = [...fills.map(f => [names.get(f.id)!, fmtArea(fillArea(f, P.scale), U), fmtLen(per(f), U)]), [t('total'), fmtArea(tot, U), '']];
  A.s.commit(A.s.withPage(p => ({ ...p, layers: p.layers.map(l => l.els.some(e => names.has(e.id)) ? { ...l, els: l.els.map(e => e.t === 'fill' && names.has(e.id) ? { ...e, name: names.get(e.id)! } : e) } : l) })), 'rooms');
  const all = [[t('room'), t('areaT'), t('perim')], ...rows];
  if (r === 'csv') { try { if (await saveAs(`${name} ${t('rooms')}`, 'csv', 'CSV', async () => strToU8(csv(all)))) toast(t('saved')); } catch { toast(t('errSave'), true); } return; }
  if (!A.ensureLayer()) return; const size = 2.5, rh = 5.5, W = [40, 24, 24], w = W.reduce((a, b) => a + b), x0 = P.w - w - 10, y0 = 10, pen = { nib: 'tech' as const, color: '#1d1d1f', w: 0.18, o: 1, dash: 'solid' as const };
  const ids: string[] = [], els = [...Array.from({ length: all.length + 1 }, (_, i) => mkStroke([x0, y0 + i * rh, 0.5, x0 + w, y0 + i * rh, 0.5], pen, false)), ...[0, W[0], W[0] + W[1], w].map(x => mkStroke([x0 + x, y0, 0.5, x0 + x, y0 + all.length * rh, 0.5], pen, false)), ...all.flatMap((c, i) => c.flatMap((text, k) => text ? [{ t: 'text' as const, id: uid(), x: x0 + W.slice(0, k).reduce((a, b) => a + b, 0) + 1.5, y: y0 + i * rh + (rh - size * 1.35) / 2, rot: 0, size, color: '#1d1d1f', text }] : []))];
  els.forEach(e => ids.push(e.id)); A.s.add(...els); A.setTool('select'); A.s.select(ids);
}
// ---------- tarama ve şablon seçici ----------
export const hatchName = (k: string | null) => t(`h_${k ?? 'none'}` as Key);
function preview(draw: (c: CanvasRenderingContext2D) => void, w: number, hh: number) { const d = window.devicePixelRatio || 1, c = h('canvas', { width: w * d, height: hh * d, style: `width:${w}px;height:${hh}px` }), g = c.getContext('2d')!; g.scale(d, d); draw(g); return c; }
export function hatchPicker(A: App, anchor: Element, cur: string | null, set: (k: string | null) => void) {
  const g = h('div', { className: 'hats' }, ...[null, ...Object.keys(HATCHES)].map(k => h('button', { className: k === cur ? 'sel' : '', 'aria-pressed': String(k === cur), onclick: () => { closeMenu(); set(k); } }, preview(c => { c.scale(3, 3); drawEl(c, { t: 'fill', id: '', rings: [[0, 0, 20, 0, 20, 14, 0, 14]], color: k ? '#3a3a3e' : A.p.fill.color, o: 1, hatch: k, hs: 1, name: '', label: false, lp: [0, 0], size: 1 }, 1, 'mm', () => null, 3); }, 60, 42), h('span', {}, hatchName(k)))));
  pop(anchor, g, true);
}
export const stencilName = (s: Stencil) => s.name ?? t(s.id as Key);
const thumb = (s0: Stencil, w = 72, hh = 56) => { const s = s0.cut ? opening(s0, 200) : s0, b = stencilBox(s), k = Math.min((w - 8) / (b[2] - b[0] || 1), (hh - 8) / (b[3] - b[1] || 1)), c0 = getComputedStyle(document.documentElement).getPropertyValue('--text'); return preview(c => { c.translate(w / 2, hh / 2); c.scale(k, k); c.translate(-(b[0] + b[2]) / 2, -(b[1] + b[3]) / 2); c.strokeStyle = c0; c.lineWidth = 1.1 / k; c.lineJoin = 'round'; for (const l of s.lines) { c.beginPath(); for (let i = 0; i < l.length; i += 2) c.lineTo(l[i], l[i + 1]); c.stroke(); } }, w, hh); };
export const stencilThumb = (id: string) => thumb(findStencil(id), 30, 26);
let cat: Stencil['cat'] = 'furniture';
export function stencilPicker(A: App, anchor: Element) {
  const cats: [Stencil['cat'], Key][] = [['furniture', 'furniture'], ['bath', 'bathC'], ['kitchen', 'kitchen'], ['openings', 'openings'], ['people', 'people'], ['site', 'site'], ['mine', 'mine']], box = h('div', { className: 'stens' });
  const draw = () => { const l = cat === 'mine' ? myStencils.list : STENCILS.filter(s => s.cat === cat); box.replaceChildren(h('div', { className: 'cats' }, ...cats.map(([k, n]) => h('button', { 'aria-pressed': String(k === cat), onclick: () => { cat = k; draw(); } }, t(n)))), l.length ? h('div', { className: 'hats' }, ...l.map(s => h('button', { className: s.id === A.stencil ? 'sel' : '', oncontextmenu: (e: Event) => { e.preventDefault(); if (s.cat !== 'mine') return; myStencils.list = myStencils.list.filter(x => x !== s); saveMine(myStencils.list); draw(); }, onclick: () => { A.stencil = s.id; closeMenu(); A.setTool('stencil'); } }, thumb(s), h('span', {}, stencilName(s))))) : h('p', { className: 'muted' }, t('mineEmpty'))); };
  draw(); pop(anchor, box, true);
}
