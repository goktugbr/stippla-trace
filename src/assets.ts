// PDF ve görsel altlıklar.
import * as pdfjs from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Mat, Page } from './types';
import type { Store } from './store';
pdfjs.GlobalWorkerOptions.workerSrc = worker;

const pdfs = new WeakMap<Uint8Array, Promise<pdfjs.PDFDocumentProxy>>();
export const pdfDoc = (d: Uint8Array) => { let p = pdfs.get(d); if (!p) pdfs.set(d, p = pdfjs.getDocument({ data: d.slice(), cMapUrl: 'pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: 'pdfjs/standard_fonts/', wasmUrl: 'pdfjs/wasm/', iccUrl: 'pdfjs/iccs/' }).promise); return p; };
const bitmaps = new WeakMap<Uint8Array, { bm: ImageBitmap | null; p: Promise<ImageBitmap> }>();
export const MMPT = 25.4 / 72;

export class Media {
  constructor(private s: Store, private onload: () => void) { }
  bitmap(id: string): Promise<ImageBitmap> {
    const a = this.s.assets.get(id)!; let b = bitmaps.get(a.data);
    if (!b) { const p = createImageBitmap(new Blob([a.data as BlobPart], { type: a.mime })); b = { bm: null, p }; bitmaps.set(a.data, b); p.then(x => { b!.bm = x; this.onload(); }, () => { }); } return b.p;
  }
  image = (id: string): CanvasImageSource | null => { const a = this.s.assets.get(id); if (!a) return null; const b = bitmaps.get(a.data); if (b?.bm) return b.bm; void this.bitmap(id); return null; };
  /** Sayfa altlığını m matrisiyle (mm → piksel) çizer. */
  base = async (c: CanvasRenderingContext2D, P: Page, m: Mat, stale: () => boolean): Promise<boolean> => {
    if (P.base.k === 'blank') return true;
    if (P.base.k === 'img') { const b = await this.bitmap(P.base.asset); if (stale()) return false; c.setTransform(...m); c.imageSmoothingQuality = 'high'; c.drawImage(b, 0, 0, P.w, P.h); return true; }
    const d = await pdfDoc(this.s.assets.get(P.base.asset)!.data), pg = await d.getPage(P.base.n); if (stale()) return false;
    const vm = pg.getViewport({ scale: MMPT });
    await pg.render({ canvas: null, canvasContext: c, viewport: vm, transform: m, background: 'rgba(0,0,0,0)' }).promise; return true;
  };
}
