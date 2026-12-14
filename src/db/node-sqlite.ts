// Адаптер для тестов (Node ≥ 22, встроенный node:sqlite). В приложении не используется.
import { DatabaseSync } from 'node:sqlite';
import type { Db } from './types.ts';

export function nodeDb(path = ':memory:'): Db & { raw: DatabaseSync } {
  const raw = new DatabaseSync(path);
  return {
    raw,
    async select<T>(sql: string, params: (string | number | null)[] = []) {
      return raw.prepare(sql).all(...params) as T[];
    },
    async batch(stmts) {
      raw.exec('BEGIN');
      try {
        for (const s of stmts) raw.prepare(s.sql).run(...(s.params ?? []));
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
