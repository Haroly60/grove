// Хранилище: каждое изменение записи и его операции op-log пишутся одной транзакцией.
import { formatHlc, parseHlc, tick, zeroHlc, type Hlc } from '../core/hlc.ts';
import { deviceId, uuidv7 } from '../core/ids.ts';
import { checkFields, opsForChange, type Entity, type Value } from '../core/oplog.ts';
import { migrate } from './migrations.ts';
import type { Db, Stmt } from './types.ts';

export interface Sphere {
  id: string;
  name: string;
  position: number;
  updated_at: string;
  deleted: number;
}

export interface Grove {
  device: string;
  create(entity: Entity, fields: Record<string, Value>, id?: string): Promise<string>;
  change(entity: Entity, id: string, fields: Record<string, Value>): Promise<void>;
  remove(entity: Entity, id: string): Promise<void>;
  spheres(): Promise<Sphere[]>;
}

/** Направления по умолчанию: фиксированные id, чтобы два устройства не создали дубли при синке. */
export const DEFAULT_SPHERES: { id: string; name: string }[] = [
  { id: '00000000-0000-7000-8000-000000000001', name: 'Сон' },
  { id: '00000000-0000-7000-8000-000000000002', name: 'Работа' },
  { id: '00000000-0000-7000-8000-000000000003', name: 'Здоровье' },
  { id: '00000000-0000-7000-8000-000000000004', name: 'Близкие' },
];

export async function openGrove(db: Db, clock: () => number = Date.now): Promise<Grove> {
  await migrate(db);

  const meta = await db.select<{ value: string }>(`SELECT value FROM meta WHERE key = 'device'`);
  let device = meta[0]?.value;
  if (!device) {
    device = deviceId();
    await db.batch([{ sql: `INSERT INTO meta(key, value) VALUES ('device', ?)`, params: [device] }]);
  }

  // Часы продолжаются от самой поздней известной метки: перезапуск и откат системного времени их не отматывают.
  const last = await db.select<{ hlc: string | null }>(`SELECT MAX(hlc) AS hlc FROM oplog`);
  let hlc: Hlc = last[0]?.hlc ? { ...parseHlc(last[0].hlc), device } : zeroHlc(device);

  function write(entity: Entity, id: string, fields: Record<string, Value>, row: Stmt): Promise<void> {
    const now = clock();
    hlc = tick(hlc, now);
    const ops = opsForChange(entity, id, fields, hlc, now);
    const stmts: Stmt[] = [
      { ...row, params: [...(row.params ?? []).map((p) => (p === HLC ? formatHlc(hlc) : p))] },
      ...ops.map((o) => ({
        sql: `INSERT INTO oplog(op_id, hlc, device, entity, entity_id, field, value) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [o.op_id, o.hlc, o.device, o.entity, o.entity_id, o.field, JSON.stringify(o.value)],
      })),
    ];
    return db.batch(stmts);
  }

  const g: Grove = {
    device,
    async create(entity, fields, id = uuidv7(clock())) {
      checkFields(entity, fields);
      const cols = Object.keys(fields);
      await write(entity, id, fields, {
        sql: `INSERT INTO ${entity}(id, ${cols.join(', ')}, updated_at) VALUES (?, ${cols.map(() => '?').join(', ')}, ?)`,
        params: [id, ...cols.map((c) => fields[c]), HLC],
      });
      return id;
    },
    async change(entity, id, fields) {
      checkFields(entity, fields);
      const cols = Object.keys(fields);
      if (!cols.length) return;
      await write(entity, id, fields, {
        sql: `UPDATE ${entity} SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
        params: [...cols.map((c) => fields[c]), HLC, id],
      });
    },
    remove(entity, id) {
      return g.change(entity, id, { deleted: 1 });
    },
    spheres() {
      return db.select<Sphere>(`SELECT * FROM spheres WHERE deleted = 0 ORDER BY position, id`);
    },
  };

  // Первый запуск: направления по умолчанию (M1 заменит это выбором из шаблонов, SPEC §4.3).
  const seeded = await db.select(`SELECT 1 FROM meta WHERE key = 'seeded'`);
  if (!seeded.length) {
    const have = await db.select(`SELECT 1 FROM spheres LIMIT 1`);
    if (!have.length) {
      for (const [i, s] of DEFAULT_SPHERES.entries()) await g.create('spheres', { name: s.name, position: i }, s.id);
    }
    await db.batch([{ sql: `INSERT INTO meta(key, value) VALUES ('seeded', '1')` }]);
  }
  return g;
}

/** Заглушка-параметр: подставляется меткой HLC этого изменения. */
const HLC = '\u0000hlc';
