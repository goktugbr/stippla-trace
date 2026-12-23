// .stptrace: zip içinde doc.json + assets/. Çizgiler sayı dizisi olarak durur.
import { strFromU8, strToU8, unzipSync, zip } from 'fflate';
import type { Asset, Doc, Page } from './types';
import { uid } from './types';
import { newPage } from './store';
import { MMPT, pdfDoc } from './assets';

const round = (_k: string, v: unknown) => typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v;
const texts = new WeakMap<object, string>();
/** Öğe değişmezdir: metni bir kez üretilir, sonraki kayıtlar yalnız yenileri yazar. */
const elText = (e: object) => { let t = texts.get(e); if (!t) texts.set(e, t = JSON.stringify(e, round)); return t; };
const withList = (o: object, key: string, list: string[]) => `${JSON.stringify(o, round).slice(0, -1)},"${key}":[${list.join(',')}]}`;
/** Sıkıştırma ayrı iş parçacığında: büyük dosyada bile çizim durmaz. */
export async function pack(doc: Doc, assets: Map<string, Asset>): Promise<Uint8Array> {
  const used = new Set(doc.pages.flatMap(p => [...(p.base.k === 'blank' ? [] : [p.base.asset]), ...p.layers.flatMap(l => l.els.flatMap(e => e.t === 'img' ? [e.asset] : []))]));
  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {}, meta: Record<string, string> = {};
  for (const id of used) { const a = assets.get(id); if (a) { files['assets/' + id] = [a.data, { level: 0 }]; meta[id] = a.mime; } }
  const { pages, ...rest } = doc;
  files['doc.json'] = [strToU8(withList({ app: 'stippla-trace', ...rest, assets: meta }, 'pages', pages.map(({ layers, ...p }) => withList(p, 'layers', layers.map(({ els, ...l }) => withList(l, 'els', els.map(elText))))))), { level: 6 }];
  return new Promise((ok, no) => zip(files, { consume: false }, (e, d) => e ? no(e) : ok(d)));
}
export function unpack(data: Uint8Array): { doc: Doc; assets: Map<string, Asset> } {
  const z = unzipSync(data), raw = z['doc.json']; if (!raw) throw new Error('format');
  const { app, assets: meta, ...doc } = JSON.parse(strFromU8(raw)); if (app !== 'stippla-trace' || doc.v !== 1 || !doc.pages?.length) throw new Error('format');
  const assets = new Map<string, Asset>(); for (const [id, mime] of Object.entries(meta as Record<string, string>)) if (z['assets/' + id]) assets.set(id, { mime, data: z['assets/' + id] });
  return { doc, assets };
}
export const IMG: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp' };
export const extOf = (n: string) => n.split('.').pop()!.toLowerCase();
/** PDF'in her sayfası ya da tek görsel → sayfalar. */
export async function pagesFrom(name: string, data: Uint8Array, assets: Map<string, Asset>, pageName: (n: number) => string): Promise<Page[]> {
  const x = extOf(name), id = uid();
  if (x === 'pdf') { const d = await pdfDoc(data); assets.set(id, { mime: 'application/pdf', data }); const out: Page[] = []; for (let i = 1; i <= d.numPages; i++) { const v = (await d.getPage(i)).getViewport({ scale: MMPT }); out.push(newPage(pageName(i), v.width, v.height, { k: 'pdf', asset: id, n: i }, 100, false)); } return out; }
  const mime = IMG[x]; if (!mime) throw new Error('format');
  const b = await createImageBitmap(new Blob([data as BlobPart], { type: mime })); assets.set(id, { mime, data }); const k = Math.min(25.4 / 96, 1100 / Math.max(b.width, b.height)) || 1, r = newPage(name.replace(/\.[^.]+$/, ''), b.width * Math.max(k, 200 / Math.max(b.width, b.height)), b.height * Math.max(k, 200 / Math.max(b.width, b.height)), { k: 'img', asset: id }, 100, false); b.close(); return [r];
}
