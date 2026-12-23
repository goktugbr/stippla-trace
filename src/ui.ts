// Küçük DOM yardımcıları ve ortak denetimler.
import { ICONS, type Icon } from './icons';
import { t } from './i18n';
type Kid = Node | string | null | undefined | false;
type Props = Record<string, unknown>;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, p: Props = {}, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(p)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener); else if (k in e && k !== 'list' && !k.startsWith('aria')) (e as unknown as Props)[k] = v; else e.setAttribute(k, v === true ? '' : String(v)); }
  e.append(...kids.flat().filter((x): x is Node | string => !!x || x === '')); return e;
}
export function icon(n: Icon): SVGSVGElement { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = ICONS[n]; return s; }
export const tool = (i: Icon, label: string, on: () => void, sel = false, extra: Props = {}) => h('button', { className: 'tool' + (sel ? ' sel' : ''), title: label, 'aria-label': label, 'aria-pressed': sel ? 'true' : undefined, onclick: on, ...extra }, icon(i));
export const btn = (label: string, on: () => void, cls = '') => h('button', { className: 'btn ' + cls, onclick: on }, label);
export interface Item { label: string; icon?: Icon; on?: () => void; checked?: boolean; bad?: boolean; disabled?: boolean; kbd?: string; node?: Node; sep?: boolean }

let openMenu: HTMLElement | null = null, menuOwner: Element | null = null;
export function closeMenu() { openMenu?.remove(); openMenu = null; menuOwner?.classList.remove('open'); menuOwner = null; }
/** Bir öğenin yanında açılan menü ya da panel. */
export function pop(anchor: Element | DOMRect, body: Item[] | Node, up = false): void {
  if (anchor instanceof Element && menuOwner === anchor) { closeMenu(); return; }
  closeMenu(); const m = h('div', { className: 'menu', role: Array.isArray(body) ? 'menu' : 'dialog' });
  if (Array.isArray(body)) for (const i of body) { if (i.sep) { m.append(h('hr')); continue; } if (i.node) { m.append(i.node); continue; } m.append(h('button', { className: i.bad ? 'bad' : '', role: i.checked === undefined ? 'menuitem' : 'menuitemcheckbox', 'aria-checked': i.checked === undefined ? undefined : String(i.checked), disabled: i.disabled, onclick: () => { closeMenu(); i.on?.(); } }, i.icon && icon(i.icon), h('span', {}, i.label), i.checked && icon('check'), i.kbd && h('kbd', {}, i.kbd))); }
  else { m.classList.add('panel'); m.append(body); }
  document.body.append(m); openMenu = m; if (anchor instanceof Element) { menuOwner = anchor; anchor.classList.add('open'); }
  const a = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor, r = m.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  m.style.left = Math.max(8, Math.min(W - r.width - 8, a.left + (up ? (a.width - r.width) / 2 : 0))) + 'px';
  let y = up || a.bottom + r.height + 14 > H ? a.top - r.height - 8 : a.bottom + 6; if (y < 8) y = Math.max(8, Math.min(H - r.height - 8, a.bottom + 6)); m.style.top = y + 'px';
  m.querySelector<HTMLElement>('button:not(:disabled),input')?.focus({ preventScroll: true });
}
document.addEventListener('pointerdown', e => { if (openMenu && !openMenu.contains(e.target as Node) && !menuOwner?.contains(e.target as Node)) closeMenu(); }, true);
document.addEventListener('keydown', e => { if (!openMenu) return; if (e.key === 'Escape') { const o = menuOwner as HTMLElement | null; closeMenu(); o?.focus(); e.stopPropagation(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const l = [...openMenu.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = l.indexOf(document.activeElement as HTMLElement); if (openMenu.classList.contains('panel') || !l.length) return; l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); e.preventDefault(); } }, true);

/** Düğmenin değerini verir; Esc ile null. */
export function dialog(title: string, body: Kid[], buttons: { label: string; value: string; cls?: string }[], width = 420): Promise<string | null> & { el: HTMLDialogElement } {
  const d = h('dialog', { style: `width:${width}px`, 'aria-label': title });
  const f = h('form', { onsubmit: (e: Event) => { e.preventDefault(); d.close((((e as SubmitEvent).submitter as HTMLButtonElement)?.value) || buttons.at(-1)!.value); } }, h('h2', {}, title), ...body, h('div', { className: 'actions' }, ...buttons.map((b, i) => h('button', { className: 'btn ' + (b.cls ?? (i === buttons.length - 1 ? 'primary' : '')), value: b.value, type: i === buttons.length - 1 ? 'submit' : 'button', onclick: i === buttons.length - 1 ? undefined : () => d.close(b.value) }, b.label))));
  d.append(f); document.body.append(d); let esc = false; d.addEventListener('cancel', () => { esc = true; });
  const p = new Promise<string | null>(ok => d.addEventListener('close', () => { ok(esc ? null : d.returnValue || null); d.remove(); })) as Promise<string | null> & { el: HTMLDialogElement };
  p.el = d; d.showModal(); (d.querySelector<HTMLElement>('[autofocus]') ?? d.querySelector<HTMLElement>('.primary'))?.focus(); return p;
}
export async function ask(title: string, label: string, value: string, hint = ''): Promise<string | null> { const i = h('input', { className: 'field', value, autofocus: true, 'aria-label': label }); setTimeout(() => i.select()); const r = await dialog(title, [hint && h('p', {}, hint), i], [{ label: t('cancel'), value: '', cls: '' }, { label: t('done'), value: 'ok' }]); return r === 'ok' ? i.value : null; }

export const row = (label: string, ...c: Kid[]) => h('div', { className: 'frow' }, h('span', {}, label), ...c);
export function toggle(label: string, on: boolean, set: (v: boolean) => void) { const i = h('input', { type: 'checkbox', className: 'switch', checked: on, onchange: () => set(i.checked) }); return h('label', { className: 'frow' }, h('span', {}, label), i); }
export function segment<T extends string | number>(opts: [T, string | Icon, string?][], v: T, set: (v: T) => void, icons = false) { const w = h('div', { className: 'segment', role: 'group' }); opts.forEach(([k, l, title]) => w.append(h('button', { type: 'button', 'aria-pressed': String(k === v), title: title ?? (icons ? '' : l), onclick: () => { w.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(opts[i][0] === k))); set(k); } }, icons ? icon(l as Icon) : l))); return w; }
export function select<T extends string>(opts: [T, string][], v: T, set: (v: T) => void, label = '') { const s = h('select', { className: 'field', 'aria-label': label, onchange: () => set(s.value as T) }, ...opts.map(([k, l]) => h('option', { value: k, selected: k === v }, l))); return s; }
export function slider(label: string, v: number, min: number, max: number, step: number, fmt: (v: number) => string, set: (v: number) => void, end?: () => void) { const o = h('output', {}, fmt(v)), i = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label, oninput: () => { o.textContent = fmt(+i.value); fillR(); set(+i.value); }, onchange: () => end?.() }); i.value = String(v); const fillR = () => i.style.setProperty('--v', `${(+i.value - min) / (max - min) * 100}%`); fillR(); return h('label', { className: 'srow' }, h('span', {}, label), o, i); }
export function toast(text: string, bad = false) { const e = h('div', { className: 'toast' + (bad ? ' bad' : '') }, text); document.getElementById('toasts')!.replaceChildren(e); setTimeout(() => e.remove(), bad ? 5000 : 2600); }
