// Скриншоты главного экрана (DESIGN.md §11): светлая и тёмная тема, 1280×800 и 900×600.
// Страница в Chromium без Tauri: база не трогается, дерево на тестовых данных.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 1421, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
try {
  for (const scheme of ['light', 'dark']) {
    for (const [w, h] of [[1280, 800], [900, 600]]) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: scheme });
      await page.goto(url);
      await page.waitForSelector('svg[role=img]');
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `${out}/tree-${scheme}-${w}x${h}.png` });
      await page.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(`скриншоты: ${out}/`);
