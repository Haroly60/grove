// Браузерный режим разработки: база в dev-сервере Vite (см. vite.config.ts). В сборку не попадает.
import type { Db } from './types.ts';

async function call<T>(body: unknown): Promise<T> {
  const r = await fetch('/__grove/db', { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export const devDb: Db = {
  select: (sql, params = []) => call({ op: 'select', sql, params }),
  batch: (stmts) => call({ op: 'batch', stmts }),
};
