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
];

export async function migrate(db: Db): Promise<number> {
  await db.batch([{ sql: `CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY)` }]);
  const rows = await db.select<{ v: number | null }>(`SELECT MAX(version) AS v FROM schema_version`);
  let current = rows[0]?.v ?? 0;
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue;
    await db.batch([
      ...m.sql.map((sql) => ({ sql })),
      { sql: `INSERT INTO schema_version(version) VALUES (?)`, params: [m.version] },
    ]);
    current = m.version;
  }
  return current;
}
