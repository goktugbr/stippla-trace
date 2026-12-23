import type { Asset, Base, Doc, El, Layer, Page, Unit } from './types';
import { uid } from './types';

export const newLayer = (name: string, paper: string | null = null): Layer => ({ id: uid(), name, visible: true, locked: false, opacity: 1, paper, paperO: 0.45, multiply: false, group: null, els: [] });
export const newPage = (name: string, w: number, h: number, base: Base = { k: 'blank', color: '#ffffff' }, scale = 100, scaleSet = true): Page => ({ id: uid(), name, w, h, scale, scaleSet, base, baseVisible: true, baseO: 1, layers: [], groups: [] });

type Snap = { doc: Doc; page: string; layer: string };
/** Belge değişmezdir: her değişiklik yeni nesneler üretir, geri alma eski belgeyi geri koyar. */
export class Store {
  doc!: Doc; page = ''; layer = ''; sel = new Set<string>();
  assets = new Map<string, Asset>(); path: string | null = null; name = '';
  private undoS: Snap[] = []; private redoS: Snap[] = []; private saved: Doc | null = null;
  private tag = ''; private subs = new Set<() => void>();
  on(f: () => void) { this.subs.add(f); }
  emit() { this.subs.forEach(f => f()); }
  open(doc: Doc, assets: Map<string, Asset>, path: string | null, name: string, saved = false) {
    this.doc = doc; this.assets = assets; this.path = path; this.name = name; this.undoS = []; this.redoS = []; this.sel = new Set(); this.tag = '';
    this.page = doc.pages[0].id; this.layer = doc.pages[0].layers.at(-1)?.id ?? ''; this.saved = saved ? doc : null; this.emit();
  }
  get dirty() { return this.doc !== this.saved; }
  markSaved(d = this.doc) { this.saved = d; this.emit(); }
  get P(): Page { return this.doc.pages.find(p => p.id === this.page) ?? this.doc.pages[0]; }
  get L(): Layer | undefined { return this.P.layers.find(l => l.id === this.layer); }
  get canUndo() { return this.undoS.length > 0; }
  get canRedo() { return this.redoS.length > 0; }
  /** Aynı etiketli art arda değişiklikler tek geri alma adımıdır (kaydırıcılar). */
  commit(doc: Doc, tag = '') {
    if (doc === this.doc) return;
    if (!tag || tag !== this.tag) { this.undoS.push({ doc: this.doc, page: this.page, layer: this.layer }); if (this.undoS.length > 300) this.undoS.shift(); }
    this.tag = tag; this.redoS = []; this.doc = doc; this.fix(); this.emit();
  }
  seal() { this.tag = ''; }
  private swap(from: Snap[], to: Snap[]) {
    const s = from.pop(); if (!s) return;
    to.push({ doc: this.doc, page: this.page, layer: this.layer });
    this.doc = s.doc; this.page = s.page; this.layer = s.layer; this.tag = ''; this.fix(); this.emit();
  }
  undo() { this.swap(this.undoS, this.redoS); }
  redo() { this.swap(this.redoS, this.undoS); }
  private fix() {
    if (!this.doc.pages.some(p => p.id === this.page)) this.page = this.doc.pages[0].id;
    if (!this.P.layers.some(l => l.id === this.layer)) this.layer = this.P.layers.at(-1)?.id ?? '';
    if (this.sel.size) { const all = new Set(this.P.layers.flatMap(l => l.els.map(e => e.id))); this.sel = new Set([...this.sel].filter(i => all.has(i))); }
  }
  withPage(f: (p: Page) => Page, id = this.page): Doc { return { ...this.doc, pages: this.doc.pages.map(p => p.id === id ? f(p) : p) }; }
  setPage(patch: Partial<Page>, tag = '') { this.commit(this.withPage(p => ({ ...p, ...patch })), tag); }
  setLayer(id: string, patch: Partial<Layer>, tag = '') { this.commit(this.withPage(p => ({ ...p, layers: p.layers.map(l => l.id === id ? { ...l, ...patch } : l) })), tag); }
  setUnit(unit: Unit) { this.commit({ ...this.doc, unit }); }
  add(...els: El[]) { const L = this.L; if (L) this.setLayer(L.id, { els: [...L.els, ...els] }); }
  goPage(id: string) { this.page = id; this.sel = new Set(); this.layer = ''; this.fix(); this.emit(); }
  goLayer(id: string) { this.layer = id; this.emit(); }
  select(ids: Iterable<string>) { this.sel = new Set(ids); this.emit(); }
  layerOn(l: Layer) { return l.visible && (!l.group || (this.P.groups.find(g => g.id === l.group)?.visible ?? true)); }
  /** Seçili öğeler, yalnız düzenlenebilir katmanlardan. */
  get picked(): El[] { return this.P.layers.filter(l => !l.locked && this.layerOn(l)).flatMap(l => l.els.filter(e => this.sel.has(e.id))); }
  mapSel(f: (e: El) => El | El[] | null, tag = '') {
    this.commit(this.withPage(p => ({ ...p, layers: p.layers.map(l => { if (l.locked || !l.els.some(e => this.sel.has(e.id))) return l; return { ...l, els: l.els.flatMap(e => { if (!this.sel.has(e.id)) return [e]; const r = f(e); return r === null ? [] : Array.isArray(r) ? r : [r]; }) }; }) })), tag);
  }
}
