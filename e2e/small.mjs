// Küçük ekranlarda (ölçekli dizüstü) düğmeler ekranda mı? npx vite açıkken: node e2e/small.mjs [görüntü klasörü]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? '/tmp/shots/small'; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] }); let bad = 0;
for (const [w, hh] of [[1024, 720], [1093, 566], [911, 464], [1280, 672]]) for (const lang of ['English', 'Türkçe', 'Deutsch']) {
  const p = await b.newPage({ viewport: { width: w, height: hh } }), id = `${w}-${lang.slice(0, 2)}`; p.on('pageerror', e => { bad++; console.log(id, e.stack); });
  // Etiketi olan her düğme görünen alanda; pencerenin alt düğmeleri kaydırmadan görünür; araç çubukları birbirini örtmez.
  const look = async name => {
    await p.waitForTimeout(150); await p.screenshot({ path: `${out}/${id}-${name}.png` });
    const r = await p.evaluate(() => {
      const f = [], W = innerWidth, H = innerHeight, box = e => e.getBoundingClientRect(), n = e => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30), inn = r => r.left >= -1 && r.top >= -1 && r.right <= W + 1 && r.bottom <= H + 1;
      const d = document.querySelector('dialog[open]');
      if (d) { if (!inn(box(d))) f.push('dialog'); for (const e of d.querySelectorAll('.actions button')) { const r = box(e); if (!inn(r) || r.bottom > box(d).bottom || !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) f.push('dialog: ' + n(e)); } if (d.scrollWidth > d.clientWidth + 1) f.push('dialog scrolls sideways'); return f; }
      const m = document.querySelector('.menu'); if (m && !inn(box(m))) f.push('menu');
      for (const e of document.querySelectorAll('.rail button, .bar1 button, .dock button, .dock input, .dock select, .side button')) { const r = box(e); if (r.width && !inn(r)) f.push(n(e)); }
      const q = [...document.querySelectorAll('.dock > .float')].map(box).filter(r => r.width); if (q[1] && q[0].bottom > q[1].top + 1) f.push('bars overlap'); if (q[0] && q[0].top < 86) f.push('bars reach the scale box');
      return f;
    });
    if (r.length) { bad++; console.log(id, name, r.join(' | ')); }
  };
  await p.goto('http://localhost:5199'); await p.waitForSelector('.home'); const done = () => p.click('dialog[open] .actions button:last-child');
  await p.click('.foot .nav >> nth=0'); await p.click(`dialog button:text-is("${lang}")`); await look('settings'); await done(); await look('home');
  await p.click('.foot .nav >> nth=1'); await look('about'); await p.click('dialog .actions button >> nth=0'); await p.waitForSelector('.lic'); await look('licences'); await done();
  await p.click('.rail .primary'); await look('new'); await p.keyboard.press('Escape');
  await p.click('.card >> nth=0'); await p.waitForSelector('.dock'); const tools = p.locator('.dock > [role=toolbar] button'), n = await tools.count();
  for (let i = 0; i < n - 1; i++) { await tools.nth(i).click(); await look('tool' + i); await p.keyboard.press('Escape'); }
  await p.keyboard.press('Control+e'); await look('export'); await p.keyboard.press('Escape');
  for (const i of [0, 1]) { await p.click(`.bar1 .l .pill >> nth=${i}`); await look('menu' + i); await p.keyboard.press('Escape'); }
  await p.close();
}
await b.close(); console.log(bad ? `${bad} sorun` : 'hepsi geçti'); process.exit(bad ? 1 : 0);
