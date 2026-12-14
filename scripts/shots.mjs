// Скриншоты для чек-листа DESIGN.md §11: тёмная тема, 1280×800 и 900×600, все экраны.
// Дерево — на 0, 4 и 10 направлениях. Chromium без Tauri; базы — временные файлы с тестовыми данными,
// часы зафиксированы (вторник 15.12.2026, 20:30), настоящая база не трогается.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nodeDb } from '../src/db/node-sqlite.ts';
import { openGrove, DEFAULT_SPHERES } from '../src/db/grove.ts';
import { addDays, checkId } from '../src/core/checks.ts';
import { libOptionId, libProblemId } from '../src/core/library.ts';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'grove-shots-'));
const NOW = new Date(2026, 11, 15, 20, 30);
const TODAY = '2026-12-15';
const T = NOW.getTime();

/** Детерминированный «случай» для истории отметок. */
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

async function fill(g, spheres) {
  const note = await g.create('notes', { text: 'Засыпаю с телефоном', kind: 'self', created_at: T });
  await g.create('notes', { text: 'Утром всё валится, если нет плана', kind: 'self', created_at: T });
  await g.create('notes', { text: 'Позвонить маме', kind: 'inbox', created_at: T });
  await g.create('notes', { text: 'Купить лампу на стол', kind: 'inbox', created_at: T });
  // Повтор (§9): тема звонков — две старые записи и свежая во входящих.
  await g.create('notes', { text: 'Опять откладываю звонок в банк', kind: 'self', created_at: T - 40 * 86_400_000 });
  await g.create('notes', { text: 'Откладываю звонки, пока не станет срочно', kind: 'self', created_at: T - 16 * 86_400_000 });
  await g.create('notes', { text: 'Снова откладываю звонок врачу', kind: 'inbox', created_at: T - 3_600_000 });
  const rule = (sphere_id, if_text, then_text, status, start, extra = {}) =>
    g.create('rules', { sphere_id, if_text, then_text, why: '', version: 1, status, created_at: T, exp_start: start, ...extra });
  const [son, work, health] = spheres;
  const r = [
    await rule(son, '23:30', 'телефон на зарядку вне кровати', 'experiment', addDays(TODAY, -10), { source_note_id: note }),
    await rule(son, 'не выспался', 'не пью кофе после 14:00', 'habit', addDays(TODAY, -60)),
    await rule(work, 'сел за ПК утром', 'пишу план на день (3 пункта)', 'experiment', addDays(TODAY, -4)),
    await rule(health, 'проснулся', 'стакан воды и 10 приседаний', 'experiment', addDays(TODAY, -15)),
  ];
  await rule(work, 'задача больше 30 минут', 'записываю первый шаг', 'queue', null, { queue_pos: 1 });
  const reasons = ['tired', 'forgot', 'no_time', 'tired'];
  for (let i = 1; i <= 56; i++) {
    const day = addDays(TODAY, -i);
    for (const [k, id] of r.entries()) {
      if (k === 0 && i > 10) continue;
      if (k === 2 && i > 4) continue;
      if (k === 3 && i > 15) continue;
      const x = rnd();
      const answer = x < 0.62 ? 'yes' : x < 0.75 ? 'partial' : x < 0.93 ? 'no' : 'na';
      const reason = answer === 'no' || answer === 'partial' ? reasons[Math.floor(rnd() * 4)] : null;
      await g.upsert('checks', checkId(id, day), { target_id: id, day, answer, reason, reason_text: '' });
    }
  }
  await g.upsert('checks', checkId(r[1], TODAY), { target_id: r[1], day: TODAY, answer: 'yes', reason: null, reason_text: '' });
  const task = async (sphere_id, title, steps, o = {}) => {
    const id = await g.create('tasks', { sphere_id, title, estimate_min: null, deadline: o.deadline ?? null, personal_due: o.pd ?? null, important: o.imp ?? 0, created_at: T });
    for (const [j, [st, m, done]] of steps.entries()) await g.create('slices', { task_id: id, title: st, estimate_min: m, position: j, done_day: done ?? null });
  };
  await task(work, 'Отчёт по проекту', [['Собрать данные', 60, addDays(TODAY, -1)], ['Черновик', 90], ['Отправить', 20]], { deadline: addDays(TODAY, 3), pd: addDays(TODAY, 2), imp: 1 });
  await task(health, 'Записаться к врачу', [['Записаться к врачу', 15]], { pd: addDays(TODAY, 1) });
  await task(spheres[3], 'Подарок маме', [['Выбрать', 30], ['Заказать', 15]], { deadline: addDays(TODAY, 9), pd: addDays(TODAY, 7) });
  // Вариант против «Не выспался», помогал 3 из 4.
  for (let i = 0; i < 4; i++) {
    const day = addDays(TODAY, -7 * (i + 1));
    const a = await g.create('applications', { option_id: libOptionId(0, 0), problem_id: libProblemId(0), day });
    await g.upsert('checks', checkId(a, day), { target_id: a, day, answer: i === 2 ? 'no' : 'yes', reason: null, reason_text: '' });
  }
}

async function makeDb(name, kind) {
  const path = join(dir, `${name}.db`);
  const g = await openGrove(nodeDb(path), () => T);
  if (kind === 'empty') for (const s of await g.spheres()) await g.remove('spheres', s.id);
  if (kind === 'four') await fill(g, DEFAULT_SPHERES.map((s) => s.id));
  if (kind === 'ten') {
    await fill(g, DEFAULT_SPHERES.map((s) => s.id));
    const names = ['Учёба', 'Финансы', 'Дом', 'Друзья', 'Творчество', 'Спорт'];
    for (const [i, name] of names.entries()) {
      const sid = await g.create('spheres', { name, position: 4 + i });
      if (i % 2 === 0) await g.create('rules', { sphere_id: sid, if_text: 'вечер', then_text: `${name.toLowerCase()}: 15 минут`, why: '', version: 1, status: 'idea', created_at: T });
    }
  }
  return path;
}

const dbs = { empty: await makeDb('empty', 'empty'), four: await makeDb('four', 'four'), ten: await makeDb('ten', 'ten') };

const server = await createServer({ server: { port: 1421, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const errors = [];
try {
  for (const [w, h] of [[1280, 800], [900, 600]]) {
    for (const [name, path] of Object.entries(dbs)) {
      process.env.GROVE_DEV_DB = path; // dev-мост читает переменную при каждом запросе
      const page = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: 'dark', locale: 'ru-RU' });
      page.on('pageerror', (e) => errors.push(`${name} ${w}: ${e.message}`));
      await page.clock.install({ time: NOW });
      await page.clock.resume();
      await page.goto(url);
      await page.waitForSelector('svg[role=img]');
      await page.evaluate(() => document.fonts.ready);
      const shot = async (what) => {
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${out}/${what}-${name}-${w}x${h}.png` });
      };
      await shot('tree');
      if (name !== 'empty') {
        await page.locator('svg[role=img] text', { hasText: /^Работа$/ }).first().click({ force: true });
        await shot('branch');
        await page.keyboard.press('Escape');
      }
      if (name === 'four') {
        for (const [label, what] of [['Дела', 'tasks'], ['Что-то мешает', 'problems'], ['Входящие', 'inbox'], ['Итоги', 'stats'], ['Настройки', 'settings']]) {
          await page.locator('nav').getByRole('button', { name: label }).first().click();
          await shot(what);
        }
        await page.locator('nav').getByRole('button', { name: 'Что-то мешает' }).click();
        await page.getByRole('button', { name: /Не выспался/ }).click();
        await shot('problem');
        await page.locator('nav').getByRole('button', { name: 'Итоги' }).click();
        await page.getByRole('button', { name: 'Обзор недели', exact: true }).click();
        await shot('review');
        await page.keyboard.press('Escape');
        await page.locator('nav').getByRole('button', { name: 'Дерево' }).click();
        await page.getByRole('button', { name: 'Решить', exact: true }).click();
        await shot('rule-ended');
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'Начать', exact: true }).click();
        await shot('evening');
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(dir, { recursive: true, force: true });
}
if (errors.length) console.error('ошибки страницы:', errors);
console.log(`скриншоты: ${out}/`);
