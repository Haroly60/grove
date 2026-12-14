// Движок синхронизации через папку (SPEC §8): выгрузка своих операций, чтение чужих по курсорам,
// применение field-level LWW по HLC. Файловый доступ — через SyncFs (Tauri-команды или node:fs в тестах).
import { completeLines, DEVICE_RE, FILE_RE, opsDir, parseLines, toLines, type Cursors } from '../core/sync.ts';
import { ENTITIES, type Entity, type Op, type Value } from '../core/oplog.ts';
import type { Db, Stmt } from './types.ts';

export interface SyncFs {
  sep: string;
  /** Имена подпапок / файлов; нет папки — пустой список. */
  list(dir: string): Promise<string[]>;
  /** Байты файла начиная со смещения. */
  readFrom(path: string, offset: number): Promise<Uint8Array>;
  /** Дописать в конец (создав папки и файл). */
  append(path: string, text: string): Promise<void>;
  /** Папка существует и в неё можно писать. */
  check(dir: string): Promise<void>;
}

export interface SyncResult {
  sent: number;
  received: number;
  /** испорченные строки в чужих файлах (пропущены) */
  bad: number;
}

async function meta(db: Db, key: string): Promise<string | null> {
  const [r] = await db.select<{ value: string }>(`SELECT value FROM meta WHERE key = ?`, [key]);
  return r?.value ?? null;
}
const setMeta = (key: string, value: string): Stmt => ({
  sql: `INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  params: [key, value],
});

type OpRow = { op_id: string; hlc: string; device: string; entity: string; entity_id: string; field: string; value: string | null };
const fromRow = (r: OpRow): Op => ({ ...r, value: r.value == null ? null : (JSON.parse(r.value) as Value) });

/** Выгрузить свои операции, ещё не записанные в папку. */
async function send(db: Db, fs: SyncFs, root: string, device: string): Promise<number> {
  const after = (await meta(db, 'sync_sent')) ?? '';
  const rows = await db.select<OpRow>(`SELECT * FROM oplog WHERE device = ? AND hlc > ? ORDER BY hlc, op_id`, [device, after]);
  if (!rows.length) return 0;
  const dir = [opsDir(root, fs.sep), device].join(fs.sep);
  for (const [file, text] of toLines(rows.map(fromRow))) await fs.append([dir, file].join(fs.sep), text);
  // Сбой между записью и курсором даст повтор строк — читатель отбросит их по op_id.
  await db.batch([setMeta('sync_sent', rows.at(-1)!.hlc)]);
  return rows.length;
}

/** Применить чужие операции: журнал + победители по полям → строки таблиц. */
export async function applyOps(db: Db, ops: Op[]): Promise<number> {
  if (!ops.length) return 0;
  const fresh: Op[] = [];
  for (const o of ops) {
    const [have] = await db.select(`SELECT 1 FROM oplog WHERE op_id = ?`, [o.op_id]);
    if (!have) fresh.push(o);
  }
  if (!fresh.length) return 0;
  await db.batch(
    fresh.map((o) => ({
      sql: `INSERT OR IGNORE INTO oplog(op_id, hlc, device, entity, entity_id, field, value) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      params: [o.op_id, o.hlc, o.device, o.entity, o.entity_id, o.field, JSON.stringify(o.value)],
    })),
  );
  // Каждую затронутую запись собираем заново из победителей по каждому полю (LWW по HLC).
  const touched = new Map<string, { entity: Entity; id: string }>();
  for (const o of fresh) touched.set(`${o.entity}\u0000${o.entity_id}`, { entity: o.entity as Entity, id: o.entity_id });
  for (const { entity, id } of touched.values()) await materialize(db, entity, id);
  return fresh.length;
}

async function materialize(db: Db, entity: Entity, id: string): Promise<void> {
  const fields: readonly string[] = ENTITIES[entity];
  const win = await db.select<{ field: string; value: string | null; hlc: string }>(
    `SELECT o.field, o.value, o.hlc FROM oplog o
       WHERE o.entity = ? AND o.entity_id = ?
         AND o.hlc = (SELECT MAX(hlc) FROM oplog WHERE entity = o.entity AND entity_id = o.entity_id AND field = o.field)`,
    [entity, id],
  );
  const vals = new Map<string, Value>();
  let top = '';
  for (const w of win) {
    if (!fields.includes(w.field)) continue;
    vals.set(w.field, w.value == null ? null : (JSON.parse(w.value) as Value));
    if (w.hlc > top) top = w.hlc;
  }
  if (!vals.size) return;
  const cols = [...vals.keys()];
  const [have] = await db.select(`SELECT 1 FROM ${entity} WHERE id = ?`, [id]);
  if (have) {
    await db.batch([{ sql: `UPDATE ${entity} SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, params: [...cols.map((c) => vals.get(c)!), top, id] }]);
    return;
  }
  try {
    await db.batch([
      { sql: `INSERT INTO ${entity}(id, ${cols.join(', ')}, updated_at) VALUES (?, ${cols.map(() => '?').join(', ')}, ?)`, params: [id, ...cols.map((c) => vals.get(c)!), top] },
    ]);
  } catch {
    // Пришла только часть полей новой записи (файл докачивается) — соберём, когда придут остальные:
    // операции уже в журнале.
  }
}

/** Прочитать новые строки чужих устройств по курсорам. */
async function receive(db: Db, fs: SyncFs, root: string, device: string): Promise<{ n: number; bad: number }> {
  const base = opsDir(root, fs.sep);
  const cursors: Cursors = JSON.parse((await meta(db, 'sync_cursors')) ?? '{}');
  let n = 0, bad = 0;
  for (const other of (await fs.list(base)).filter((d) => d !== device && DEVICE_RE.test(d)).sort()) {
    const dir = [base, other].join(fs.sep);
    const cur = (cursors[other] ??= {});
    // Месяцы по порядку: ноутбук, не включавшийся месяц, догоняет все (§12.4).
    for (const file of (await fs.list(dir)).filter((f) => FILE_RE.test(f)).sort()) {
      const bytes = await fs.readFrom([dir, file].join(fs.sep), cur[file] ?? 0);
      const { text, used } = completeLines(bytes);
      if (!used) continue;
      const r = parseLines(text, other);
      bad += r.bad;
      n += await applyOps(db, r.ops);
      cur[file] = (cur[file] ?? 0) + used;
      await db.batch([setMeta('sync_cursors', JSON.stringify(cursors))]);
    }
  }
  return { n, bad };
}

/** Один проход: сначала свои операции в папку, потом чужие из папки. */
export async function syncOnce(db: Db, fs: SyncFs, root: string, now = Date.now()): Promise<SyncResult> {
  const device = (await meta(db, 'device'))!;
  await fs.check(root);
  const sent = await send(db, fs, root, device);
  const { n, bad } = await receive(db, fs, root, device);
  await db.batch([setMeta('sync_last', String(now))]);
  return { sent, received: n, bad };
}
