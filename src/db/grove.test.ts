import { LIBRARY } from '../core/library.ts';
import { describe, expect, it } from 'vitest';
import { compareHlc } from '../core/hlc.ts';
import { DEFAULT_SPHERES, openGrove } from './grove.ts';
import { migrate } from './migrations.ts';
import { nodeDb } from './node-sqlite.ts';

const T = 1_765_000_000_000;
const ops = (db: ReturnType<typeof nodeDb>) =>
  db.select<{ hlc: string; entity: string; entity_id: string; field: string; value: string }>(
    `SELECT hlc, entity, entity_id, field, value FROM oplog ORDER BY hlc, field`,
  );

describe('хранилище и op-log', () => {
  it('миграции повторно не применяются', async () => {
    const db = nodeDb();
    expect(await migrate(db)).toBe(10);
    expect(await migrate(db)).toBe(10);
  });

  it('первый запуск создаёт направления по умолчанию и пишет их в op-log', async () => {
    const db = nodeDb();
    const g = await openGrove(db, () => T);
    expect((await g.spheres()).map((s) => s.name)).toEqual(DEFAULT_SPHERES.map((s) => s.name));
    expect((await ops(db)).filter((o) => o.entity === 'spheres')).toHaveLength(DEFAULT_SPHERES.length * 2); // name + position
    const all = (await ops(db)).length;
    await openGrove(db, () => T); // второй запуск ничего не добавляет
    expect(await ops(db)).toHaveLength(all);
    // библиотека проблем засеяна один раз
    expect((await (await openGrove(db, () => T)).problems()).length).toBe(LIBRARY.length);
  });

  it('удалённые направления по умолчанию не возвращаются', async () => {
    const db = nodeDb();
    const g = await openGrove(db, () => T);
    for (const s of await g.spheres()) await g.remove('spheres', s.id);
    const g2 = await openGrove(db, () => T);
    expect(await g2.spheres()).toEqual([]);
  });

  it('изменение сферы пишет операцию на каждое поле с меткой HLC записи', async () => {
    const db = nodeDb();
    let now = T;
    const g = await openGrove(db, () => now);
    db.raw.exec('DELETE FROM oplog');
    const id = await g.create('spheres', { name: 'Учёба', position: 9 });
    now += 1000;
    await g.change('spheres', id, { name: 'Учёба и курсы' });
    const log = await ops(db);
    expect(log.map((o) => [o.field, JSON.parse(o.value)])).toEqual([
      ['name', 'Учёба'],
      ['position', 9],
      ['name', 'Учёба и курсы'],
    ]);
    expect(compareHlc(log[0].hlc, log[2].hlc)).toBe(-1);
    const [row] = await db.select<{ name: string; updated_at: string }>(`SELECT * FROM spheres WHERE id = ?`, [id]);
    expect(row).toMatchObject({ name: 'Учёба и курсы', updated_at: log[2].hlc });
  });

  it('удаление — tombstone, а не DELETE', async () => {
    const db = nodeDb();
    const g = await openGrove(db, () => T);
    const [s] = await g.spheres();
    await g.remove('spheres', s.id);
    const [row] = await db.select<{ deleted: number }>(`SELECT deleted FROM spheres WHERE id = ?`, [s.id]);
    expect(row.deleted).toBe(1);
    expect((await ops(db)).at(-1)).toMatchObject({ entity_id: s.id, field: 'deleted', value: '1' });
  });

  it('запись и операции атомарны: сбой не оставляет op без записи', async () => {
    const db = nodeDb();
    const g = await openGrove(db, () => T);
    const before = (await ops(db)).length;
    await expect(g.create('spheres', { name: null, position: 1 })).rejects.toThrow();
    expect((await ops(db)).length).toBe(before);
  });

  it('чужие поля в SQL не попадают', async () => {
    const g = await openGrove(nodeDb(), () => T);
    await expect(g.change('spheres', 'x', { 'name = 1; --': 'y' })).rejects.toThrow(/не синхронизируется/);
  });

  it('часы после перезапуска продолжают с последней метки, даже если время откатилось', async () => {
    const db = nodeDb();
    const g = await openGrove(db, () => T);
    const [s] = await g.spheres();
    await g.change('spheres', s.id, { name: 'А' });
    const g2 = await openGrove(db, () => T - 3_600_000);
    await g2.change('spheres', s.id, { name: 'Б' });
    const log = await ops(db);
    expect(log.at(-1)).toMatchObject({ value: '"Б"' });
    expect(compareHlc(log.at(-2)!.hlc, log.at(-1)!.hlc)).toBe(-1);
  });
});

describe('apply', () => {
  it('создание и изменение одной транзакцией, одна метка HLC', async () => {
    const db = nodeDb();
    const g = await openGrove(db, () => T);
    const [s] = await g.spheres();
    await g.apply([
      { op: 'create', entity: 'notes', id: 'n1', fields: { text: 'мысль', kind: 'inbox', created_at: T } },
      { op: 'change', entity: 'spheres', id: s.id, fields: { name: 'Сон и отдых' } },
    ]);
    const log = await db.select<{ hlc: string; entity: string }>(`SELECT hlc, entity FROM oplog WHERE entity IN ('notes') OR field = 'name' ORDER BY hlc DESC LIMIT 4`);
    expect(new Set(log.map((o) => o.hlc)).size).toBe(1);
    await expect(
      g.apply([
        { op: 'create', entity: 'notes', id: 'n2', fields: { text: 'ещё', kind: 'inbox', created_at: T } },
        { op: 'create', entity: 'notes', id: 'n1', fields: { text: 'дубль', kind: 'inbox', created_at: T } },
      ]),
    ).rejects.toThrow();
    expect((await g.notes()).map((n) => n.id)).toEqual(['n1']);
  });

  it('второе окно со своими часами не выдаёт ту же метку', async () => {
    const db = nodeDb();
    const a = await openGrove(db, () => T);
    const b = await openGrove(db, () => T);
    await a.create('notes', { text: '1', kind: 'inbox', created_at: T });
    await b.create('notes', { text: '2', kind: 'inbox', created_at: T });
    await a.create('notes', { text: '3', kind: 'inbox', created_at: T });
    const hlcs = (await db.select<{ hlc: string }>(`SELECT DISTINCT hlc FROM oplog WHERE entity = 'notes'`)).length;
    expect(hlcs).toBe(3);
  });
});

describe('одновременное открытие (два окна, StrictMode)', () => {
  it('миграции и направления по умолчанию не падают и не дублируются', async () => {
    const db = nodeDb();
    const [a, b] = await Promise.all([openGrove(db, () => T), openGrove(db, () => T)]);
    expect((await a.spheres()).length).toBe(DEFAULT_SPHERES.length);
    expect((await b.spheres()).length).toBe(DEFAULT_SPHERES.length);
    expect(await db.select(`SELECT * FROM oplog WHERE entity = 'spheres'`)).toHaveLength(DEFAULT_SPHERES.length * 2);
    expect((await a.problems()).length).toBe(LIBRARY.length);
    expect((await a.options()).length).toBe(LIBRARY.reduce((n, p) => n + p.options.length, 0));
  });
});
