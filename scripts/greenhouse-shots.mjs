// Прототип теплицы M10: показательная база (цели разных размеров и видов, кусты) → снимки ?gh=all и ?gh=big.
// node scripts/greenhouse-shots.mjs <папка>
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nodeDb } from '../src/db/node-sqlite.ts';
import { openGrove } from '../src/db/grove.ts';
import { addDays, checkId } from '../src/core/checks.ts';

const out = process.argv[2] ?? 'shots/greenhouse';
mkdirSync(out, { recursive: true });
const NOW = new Date(2026, 11, 15, 14, 0);
const TODAY = '2026-12-15';
const T = NOW.getTime();
const path = join(mkdtempSync(join(tmpdir(), 'grove-gh-')), 'gh.db');
const g = await openGrove(nodeDb(path), () => T);
const [son, work, health, close] = (await g.spheres()).map((s) => s.id);

const goal = async (sphere_id, title, n, done, species, pd, doneDay = addDays(TODAY, -1)) => {
  const id = await g.create('tasks', { sphere_id, title, estimate_min: null, deadline: null, personal_due: pd, important: 0, created_at: T, species });
  for (let i = 0; i < n; i++) await g.create('slices', { task_id: id, title: `${title} ${i + 1}`, estimate_min: 45, position: i, done_day: i < done ? doneDay : null });
};
await goal(son, 'Блэкаут-шторы', 2, 1, null, addDays(TODAY, 5));
await goal(work, 'Отчёт по проекту', 6, 4, 'maple', addDays(TODAY, 3));
await goal(work, 'Выучить 200 слов', 10, 3, 'birch', addDays(TODAY, 20));
await goal(work, 'Курс по SQL', 8, 8, 'sakura', null);
await goal(work, 'Обновить резюме', 1, 0, null, addDays(TODAY, 2));
await goal(work, 'Сайт-портфолио', 5, 1, 'oak', null);
await goal(health, 'Привести себя в форму', 12, 8, 'apple', addDays(TODAY, 30));
await goal(health, 'Записаться к врачу', 1, 0, null, addDays(TODAY, 1));
await goal(close, 'Подарок маме', 3, 1, 'fir', addDays(TODAY, 9));

const rule = (sphere_id, then_text, status, kept) =>
  g.create('rules', { sphere_id, if_text: 'если', then_text, why: '', version: 1, status, created_at: T, exp_start: addDays(TODAY, -30) }).then(async (id) => {
    for (let i = 1; i <= kept; i++) await g.upsert('checks', checkId(id, addDays(TODAY, -i)), { target_id: id, day: addDays(TODAY, -i), answer: 'yes', reason: null, reason_text: '' });
  });
await rule(son, 'телефон на зарядку', 'experiment', 12);
await rule(son, 'без кофе после 14', 'habit', 25);
await rule(work, 'план на день', 'experiment', 4);
await rule(health, 'вода и приседания', 'experiment', 22);
await rule(health, 'прогулка', 'experiment', 1);
// M11: урожай «Здоровья» до 10-го продан → удобрение; «Форма» подкормлена на 2 уровня (по 12)
await g.upsert('sales', `sale:${health}:${addDays(TODAY, -6)}`, { sphere_id: health, day: addDays(TODAY, -6) });
await g.upsert('sales', `sale:${son}:${addDays(TODAY, -20)}`, { sphere_id: son, day: addDays(TODAY, -20) });
const fit = (await g.tasks()).find((t) => t.title === 'Привести себя в форму');
await g.create('feedings', { task_id: fit.id, sphere_id: health, amount: 12, day: addDays(TODAY, -5) });

process.env.GROVE_DEV_DB = path;
const server = await createServer({ server: { port: 1441, strictPort: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const shot = async (name, w, h, act) => {
  const p = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: 'dark', locale: 'ru-RU' });
  p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.clock.install({ time: NOW });
  await p.clock.resume();
  await p.goto(server.resolvedUrls.local[0]);
  await p.waitForSelector('svg polygon');
  if (act) await act(p);
  await p.waitForTimeout(350);
  await p.screenshot({ path: join(out, `${name}.png`) });
  await p.close();
};
await shot('gh-1280', 1280, 800);
await shot('gh-1000', 1000, 640);
await shot('gh-shelf-work', 1280, 800, (p) => p.locator('svg text', { hasText: 'Работа' }).first().click());
await shot('gh-shelf-health-1000', 1000, 640, (p) => p.locator('svg text', { hasText: 'Здоровье' }).first().click());
await shot('goal-dialog', 1280, 800, (p) => p.locator('svg g title', { hasText: 'Привести себя в форму' }).locator('..').click());
await shot('goal-feed', 1280, 800, async (p) => {
  await p.locator('svg g title', { hasText: 'Привести себя в форму' }).locator('..').click();
  await p.getByText(/Пышность/).scrollIntoViewIfNeeded();
});
await shot('goal-repeat', 1280, 800, async (p) => {
  await p.locator('nav').getByRole('button', { name: 'Цели' }).click();
  await p.getByRole('button', { name: 'Посадить цель' }).first().click();
  await p.getByPlaceholder('например, привести себя в форму').fill('Пробежать 5 км');
  await p.getByRole('button', { name: 'Повторить N раз' }).click();
  await p.getByPlaceholder('Что повторять').fill('Пробежка');
  await p.getByRole('button', { name: 'через день' }).click();
});
await shot('review-market', 1280, 800, async (p) => {
  await p.locator('nav').getByRole('button', { name: 'Итоги' }).click();
  await p.getByRole('button', { name: 'Обзор недели', exact: true }).click();
});
await shot('shelf-sleep-market', 1280, 800, (p) => p.locator('svg text', { hasText: 'Сон' }).first().click());
await shot('help', 1280, 800, (p) => p.locator('nav').getByRole('button', { name: 'Как это работает' }).click());
await shot('help-900', 900, 1600, (p) => p.locator('nav').getByRole('button', { name: 'Как это работает' }).click());
await shot('goals-list', 1280, 800, (p) => p.locator('nav').getByRole('button', { name: 'Цели' }).click());
await browser.close();
await server.close();
console.log(`Снимки: ${out}`);
