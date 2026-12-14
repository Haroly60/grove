// Скриншоты главного экрана (DESIGN.md §11): тёмная тема, 1280×800 и 900×600.
// Chromium без Tauri; база — временный файл с тестовыми данными (настоящая база не трогается).
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nodeDb } from '../src/db/node-sqlite.ts';
import { openGrove, DEFAULT_SPHERES } from '../src/db/grove.ts';
import { dayKey } from '../src/core/day.ts';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'grove-shots-'));
process.env.GROVE_DEV_DB = join(dir, 'grove.db');

// Тестовые данные: правила на трёх ветках, записи о себе.
const g = await openGrove(nodeDb(process.env.GROVE_DEV_DB));
const [son, work, health] = DEFAULT_SPHERES.map((s) => s.id);
const now = Date.now(), today = dayKey(new Date());
const note = await g.create('notes', { text: 'Засыпаю с телефоном', kind: 'self', created_at: now });
await g.create('notes', { text: 'Утром всё валится, если нет плана', kind: 'self', created_at: now });
await g.create('notes', { text: 'Позвонить маме', kind: 'inbox', created_at: now });
const rule = (sphere_id, if_text, then_text, status, extra = {}) =>
  g.create('rules', { sphere_id, if_text, then_text, why: '', version: 1, status, created_at: now, ...(status === 'experiment' ? { exp_start: today } : {}), ...extra });
await rule(son, '23:30', 'телефон на зарядку вне кровати', 'experiment', { source_note_id: note });
await rule(son, 'не выспался', 'не пью кофе после 14:00', 'habit');
await rule(work, 'сел за ПК утром', 'пишу план на день (3 пункта)', 'experiment');
await rule(work, 'задача больше 30 минут', 'записываю первый шаг', 'queue', { queue_pos: 1 });
await rule(health, 'проснулся', 'стакан воды и 10 приседаний', 'experiment');

const server = await createServer({ server: { port: 1421, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
try {
  for (const [w, h] of [[1280, 800], [900, 600]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: 'dark' });
    await page.goto(url);
    await page.waitForSelector('svg[role=img]');
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${out}/tree-${w}x${h}.png` });
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`скриншоты: ${out}/`);
