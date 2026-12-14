// Синхронизация через папку (SPEC §8): чистая часть — формат файлов, разбор, раскладка по месяцам.
import { parseHlc } from './hlc.ts';
import { ENTITIES, type Entity, type Op } from './oplog.ts';

/** Файлы устройства: <root>/grove/ops/<device>/<YYYY-MM>.jsonl */
export const opsDir = (root: string, sep = '/') => [root.replace(/[\\/]+$/, ''), 'grove', 'ops'].join(sep);
export const FILE_RE = /^\d{4}-\d{2}\.jsonl$/;
export const DEVICE_RE = /^[0-9a-f]{6,32}$/;

/** Месяц файла по метке HLC (UTC — одинаково на всех устройствах). */
export function monthOf(hlc: string): string {
  return new Date(parseHlc(hlc).wall).toISOString().slice(0, 7);
}

/** Строки JSONL по файлам месяцев, в порядке HLC. */
export function toLines(ops: Op[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const o of [...ops].sort((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0))) {
    const f = `${monthOf(o.hlc)}.jsonl`;
    const line = JSON.stringify({ op_id: o.op_id, hlc: o.hlc, device: o.device, entity: o.entity, entity_id: o.entity_id, field: o.field, value: o.value });
    out.set(f, (out.get(f) ?? '') + line + '\n');
  }
  return out;
}

function valid(o: unknown, device: string): o is Op {
  if (!o || typeof o !== 'object') return false;
  const x = o as Record<string, unknown>;
  if (typeof x.op_id !== 'string' || typeof x.hlc !== 'string' || typeof x.entity !== 'string' || typeof x.entity_id !== 'string' || typeof x.field !== 'string') return false;
  if (x.device !== device) return false; // в чужой папке — только операции этого устройства
  const fields: readonly string[] | undefined = ENTITIES[x.entity as Entity];
  if (!fields || !fields.includes(x.field)) return false; // имена попадают в SQL — только из белого списка
  if (!(x.value === null || typeof x.value === 'string' || typeof x.value === 'number')) return false;
  try {
    return parseHlc(x.hlc).device === device;
  } catch {
    return false;
  }
}

/**
 * Разбор полных строк (текст уже обрезан по последнему переводу строки).
 * Испорченные строки пропускаются и считаются: дальше читать можно.
 */
export function parseLines(text: string, device: string): { ops: Op[]; bad: number } {
  const ops: Op[] = [];
  let bad = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const o = JSON.parse(line);
      if (valid(o, device)) ops.push(o);
      else bad++;
    } catch {
      bad++;
    }
  }
  return { ops, bad };
}

/** Полные строки в байтах файла: до последнего '\n' включительно. Неполный хвост остаётся на потом (§12.5). */
export function completeLines(bytes: Uint8Array): { text: string; used: number } {
  const end = bytes.lastIndexOf(0x0a);
  if (end < 0) return { text: '', used: 0 };
  return { text: new TextDecoder().decode(bytes.subarray(0, end + 1)), used: end + 1 };
}

/** Курсоры чтения: устройство → файл → байтовое смещение. */
export type Cursors = Record<string, Record<string, number>>;

/** «последняя синхронизация N мин назад» */
export function agoText(ms: number | null, now: number): string | null {
  if (ms == null) return null;
  const min = Math.floor((now - ms) / 60_000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} мин назад`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} ч назад`;
  return new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}
