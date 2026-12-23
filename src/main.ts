// Stippla Trace. SPDX-License-Identifier: GPL-3.0-or-later
import './style.css';
import { loadPrefs, persist } from './app';
import { newLayer, newPage, Store } from './store';
import { Editor } from './editor';
import { renderHome } from './home';
import { about, newSketch, settings } from './dialogs';
import { closeMenu, dialog, toast } from './ui';
import { setLang, t, type Lang } from './i18n';
import { IMG, extOf, pack, pagesFrom, unpack } from './io';
import { desktop, fromFile, pickFiles, readPath, recovery, saveAs, startup, win, writePath, type Picked } from './platform';
import { loadMine, recents } from './files';
import { myStencils } from './tools';
import type { Asset, Page } from './types';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';

const app = document.getElementById('app')!, p = loadPrefs(), s = new Store(); let version = '', studioTheme: string | null = null, home = true;
myStencils.list = loadMine();
const dark = matchMedia('(prefers-color-scheme: dark)');
const themeOf = () => p.theme || studioTheme || 'system';
const applyTheme = () => { document.documentElement.dataset.theme = themeOf() === 'system' ? dark.matches ? 'dark' : 'light' : themeOf(); if (!home) { ed.v.refresh(); ed.v.tick(); ed.ui(); } };
dark.addEventListener('change', applyTheme);
const setTheme = (x: 'system' | 'light' | 'dark') => { p.theme = x; persist(p); applyTheme(); };
const ed = new Editor(s, p, { home: () => void leave().then(ok => { if (ok) show(true); }), save: as => void save(as), settings: () => openSettings(), open: () => void openAny(), newDialog: () => void newDialog() });
function openSettings() { void settings(ed, themeOf(), setTheme, (l: Lang) => { p.lang = l; persist(p); setLang(l); document.querySelector<HTMLDialogElement>('dialog[open]')?.close(); show(home); openSettings(); }).then(() => { if (home) show(true); }); }
function show(h: boolean) {
  home = h; closeMenu(); if (!h) { if (!ed.root.isConnected) app.replaceChildren(ed.root); ed.v.resize(); ed.render(); return; }
  renderHome(app, { version, theme: themeOf, setTheme, newDialog: () => void newDialog(), blank: () => create(420, 297, 100, '#ffffff'), openAny: () => void openAny(), overPdf: () => void openAny(['pdf'], 'PDF'), overPhoto: () => void openAny(Object.keys(IMG), t('overPhoto')), clip: () => void fromClip(), openPath: x => void openPath(x), settings: openSettings, about: () => void about(version) });
}
const enter = () => { show(false); ed.setTool('pen'); ed.setAid(null); ed.v.fit(); ed.v.refresh(); ed.v.dropBase(); };
function create(w: number, h: number, scale: number, color: string, unit: 'm' = 'm') { const P = newPage(`${t('page')} 1`, w, h, { k: 'blank', color }, scale, true); P.layers = [newLayer(`${t('layer')} 1`)]; s.open({ v: 1, unit, pages: [P] }, new Map(), null, '', true); enter(); }
async function newDialog() { if (!home && !await leave()) return; const r = await newSketch(); if (r) { create(r.w, r.h, r.scale, r.color); s.open({ ...s.doc, unit: r.unit }, s.assets, null, '', true); } else if (home) show(true); }
const FILES = ['stptrace', 'pdf', ...Object.keys(IMG)];
async function openAny(ext = FILES, label = 'Stippla Trace') { const f = await pickFiles(ext, label, true).catch(() => []); if (f.length) await load(f); }
async function openPath(path: string) { try { await load([await readPath(path)]); } catch { toast(t('errOpen'), true); } }
/** Yeni belge açar; açık belgeye bırakılan PDF sayfa, görsel nesne olur. */
async function load(f: Picked[], into = false) {
  try {
    const doc = f.find(x => extOf(x.name) === 'stptrace');
    if (doc) { if (!home && !await leave()) return; const r = unpack(doc.data); s.open(r.doc, r.assets, doc.path, doc.name, true); enter(); if (doc.path) recents.add(doc.path, ed.fileName, await ed.thumb()); return; }
    const ok = f.filter(x => FILES.includes(extOf(x.name))); if (!ok.length) { toast(t('errOpen'), true); return; }
    if (into && !home) { const pages: Page[] = []; for (const x of ok) if (extOf(x.name) === 'pdf') pages.push(...sheets(await pagesFrom(x.name, x.data, s.assets, n => `${t('page')} ${n}`))); else await ed.place(x.data, IMG[extOf(x.name)]); if (pages.length) { s.commit({ ...s.doc, pages: [...s.doc.pages, ...pages] }); ed.goPage(pages[0].id); } return; }
    if (!home && !await leave()) return; const assets = new Map<string, Asset>(), pages: Page[] = []; for (const x of ok) pages.push(...sheets(await pagesFrom(x.name, x.data, assets, n => `${t('page')} ${n}`)));
    s.open({ v: 1, unit: 'm', pages }, assets, null, ok[0].name.replace(/\.[^.]+$/, ''), false); enter();
  } catch (e) { console.error(e); toast(t('errOpen'), true); }
}
const sheets = (l: Page[]) => l.map(x => ({ ...x, layers: [newLayer(`${t('layer')} 1`, '#fffef8')] })).map(x => ({ ...x, layers: x.layers.map(y => ({ ...y, paperO: 0.3 })) }));
async function fromClip() {
  try { for (const i of await navigator.clipboard.read()) { const m = i.types.find(x => x.startsWith('image/')); if (m) { await load([{ name: `${t('clipboard')}.${m === 'image/jpeg' ? 'jpg' : 'png'}`, path: null, data: new Uint8Array(await (await i.getType(m)).arrayBuffer()) }]); s.name = ''; return; } } } catch { /* görsel yok ya da izin yok */ } toast(t('errClip'), true);
}
let saving = false;
async function save(as = false): Promise<boolean> {
  if (saving) return false; saving = true; const d = s.doc;
  try {
    const data = () => pack(d, s.assets); if (s.path && !as) await writePath(s.path, await data()); else { const r = await saveAs(ed.fileName, 'stptrace', 'Stippla Trace', data); if (!r) return false; if (desktop) s.path = r; s.name = r.split(/[\\/]/).pop()!; }
    s.markSaved(d); void recovery.clear(); toast(t('saved')); if (s.path) recents.add(s.path, ed.fileName, await ed.thumb()); return true;
  } catch (e) { console.error(e); toast(t('errSave'), true); return false; } finally { saving = false; }
}
/** Kaydedilmemiş iş varsa sorar; devam edilebilirse true. */
async function leave(): Promise<boolean> {
  if (home || !s.doc || !s.dirty || (!s.canUndo && !s.path)) return true; const r = await dialog(t('saveQ'), [t('saveQ2')].map(x => { const e = document.createElement('p'); e.textContent = x; return e; }), [{ label: t('dontSave'), value: 'no', cls: 'left' }, { label: t('cancel'), value: '' }, { label: t('save'), value: 'ok' }]);
  if (r === 'no') { void recovery.clear(); return true; } return r === 'ok' ? save() : false;
}
// kaza sonucu kapanmaya karşı: durunca kurtarma dosyası
let last: unknown = null, idle = 0; s.on(() => { clearTimeout(idle); idle = window.setTimeout(() => { if (!home && s.dirty && s.canUndo && s.doc !== last) { const d = last = s.doc; void pack(d, s.assets).then(z => s.dirty && s.doc === d ? recovery.write(z) : undefined); } }, 4000); });

document.addEventListener('contextmenu', e => { if (!(e.target as HTMLElement).closest('input,textarea')) e.preventDefault(); });
document.addEventListener('keydown', e => { if (!home || document.querySelector('dialog[open]')) return; if (!(e.ctrlKey || e.metaKey)) return; const k = e.key.toLowerCase(); if (k === 'n') { e.preventDefault(); void newDialog(); } else if (k === 'o') { e.preventDefault(); void openAny(); } else if (k === ',') { e.preventDefault(); openSettings(); } });
document.addEventListener('paste', e => { if (!home || (e.target as HTMLElement).closest('input')) return; const f = [...e.clipboardData!.files].filter(x => FILES.includes(extOf(x.name))); if (f.length) { e.preventDefault(); void Promise.all(f.map(fromFile)).then(x => load(x)); } });
const drop = (on: boolean) => { app.dataset.drop = t('drop'); app.classList.toggle('dropping', on); };
document.addEventListener('dragover', e => { e.preventDefault(); if (e.dataTransfer?.types.includes('Files')) drop(true); }); document.addEventListener('dragleave', e => { if (!e.relatedTarget) drop(false); });
document.addEventListener('drop', e => { e.preventDefault(); drop(false); const f = [...(e.dataTransfer?.files ?? [])]; if (f.length) void Promise.all(f.map(fromFile)).then(x => load(x, true)); });

async function boot() {
  const st = await startup(); version = st.version; if (st.test) expose(); studioTheme = st.theme; setLang(p.lang || (st.language as Lang) || 'en'); applyTheme(); show(true); await document.fonts.load('20px Inter').catch(() => { });
  if (win) {
    await invoke('show_window'); await win.onCloseRequested(async e => { e.preventDefault(); if (await leave()) await win!.destroy(); });
    await win.onDragDropEvent(e => { const d = e.payload; if (d.type === 'enter' || d.type === 'over') drop(true); else { drop(false); if (d.type === 'drop' && d.paths.length) void Promise.all(d.paths.map(readPath)).then(x => load(x, true), () => toast(t('errOpen'), true)); } });
    await listen<string>('open-file', e => void openPath(e.payload));
    await listen('studio-settings', async () => { const n = await invoke<{ theme: string | null; language: string | null }>('startup'); studioTheme = n.theme; if (!p.lang && n.language) setLang(n.language as Lang); applyTheme(); if (home) show(true); });
  }
  if (st.file) await openPath(st.file);
  else if (st.recovery) { const r = await dialog(t('recovered'), [Object.assign(document.createElement('p'), { textContent: t('recovered2') })], [{ label: t('discard'), value: 'no' }, { label: t('recover'), value: 'ok' }]); if (r === 'ok') try { const x = unpack(await recovery.read()); s.open(x.doc, x.assets, null, '', false); s.commit({ ...s.doc }); enter(); } catch { toast(t('errOpen'), true); } else void recovery.clear(); }
}
const expose = () => Object.assign(window, { trace: { s, ed, pack, unpack, save, writePath, readPath, recovery } });
if (import.meta.env.DEV) expose();
void boot();
