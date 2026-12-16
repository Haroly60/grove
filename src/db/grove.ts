// Хранилище: каждое изменение записи и его операции op-log пишутся одной транзакцией.
import { formatHlc, parseHlc, tick, zeroHlc, type Hlc } from '../core/hlc.ts';
import { deviceId, uuidv7 } from '../core/ids.ts';
import { LIBRARY, libOptionId, libProblemId } from '../core/library.ts';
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

export interface Note {
  id: string;
  text: string;
  kind: 'inbox' | 'self' | 'idea';
  created_at: number;
  updated_at: string;
  deleted: number;
}

export type RuleStatus = 'idea' | 'queue' | 'experiment' | 'habit' | 'archive';

export interface Rule {
  id: string;
  sphere_id: string;
  if_text: string;
  then_text: string;
  why: string;
  version: number;
  prev_id: string | null;
  status: RuleStatus;
  queue_pos: number;
  exp_start: string | null;
  exp_days: number;
  source_note_id: string | null;
  created_at: number;
  /** ритм (§16.3): раз в неделю и минут за раз; null — обычное правило */
  per_week: number | null;
  per_day: number | null;
  rhythm_min: number | null;
  deleted: number;
}

/** Ориентир (§16.3): большая цель направления без задач — «сохранить стипендию». */
export interface Aim {
  id: string;
  sphere_id: string;
  title: string;
  position: number;
  created_at: number;
  deleted: number;
}

export interface Check {
  id: string;
  target_id: string;
  day: string;
  answer: 'yes' | 'partial' | 'no' | 'na';
  reason: 'tired' | 'forgot' | 'no_time' | 'didnt_want' | 'circumstances' | 'other' | null;
  reason_text: string;
  /** привычка с количеством: сколько раз за день */
  amount: number | null;
  deleted: number;
}

export interface Intention {
  id: string;
  day: string;
  text: string;
  position: number;
  deleted: number;
}

export interface Task {
  id: string;
  sphere_id: string;
  title: string;
  estimate_min: number | null;
  deadline: string | null;
  personal_due: string | null;
  important: number;
  created_at: number;
  species: string | null;
  repeat_gap: number | null;
  aim_id: string | null;
  deleted: number;
  updated_at: string;
}

export interface Slice {
  id: string;
  task_id: string;
  title: string;
  estimate_min: number | null;
  position: number;
  done_day: string | null;
  /** свой срок задачи внутри цели */
  due: string | null;
  /** чек-лист: JSON [{t, done}] или '' */
  checklist: string;
  deleted: number;
}

export interface Problem {
  id: string;
  name: string;
  sphere_id: string | null;
  position: number;
  deleted: number;
}

export interface OptionRow {
  id: string;
  problem_id: string;
  title: string;
  duration_min: number;
  energy: 'low' | 'mid' | 'high';
  window_to: string | null;
  effects: string;
  cost: number;
  base: number;
  position: number;
  deleted: number;
}

export interface Application {
  id: string;
  option_id: string;
  problem_id: string;
  day: string;
  deleted: number;
}

export interface Purchase {
  id: string;
  item: string;
  price: number;
  day: string;
  deleted: number;
}

export interface Look {
  id: string;
  value: string;
  deleted: number;
}

export interface Sale {
  id: string;
  sphere_id: string;
  day: string;
  deleted: number;
}

export interface Feeding {
  id: string;
  task_id: string;
  sphere_id: string;
  amount: number;
  day: string;
  deleted: number;
}

export type Item = { op: 'create' | 'change'; entity: Entity; id: string; fields: Record<string, Value> };

export interface Grove {
  device: string;
  /** сама база — для синхронизации (src/db/sync.ts) */
  db: Db;
  create(entity: Entity, fields: Record<string, Value>, id?: string): Promise<string>;
  change(entity: Entity, id: string, fields: Record<string, Value>): Promise<void>;
  remove(entity: Entity, id: string): Promise<void>;
  /** Несколько созданий/изменений одной транзакцией (например, «начать эксперимент и убрать другой в очередь»). */
  apply(items: Item[]): Promise<void>;
  spheres(): Promise<Sphere[]>;
  notes(): Promise<Note[]>;
  /** удалённые записи за `days` дней — корзина Входящих */
  trashNotes(days: number): Promise<Note[]>;
  /** Удалённые цели за последние days дней (их задачи не удаляются — вернуть можно целиком). */
  trashTasks(days: number): Promise<Task[]>;
  rules(): Promise<Rule[]>;
  checks(): Promise<Check[]>;
  tasks(): Promise<Task[]>;
  aims(): Promise<Aim[]>;
  problems(): Promise<Problem[]>;
  options(): Promise<OptionRow[]>;
  applications(): Promise<Application[]>;
  sales(): Promise<Sale[]>;
  feedings(): Promise<Feeding[]>;
  purchases(): Promise<Purchase[]>;
  looks(): Promise<Look[]>;
  slices(): Promise<Slice[]>;
  intentions(): Promise<Intention[]>;
  /** Создать или обновить запись с известным id (отметка за день). */
  upsert(entity: Entity, id: string, fields: Record<string, Value>): Promise<void>;
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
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

  // INSERT OR IGNORE + повторное чтение: два окна при первом запуске получат один id устройства.
  await db.batch([{ sql: `INSERT OR IGNORE INTO meta(key, value) VALUES ('device', ?)`, params: [deviceId()] }]);
  const meta = await db.select<{ value: string }>(`SELECT value FROM meta WHERE key = 'device'`);
  const device = meta[0].value;

  // Часы продолжаются от самой поздней известной метки: перезапуск и откат системного времени их не отматывают.
  const last = await db.select<{ hlc: string | null }>(`SELECT MAX(hlc) AS hlc FROM oplog`);
  let hlc: Hlc = last[0]?.hlc ? { ...parseHlc(last[0].hlc), device } : zeroHlc(device);

  // Пишут несколько окон (главное и окно записи) со своими часами: перед записью догоняем базу,
  // иначе два окна могли бы выдать одну и ту же метку.
  async function nextHlc(): Promise<void> {
    const [m] = await db.select<{ hlc: string | null }>(`SELECT MAX(hlc) AS hlc FROM oplog`);
    if (m?.hlc && m.hlc > formatHlc(hlc)) hlc = { ...parseHlc(m.hlc), device };
    hlc = tick(hlc, clock());
  }

  function stmtsFor(entity: Entity, id: string, fields: Record<string, Value>, row: Stmt): Stmt[] {
    const ops = opsForChange(entity, id, fields, hlc, clock());
    return [
      { ...row, params: [...(row.params ?? []).map((p) => (p === HLC ? formatHlc(hlc) : p))] },
      ...ops.map((o) => ({
        sql: `INSERT INTO oplog(op_id, hlc, device, entity, entity_id, field, value) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [o.op_id, o.hlc, o.device, o.entity, o.entity_id, o.field, JSON.stringify(o.value)],
      })),
    ];
  }

  function insertRow(entity: Entity, id: string, fields: Record<string, Value>): Stmt {
    const cols = Object.keys(fields);
    return {
      sql: `INSERT INTO ${entity}(id, ${cols.join(', ')}, updated_at) VALUES (?, ${cols.map(() => '?').join(', ')}, ?)`,
      params: [id, ...cols.map((c) => fields[c]), HLC],
    };
  }

  function updateRow(entity: Entity, id: string, fields: Record<string, Value>): Stmt {
    const cols = Object.keys(fields);
    return {
      sql: `UPDATE ${entity} SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
      params: [...cols.map((c) => fields[c]), HLC, id],
    };
  }

  async function write(entity: Entity, id: string, fields: Record<string, Value>, row: Stmt): Promise<void> {
    await nextHlc();
    await db.batch(stmtsFor(entity, id, fields, row));
  }

  const g: Grove = {
    device,
    db,
    async create(entity, fields, id = uuidv7(clock())) {
      checkFields(entity, fields);
      await write(entity, id, fields, insertRow(entity, id, fields));
      return id;
    },
    async change(entity, id, fields) {
      checkFields(entity, fields);
      const cols = Object.keys(fields);
      if (!cols.length) return;
      await write(entity, id, fields, updateRow(entity, id, fields));
    },
    async apply(items) {
      const real = items.filter((c) => Object.keys(c.fields).length);
      if (!real.length) return;
      for (const c of real) checkFields(c.entity, c.fields);
      await nextHlc();
      await db.batch(
        real.flatMap((c) =>
          stmtsFor(c.entity, c.id, c.fields, c.op === 'create' ? insertRow(c.entity, c.id, c.fields) : updateRow(c.entity, c.id, c.fields)),
        ),
      );
    },
    remove(entity, id) {
      return g.change(entity, id, { deleted: 1 });
    },
    spheres() {
      return db.select<Sphere>(`SELECT * FROM spheres WHERE deleted = 0 ORDER BY position, id`);
    },
    notes() {
      return db.select<Note>(`SELECT * FROM notes WHERE deleted = 0 ORDER BY created_at DESC`);
    },
    trashNotes(days) {
      // HLC начинается со стены в мс (15 цифр) — строки сравниваются как время.
      const from = String(Date.now() - days * 86_400_000).padStart(15, '0');
      return db.select<Note>(`SELECT * FROM notes WHERE deleted = 1 AND updated_at >= ? ORDER BY updated_at DESC`, [from]);
    },
    trashTasks(days) {
      const from = String(Date.now() - days * 86_400_000).padStart(15, '0');
      return db.select<Task>(`SELECT * FROM tasks WHERE deleted = 1 AND updated_at >= ? ORDER BY updated_at DESC`, [from]);
    },
    rules() {
      return db.select<Rule>(`SELECT * FROM rules WHERE deleted = 0 ORDER BY created_at`);
    },
    aims() {
      return db.select<Aim>(`SELECT * FROM aims WHERE deleted = 0 ORDER BY sphere_id, position, id`);
    },
    tasks() {
      return db.select<Task>(`SELECT * FROM tasks WHERE deleted = 0 ORDER BY created_at`);
    },
    slices() {
      return db.select<Slice>(`SELECT * FROM slices WHERE deleted = 0 ORDER BY task_id, position`);
    },
    problems() {
      return db.select<Problem>(`SELECT * FROM problems WHERE deleted = 0 ORDER BY position, id`);
    },
    options() {
      return db.select<OptionRow>(`SELECT * FROM options WHERE deleted = 0 ORDER BY problem_id, position`);
    },
    applications() {
      return db.select<Application>(`SELECT * FROM applications WHERE deleted = 0 ORDER BY day`);
    },
    sales() {
      return db.select<Sale>(`SELECT * FROM sales WHERE deleted = 0 ORDER BY day`);
    },
    feedings() {
      return db.select<Feeding>(`SELECT * FROM feedings WHERE deleted = 0 ORDER BY day`);
    },
    purchases() {
      return db.select<Purchase>(`SELECT * FROM purchases WHERE deleted = 0 ORDER BY day`);
    },
    looks() {
      return db.select<Look>(`SELECT * FROM looks WHERE deleted = 0`);
    },
    checks() {
      return db.select<Check>(`SELECT * FROM checks WHERE deleted = 0 ORDER BY day`);
    },
    intentions() {
      return db.select<Intention>(`SELECT * FROM intentions WHERE deleted = 0 ORDER BY day, position`);
    },
    async upsert(entity, id, fields) {
      checkFields(entity, fields);
      const [have] = await db.select(`SELECT 1 FROM ${entity} WHERE id = ?`, [id]);
      await g.apply([{ op: have ? 'change' : 'create', entity, id, fields: have ? fields : { ...fields, deleted: 0 } }]);
    },
    async getMeta(key) {
      const [r] = await db.select<{ value: string }>(`SELECT value FROM meta WHERE key = ?`, [key]);
      return r?.value ?? null;
    },
    async setMeta(key, value) {
      await db.batch([{ sql: `INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, params: [key, value] }]);
    },
  };

  // Первый запуск: направления по умолчанию (M1 заменит это выбором из шаблонов, SPEC §4.3).
  const seeded = await db.select(`SELECT 1 FROM meta WHERE key = 'seeded'`);
  if (!seeded.length) {
    const have = await db.select(`SELECT 1 FROM spheres LIMIT 1`);
    if (!have.length) {
      try {
        await g.apply(DEFAULT_SPHERES.map((s, i) => ({ op: 'create', entity: 'spheres', id: s.id, fields: { name: s.name, position: i } })));
      } catch (e) {
        // Другое окно посеяло их одновременно с нами — тогда всё в порядке.
        if (!(await db.select(`SELECT 1 FROM spheres LIMIT 1`)).length) throw e;
      }
    }
    await db.batch([{ sql: `INSERT OR IGNORE INTO meta(key, value) VALUES ('seeded', '1')` }]);
  }

  // Библиотека проблем (§5.4) — отдельным флагом: у баз, созданных до M4, её ещё нет.
  if (!(await db.select(`SELECT 1 FROM meta WHERE key = 'library'`)).length) {
    if (!(await db.select(`SELECT 1 FROM problems LIMIT 1`)).length) {
      const items: Item[] = [];
      LIBRARY.forEach((p, i) => {
        const sphere = DEFAULT_SPHERES.find((s) => s.name === p.sphere)?.id ?? null;
        items.push({ op: 'create', entity: 'problems', id: libProblemId(i), fields: { name: p.name, sphere_id: sphere, position: i } });
        p.options.forEach((o, j) =>
          items.push({
            op: 'create',
            entity: 'options',
            id: libOptionId(i, j),
            fields: { problem_id: libProblemId(i), title: o.title, duration_min: o.duration_min, energy: o.energy, window_to: o.window_to, effects: o.effects.join(','), cost: o.cost, base: o.base, position: j },
          }),
        );
      });
      try {
        await g.apply(items);
      } catch (e) {
        if (!(await db.select(`SELECT 1 FROM problems LIMIT 1`)).length) throw e;
      }
    }
    await db.batch([{ sql: `INSERT OR IGNORE INTO meta(key, value) VALUES ('library', '1')` }]);
  }
  return g;
}

/** Заглушка-параметр: подставляется меткой HLC этого изменения. */
const HLC = '\u0000hlc';
