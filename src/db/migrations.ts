import type { Db } from './types.ts';

// Версионированные миграции. Только дописывать в конец; выпущенные не менять.
export const MIGRATIONS: { version: number; sql: string[] }[] = [
  {
    version: 1,
    sql: [
      `CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
      `CREATE TABLE spheres (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        position REAL NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE oplog (
        op_id TEXT PRIMARY KEY,
        hlc TEXT NOT NULL,
        device TEXT NOT NULL,
        entity TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        field TEXT NOT NULL,
        value TEXT
      )`,
      `CREATE INDEX oplog_hlc ON oplog(hlc)`,
      `CREATE INDEX oplog_field ON oplog(entity, entity_id, field, hlc)`,
    ],
  },
  {
    version: 2,
    sql: [
      // kind: inbox | self (о себе — корни) | idea. Разобранная в правило запись остаётся с kind=self/inbox,
      // связь хранит правило (rules.source_note_id).
      `CREATE TABLE notes (
        id TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'inbox',
        created_at INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
      // status: idea | queue | experiment | habit | archive. Версии — цепочка через prev_id.
      `CREATE TABLE rules (
        id TEXT PRIMARY KEY,
        sphere_id TEXT NOT NULL,
        if_text TEXT NOT NULL DEFAULT '',
        then_text TEXT NOT NULL,
        why TEXT NOT NULL DEFAULT '',
        version INTEGER NOT NULL DEFAULT 1,
        prev_id TEXT,
        status TEXT NOT NULL,
        queue_pos REAL NOT NULL DEFAULT 0,
        exp_start TEXT,
        exp_days INTEGER NOT NULL DEFAULT 14,
        source_note_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE INDEX rules_sphere ON rules(sphere_id)`,
    ],
  },
  {
    version: 3,
    sql: [
      // id = c:<target_id>:<day> — одна отметка цели за день на всех устройствах.
      `CREATE TABLE checks (
        id TEXT PRIMARY KEY,
        target_id TEXT NOT NULL,
        day TEXT NOT NULL,
        answer TEXT NOT NULL,
        reason TEXT,
        reason_text TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE INDEX checks_day ON checks(day)`,
      `CREATE TABLE intentions (
        id TEXT PRIMARY KEY,
        day TEXT NOT NULL,
        text TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
    ],
  },
  {
    version: 4,
    sql: [
      `CREATE TABLE tasks (
        id TEXT PRIMARY KEY,
        sphere_id TEXT NOT NULL,
        title TEXT NOT NULL,
        estimate_min INTEGER,
        deadline TEXT,
        personal_due TEXT,
        important INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
      // Дело всегда из 1–12 долек: без шагов — одна долька с названием дела (§6.1).
      `CREATE TABLE slices (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        title TEXT NOT NULL,
        estimate_min INTEGER,
        position INTEGER NOT NULL DEFAULT 0,
        done_day TEXT,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE INDEX slices_task ON slices(task_id)`,
    ],
  },
  {
    version: 5,
    sql: [
      `CREATE TABLE problems (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        sphere_id TEXT,
        position INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
      // effects — через запятую: restores, closes_task, protects_sleep, reduces_load.
      `CREATE TABLE options (
        id TEXT PRIMARY KEY,
        problem_id TEXT NOT NULL,
        title TEXT NOT NULL,
        duration_min INTEGER NOT NULL,
        energy TEXT NOT NULL DEFAULT 'mid',
        window_to TEXT,
        effects TEXT NOT NULL DEFAULT '',
        cost INTEGER NOT NULL DEFAULT 0,
        base REAL NOT NULL DEFAULT 0.5,
        position INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
      // Выбранный вариант: попадает в план дня; ответ «помогло?» — запись checks с target_id = id применения.
      `CREATE TABLE applications (
        id TEXT PRIMARY KEY,
        option_id TEXT NOT NULL,
        problem_id TEXT NOT NULL,
        day TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
    ],
  },
  {
    // M10 (SPEC §15): дело = цель-дерево. species — вид (plant.ts; null — дерево месяца посадки),
    // repeat_gap — повторы «не чаще раза в N дней» (null — обычные задачи).
    version: 6,
    sql: [`ALTER TABLE tasks ADD COLUMN species TEXT`, `ALTER TABLE tasks ADD COLUMN repeat_gap INTEGER`],
  },
  {
    // M11 (SPEC §15.2, §15.6): балансы — из неизменяемых записей, не счётчиком.
    // sales: «урожай направления продан по day включительно» (id sale:<направление>:<day> — повтор не удваивает);
    // feedings: подкормка цели удобрением её направления.
    version: 7,
    sql: [
      `CREATE TABLE sales (
        id TEXT PRIMARY KEY,
        sphere_id TEXT NOT NULL,
        day TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE feedings (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        sphere_id TEXT NOT NULL,
        amount INTEGER NOT NULL,
        day TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
    ],
  },
  {
    // M16 (SPEC §16.3): ориентиры над целями, срок и чек-лист у задачи, ритм у правила.
    version: 8,
    sql: [
      `CREATE TABLE aims (
        id TEXT PRIMARY KEY,
        sphere_id TEXT NOT NULL,
        title TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
      `ALTER TABLE tasks ADD COLUMN aim_id TEXT`,
      `ALTER TABLE slices ADD COLUMN due TEXT`,
      `ALTER TABLE slices ADD COLUMN checklist TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE rules ADD COLUMN per_week INTEGER`,
      `ALTER TABLE rules ADD COLUMN rhythm_min INTEGER`,
    ],
  },
  {
    // M13 (SPEC §15.4): магазин. purchases — покупка (id buy:<вещь>, цена в записи; одна вещь на двух
    // устройствах = одна запись); looks — выбранный вид (id pot:<направление>, decor:<направление>, plate, scene).
    version: 9,
    sql: [
      `CREATE TABLE purchases (
        id TEXT PRIMARY KEY,
        item TEXT NOT NULL,
        price INTEGER NOT NULL,
        day TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE looks (
        id TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )`,
    ],
  },
  {
    // Привычка с количеством (2026-12-17): «3 стакана воды в день» — одно правило, а не три задачи.
    // rules.per_day — сколько раз в день (null — обычное), checks.amount — сколько сделано за день.
    version: 10,
    sql: [`ALTER TABLE rules ADD COLUMN per_day INTEGER`, `ALTER TABLE checks ADD COLUMN amount INTEGER`],
  },
];

/** `list` — для тестов: можно остановиться на старой версии схемы. */
export async function migrate(db: Db, list = MIGRATIONS): Promise<number> {
  await db.batch([{ sql: `CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY)` }]);
  const rows = await db.select<{ v: number | null }>(`SELECT MAX(version) AS v FROM schema_version`);
  let current = rows[0]?.v ?? 0;
  for (const m of list) {
    if (m.version <= current) continue;
    try {
      await db.batch([
        ...m.sql.map((sql) => ({ sql })),
        { sql: `INSERT INTO schema_version(version) VALUES (?)`, params: [m.version] },
      ]);
    } catch (e) {
      // Другое окно применило ту же миграцию раньше нас (пакет атомарный — наш откатился целиком).
      const [again] = await db.select<{ v: number | null }>(`SELECT MAX(version) AS v FROM schema_version`);
      if ((again?.v ?? 0) < m.version) throw e;
    }
    current = m.version;
  }
  return current;
}
