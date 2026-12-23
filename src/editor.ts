// Çalışma alanı: üst çubuk, araç hapı, katman paneli, kalem/fare/dokunma girişi.
import type { Aid, AidKind, App, Pen, Prefs, ToolId } from './app';
import { persist, TOOLS } from './app';
import type { Dash, El, Fill, Img, Layer, Mat, Pt, Stroke, Text, Wall } from './types';
import { uid } from './types';
import { newLayer, newPage, type Store } from './store';
import { rasterize, View } from './view';
import { Media } from './assets';
import { t } from './i18n';
import { ask, btn, closeMenu, h, icon, pop, segment, select, slider, toast, toggle, tool, type Item } from './ui';
import type { Icon } from './icons';
import { area, labelPoint, transform, about as aboutM, dist } from './geom';
import { box } from './prims';
import { fmtArea, fmtLen, fmtScale, MM, parseLen } from './units';
import { aidEdges, DimTool, EraserTool, FillTool, findStencil, HandTool, LineTool, mkFill, myStencils, PenTool, pick, RULER, ScaleTool, SelectTool, ShapeTool, snapState, squarePts, StencilTool, stencilFrom, TextTool, WallTool, type PE, type Tool } from './tools';
import { flood, grow, toRegion, wallsOf } from './region';
import { editToolbar, exportDialog, hatchName, hatchPicker, PAPERS, rooms, SCALES, scaleDialog, stencilName, stencilPicker, stencilThumb, swatches, TOOL_ICON, UNITS } from './dialogs';
import { saveMine } from './files';
import { windowButtons } from './home';
import logo from './logo.png';

export interface Shell { home(): void; save(as?: boolean): void; settings(): void; open(): void; newDialog(): void }
const NIB: Record<Pen['nib'], Icon> = { tech: 'tech', marker: 'marker', pencil: 'pencil', highlight: 'highlight' };
const KEYS: Record<string, ToolId> = { v: 'select', b: 'pen', p: 'pen', e: 'eraser', l: 'line', w: 'wall', u: 'shape', d: 'dim', f: 'fill', k: 'stencil', t: 'text', h: 'hand' };
const kbdOf = (id: ToolId) => ({ select: 'V', pen: 'B', eraser: 'E', line: 'L', wall: 'W', shape: 'U', dim: 'D', fill: 'F', stencil: 'K', text: 'T', hand: 'H', scale: '' })[id];

export class Editor implements App {
  v: View; media: Media; tool: ToolId = 'pen'; aid: Aid | null = null; stencil = 'bed2'; penSeen = false;
  root: HTMLElement; private stage: HTMLElement; private bar = h('header', { className: 'bar1', 'data-tauri-drag-region': '' }); private opts = h('div', { className: 'float opts' }); private pill = h('div', { className: 'float', role: 'toolbar' }); private side = h('aside', { className: 'side' }); private hudEl = h('div', { className: 'hud', hidden: true }); private corner = h('div', { className: 'corner' }); private spin = h('div', { className: 'spin', hidden: true });
  private tools: Record<ToolId, Tool>; private temp: ToolId | null = null; private clip: { els: El[]; n: number } | null = null; private panel = true; private sliding = false; private editing: HTMLTextAreaElement | null = null;
  constructor(public s: Store, public p: Prefs, private shell: Shell) {
    const cv = h('canvas'), ov = h('canvas'); this.stage = h('div', { className: 'stage' }, cv, ov, this.corner, this.hudEl, this.spin, h('div', { className: 'dock' }, this.opts, this.pill));
    this.root = h('div', { className: 'work' }, this.bar, this.stage, this.side);
    this.media = new Media(s, () => { this.v.dropImages(); this.v.dropBase(); }); this.v = new View(s, cv, ov, this.media.image, this.media.base);
    this.tools = { select: new SelectTool(this), pen: new PenTool(this), eraser: new EraserTool(this), line: new LineTool(this), wall: new WallTool(this), shape: new ShapeTool(this), dim: new DimTool(this), fill: new FillTool(this, r => this.addFill(r)), stencil: new StencilTool(this), text: new TextTool(this), scale: new ScaleTool(this), hand: new HandTool() };
    this.v.overlay = c => this.overlay(c); this.v.onmove = () => this.cornerInfo();
    s.on(() => { if (!this.root.isConnected) return; this.ui(); this.v.kick(); this.v.tick(); });
    new ResizeObserver(() => { if (this.root.isConnected) this.v.resize(); }).observe(this.stage); this.input();
  }
  get T() { return this.tools[this.temp ?? this.tool]; }
  save() { persist(this.p); }
  toast(x: string, bad = false) { toast(x, bad); }
  busy(on: boolean) { this.spin.textContent = t('working'); this.spin.hidden = !on; }
  hud(text: string | null, at?: Pt) { this.hudEl.hidden = !text; if (!text) return; this.hudEl.textContent = text; const [x, y] = at ?? [20, 20]; this.hudEl.style.left = Math.min(this.v.w - this.hudEl.offsetWidth - 8, x + 18) + 'px'; this.hudEl.style.top = Math.max(8, y - 34) + 'px'; }
  setTool(x: ToolId) { if (this.tool !== x) { this.T.cancel(); this.tool = x; this.temp = null; } if (x !== 'select' && this.s.sel.size) this.s.select([]); this.cursor(); this.ui(); this.v.tick(); }
  private cursor() { this.stage.style.cursor = this.T.cursor; }
  ensureLayer(): boolean {
    if (!this.s.P.layers.length) { const l = newLayer(`${t('layer')} 1`); this.s.setPage({ layers: [l] }); this.s.goLayer(l.id); return true; }
    const L = this.s.L!; if (L.locked || !this.s.layerOn(L)) { toast(t('locked'), true); return false; } return true;
  }
  stencilMenu() { stencilPicker(this, this.opts.querySelector('button') ?? this.pill); }

  // ---------- alan ----------
  private addFill(rings: number[][]) { const f = mkFill(this, rings, labelPoint(rings)); this.s.add(f); }
  async region(at: Pt) {
    const P = this.s.P; if (at[0] < 0 || at[1] < 0 || at[0] > P.w || at[1] > P.h) return; this.busy(true); await new Promise(r => setTimeout(r));
    try {
      const run = async (r: [number, number, number, number], k: number) => { const cv = await rasterize(this.s, P, k, this.media.image, this.media.base, { region: r, walls: true }), W = cv.width, H = cv.height, w = wallsOf(cv); const f = flood(w, W, H, Math.floor((at[0] - r[0]) * k), Math.floor((at[1] - r[1]) * k), this.p.fill.gap * k); return f && { ...f, w, W, H }; };
      const k1 = Math.min(12, Math.sqrt(2.4e6 / (P.w * P.h))), a = await run([0, 0, P.w, P.h], k1); if (!a) { toast(t('errRegion'), true); return; } if (a.leaked) { toast(t('leak'), true); return; }
      let x0 = a.W, y0 = a.H, x1 = 0, y1 = 0; for (let i = 0; i < a.mask.length; i++) if (a.mask[i]) { const x = i % a.W, y = (i - x) / a.W; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const pad = 6, r: [number, number, number, number] = [Math.max(0, (x0 - pad) / k1), Math.max(0, (y0 - pad) / k1), Math.min(P.w, (x1 + pad) / k1), Math.min(P.h, (y1 + pad) / k1)], k2 = Math.min(40, Math.sqrt(4e6 / ((r[2] - r[0]) * (r[3] - r[1]))));
      let b = k2 > k1 * 1.15 ? await run(r, k2) : a, k = k2, o: Pt = [r[0], r[1]]; if (!b || b.leaked || b === a) { b = a; k = k1; o = [0, 0]; }
      grow(b.mask, b.w, b.W, b.H); const g = toRegion(b.mask, b.W, b.H, this.p.fill.islands, false); if (!g) { toast(t('errRegion'), true); return; }
      this.addFill(g.rings.map(q => q.map((v, i) => v / k + o[i % 2])));
    } catch (e) { console.error(e); toast(t('errRegion'), true); } finally { this.busy(false); }
  }
  async nameFill(id: string) { const f = this.s.P.layers.flatMap(l => l.els).find((e): e is Fill => e.id === id && e.t === 'fill'); if (!f) return; const r = await ask(t('roomName'), t('roomName'), f.name, `${fmtArea(area(f.rings) * this.s.P.scale ** 2, this.s.doc.unit)}`); if (r !== null) this.patch(id, { name: r.trim(), label: true }); }
  async editDim(id: string, i: number) { const d = this.s.P.layers.flatMap(l => l.els).find(e => e.id === id); if (d?.t !== 'dim') return; const r = await ask(t('dimText'), t('dimText'), d.text[i] ?? '', t('dimAuto')); if (r !== null) this.patch(id, { text: d.text.map((x, k) => k === i ? r.trim() || null : x) }); }
  private patch(id: string, o: object) { this.s.commit(this.s.withPage(p => ({ ...p, layers: p.layers.map(l => l.els.some(e => e.id === id) ? { ...l, els: l.els.map(e => e.id === id ? { ...e, ...o } as El : e) } : l) }))); }
  askScale(mm: number, done: () => void) { void scaleDialog(mm, this.s.doc.unit, this.s.doc.pages.length > 1).then(r => { done(); if (!r) return; this.applyScale(r.scale, r.all, r.unit); this.setTool('pen'); }); }
  private applyScale(scale: number, all = false, unit = this.s.doc.unit) { this.s.commit({ ...this.s.doc, unit, pages: this.s.doc.pages.map(p => all || p.id === this.s.P.id ? { ...p, scale, scaleSet: true } : p) }); }

  // ---------- metin ----------
  editText(at: Pt, id: string | null) {
    this.editing?.blur(); const old = id ? this.s.P.layers.flatMap(l => l.els).find((e): e is Text => e.id === id && e.t === 'text') : undefined, size = old?.size ?? this.p.text.size, z = this.v.z, p: Pt = old ? [old.x, old.y] : [at[0], at[1] - size * 0.67], q = this.v.toView(p);
    const a = h('textarea', { className: 'tedit', value: old?.text ?? '', rows: 1, spellcheck: false, 'aria-label': t('typeText'), style: `left:${q[0]}px;top:${q[1]}px;font-size:${size * z}px;color:${old?.color ?? this.p.text.color};transform-origin:0 0;transform:rotate(${old?.rot ?? 0}rad)` });
    const fit = () => { a.style.width = '10px'; a.style.height = '10px'; a.style.width = Math.max(40, a.scrollWidth + 6) + 'px'; a.style.height = a.scrollHeight + 'px'; }; let done = false;
    const end = (keep: boolean) => { if (done) return; done = true; const text = a.value.replace(/\s+$/, ''); a.remove(); this.editing = null; this.v.hide = null; this.v.refresh(); if (!keep) return; if (old) { if (!text) { this.s.select([old.id]); this.s.mapSel(() => null); } else if (text !== old.text) this.patch(old.id, { text }); } else if (text) this.s.add({ t: 'text', id: uid(), x: p[0], y: p[1], rot: 0, size, color: this.p.text.color, text }); };
    a.addEventListener('input', fit); a.addEventListener('blur', () => end(true)); a.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') end(false); else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) end(true); }); a.addEventListener('pointerdown', e => e.stopPropagation());
    if (old) { this.v.hide = new Set([old.id]); this.v.refresh(); } this.stage.append(a); this.editing = a; fit(); a.focus(); a.select(); setTimeout(() => { if (!done) a.focus(); });
  }

  // ---------- giriş ----------
  private input() {
    const st = this.stage, rect = () => st.getBoundingClientRect(); let last = { t: 0, v: [0, 0] as Pt }, drag: { id: number; m: Mat; v: Pt } | null = null, act = -1, space = false, aidDrag: ((v: Pt) => void) | null = null;
    const touch = new Map<number, Pt>(); let pinch: { d: number; c: Pt; m: Mat } | null = null;
    const mk = (e: PointerEvent, dbl = false): PE => { const r = rect(), v: Pt = [e.clientX - r.left, e.clientY - r.top]; return { p: this.v.toPage(...v), v, pressure: e.pressure, pen: e.pointerType === 'pen', shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey, dbl }; };
    const onCanvas = (e: Event) => (e.target as HTMLElement).tagName === 'CANVAS' && (e.target as HTMLElement).parentElement === st;
    st.addEventListener('pointerdown', e => {
      if (!onCanvas(e)) return; (document.activeElement as HTMLElement | null)?.blur?.(); st.setPointerCapture(e.pointerId); const q = mk(e); if (e.pointerType === 'pen') this.penSeen = true;
      if (e.pointerType === 'touch') {
        touch.set(e.pointerId, q.v); if (touch.size === 2) { if (act >= 0) { this.T.cancel(); act = -1; } drag = null; const [a, b] = [...touch.values()]; pinch = { d: dist(a, b), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m: this.v.m }; return; }
        if (touch.size > 2) return; if (!this.p.touchDraw && this.T !== this.tools.hand && ['pen', 'eraser', 'highlight'].includes(this.tool)) { drag = { id: e.pointerId, m: this.v.m, v: q.v }; return; }
      }
      const on = this.aidGrab(q.v); if (on && e.button === 0) { aidDrag = on; act = e.pointerId; return; }
      if (e.button === 1 || space || this.tool === 'hand' && e.button === 0) { drag = { id: e.pointerId, m: this.v.m, v: q.v }; st.style.cursor = 'grabbing'; e.preventDefault(); return; }
      if (e.pointerType === 'pen' && (e.buttons & 32 || e.button === 5)) { this.temp = 'eraser'; } else if (e.button !== 0) return;
      const now = performance.now(), dbl = now - last.t < 360 && dist(last.v, q.v) < 7; last = { t: dbl ? 0 : now, v: q.v }; act = e.pointerId; this.T.down({ ...q, dbl }); this.v.tick();
    });
    st.addEventListener('mousedown', e => { if (onCanvas(e)) e.preventDefault(); }); // odak metin kutusunda kalsın
    st.addEventListener('pointermove', e => {
      const q = mk(e); if (touch.has(e.pointerId)) touch.set(e.pointerId, q.v);
      if (pinch && touch.size >= 2) { const [a, b] = [...touch.values()], c: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], k = dist(a, b) / (pinch.d || 1), m = pinch.m; this.v.setM([m[0] * k, m[1] * k, m[2] * k, m[3] * k, (m[4] - pinch.c[0]) * k + c[0], (m[5] - pinch.c[1]) * k + c[1]]); return; }
      if (drag?.id === e.pointerId) { const m = drag.m; this.v.setM([m[0], m[1], m[2], m[3], m[4] + q.v[0] - drag.v[0], m[5] + q.v[1] - drag.v[1]]); this.v.tick(); return; }
      if (act === e.pointerId) { if (aidDrag) { aidDrag(q.v); this.v.tick(); return; } const all = e.getCoalescedEvents?.() ?? []; this.T.move(q, all.length ? all.map(x => mk(x)) : [q]); return; }
      if (act < 0 && e.pointerType !== 'touch') { if (onCanvas(e)) { const g = this.aidGrab(q.v); st.style.cursor = g ? 'move' : this.T.cursor; this.T.hover?.(q); } }
    });
    const up = (e: PointerEvent, ok: boolean) => {
      touch.delete(e.pointerId); if (touch.size < 2) pinch = null; if (drag?.id === e.pointerId) { drag = null; this.cursor(); }
      if (act !== e.pointerId) return; act = -1; if (aidDrag) { aidDrag = null; this.ui(); return; } if (ok) this.T.up(mk(e)); else this.T.cancel(); if (this.T === this.tools.eraser) this.ui(); if (this.temp) { this.temp = null; this.cursor(); this.v.tick(); }
    };
    st.addEventListener('pointerup', e => up(e, true)); st.addEventListener('pointercancel', e => up(e, false));
    st.addEventListener('pointerleave', () => { if (act < 0) { if (this.tool === 'eraser' || this.tool === 'stencil') this.T.hover?.({ p: [-1e6, -1e6], v: [-1e6, -1e6], pressure: 0, pen: false, shift: false, alt: false, ctrl: false }); snapState.at = null; this.v.tick(); } });
    st.addEventListener('wheel', e => {
      if (!onCanvas(e)) return; e.preventDefault(); const r = rect(), v: Pt = [e.clientX - r.left, e.clientY - r.top], u = e.deltaMode === 1 ? 33 : 1;
      if (this.aid && this.aidGrab(v)) { if (this.aid.kind === 'compass') this.aid.r = Math.max(1, this.aid.r * Math.exp(-e.deltaY * u * 0.0005)); else { const s = (e.shiftKey ? 15 : 1) * Math.PI / 180; this.aid.rot = (Math.round(this.aid.rot / s) + Math.sign(e.deltaY || e.deltaX)) * s; } this.ui(); this.v.tick(); return; }
      // izleme dörtgeni (küçük, yatay hareketli) kaydırır; fare tekeri ve kıstırma yakınlaştırır
      const pad = !e.ctrlKey && e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 50) && !e.shiftKey; if (pad) this.v.setM([this.v.m[0], this.v.m[1], this.v.m[2], this.v.m[3], this.v.m[4] - e.deltaX, this.v.m[5] - e.deltaY]); else if (e.shiftKey && !e.ctrlKey) this.v.setM([this.v.m[0], this.v.m[1], this.v.m[2], this.v.m[3], this.v.m[4] - (e.deltaY || e.deltaX), this.v.m[5]]); else this.v.zoomAt(v[0], v[1], Math.exp(-e.deltaY * u * (e.ctrlKey && Math.abs(e.deltaY) < 50 ? 0.01 : 0.0016))); this.v.tick();
    }, { passive: false });
    st.addEventListener('contextmenu', e => { e.preventDefault(); if (!onCanvas(e)) return; const q = mk(e as PointerEvent); if (this.T.active()) { this.T.key?.(new KeyboardEvent('keydown', { key: 'Enter' })); return; } const hit = pick(this, q.p); if (hit && !this.s.sel.has(hit.id)) { this.setTool('select'); this.s.select([hit.id]); } pop(new DOMRect(e.clientX, e.clientY, 0, 0), this.context(hit)); });
    document.addEventListener('keydown', e => {
      if (!this.root.isConnected || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest?.('input,textarea,select')) return; const k = e.key, l = k.toLowerCase(), c = e.ctrlKey || e.metaKey; const go = (f: () => void) => { e.preventDefault(); f(); };
      if (c) {
        if (l === 'z') go(() => { if (this.T.active()) this.T.cancel(); else e.shiftKey ? this.s.redo() : this.s.undo(); }); else if (l === 'y') go(() => this.s.redo()); else if (l === 's') go(() => this.shell.save(e.shiftKey)); else if (l === 'o') go(() => this.shell.open()); else if (l === 'n') go(() => this.shell.newDialog()); else if (l === 'e') go(() => void this.export());
        else if (l === 'd') go(() => this.duplicate()); else if (l === 'a') go(() => { this.setTool('select'); this.s.select(this.s.P.layers.filter(x => !x.locked && this.s.layerOn(x)).flatMap(x => x.els.map(y => y.id))); }); else if (k === '0') go(() => this.v.fit()); else if (k === '+' || k === '=') go(() => this.v.zoomAt(this.v.w / 2, this.v.h / 2, 1.25)); else if (k === '-') go(() => this.v.zoomAt(this.v.w / 2, this.v.h / 2, 0.8)); else if (k === ',') go(() => this.shell.settings()); return;
      }
      if (this.T.key?.(e)) { e.preventDefault(); return; }
      if ((k === ' ' || k === 'Enter') && (e.target as HTMLElement).closest?.('button')) return;
      if (k === ' ') { space = true; st.style.cursor = 'grab'; e.preventDefault(); return; }
      if (k === 'Escape') { if (this.T.active()) this.T.cancel(); else if (this.s.sel.size) this.s.select([]); else if (this.aid) this.setAid(null); return; }
      if (k === 'Delete' || k === 'Backspace') { if (this.s.sel.size) go(() => this.s.mapSel(() => null)); return; }
      if (k.startsWith('Arrow') && this.s.sel.size) { const d = e.shiftKey ? 5 : 0.5, m: Mat = [1, 0, 0, 1, k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0, k === 'ArrowUp' ? -d : k === 'ArrowDown' ? d : 0]; go(() => this.s.mapSel(x => transform(x, m), 'nudge')); return; }
      if (k === 'PageDown' || k === 'PageUp') { go(() => this.turn(k === 'PageDown' ? 1 : -1)); return; }
      if (k === '[' || k === ']') { const f = k === ']' ? 1.25 : 0.8; if (this.tool === 'eraser') this.p.eraser.size = Math.min(40, Math.max(0.5, this.p.eraser.size * f)); else if (this.tool === 'pen') this.pen.w = Math.min(40, Math.max(0.05, +(this.pen.w * f).toFixed(2))); this.save(); this.ui(); this.v.tick(); return; }
      if (/^[1-9]$/.test(k) && this.p.pens[+k - 1]) { this.p.pen = +k - 1; this.save(); this.setTool('pen'); return; }
      if (l === 'g') { this.p.grid.on = !this.p.grid.on; this.save(); this.ui(); this.v.tick(); return; } if (l === 'r') { this.setAid(this.aid ? null : 'ruler'); return; }
      if (KEYS[l] && !e.altKey) this.setTool(KEYS[l]);
    });
    document.addEventListener('keyup', e => { if (e.key === ' ' && space) { space = false; this.cursor(); } });
    const typing = () => !this.root.isConnected || !!(document.activeElement as HTMLElement | null)?.closest?.('input,textarea,dialog');
    document.addEventListener('copy', e => { if (typing() || !this.s.sel.size) return; e.preventDefault(); this.clip = { els: this.s.picked, n: 0 }; e.clipboardData!.setData('text/plain', 'Stippla Trace'); });
    document.addEventListener('cut', e => { if (typing() || !this.s.sel.size) return; e.preventDefault(); this.clip = { els: this.s.picked, n: 0 }; e.clipboardData!.setData('text/plain', 'Stippla Trace'); this.s.mapSel(() => null); });
    document.addEventListener('paste', e => { if (typing()) return; const f = [...e.clipboardData!.files].find(x => x.type.startsWith('image/')); if (f) { e.preventDefault(); void f.arrayBuffer().then(b => this.place(new Uint8Array(b), f.type)); } else if (this.clip) { e.preventDefault(); const n = ++this.clip.n; this.insert(this.clip.els.map(x => transform({ ...x, id: uid() }, [1, 0, 0, 1, 4 * n, 4 * n]))); } });
  }
  private insert(els: El[]) { if (!els.length || !this.ensureLayer()) return; this.s.add(...els); this.setTool('select'); this.s.select(els.map(e => e.id)); }
  /** Görseli etkin katmana, ekranın ortasına koyar. */
  async place(data: Uint8Array, mime: string) { if (!this.ensureLayer()) return; try { const b = await createImageBitmap(new Blob([data as BlobPart], { type: mime })), id = uid(), P = this.s.P, k = Math.min(25.4 / 96, P.w * 0.6 / b.width, P.h * 0.6 / b.height), w = b.width * k, hh = b.height * k, c = this.v.toPage(this.v.w / 2, this.v.h / 2); this.s.assets.set(id, { mime, data }); const e: Img = { t: 'img', id: uid(), asset: id, m: [1, 0, 0, 1, c[0] - w / 2, c[1] - hh / 2], w, h: hh }; b.close(); this.insert([e]); } catch { toast(t('errOpen'), true); } }
  private duplicate() { this.insert(this.s.picked.map(e => transform({ ...e, id: uid() }, [1, 0, 0, 1, 4, 4]))); }
  private mirror() { const e = this.s.picked; if (!e.length) return; const b = e.map(box), x = (Math.min(...b.map(q => q[0])) + Math.max(...b.map(q => q[2]))) / 2, m = aboutM([x, 0], [-1, 0, 0, 1, 0, 0]); this.s.mapSel(q => q.t === 'text' ? { ...q, x: 2 * x - q.x - (box(q)[2] - box(q)[0]) } : transform(q, m)); }
  private moveTo(id: string) { const els = this.s.picked, ids = new Set(els.map(e => e.id)); this.s.commit(this.s.withPage(p => ({ ...p, layers: p.layers.map(l => { const r = l.els.some(e => ids.has(e.id)) && !l.locked ? l.els.filter(e => !ids.has(e.id)) : l.els; return l.id === id ? { ...l, els: [...r, ...els] } : r === l.els ? l : { ...l, els: r }; }) }))); this.s.goLayer(id); }
  private async makeStencil() { const n = await ask(t('stencilName'), t('stencilName'), ''); if (!n) return; const s = stencilFrom(this.s.picked, this.s.P.scale, n.trim()); if (!s) return; myStencils.list = [...myStencils.list, s]; saveMine(myStencils.list); this.stencil = s.id; this.setTool('stencil'); }
  private context(hit: El | null): Item[] {
    if (!hit && !this.s.sel.size) return [{ label: t('fit'), icon: 'fit', on: () => this.v.fit(), kbd: 'Ctrl+0' }, { label: t('grid'), icon: 'grid', checked: this.p.grid.on, on: () => { this.p.grid.on = !this.p.grid.on; this.save(); this.ui(); this.v.tick(); } }];
    return [...(hit?.t === 'fill' ? [{ label: t('roomName'), icon: 'text' as Icon, on: () => void this.nameFill(hit.id) }] : []), ...(hit?.t === 'text' ? [{ label: t('text'), icon: 'text' as Icon, on: () => this.editText([hit.x, hit.y], hit.id) }] : []), { label: t('duplicate'), icon: 'copy', on: () => this.duplicate(), kbd: 'Ctrl+D' }, { label: t('mirror'), icon: 'flip', on: () => this.mirror() }, { label: t('makeStencil'), icon: 'stencil', on: () => void this.makeStencil() }, { label: '', sep: true }, { label: t('del'), icon: 'trash', bad: true, on: () => this.s.mapSel(() => null), kbd: 'Del' }];
  }
  private turn(d: number) { const l = this.s.doc.pages, i = l.findIndex(p => p.id === this.s.P.id) + d; if (l[i]) this.goPage(l[i].id); }
  goPage(id: string) { this.T.cancel(); this.s.goPage(id); this.v.fit(); this.v.refresh(); }
  export() { return exportDialog(this, this.media, this.fileName); }
  get fileName() { return (this.s.name || t('untitled')).replace(/\.stptrace$/i, ''); }

  // ---------- cetvel, gönye, pergel ----------
  setAid(k: AidKind | null) { const c: Pt = [this.v.w / 2, this.v.h / 2 - 40]; if (!k) this.aid = null; else if (k === 'compass') { const p = this.v.toPage(...c); this.aid = { kind: k, x: p[0], y: p[1], rot: 0, r: 110 / this.v.z }; } else this.aid = { kind: k, x: c[0], y: c[1], rot: 0, r: 0 }; this.ui(); this.v.tick(); }
  private local(v: Pt): Pt { const a = this.aid!, c = Math.cos(-a.rot), s = Math.sin(-a.rot), x = v[0] - a.x, y = v[1] - a.y; return [x * c - y * s, x * s + y * c]; }
  private spinAt(): Pt { return this.aid!.kind === 'ruler' ? [RULER[0] / 2 - 26, 0] : this.aid!.kind === 'square45' ? [-60, 20] : [-55, 45]; }
  private aidGrab(v: Pt): ((v: Pt) => void) | null {
    const a = this.aid; if (!a) return null;
    if (a.kind === 'compass') { const c = this.v.toView([a.x, a.y]), g: Pt = [c[0] + a.r * this.v.z + 26, c[1]]; if (dist(v, g) < 14) return w => { const p = this.v.toPage(w[0] - 26, w[1]); a.r = Math.max(0.5, dist(p, [a.x, a.y])); this.hudAid(w); }; if (dist(v, c) < 16) return w => { const p = this.v.toPage(...w); a.x = p[0]; a.y = p[1]; }; return null; }
    const q = this.local(v), s = this.spinAt(), v0 = v, a0 = { ...a };
    if (dist(q, s) < 15) { const r0 = Math.atan2(v[1] - a.y, v[0] - a.x); return w => { const st = Math.PI / 180, r = a0.rot + Math.atan2(w[1] - a.y, w[0] - a.x) - r0, r5 = Math.round(r / (45 * st)) * 45 * st; a.rot = Math.abs(r - r5) < 2.5 * st ? r5 : Math.round(r / st) * st; }; }
    const inR = a.kind === 'ruler' ? Math.abs(q[0]) < RULER[0] / 2 && Math.abs(q[1]) < RULER[1] / 2 - 11 : (() => { const p = squarePts(a.kind); let i = true; for (let k = 0; k < 3; k++) { const A = p[k], B = p[(k + 1) % 3], C = p[(k + 2) % 3], n: Pt = [-(B[1] - A[1]), B[0] - A[0]], L = Math.hypot(...n), sg = Math.sign(n[0] * (C[0] - A[0]) + n[1] * (C[1] - A[1])); if (sg * (n[0] * (q[0] - A[0]) + n[1] * (q[1] - A[1])) / L < 12) i = false; } return i; })();
    return inR ? w => { a.x = a0.x + w[0] - v0[0]; a.y = a0.y + w[1] - v0[1]; } : null;
  }
  private hudAid(v: Pt) { this.hud('r ' + fmtLen(this.aid!.r * this.s.P.scale, this.s.doc.unit), v); setTimeout(() => this.hud(null), 900); }
  private drawAid(c: CanvasRenderingContext2D) {
    const a = this.aid; if (!a) return; const S = getComputedStyle(document.documentElement), fg = S.getPropertyValue('--text'), bg = S.getPropertyValue('--float'), ac = S.getPropertyValue('--accent'); c.save(); c.font = '600 11px Inter'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 1;
    const knob = (x: number, y: number) => { c.beginPath(); c.arc(x, y, 11, 0, 7); c.fillStyle = ac; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.7; c.beginPath(); c.arc(x, y, 5, 0.6, 5.4); c.stroke(); c.lineWidth = 1; };
    if (a.kind === 'compass') { const p = this.v.toView([a.x, a.y]), r = a.r * this.v.z; c.strokeStyle = ac; c.lineWidth = 1.5; c.setLineDash([6, 4]); c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.stroke(); c.setLineDash([]); c.beginPath(); c.arc(p[0], p[1], 9, 0, 7); c.fillStyle = bg; c.fill(); c.stroke(); c.beginPath(); c.arc(p[0], p[1], 2, 0, 7); c.fillStyle = ac; c.fill(); knob(p[0] + r + 26, p[1]); c.restore(); return; }
    c.translate(a.x, a.y); c.rotate(a.rot); c.beginPath(); const P: Pt[] = a.kind === 'ruler' ? [[-RULER[0] / 2, -RULER[1] / 2], [RULER[0] / 2, -RULER[1] / 2], [RULER[0] / 2, RULER[1] / 2], [-RULER[0] / 2, RULER[1] / 2]] : squarePts(a.kind); P.forEach(q => c.lineTo(...q)); c.closePath(); c.globalAlpha = 0.86; c.fillStyle = bg; c.fill(); c.globalAlpha = 1; c.strokeStyle = fg + '55'; c.stroke();
    // gerçek ölçekte bölüntü, üst kenar ya da taban
    const U = this.s.doc.unit, pxU = this.v.z / this.s.P.scale, base = [1, 2, 5]; let st = MM[U] * (U === 'mm' ? 10 : 0.1), i = 0; if (U === 'in' || U === 'ft') st = MM[U]; const dec = [st]; while (st * pxU < 7 && i < 40) { st = dec[0] * base[i % 3 === 0 ? 1 : i % 3 === 1 ? 2 : 0] * 10 ** Math.floor((i + 1) / 3); i++; }
    c.strokeStyle = fg; c.fillStyle = fg; c.globalAlpha = 0.8; const [A, B] = a.kind === 'ruler' ? [[-RULER[0] / 2, -RULER[1] / 2], [RULER[0] / 2, -RULER[1] / 2]] : [squarePts(a.kind)[0], squarePts(a.kind)[1]], up = a.kind === 'ruler' ? 1 : -1, n = Math.floor((B[0] - A[0] - 16) / (st * pxU)), big = st * 10 * pxU < 60 ? 10 : 5; c.beginPath(); for (let k = 0; k <= n; k++) { const x = A[0] + 8 + k * st * pxU, m = k % big === 0 ? 11 : 6; c.moveTo(x, A[1]); c.lineTo(x, A[1] + up * m); } c.stroke(); c.font = '10px Inter'; for (let k = 0; k <= n; k += big) if (k && (a.kind !== 'ruler' || A[0] + 8 + k * st * pxU < RULER[0] / 2 - 90)) c.fillText(fmtLen(k * st, U, false), A[0] + 8 + k * st * pxU, A[1] + up * 18);
    c.globalAlpha = 1; const s = this.spinAt(); knob(...s); c.fillStyle = fg; c.font = '600 12px Inter'; const deg = ((Math.round(-a.rot * 180 / Math.PI) % 360) + 360) % 360; c.translate(s[0] - (a.kind === 'ruler' ? 40 : 0), s[1] + (a.kind === 'ruler' ? 1 : -24)); c.fillText(deg + '°', 0, 0); c.restore();
  }
  private drawGrid(c: CanvasRenderingContext2D) {
    const g = this.p.grid, P = this.s.P; if (!g.on) return; let d = g.step / P.scale; while (d * this.v.z < 7) d *= g.step === 1000 || g.step === 10 ? 5 : 2; const z = this.v.z, a = this.v.toPage(0, 0), b = this.v.toPage(this.v.w, this.v.h), x0 = Math.max(0, a[0]), y0 = Math.max(0, a[1]), x1 = Math.min(P.w, b[0]), y1 = Math.min(P.h, b[1]); if (x1 <= x0 || y1 <= y0) return;
    c.save(); this.v.pageSpace(c); c.beginPath(); c.rect(0, 0, P.w, P.h); c.clip(); c.strokeStyle = c.fillStyle = '#5b86c4'; c.lineWidth = 1 / z; c.beginPath();
    if (g.kind === 'dots') { c.globalAlpha = 0.7; const r = 1.2 / z; for (let x = Math.ceil(x0 / d) * d; x <= x1; x += d) for (let y = Math.ceil(y0 / d) * d; y <= y1; y += d) c.rect(x - r, y - r, 2 * r, 2 * r); c.fill(); }
    else { c.globalAlpha = 0.3; if (g.kind === 'ortho') { for (let x = Math.ceil(x0 / d) * d; x <= x1; x += d) { c.moveTo(x, y0); c.lineTo(x, y1); } for (let y = Math.ceil(y0 / d) * d; y <= y1; y += d) { c.moveTo(x0, y); c.lineTo(x1, y); } } else { const hx = d * Math.cos(Math.PI / 6), k = Math.tan(Math.PI / 6); for (let x = Math.ceil(x0 / hx) * hx; x <= x1; x += hx) { c.moveTo(x, y0); c.lineTo(x, y1); } for (const s of [k, -k]) { const lo = Math.min(y0 - s * x0, y0 - s * x1), hi = Math.max(y1 - s * x0, y1 - s * x1); for (let q = Math.ceil(lo / d) * d; q <= hi; q += d) { c.moveTo(x0, q + s * x0); c.lineTo(x1, q + s * x1); } } } c.stroke(); }
    c.restore();
  }
  private overlay(c: CanvasRenderingContext2D) {
    this.drawGrid(c); this.T.draw?.(c); this.drawAid(c);
    if (snapState.at) { const p = this.v.toView(snapState.at); c.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent'); c.lineWidth = 1.7; c.strokeRect(p[0] - 5, p[1] - 5, 10, 10); }
  }
  private cornerInfo() { const U = this.s.doc?.unit; if (!U) return; const S = this.s.P.scale, px = this.v.z / S, target = 90 / px; let best = 0; for (let e = -1; e < 7; e++) for (const b of [1, 2, 5]) { const v = b * 10 ** e * (U === 'ft' ? 304.8 : U === 'in' ? 25.4 : 1); if (v <= target) best = Math.max(best, v); } this.corner.replaceChildren(h('div', { className: 'scl' }, fmtLen(best, U), h('div', { className: 'sbar', style: `width:${best * px}px` })), h('span', {}, `${Math.round(this.v.z / (96 / 25.4) * 100)}%`)); }

  // ---------- arayüz ----------
  private get pen() { return this.p.pens[this.p.pen]; }
  private req = 0;
  ui() { if (!this.req) this.req = requestAnimationFrame(() => { this.req = 0; if (this.root.isConnected && !(this.T === this.tools.eraser && this.T.active())) this.render(); }); }
  render() {
    const act = document.activeElement as HTMLElement | null, lab = act?.getAttribute('aria-label'), zone = act?.closest('.bar1,.float,.side');
    this.root.className = 'work' + (this.panel ? '' : ' wide'); this.renderBar(); if (!(act?.closest('.opts') && act.tagName === 'INPUT') && !this.sliding) this.renderOpts(); this.renderPill(); if (!this.sliding) this.renderSide(); this.cornerInfo();
    if (lab && zone?.isConnected && !act!.isConnected) zone.querySelector<HTMLElement>(`[aria-label="${CSS.escape(lab)}"]`)?.focus({ preventScroll: true });
  }
  private renderBar() {
    const s = this.s, i = s.doc.pages.findIndex(p => p.id === s.P.id), n = s.doc.pages.length, P = s.P;
    this.bar.replaceChildren(
      h('div', { className: 'l', 'data-tauri-drag-region': '' }, h('button', { className: 'tool', title: t('home'), 'aria-label': t('home'), onclick: () => this.shell.home() }, h('img', { src: logo, alt: '' })), tool('save', `${t('save')} (Ctrl+S)`, () => this.shell.save()), tool('undo', `${t('undo')} (Ctrl+Z)`, () => s.undo(), false, { disabled: !s.canUndo }), tool('redo', `${t('redo')} (Ctrl+Y)`, () => s.redo(), false, { disabled: !s.canRedo }), h('span', { className: 'gap' }),
        h('button', { className: 'pill' + (P.scaleSet ? '' : ' warn'), 'aria-label': t('scale'), title: t('scale'), onclick: (e: Event) => this.scaleMenu(e.currentTarget as Element) }, icon('scale'), P.scaleSet ? fmtScale(P.scale) : t('setScale')), h('button', { className: 'pill' + (this.aid || this.p.grid.on ? ' on' : ''), title: t('aids'), 'aria-label': t('aids'), onclick: (e: Event) => this.aidMenu(e.currentTarget as Element) }, icon('ruler'))),
      h('div', { className: 'title', title: s.path ?? '' }, this.fileName + (s.dirty ? ' •' : '')),
      h('div', { className: 'r', 'data-tauri-drag-region': '' }, n > 1 && tool('left', t('prev'), () => this.turn(-1), false, { disabled: !i }), h('button', { className: 'pill', title: t('pages'), 'aria-label': t('pages'), onclick: (e: Event) => void this.pageMenu(e.currentTarget as Element) }, n > 1 ? `${i + 1} / ${n}` : icon('sheet')), n > 1 && tool('right', t('next'), () => this.turn(1), false, { disabled: i === n - 1 }), tool('fit', `${t('fit')} (Ctrl+0)`, () => this.v.fit()), tool('export', `${t('exportT')} (Ctrl+E)`, () => void this.export()), tool('settings', t('settings'), () => this.shell.settings()), tool('layers', t('layers'), () => { this.panel = !this.panel; this.ui(); }, this.panel), h('span', { className: 'gap' }), windowButtons()));
  }
  private scaleMenu(a: Element) {
    const P = this.s.P, std = SCALES.includes(P.scale); const all = this.s.doc.pages.length > 1;
    pop(a, [{ label: t('known'), icon: 'scale', on: () => this.setTool('scale') }, { label: t('custom') + '…', icon: 'pen-more', on: async () => { const r = await ask(t('scale'), t('scale'), P.scaleSet ? String(+P.scale.toFixed(2)) : '100', '1 : …'); const v = parseFloat((r ?? '').replace(',', '.')); if (v > 0) this.applyScale(v); } }, { label: '', sep: true }, ...SCALES.slice(0, 13).map(v => ({ label: fmtScale(v), checked: P.scaleSet && P.scale === v, on: () => this.applyScale(v) })), ...(std || !P.scaleSet ? [] : [{ label: fmtScale(P.scale), checked: true }]), ...(all ? [{ label: '', sep: true }, { label: t('allPages'), icon: 'copy' as Icon, on: () => this.applyScale(P.scale, true) }] : []), { label: '', sep: true }, { label: '', node: h('div', { style: 'padding:4px 6px' }, segment(UNITS, this.s.doc.unit, u => { this.s.setUnit(u); this.v.tick(); })) }]);
  }
  private aidMenu(a: Element) {
    const p = this.p, g = p.grid, ch = () => { this.save(); this.ui(); this.v.tick(); }, U = this.s.doc.unit, aids: [AidKind, Icon, Parameters<typeof t>[0]][] = [['ruler', 'ruler', 'ruler'], ['square45', 'square', 'square45'], ['square30', 'square', 'square30'], ['compass', 'compass', 'compass']];
    const len = (label: string, v: number, set: (mm: number) => void) => { const i = h('input', { className: 'field', value: fmtLen(v, U), 'aria-label': label, style: 'min-width:0;width:96px' }); i.addEventListener('change', () => { const m = parseLen(i.value, U); if (m) { set(m); ch(); } i.value = fmtLen(m ?? v, U); }); return h('label', { className: 'frow' }, h('span', {}, label), i); };
    pop(a, h('div', {}, h('div', { style: 'display:grid;gap:2px;margin:-6px' }, ...aids.map(([k, i, l]) => h('button', { className: 'pill' + (this.aid?.kind === k ? ' on' : ''), style: 'justify-content:flex-start;height:32px', 'aria-pressed': String(this.aid?.kind === k), onclick: () => { closeMenu(); this.setAid(this.aid?.kind === k ? null : k); } }, icon(i), t(l)))), this.aid?.kind === 'compass' && len(t('radius'), this.aid.r * this.s.P.scale, m => { this.aid!.r = m / this.s.P.scale; }), h('hr'), h('div', { className: 'frow' }, h('span', {}, t('straight')), segment([[0, t('off')], [15, '15°'], [45, '45°'], [90, '90°']], p.angle as 0, v => { p.angle = v; ch(); })), toggle(t('snapPts'), p.snap, v => { p.snap = v; ch(); }), h('hr'), toggle(t('grid'), g.on, v => { g.on = v; ch(); }), segment([['ortho', t('ortho')], ['iso', t('iso')], ['dots', t('dots')]], g.kind, v => { g.kind = v; g.on = true; ch(); }), len(t('gridStep'), g.step, m => { g.step = m; }), toggle(t('snapGrid'), p.gridSnap, v => { p.gridSnap = v; if (v) g.on = true; ch(); })));
  }
  private async pageMenu(a: Element) {
    const s = this.s, g = h('div', { className: 'pgs', style: 'display:grid;gap:6px' }); const wrap = h('div', {}, g, h('div', { style: 'display:flex;gap:8px' }, btn(t('addPage'), () => { closeMenu(); const P = s.P, i = s.doc.pages.indexOf(P), n = newPage(`${t('page')} ${s.doc.pages.length + 1}`, P.w, P.h, { k: 'blank', color: '#ffffff' }, P.scale, true); n.layers = [newLayer(`${t('layer')} 1`)]; s.commit({ ...s.doc, pages: [...s.doc.pages.slice(0, i + 1), n, ...s.doc.pages.slice(i + 1)] }); this.goPage(n.id); }), s.doc.pages.length > 1 && btn(t('del'), () => { closeMenu(); const i = s.doc.pages.indexOf(s.P), r = s.doc.pages.filter(p => p !== s.P); s.commit({ ...s.doc, pages: r }); this.goPage(r[Math.min(i, r.length - 1)].id); })));
    const items = s.doc.pages.map((p, i) => { const c = h('canvas', { width: Math.round(108 * Math.min(1, p.w / p.h)), height: Math.round(108 * Math.min(1, p.h / p.w)) }); g.append(h('button', { className: p.id === s.P.id ? 'sel' : '', title: p.name, onclick: () => { closeMenu(); this.goPage(p.id); } }, c, String(i + 1))); return { p, c }; });
    pop(a, wrap); for (const { p, c } of items) { if (!c.isConnected) return; try { const r = await rasterize(s, p, 216 / Math.max(p.w, p.h), this.media.image, this.media.base); c.width = r.width; c.height = r.height; c.getContext('2d')!.drawImage(r, 0, 0); } catch { /* küçük resim olmadan da çalışır */ } }
  }

  private num(label: string, v: string, set: (s: string) => string) { const i = h('input', { value: v, 'aria-label': label }); const go = () => { i.value = set(i.value); }; i.addEventListener('change', go); i.addEventListener('focus', () => i.select()); i.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') i.blur(); }); return h('label', { className: 'num' }, h('span', {}, label), i); }
  private mm(label: string, v: number, lo: number, hi: number, set: (n: number) => void) { let cur = v; return this.num(label, `${+v.toFixed(2)} mm`, x => { const n = parseFloat(x.replace(',', '.')); if (isFinite(n)) { cur = Math.min(hi, Math.max(lo, n)); set(cur); this.save(); this.ui(); this.v.tick(); } return `${+cur.toFixed(2)} mm`; }); }
  private dashSel(v: Dash, set: (d: Dash) => void) { return select([['solid', t('solid')], ['dash', t('dash')], ['dot', t('dot')], ['center', t('center')]], v, d => { set(d); this.save(); this.ui(); }, t('lineType')); }
  private renderOpts() {
    const p = this.p, ch = () => { this.save(); this.ui(); this.v.tick(); }, o = this.opts; const div = () => h('span', { className: 'div' }); let k: (Node | false | undefined)[] = [];
    switch (this.tool) {
      case 'pen': k = [swatches(p.swatches, this.pen.color, c => { this.pen.color = c; ch(); }), div(), this.mm(t('width'), this.pen.w, 0.05, 40, v => { this.pen.w = v; }), this.dashSel(this.pen.dash, d => { this.pen.dash = d; }), tool('pen-more', t('penSettings'), () => this.penMenu(o.querySelector(`[aria-label="${CSS.escape(t('penSettings'))}"]`)!))]; break;
      case 'eraser': k = [segment([['p', t('partial')], ['w', t('whole')]], p.eraser.whole ? 'w' : 'p', v => { p.eraser.whole = v === 'w'; ch(); }), this.mm(t('size'), p.eraser.size, 0.5, 60, v => { p.eraser.size = v; })]; break;
      case 'line': case 'shape': k = [this.tool === 'shape' && segment([['rect', 'rect', t('rect')], ['ellipse', 'ellipse', t('ellipse')], ['triangle', 'triangle', t('triangle')], ['cloud', 'cloud', t('cloud')], ['arrow', 'arrow', t('arrow')]], p.shape.kind, v => { p.shape.kind = v; ch(); }, true), swatches(p.swatches, p.line.color, c => { p.line.color = c; ch(); }), div(), this.mm(t('width'), p.line.w, 0.05, 20, v => { p.line.w = v; }), this.dashSel(p.line.dash, d => { p.line.dash = d; })]; break;
      case 'wall': { const U = this.s.doc.unit === 'm' ? 'cm' : this.s.doc.unit; k = [this.num(t('thickness'), fmtLen(p.wall.th, U), x => { const m = parseLen(x, U); if (m) { p.wall.th = m; ch(); } return fmtLen(p.wall.th, U); }), h('span', { className: 'muted' }, t('fill').split(' ')[0] && t('filled')), h('div', { className: 'sws' }, h('button', { className: 'sw nil', title: t('none'), 'aria-label': t('none'), 'aria-pressed': String(!p.wall.fill), onclick: () => { p.wall.fill = null; ch(); } }), ...swatches(['#1d1d1f', '#6b6b70', '#b4b4ba'], p.wall.fill, c => { p.wall.fill = c; ch(); }).children)]; break; }
      case 'dim': k = [segment([['lin', t('single')], ['chain', t('chain')], ['ang', t('angle')]], p.dim.kind, v => { this.T.cancel(); p.dim.kind = v; ch(); }), p.dim.kind !== 'ang' && segment([['a', t('aligned')], ['h', t('horizontal')], ['v', t('vertical')]], p.dim.dir, v => { p.dim.dir = v; ch(); }), this.mm(t('text'), p.dim.size, 1, 20, v => { p.dim.size = v; }), swatches(p.swatches.slice(0, 4), p.dim.color, c => { p.dim.color = c; ch(); })]; break;
      case 'fill': { const b = h('button', { className: 'pill', 'aria-label': t('hatch'), onclick: () => hatchPicker(this, b, p.fill.hatch, v => { p.fill.hatch = v; ch(); }) }, icon('fill'), hatchName(p.fill.hatch)); k = [b, swatches(p.swatches, p.fill.color, c => { p.fill.color = c; ch(); }), div(), this.mm(t('gap'), p.fill.gap, 0, 20, v => { p.fill.gap = v; }), tool('table', t('rooms'), () => void rooms(this, this.fileName)), tool('pen-more', t('more'), () => pop(o.querySelector(`[aria-label="${CSS.escape(t('more'))}"]`)!, h('div', {}, slider(t('opacity'), p.fill.o, 0.05, 1, 0.05, v => Math.round(v * 100) + '%', v => { p.fill.o = v; this.save(); }), slider(t('hatchScale'), p.fill.hs, 0.4, 4, 0.1, v => Math.round(v * 100) + '%', v => { p.fill.hs = v; this.save(); }), toggle(t('showArea'), p.fill.label, v => { p.fill.label = v; ch(); }), toggle(t('islands'), p.fill.islands, v => { p.fill.islands = v; ch(); })), true))]; break; }
      case 'stencil': { const b = h('button', { className: 'pill', 'aria-label': t('stencil'), onclick: () => stencilPicker(this, b) }, stencilThumb(this.stencil), stencilName(findStencil(this.stencil)), icon('down')); k = [b, h('span', { className: 'muted' }, t('stencilHint'))]; break; }
      case 'text': k = [this.mm(t('size'), p.text.size, 1, 60, v => { p.text.size = v; }), swatches(p.swatches, p.text.color, c => { p.text.color = c; ch(); })]; break;
      case 'scale': k = [h('span', {}, t('known2')), btn(t('cancel'), () => { this.T.cancel(); this.setTool('pen'); })]; break;
      case 'select': { const e = this.s.picked; if (!e.length) break; const col = e.map(x => 'color' in x ? x.color : null).find(x => x) ?? null, w = e.find((x): x is Stroke | Wall => x.t === 'stroke' || x.t === 'wall'), others = this.s.P.layers.filter(l => !l.locked && l.id !== this.s.layer); const mv = tool('layers', t('moveTo'), () => pop(mv, others.map(l => ({ label: l.name, on: () => this.moveTo(l.id) })), true)); const f1 = e.length === 1 && e[0].t === 'fill' ? e[0] : null, tx = e.find((x): x is Text => x.t === 'text'); const hb = f1 && h('button', { className: 'pill', 'aria-label': t('hatch'), onclick: () => hatchPicker(this, hb!, f1.hatch, v => this.s.mapSel(x => x.t === 'fill' ? { ...x, hatch: v } : x)) }, icon('fill'), hatchName(f1.hatch));
        k = [h('span', { className: 'muted' }, `${e.length} ${t('nSel')}`), col ? swatches(p.swatches, col, c => this.s.mapSel(x => 'color' in x ? { ...x, color: c } : x)) : false, hb ?? false, w && this.mm(t('width'), w.w, 0.05, 40, v => this.s.mapSel(x => x.t === 'stroke' || x.t === 'wall' ? { ...x, w: v } : x)), tx && !w && this.mm(t('size'), tx.size, 1, 60, v => this.s.mapSel(x => x.t === 'text' ? { ...x, size: v } : x)), w?.t === 'stroke' && this.dashSelSel(w), div(), tool('copy', `${t('duplicate')} (Ctrl+D)`, () => this.duplicate()), tool('flip', t('mirror'), () => this.mirror()), others.length > 0 && mv, tool('stencil', t('makeStencil'), () => void this.makeStencil()), tool('trash', `${t('del')} (Del)`, () => this.s.mapSel(() => null))]; }
    }
    o.replaceChildren(...k.filter((x): x is Node => !!x)); o.hidden = !o.childNodes.length; o.style.display = o.hidden ? 'none' : '';
  }
  private dashSelSel(w: Stroke) { return select([['solid', t('solid')], ['dash', t('dash')], ['dot', t('dot')], ['center', t('center')]], w.dash, d => this.s.mapSel(x => x.t === 'stroke' ? { ...x, dash: d } : x), t('lineType')); }
  private penMenu(a: Element) {
    const p = this.p, n = this.pen, ch = () => { this.save(); this.ui(); };
    pop(a, h('div', {}, segment([['tech', 'tech', t('tech')], ['marker', 'marker', t('marker')], ['pencil', 'pencil', t('pencil')], ['highlight', 'highlight', t('highlight')]], n.nib, v => { n.nib = v; ch(); }, true), slider(t('width'), n.w, 0.05, 12, 0.05, v => `${+v.toFixed(2)} mm`, v => { n.w = v; ch(); }), slider(t('opacity'), n.o, 0.05, 1, 0.05, v => Math.round(v * 100) + '%', v => { n.o = v; ch(); }), slider(t('smooth'), n.smooth, 0, 100, 5, v => v + '%', v => { n.smooth = v; ch(); }), toggle(t('pressure'), n.pressure, v => { n.pressure = v; ch(); }), h('div', { style: 'display:flex;gap:8px' }, p.pens.length < 9 && btn(t('addPen'), () => { closeMenu(); p.pens.push({ ...n, id: uid() }); p.pen = p.pens.length - 1; ch(); }), p.pens.length > 1 && btn(t('delPen'), () => { closeMenu(); p.pens.splice(p.pen, 1); p.pen = Math.max(0, p.pen - 1); ch(); }))), true);
  }
  private renderPill() {
    const p = this.p, has = (x: ToolId) => p.tools.includes(x), tb = (x: ToolId) => has(x) && tool(TOOL_ICON[x], `${t(x as 'pen')} (${kbdOf(x)})`, () => this.setTool(x), this.tool === x), rest = TOOLS.filter(x => !has(x)); const m = tool('more', t('more'), () => pop(m, [...rest.map(x => ({ label: t(x as 'pen'), icon: TOOL_ICON[x], kbd: kbdOf(x), on: () => this.setTool(x) })), { label: t('hand'), icon: 'hand' as Icon, kbd: 'H', on: () => this.setTool('hand') }, { label: '', sep: true }, { label: t('editBar') + '…', icon: 'tools' as Icon, on: () => void editToolbar(this) }], true), this.tool === 'hand' || rest.includes(this.tool));
    const right = (['line', 'wall', 'shape', 'dim', 'fill', 'stencil', 'text'] as ToolId[]).map(tb).filter((x): x is HTMLButtonElement => !!x);
    this.pill.setAttribute('aria-label', t('toolbar')); this.pill.replaceChildren(...[tb('select'), ...(has('pen') ? p.pens.map((n, i) => { const b = h('button', { className: 'tool nib' + (this.tool === 'pen' && p.pen === i ? ' sel' : ''), title: `${t(n.nib)} ${+n.w.toFixed(2)} mm (${i + 1})`, 'aria-label': `${t(n.nib)} ${i + 1}`, 'aria-pressed': String(this.tool === 'pen' && p.pen === i), onclick: () => { p.pen = i; this.save(); this.setTool('pen'); } }, icon(NIB[n.nib]), h('i', { style: `background:${n.color}` })); return b; }) : []), tb('eraser'), right.length > 0 && h('span', { className: 'div' }), ...right, h('span', { className: 'div' }), m].filter((x): x is HTMLElement => !!x));
  }

  // ---------- katman paneli ----------
  private renderSide() {
    const s = this.s, P = s.P, L = s.L, rows: Node[] = [], seen = new Set<string>();
    const more = (l: Layer): Item[] => { const i = P.layers.indexOf(l); return [{ label: t('rename'), icon: 'text', on: () => void this.rename(l) }, { label: t('duplicate'), icon: 'copy', on: () => { const n = { ...l, id: uid(), els: l.els.map(e => ({ ...e, id: uid() })) }; s.setPage({ layers: [...P.layers.slice(0, i + 1), n, ...P.layers.slice(i + 1)] }); s.goLayer(n.id); } }, { label: t('mergeDown'), icon: 'combine', disabled: !i, on: () => { const u = P.layers[i - 1]; s.setPage({ layers: P.layers.filter(x => x !== l).map(x => x === u ? { ...u, els: [...u.els, ...l.els] } : x) }); s.goLayer(u.id); } }, { label: t('up'), disabled: i === P.layers.length - 1, on: () => this.reorder(l.id, i + 1) }, { label: t('downM'), disabled: !i, on: () => this.reorder(l.id, i - 1) }, ...(P.groups.length ? [{ label: '', sep: true }, { label: t('noGroup'), checked: !l.group, on: () => s.setLayer(l.id, { group: null }) }, ...P.groups.map(g => ({ label: g.name, checked: l.group === g.id, on: () => this.toGroup(l, g.id) }))] : []), { label: '', sep: true }, { label: t('del'), icon: 'trash', bad: true, on: () => s.setPage({ layers: P.layers.filter(x => x !== l) }) }]; };
    const ib = (i: Icon, l: string, on: (e: Event) => void) => h('button', { className: 'i', title: l, 'aria-label': l, onclick: on }, icon(i));
    const row = (l: Layer) => { const r = h('div', { className: 'lay' + (l.id === L?.id ? ' sel' : '') + (s.layerOn(l) ? '' : ' off') + (l.group ? ' in' : ''), oncontextmenu: (e: MouseEvent) => { e.preventDefault(); pop(new DOMRect(e.clientX, e.clientY, 0, 0), more(l)); } }, ib(l.visible ? 'eye' : 'eye-off', `${t(l.visible ? 'hide' : 'show')}: ${l.name}`, () => s.setLayer(l.id, { visible: !l.visible })), h('span', { className: 'chip' + (l.paper ? '' : ' sw nil'), style: l.paper ? `background:${l.paper}` : 'border-radius:4px;width:14px;height:14px;background:none' }), h('button', { className: 'nm', 'aria-pressed': String(l.id === L?.id), onclick: () => s.goLayer(l.id), ondblclick: () => void this.rename(l) }, l.name), ib(l.locked ? 'lock' : 'unlock', `${t(l.locked ? 'unlock' : 'lock')}: ${l.name}`, () => s.setLayer(l.id, { locked: !l.locked })), ib('more', `${t('more')}: ${l.name}`, e => pop(e.currentTarget as Element, more(l)))); r.dataset.id = l.id; this.dragRow(r, l); return r; };
    for (const l of [...P.layers].reverse()) {
      const g = l.group && P.groups.find(x => x.id === l.group); if (!g) { rows.push(row(l)); continue; }
      if (!seen.has(g.id)) { seen.add(g.id); rows.push(this.groupRow(g.id)); } if (g.open) rows.push(row(l));
    }
    for (const g of P.groups) if (!seen.has(g.id)) rows.push(this.groupRow(g.id));
    const br = h('div', { className: 'lay' + (P.baseVisible ? '' : ' off') }, ib(P.baseVisible ? 'eye' : 'eye-off', `${t(P.baseVisible ? 'hide' : 'show')}: ${t('underlay')}`, () => s.setPage({ baseVisible: !P.baseVisible })), h('span', { className: 'chip', style: `background:${P.base.k === 'blank' ? P.base.color : 'var(--control)'}` }), h('span', { className: 'nm', style: 'display:flex;align-items:center' }, P.base.k === 'blank' ? t('paper') : t('underlay')), ib('pen-more', `${t('more')}: ${t('underlay')}`, e => pop(e.currentTarget as Element, h('div', {}, P.base.k === 'blank' ? swatches(PAPERS, P.base.color, c => s.setPage({ base: { k: 'blank', color: c } })) : slider(t('opacity'), P.baseO, 0.05, 1, 0.05, v => Math.round(v * 100) + '%', v => s.setPage({ baseO: v }, 'baseO'), () => s.seal())))));
    const lay = h('div', { className: 'lays' }, ...rows, br), scroll = this.side.querySelector('.lays')?.scrollTop ?? 0;
    const sl = (label: string, v: number, key: 'opacity' | 'paperO') => slider(label, v, 0, 1, 0.05, x => Math.round(x * 100) + '%', x => { this.sliding = true; s.setLayer(L!.id, { [key]: x }, key + L!.id); }, () => { this.sliding = false; s.seal(); this.ui(); });
    this.side.replaceChildren(h('div', { className: 'ph' }, h('span', {}, t('layers')), tool('group', t('addGroup'), () => { const g = { id: uid(), name: `${t('groupT')} ${P.groups.length + 1}`, open: true, visible: true }; s.setPage({ groups: [...P.groups, g], layers: L ? P.layers.map(l => l === L ? { ...l, group: g.id } : l) : P.layers }); }), tool('add', t('addSheet'), () => { const l = { ...newLayer(`${t('layer')} ${P.layers.length + 1}`, '#fffef8'), group: L?.group ?? null }, i = L ? P.layers.indexOf(L) + 1 : 0; s.setPage({ layers: [...P.layers.slice(0, i), l, ...P.layers.slice(i)] }); s.goLayer(l.id); })), lay,
      ...(L ? [h('div', { className: 'props' }, sl(t('opacity'), L.opacity, 'opacity'), h('div', { className: 'frow' }, h('span', {}, t('paper')), h('div', { className: 'sws' }, h('button', { className: 'sw nil', title: t('none'), 'aria-label': t('none'), 'aria-pressed': String(!L.paper), onclick: () => s.setLayer(L.id, { paper: null }) }), ...swatches(['#fffef8', '#f7e9c3', '#dcebf7'], L.paper, c => s.setLayer(L.id, { paper: c })).children)), ...(L.paper ? [sl(t('paperO'), L.paperO, 'paperO')] : []), toggle(t('multiply'), L.multiply, v => s.setLayer(L.id, { multiply: v })))] : []));
    lay.scrollTop = scroll;
  }
  private groupRow(id: string) { const s = this.s, P = s.P, g = P.groups.find(x => x.id === id)!, set = (o: object) => s.setPage({ groups: P.groups.map(x => x.id === id ? { ...x, ...o } : x) }); const m = h('button', { className: 'i', title: t('more'), 'aria-label': `${t('more')}: ${g.name}`, onclick: () => pop(m, [{ label: t('rename'), icon: 'text', on: async () => { const n = await ask(t('rename'), t('groupT'), g.name); if (n?.trim()) set({ name: n.trim() }); } }, { label: t('ungroup'), icon: 'close', on: () => s.setPage({ groups: P.groups.filter(x => x.id !== id), layers: P.layers.map(l => l.group === id ? { ...l, group: null } : l) }) }]) }, icon('more')); return h('div', { className: 'lay' + (g.visible ? '' : ' off') }, h('button', { className: 'i', title: t(g.visible ? 'hide' : 'show'), 'aria-label': `${t(g.visible ? 'hide' : 'show')}: ${g.name}`, onclick: () => set({ visible: !g.visible }) }, icon(g.visible ? 'eye' : 'eye-off')), h('button', { className: 'i', 'aria-label': g.name, 'aria-expanded': String(g.open), onclick: () => set({ open: !g.open }) }, icon(g.open ? 'down' : 'right')), h('button', { className: 'nm', onclick: () => set({ open: !g.open }) }, g.name), m); }
  private toGroup(l: Layer, id: string) { const s = this.s, r = s.P.layers.filter(x => x !== l), n = { ...l, group: id }; let i = -1; r.forEach((x, k) => { if (x.group === id) i = k; }); if (i < 0) s.setLayer(l.id, { group: id }); else s.setPage({ layers: [...r.slice(0, i + 1), n, ...r.slice(i + 1)] }); }
  private reorder(id: string, to: number, group?: string | null) { const P = this.s.P, l = P.layers.find(x => x.id === id)!, r = P.layers.filter(x => x !== l); r.splice(to, 0, group === undefined ? l : { ...l, group }); this.s.setPage({ layers: r }); }
  private async rename(l: Layer) { const n = await ask(t('rename'), t('layer'), l.name); if (n?.trim()) this.s.setLayer(l.id, { name: n.trim() }); }
  /** Satırı sürükleyerek sırala. */
  private dragRow(r: HTMLElement, l: Layer) {
    r.addEventListener('pointerdown', e => {
      if (e.button || (e.target as HTMLElement).closest('.i')) return; const y0 = e.clientY; let over: HTMLElement | null = null, on = false;
      const mv = (m: PointerEvent) => { if (!on && Math.abs(m.clientY - y0) < 6) return; on = true; over?.classList.remove('over'); over = [...this.side.querySelectorAll<HTMLElement>('.lay[data-id]')].find(x => m.clientY < x.getBoundingClientRect().bottom - 18) ?? null; over?.classList.add('over'); r.style.opacity = '.5'; };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); r.style.opacity = ''; over?.classList.remove('over'); if (!on) return; const P = this.s.P, tgt = over && P.layers.find(x => x.id === over!.dataset.id); if (tgt === l) return; const rest = P.layers.filter(x => x !== l); this.reorder(l.id, tgt ? rest.indexOf(tgt) + 1 : 0, tgt ? tgt.group : null); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
  }
  /** Ana ekranda gösterilecek küçük resim. */
  async thumb(): Promise<string> { try { const P = this.s.doc.pages[0]; return (await rasterize(this.s, P, Math.min(352 / P.w, 248 / P.h), this.media.image, this.media.base)).toDataURL('image/jpeg', 0.8); } catch { return ''; } }
  aidEdges() { return aidEdges(this); }
}
