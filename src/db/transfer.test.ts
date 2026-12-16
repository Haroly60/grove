import { describe, expect, it } from 'vitest';
import { openGrove } from './grove.ts';
import { migrate, MIGRATIONS } from './migrations.ts';
import { nodeDb } from './node-sqlite.ts';
import { applyImport, exportGrove, planImport } from './transfer.ts';
import { parseExport } from '../core/transfer.ts';

const T = Date.UTC(2026, 11, 15, 12);

describe('экспорт → импорт в другую базу', () => {
  it('всё переносится и попадает в op-log; повторный импорт ничего не меняет', async () => {
    const a = await openGrove(nodeDb(), () => T);
    const sid = (await a.spheres())[0].id;
    const r = await a.create('rules', { sphere_id: sid, if_text: '23:30', then_text: 'телефон на зарядку', why: '', version: 1, status: 'experiment', created_at: T, exp_start: '2026-12-01' });
    await a.upsert('checks', `c:${r}:2026-12-14`, { target_id: r, day: '2026-12-14', answer: 'yes', reason: null, reason_text: '' });
    await a.create('notes', { text: 'Засыпаю с телефоном', kind: 'self', created_at: T });
    await a.setMeta('bedtime', '23:00');
    const text = JSON.stringify(await exportGrove(a, new Date(T)));

    const b = await openGrove(nodeDb(), () => T + 1000);
    const doc = parseExport(text);
    const res = await applyImport(b, doc);
    expect(res.created).toBeGreaterThanOrEqual(3);
    expect((await b.rules()).map((x) => x.then_text)).toEqual(['телефон на зарядку']);
    expect((await b.checks()).map((c) => c.answer)).toEqual(['yes']);
    expect((await b.notes()).map((n) => n.text)).toEqual(['Засыпаю с телефоном']);
    expect(await b.getMeta('bedtime')).toBe('23:00');
    const [{ n }] = await b.db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM oplog WHERE entity = 'rules'`);
    expect(n).toBeGreaterThan(0);
    expect(await planImport(b, doc)).toMatchObject({ created: 0, changed: 0 });
  });
});

describe('данные переживают обновление версии', () => {
  it('база первой версии с записями открывается новой версией без потерь', async () => {
    const db = nodeDb();
    // Состояние базы, созданной самой первой версией приложения (только миграция 1).
    await migrate(db, MIGRATIONS.filter((m) => m.version === 1));
    await db.batch([
      { sql: `INSERT INTO meta(key, value) VALUES ('device', 'aaaaaaaaaaaa'), ('seeded', '1')` },
      { sql: `INSERT INTO spheres(id, name, position, updated_at, deleted) VALUES ('s1', 'Моё направление', 0, '000001765000000000.000001.aaaaaaaaaaaa', 0)` },
    ]);
    const g = await openGrove(db, () => T);
    expect((await g.spheres()).map((s) => s.name)).toEqual(['Моё направление']);
    expect(g.device).toBe('aaaaaaaaaaaa');
    expect(await migrate(db)).toBe(MIGRATIONS.at(-1)!.version);
  });

  it('M10: дела базы M8 (схема 5) становятся целями без потерь, вид — дерево месяца', async () => {
    const db = nodeDb();
    await migrate(db, MIGRATIONS.filter((m) => m.version <= 5));
    const u = '000001765000000000.000001.aaaaaaaaaaaa';
    await db.batch([
      { sql: `INSERT INTO meta(key, value) VALUES ('device', 'aaaaaaaaaaaa'), ('seeded', '1')` },
      { sql: `INSERT INTO spheres(id, name, position, updated_at, deleted) VALUES ('s1', 'Здоровье', 0, '${u}', 0)` },
      { sql: `INSERT INTO tasks(id, sphere_id, title, estimate_min, deadline, personal_due, important, created_at, updated_at, deleted) VALUES ('t1', 's1', 'Форма', 60, NULL, '2026-12-30', 0, ${Date.UTC(2026, 3, 10)}, '${u}', 0)` },
      ...[0, 1, 2, 3].map((i) => ({ sql: `INSERT INTO slices(id, task_id, title, estimate_min, position, done_day, updated_at, deleted) VALUES ('x${i}', 't1', 'Тренировка ${i + 1}', 45, ${i}, ${i < 2 ? "'2026-12-10'" : 'NULL'}, '${u}', 0)` })),
    ]);
    const g = await openGrove(db, () => T);
    const [t] = await g.tasks();
    expect(t).toMatchObject({ title: 'Форма', personal_due: '2026-12-30', species: null, repeat_gap: null, aim_id: null });
    // M16: у старых задач нет своего срока и чек-листа, ориентиров нет
    expect((await g.slices()).every((x) => x.due === null && x.checklist === '')).toBe(true);
    expect(await g.aims()).toEqual([]);
    const { greenhouse } = await import('../core/greenhouse.ts');
    const [shelf] = greenhouse(await g.spheres(), await g.tasks(), await g.slices(), [], [], '2026-12-15');
    expect(shelf.goals[0]).toMatchObject({ title: 'Форма', kind: 'tree', done: 2, total: 4, species: 'sakura' });
  });
});
