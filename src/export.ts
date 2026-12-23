import { BlendMode, LineCapStyle, LineJoinStyle, PDFDocument, PDFName, PDFOperator, PDFOperatorNames as N, PDFNumber, PDFHexString, closePath, concatTransformationMatrix, lineTo, moveTo, popGraphicsState, pushGraphicsState, rgb, setDashPattern, setFillingColor, setGraphicsState, setLineCap, setLineJoin, setLineWidth, setStrokingColor, stroke, type PDFFont, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { Colors, DxfWriter, HatchBoundaryPaths, HatchPolylineBoundary, HatchPredefinedPatterns, LWPolylineFlags, TextHorizontalAlignment, TextVerticalAlignment, TrueColor, Units, pattern, point2d, point3d, vertex } from '@tarikjabiri/dxf';
import type { Asset, Doc, Layer, Mat, Page } from './types';
import { DASHES, explode, flatten, type Prim } from './prims';
import { MMPT } from './assets';

const hex = (c: string) => { const n = parseInt(c.slice(1), 16); return [(n >> 16 & 255), (n >> 8 & 255), (n & 255)] as const; };
const col = (c: string) => { const [r, g, b] = hex(c); return rgb(r / 255, g / 255, b / 255); };
const on = (P: Page, l: Layer) => l.visible && (!l.group || (P.groups.find(g => g.id === l.group)?.visible ?? true));
export interface PdfOpts { /** hedef ölçek (1:N); boşsa çizildiği gibi */ scale?: number; sheet?: [number, number] }

/** Vektör PDF: sayfa ölçüsü kâğıtla bire bir. */
export async function toPdf(doc: Doc, pages: Page[], assets: Map<string, Asset>, font: Uint8Array, opt: PdfOpts = {}): Promise<Uint8Array> {
  const out = await PDFDocument.create(); out.registerFontkit(fontkit); out.setProducer('Stippla Trace'); out.setCreator('Stippla Trace');
  let F: PDFFont | null = null; const src = new Map<string, PDFDocument>();
  for (const P of pages) {
    const k = opt.scale ? P.scale / opt.scale : 1, W = opt.sheet?.[0] ?? P.w * k, H = opt.sheet?.[1] ?? P.h * k, pg = out.addPage([W / MMPT, H / MMPT]);
    // sayfa mm'si (y aşağı) → pt (y yukarı), ortalanmış
    const base: Mat = [k / MMPT, 0, 0, -k / MMPT, (W - P.w * k) / 2 / MMPT, (H + P.h * k) / 2 / MMPT];
    const gs = new Map<string, PDFName>(), alpha = (o: number, mul = false) => { const key = o.toFixed(3) + mul; let n = gs.get(key); if (!n) gs.set(key, n = pg.node.newExtGState('G', out.context.obj({ Type: 'ExtGState', ca: o, CA: o, BM: mul ? BlendMode.Multiply : BlendMode.Normal }))); return n; };
    const rect = (c: string, o: number, mul = false) => pg.pushOperators(pushGraphicsState(), setGraphicsState(alpha(o, mul)), concatTransformationMatrix(...base), setFillingColor(col(c)), moveTo(0, 0), lineTo(P.w, 0), lineTo(P.w, P.h), lineTo(0, P.h), closePath(), PDFOperator.of(N.FillNonZero), popGraphicsState());
    if (P.baseVisible) {
      if (P.base.k === 'blank') { if (P.base.color !== '#ffffff') rect(P.base.color, 1); }
      else if (P.base.k === 'pdf') {
        const a = assets.get(P.base.asset)!; let d = src.get(P.base.asset); if (!d) src.set(P.base.asset, d = await PDFDocument.load(a.data, { ignoreEncryption: true }));
        const sp = d.getPage(P.base.n - 1), cb = sp.getCropBox(), rot = ((sp.getRotation().angle % 360) + 360) % 360, e = await out.embedPage(sp, { left: cb.x, bottom: cb.y, right: cb.x + cb.width, top: cb.y + cb.height });
        const nm = pg.node.newXObject('B', e.ref), S = k / 1, ox = (W - P.w * k) / 2 / MMPT, oy = (H - P.h * k) / 2 / MMPT, w = cb.width * S, h = cb.height * S;
        const R: Mat = rot === 90 ? [0, -S, S, 0, ox, oy + w] : rot === 180 ? [-S, 0, 0, -S, ox + w, oy + h] : rot === 270 ? [0, S, -S, 0, ox + h, oy] : [S, 0, 0, S, ox, oy];
        pg.pushOperators(pushGraphicsState(), setGraphicsState(alpha(P.baseO)), concatTransformationMatrix(...R), PDFOperator.of(N.DrawObject, [nm]), popGraphicsState());
      } else { const im = await image(out, assets.get(P.base.asset)!); pg.drawImage(im, { x: base[4], y: base[5] - P.h * k / MMPT, width: P.w * k / MMPT, height: P.h * k / MMPT, opacity: P.baseO }); }
    }
    for (const l of P.layers) {
      if (!on(P, l)) continue; if (l.paper) rect(l.paper, l.paperO);
      for (const e of l.els) for (const p of explode(e, P.scale, doc.unit)) {
        if (p.k === 'text') { F ??= await out.embedFont(font); text(pg, F, p, base, alpha(l.opacity, l.multiply)); continue; }
        if (p.k === 'img') { const im = await image(out, assets.get(p.asset)!), nm = pg.node.newXObject('I', im.ref); pg.pushOperators(pushGraphicsState(), setGraphicsState(alpha(l.opacity, l.multiply)), concatTransformationMatrix(...base), concatTransformationMatrix(...p.m), concatTransformationMatrix(p.w, 0, 0, -p.h, 0, p.h), PDFOperator.of(N.DrawObject, [nm]), popGraphicsState()); continue; }
        pg.pushOperators(pushGraphicsState(), setGraphicsState(alpha(l.opacity * p.o * (p.k === 'poly' && p.grain ? 0.75 : 1), l.multiply || (p.k === 'line' && !!p.mul))), concatTransformationMatrix(...base), ...ops(p), popGraphicsState());
      }
    }
  }
  return out.save();
}
const imgs = new WeakMap<PDFDocument, Map<Asset, Awaited<ReturnType<PDFDocument['embedPng']>>>>();
async function image(out: PDFDocument, a: Asset) {
  let m = imgs.get(out); if (!m) imgs.set(out, m = new Map()); const h = m.get(a); if (h) return h; let r;
  if (a.mime === 'image/jpeg') r = await out.embedJpg(a.data); else if (a.mime === 'image/png') r = await out.embedPng(a.data);
  else { const b = await createImageBitmap(new Blob([a.data as BlobPart], { type: a.mime })), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d')!.drawImage(b, 0, 0); r = await out.embedPng(await (await new Promise<Blob>(ok => c.toBlob(x => ok(x!), 'image/png'))).arrayBuffer()); }
  await r.embed(); m.set(a, r); return r;
}
const curve = (a: number, b: number, c: number, d: number, e: number, f: number) => PDFOperator.of(N.AppendBezierCurve, [a, b, c, d, e, f].map(v => PDFNumber.of(v)));
function ops(p: Exclude<Prim, { k: 'text' } | { k: 'img' }>): PDFOperator[] {
  if (p.k === 'poly') return [setFillingColor(col(p.c)), ...p.r.flatMap(r => [moveTo(r[0], r[1]), ...pairs(r).slice(1).map(q => lineTo(q[0], q[1])), closePath()]), PDFOperator.of(p.nz ? N.FillNonZero : N.FillEvenOdd)];
  const o = [setStrokingColor(col(p.c)), setLineWidth(p.w), setLineCap(p.k === 'line' && (p.dash === 'dash' || p.dash === 'center') ? LineCapStyle.Butt : LineCapStyle.Round), setLineJoin(LineJoinStyle.Round)];
  if (p.k === 'segs') { for (let i = 0; i < p.s.length; i += 4) o.push(moveTo(p.s[i], p.s[i + 1]), lineTo(p.s[i + 2], p.s[i + 3])); return [...o, stroke()]; }
  if (p.dash !== 'solid') { const k = Math.max(0.5, p.w / 0.35); o.push(setDashPattern(DASHES[p.dash].map(v => v * k), 0)); }
  const q = pairs(p.p); o.push(moveTo(...q[0])); if (q.length === 1) o.push(lineTo(q[0][0] + 1e-3, q[0][1]));
  if (p.smooth && q.length > 2) { let [x, y] = q[0]; for (let i = 1; i < q.length - 1; i++) { const l = i === q.length - 2, ex = l ? q[i + 1][0] : (q[i][0] + q[i + 1][0]) / 2, ey = l ? q[i + 1][1] : (q[i][1] + q[i + 1][1]) / 2; o.push(curve(x + 2 / 3 * (q[i][0] - x), y + 2 / 3 * (q[i][1] - y), ex + 2 / 3 * (q[i][0] - ex), ey + 2 / 3 * (q[i][1] - ey), ex, ey)); x = ex; y = ey; } }
  else for (const v of q.slice(1)) o.push(lineTo(...v)); if (p.closed) o.push(closePath()); return [...o, stroke()];
}
const pairs = (r: number[]) => { const o: [number, number][] = []; for (let i = 0; i < r.length; i += 2) o.push([r[i], r[i + 1]]); return o; };
function text(pg: PDFPage, F: PDFFont, p: Extract<Prim, { k: 'text' }>, b: Mat, gs: PDFName) {
  const fk = pg.node.newFontDictionary('F', F.ref), w = F.widthOfTextAtSize(p.text, p.size), x = p.align === 'c' ? -w / 2 : 0, y = -p.size * 0.35, c = Math.cos(p.rot), s = Math.sin(p.rot), nums = (...v: number[]) => v.map(n => PDFNumber.of(n));
  const show = (mode: number) => [PDFOperator.of(N.BeginText), PDFOperator.of(N.SetTextRenderingMode, nums(mode)), PDFOperator.of(N.SetFontAndSize, [fk, PDFNumber.of(p.size)]), PDFOperator.of(N.SetTextMatrix, nums(1, 0, 0, 1, x, y)), PDFOperator.of(N.ShowText, [F.encodeText(p.text) as PDFHexString]), PDFOperator.of(N.EndText)];
  pg.pushOperators(pushGraphicsState(), setGraphicsState(gs), concatTransformationMatrix(...b), concatTransformationMatrix(c, s, -s, c, p.x, p.y), concatTransformationMatrix(1, 0, 0, -1, 0, 0), ...(p.halo ? [setStrokingColor(rgb(1, 1, 1)), setLineWidth(p.size * 0.3), setLineJoin(LineJoinStyle.Round), ...show(1)] : []), setFillingColor(col(p.c)), ...show(0), popGraphicsState());
}

// ---------- DXF ----------
const clean = (s: string) => s.replace(/[<>/\\":;?*|=,`]/g, '_').trim().slice(0, 200) || 'Layer';
/** Gerçek ölçüde (mm), y yukarı. Her eskiz katmanı bir DXF katmanıdır. */
export function toDxf(doc: Doc, P: Page): string {
  const w = new DxfWriter(), S = P.scale, H = P.h * S, X = (v: number) => v * S, Y = (v: number) => H - v * S; w.setUnits(Units.Millimeters);
  w.tables.addLType('DASHED', '__ __', [600, -300]); w.tables.addLType('DOT', '. .', [0, -300]); w.tables.addLType('CENTER', '____ _ ', [1600, -300, 200, -300]);
  const LT = { solid: 'Continuous', dash: 'DASHED', dot: 'DOT', center: 'CENTER' } as const, names = new Set(['0']);
  for (const l of P.layers) {
    if (!on(P, l)) continue; let n = clean(l.name), i = 2; while (names.has(n.toLowerCase())) n = `${clean(l.name)} ${i++}`; names.add(n.toLowerCase()); w.addLayer(n, Colors.White, 'Continuous'); w.setCurrentLayerName(n);
    // siyaha yakın renk 7'dir: AutoCAD koyu zeminde beyaz gösterir
    const C = (c: string) => Math.max(...hex(c)) < 60 ? { colorNumber: 7 } : { trueColor: TrueColor.fromHex(c.slice(1)).toString() }, pl = (p: number[], closed: boolean, o: object) => { const v = pairs(p); if (v.length === 1) w.addPoint(X(v[0][0]), Y(v[0][1]), 0, o); else w.addLWPolyline(v.map(q => ({ point: point2d(X(q[0]), Y(q[1])) })), { ...o, flags: closed ? LWPolylineFlags.Closed : LWPolylineFlags.None }); };
    const hatch = (r: number[][], o: object) => { const b = new HatchBoundaryPaths(); for (const g of r) { const h = new HatchPolylineBoundary(); pairs(g).forEach(q => h.add(vertex(X(q[0]), Y(q[1])))); b.addPolylineBoundary(h); } w.addHatch(b, pattern({ name: HatchPredefinedPatterns.SOLID }), o); };
    for (const e of l.els) for (const p of explode(e, S, doc.unit)) {
      if (p.k === 'line') pl(p.smooth ? flatten(p.p) : p.p, p.closed, { ...C(p.c), lineType: LT[p.dash] });
      else if (p.k === 'poly') { if (p.centre) pl(p.centre, false, C(p.c)); else if (e.t !== 'lines') hatch(p.r, C(p.c)); }
      else if (p.k === 'segs') for (let k = 0; k < p.s.length; k += 4) w.addLine(point3d(X(p.s[k]), Y(p.s[k + 1])), point3d(X(p.s[k + 2]), Y(p.s[k + 3])), C(p.c));
      else if (p.k === 'text' && p.text) { const at = point3d(X(p.x), Y(p.y)); w.addText(at, p.size * S * 0.72, p.text, { ...C(p.c), rotation: -p.rot * 180 / Math.PI, secondAlignmentPoint: at, horizontalAlignment: p.align === 'c' ? TextHorizontalAlignment.Center : TextHorizontalAlignment.Left, verticalAlignment: TextVerticalAlignment.Middle }); }
    }
  }
  return w.stringify();
}
/** Mahal tablosu satırları. */
export const csv = (rows: string[][]) => '\ufeff' + rows.map(r => r.map(c => /[",;\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(';')).join('\r\n');
