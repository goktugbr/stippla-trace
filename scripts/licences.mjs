// Üçüncü taraf bildirimini üretir: public/licences/THIRD-PARTY.txt. SPDX-License-Identifier: GPL-3.0-or-later
// Bağımlılık değişince çalıştır: node scripts/licences.mjs   (metni olmayan paket kalırsa hata verir)
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const root = join(import.meta.dirname, '..'), read = (...p) => readFileSync(join(...p), 'utf8').replace(/\r/g, '').trim();
const own = n => read(root, 'scripts/licences', n + '.txt'), texts = new Map(), missing = [];
const add = (text, who) => { const k = text.replace(/\s+/g, ' '); const e = texts.get(k) ?? { text, who: [] }; e.who.push(who); texts.set(k, e); };
const files = d => readdirSync(d, { withFileTypes: true }).filter(e => e.isFile() && /^(licen[cs]e|copying|notice|copyright|unlicense)/i.test(e.name) && !/\.spdx$/i.test(e.name)).map(e => e.name);
// Kendi içinde lisans metni taşımayan paketler
const extra = { '@pdf-lib/fontkit': 'fontkit', 'webview2-com': 'webview2-rs', 'webview2-com-sys': 'webview2-rs', 'webview2-com-macros': 'webview2-rs', 'alloc-stdlib': 'alloc-stdlib' };
const lists = { npm: [], cargo: [] };
function pack(kind, name, version, licence, dir, alt) {
  lists[kind].push(`  ${name} ${version} (${licence})`); const who = `${name} ${version}`, f = files(dir);
  if (extra[name]) add(own(extra[name]), who); else if (alt) add(alt, who); else if (f.length) for (const n of f) add(read(dir, n), who); else missing.push(who);
}
const npm = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages;
for (const [p, v] of Object.entries(npm).sort(([a], [b]) => a < b ? -1 : 1)) {
  if (!p || v.dev || v.optional || p.includes('@napi-rs')) continue; // @napi-rs/canvas yalnız Node'da kullanılır, uygulamada yok
  const dir = join(root, p), name = p.replace(/^.*node_modules\//, ''), j = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  pack('npm', name, j.version, j.license, dir, name === '@tauri-apps/plugin-dialog' && read(root, 'node_modules/@tauri-apps/api/LICENSE-MIT'));
}
const meta = JSON.parse(execSync('cargo metadata --locked --format-version 1 --filter-platform x86_64-pc-windows-msvc', { cwd: join(root, 'src-tauri'), maxBuffer: 1e9 }));
const P = new Map(meta.packages.map(p => [p.id, p])), N = new Map(meta.resolve.nodes.map(n => [n.id, n])), seen = new Set(), q = [meta.resolve.root];
while (q.length) { const i = q.pop(); if (seen.has(i)) continue; seen.add(i); for (const d of N.get(i).deps) if (d.dep_kinds.some(k => k.kind === null)) q.push(d.pkg); }
seen.delete(meta.resolve.root);
const css = [...P.values()].find(p => p.name === 'cssparser'), mpl = css && read(dirname(css.manifest_path), files(dirname(css.manifest_path))[0]);
for (const p of [...seen].map(i => P.get(i)).sort((a, b) => a.name < b.name ? -1 : 1)) pack('cargo', p.name, p.version, p.license, dirname(p.manifest_path), p.name === 'selectors' && mpl);
const pub = (f, who) => add(read(root, 'public', f), who);
pub('licences/OFL-Inter.txt', 'Inter font'); pub('pdfjs/standard_fonts/LICENSE_LIBERATION', 'Liberation Sans fonts'); pub('pdfjs/standard_fonts/LICENSE_FOXIT', 'Foxit fonts (PDF.js)'); pub('pdfjs/cmaps/LICENSE', 'Adobe CMap resources (PDF.js)'); pub('pdfjs/iccs/LICENSE', 'CGATS001Compat-v2-micro.icc (PDF.js)');
for (const f of readdirSync(join(root, 'public/pdfjs/wasm')).filter(f => f.startsWith('LICENSE'))) pub('pdfjs/wasm/' + f, f.replace('LICENSE_', '').replace(/^PDFJS_(.*)/, '$1 build (PDF.js)'));
pub('licences/ICONS-NOTICE.txt', 'Icons: Feather, Lucide, Tabler Icons'); add(own('webview2-sdk'), 'Microsoft WebView2 loader'); add(own('nsis'), 'NSIS (installer)');
if (missing.length) { console.error('Lisans metni yok:', missing); process.exit(1); }
const line = '='.repeat(78), out = `THIRD-PARTY NOTICES FOR STIPPLA TRACE

Stippla Trace is free software under the GNU General Public License, version 3
or later. It includes the work of others, listed here with their licences.
Where a package offers a choice of licences, all of its texts are included.

FONTS, ICONS AND DATA
  A few icons, adapted from or close to Feather (MIT), Lucide (ISC, MIT) and Tabler Icons (MIT)
  Inter (SIL Open Font License 1.1)
  Liberation Sans 2.1.5 (SIL Open Font License 1.1)
  Foxit fonts, Adobe CMap resources, ICC profile, OpenJPEG, JBIG2, QCMS, QuickJS (shipped with PDF.js)

JAVASCRIPT PACKAGES
${lists.npm.join('\n')}

RUST PACKAGES
${lists.cargo.join('\n')}

OTHER
  Microsoft WebView2 loader (BSD-3-Clause), NSIS (zlib/libpng)

Source code of the MPL-2.0 packages: https://crates.io/crates/<package name>

${[...texts.values()].map(e => `${line}\n${e.who.join(', ')}\n${line}\n\n${e.text}\n`).join('\n')}`;
writeFileSync(join(root, 'public/licences/THIRD-PARTY.txt'), out);
console.log(`${lists.npm.length} npm, ${lists.cargo.length} Rust, ${texts.size} metin, ${Math.round(out.length / 1024)} KB`);
