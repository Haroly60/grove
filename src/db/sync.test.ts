// Сценарии синхронизации SPEC §12 на двух настоящих базах SQLite и общей временной папке.
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseHlc } from '../core/hlc.ts';
import { openGrove, type Grove } from './grove.ts';
import { nodeDb } from './node-sqlite.ts';
import { nodeSyncFs } from './node-syncfs.ts';
import { syncOnce } from './sync.ts';

const DAY = 86_400_000;
let root: string;
beforeEach(() => (root = mkdtempSync(join(tmpdir(), 'grove-sync-'))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Устройство со своими часами (их можно сдвигать) и своей базой. */
async function device(start: number) {
  const d = { now: start, db: nodeDb(), g: null as unknown as Grove };
  d.g = await openGrove(d.db, () => d.now);
  return d;
}
type Dev = Awaited<ReturnType<typeof device>>;
const sync = (d: Dev) => syncOnce(d.db, nodeSyncFs, root, d.now);
const rule = async (d: Dev, id: string) => (await d.g.rules()).find((r) => r.id === id) ?? null;
const T = Date.UTC(2026, 11, 1, 12);

async function sharedRule(pc: Dev, laptop: Dev) {
  const sid = (await pc.g.spheres())[0].id;
  const id = await pc.g.create('rules', { sphere_id: sid, if_text: '23:30', then_text: 'телефон на зарядку', why: '', version: 1, status: 'experiment', created_at: pc.now, exp_start: '2026-12-01' });
  await sync(pc);
  await sync(laptop);
  expect(await rule(laptop, id)).toMatchObject({ then_text: 'телефон на зарядку' });
  return id;
}

describe('синхронизация через папку (SPEC §12)', () => {
  it('1. правка разных полей офлайн на двух устройствах → оба изменения', async () => {
    const pc = await device(T), laptop = await device(T + 5);
    const id = await sharedRule(pc, laptop);
    pc.now += 60_000;
    laptop.now += 60_000;
    await pc.g.change('rules', id, { if_text: '23:00' });
    await laptop.g.change('rules', id, { why: 'высыпаться' });
    for (const d of [pc, laptop, pc]) await sync(d);
    for (const d of [pc, laptop]) expect(await rule(d, id)).toMatchObject({ if_text: '23:00', why: 'высыпаться' });
  });

  it('2. одно поле на обоих → более поздний HLC, на обоих одинаково', async () => {
    const pc = await device(T), laptop = await device(T);
    const id = await sharedRule(pc, laptop);
    pc.now += 60_000;
    laptop.now += 120_000; // правка на ноутбуке позже
    await pc.g.change('rules', id, { then_text: 'с ПК' });
    await laptop.g.change('rules', id, { then_text: 'с ноутбука' });
    for (const d of [laptop, pc, laptop]) await sync(d);
    for (const d of [pc, laptop]) expect((await rule(d, id))!.then_text).toBe('с ноутбука');
  });

  it('3. удаление на одном, более ранняя правка на другом → удалено', async () => {
    const pc = await device(T), laptop = await device(T);
    const id = await sharedRule(pc, laptop);
    laptop.now += 30_000;
    await laptop.g.change('rules', id, { then_text: 'правка' });
    pc.now += 60_000;
    await pc.g.remove('rules', id);
    for (const d of [pc, laptop, pc]) await sync(d);
    for (const d of [pc, laptop]) expect(await rule(d, id)).toBeNull();
  });

  it('4. ноутбук месяц не включался → догоняет все месяцы', async () => {
    const pc = await device(T), laptop = await device(T);
    await sync(laptop);
    const sid = (await pc.g.spheres())[0].id;
    const ids: string[] = [];
    for (const m of [0, 1, 2]) {
      pc.now = T + m * 31 * DAY;
      ids.push(await pc.g.create('notes', { text: `месяц ${m}`, kind: 'inbox', created_at: pc.now }));
      await sync(pc);
    }
    await pc.g.create('rules', { sphere_id: sid, if_text: '', then_text: 'x', why: '', version: 1, status: 'idea', created_at: pc.now });
    await sync(pc);
    expect(readdirSync(join(root, 'grove', 'ops', pc.g.device)).sort()).toEqual(['2026-12.jsonl', '2027-01.jsonl', '2027-02.jsonl']);
    laptop.now = T + 95 * DAY;
    await sync(laptop);
    expect((await laptop.g.notes()).map((n) => n.text).sort()).toEqual(['месяц 0', 'месяц 1', 'месяц 2']);
    expect((await laptop.g.rules()).map((r) => r.then_text)).toEqual(['x']);
  });

  it('5. файл обрезан на середине строки → неполная строка пропускается и читается позже', async () => {
    const pc = await device(T), laptop = await device(T);
    await sync(pc);
    await sync(laptop);
    pc.now += 1000;
    await pc.g.create('notes', { text: 'первая', kind: 'inbox', created_at: pc.now });
    pc.now += 1000;
    await pc.g.create('notes', { text: 'вторая — «докачивается»', kind: 'inbox', created_at: pc.now });
    await sync(pc);
    const file = join(root, 'grove', 'ops', pc.g.device, '2026-12.jsonl');
    const full = readFileSync(file);
    // Syncthing ещё качает: файл оборван внутри последней строки (посреди многобайтной буквы).
    const cut = full.lastIndexOf(Buffer.from('докачивается')) + 3;
    truncateSync(file, cut);
    await sync(laptop);
    expect((await laptop.g.notes()).map((n) => n.text)).toEqual(['первая']);
    // Докачалось.
    writeFileSync(file, full);
    await sync(laptop);
    expect((await laptop.g.notes()).map((n) => n.text).sort()).toEqual(['вторая — «докачивается»', 'первая']);
    // Мусорная строка (повреждение) пропускается, следующая читается.
    appendFileSync(file, '{"op_id": oops\n');
    pc.now += 1000;
    await pc.g.create('notes', { text: 'третья', kind: 'inbox', created_at: pc.now });
    await sync(pc);
    const r = await sync(laptop);
    expect(r.bad).toBe(1);
    expect((await laptop.g.notes()).map((n) => n.text)).toContain('третья');
  });

  it('6. часы ноутбука отстают на 10 мин → HLC сохраняет причинность', async () => {
    const pc = await device(T), laptop = await device(T - 10 * 60_000);
    const id = await sharedRule(pc, laptop);
    // ПК правит, ноутбук видит правку и отвечает своей — по его часам «раньше», но после по смыслу.
    pc.now += 1000;
    await pc.g.change('rules', id, { then_text: 'версия ПК' });
    await sync(pc);
    await sync(laptop);
    expect((await rule(laptop, id))!.then_text).toBe('версия ПК');
    laptop.now += 1000;
    await laptop.g.change('rules', id, { then_text: 'ответ ноутбука' });
    await sync(laptop);
    await sync(pc);
    for (const d of [pc, laptop]) expect((await rule(d, id))!.then_text).toBe('ответ ноутбука');
    const [last] = await laptop.db.select<{ hlc: string }>(`SELECT hlc FROM oplog WHERE device = ? ORDER BY hlc DESC LIMIT 1`, [laptop.g.device]);
    expect(parseHlc(last.hlc).wall).toBeGreaterThan(laptop.now); // часы догнали метку ПК
  });

  it('каждое устройство пишет только свои файлы; повторная синхронизация ничего не дублирует', async () => {
    const pc = await device(T), laptop = await device(T);
    for (const d of [pc, laptop, pc, laptop]) await sync(d);
    expect(readdirSync(join(root, 'grove', 'ops')).sort()).toEqual([laptop.g.device, pc.g.device].sort());
    const size = statSync(join(root, 'grove', 'ops', pc.g.device, '2026-12.jsonl')).size;
    const again = await sync(pc);
    expect(again).toMatchObject({ sent: 0, received: 0 });
    expect(statSync(join(root, 'grove', 'ops', pc.g.device, '2026-12.jsonl')).size).toBe(size);
    expect(readdirSync(root)).toEqual(['grove']); // база в папке синхронизации не лежит
  });
});

describe('M11: балансы сада после синхронизации (§15.6)', () => {
  it('отметки, продажи и подкормки на двух устройствах офлайн → одинаковые балансы, продажа не удваивается', async () => {
    const { economy } = await import('../core/economy.ts');
    const { checkId } = await import('../core/checks.ts');
    const pc = await device(T), laptop = await device(T + 5);
    const id = await sharedRule(pc, laptop);
    const sid = (await rule(pc, id))!.sphere_id;
    // офлайн: каждый отмечает свои дни и продаёт урожай «по сегодня»
    for (const [d, days] of [[pc, ['2026-12-01', '2026-12-02']], [laptop, ['2026-12-03']]] as const)
      for (const day of days) await d.g.upsert('checks', checkId(id, day), { target_id: id, day, answer: 'yes', reason: null, reason_text: '' });
    await pc.g.upsert('sales', `sale:${sid}:2026-12-02`, { sphere_id: sid, day: '2026-12-02' });
    await laptop.g.upsert('sales', `sale:${sid}:2026-12-03`, { sphere_id: sid, day: '2026-12-03' });
    await laptop.g.create('feedings', { task_id: 't', sphere_id: sid, amount: 2, day: '2026-12-03' });
    for (const d of [pc, laptop, pc]) await sync(d);
    const eco = async (d: Dev) => economy(await d.g.rules(), await d.g.checks(), [], [], await d.g.sales(), await d.g.feedings());
    const [a, b] = [await eco(pc), await eco(laptop)];
    expect(a).toEqual(b);
    expect(a.spheres.get(sid)).toEqual({ unsold: 0, fertilizer: 3 - 2 });
    expect(a.coins).toBe(3 * 2);
  });
});

describe('M13: покупки на двух устройствах (§15.6)', () => {
  it('одна и та же вещь — одна трата; разные — долг виден, баланс не уходит в минус', async () => {
    const { economy } = await import('../core/economy.ts');
    const { checkId } = await import('../core/checks.ts');
    const { purchaseId, spentOf } = await import('../core/shop.ts');
    const pc = await device(T), laptop = await device(T + 5);
    const id = await sharedRule(pc, laptop);
    const sid = (await rule(pc, id))!.sphere_id;
    for (const day of ['2026-12-01', '2026-12-02', '2026-12-03']) await pc.g.upsert('checks', checkId(id, day), { target_id: id, day, answer: 'yes', reason: null, reason_text: '' });
    await pc.g.upsert('sales', `sale:${sid}:2026-12-03`, { sphere_id: sid, day: '2026-12-03' });
    await sync(pc);
    await sync(laptop); // у обоих 6 монет
    const buy = (d: Dev, item: string, price: number) => d.g.upsert('purchases', purchaseId(item), { item, price, day: '2026-12-04', deleted: 0 });
    await buy(pc, 'plate.wood', 4);
    await buy(laptop, 'plate.wood', 4);
    for (const d of [pc, laptop, pc]) await sync(d);
    const eco = async (d: Dev) => economy(await d.g.rules(), await d.g.checks(), [], [], await d.g.sales(), await d.g.feedings(), spentOf(await d.g.purchases()));
    expect(await pc.g.purchases()).toHaveLength(1);
    expect(await eco(pc)).toMatchObject({ coins: 2, debt: 0 });
    // офлайн каждый купил разное, на что хватало (по 2)
    await buy(pc, 'decor.stones', 2);
    await buy(laptop, 'decor.books', 2);
    for (const d of [pc, laptop, pc]) await sync(d);
    const [a, b] = [await eco(pc), await eco(laptop)];
    expect(a).toEqual(b);
    expect(a).toMatchObject({ coins: 0, debt: 2 });
  });
});
