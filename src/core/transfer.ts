// Экспорт/импорт JSON (SPEC §11, M8). Чистые функции: снимок → документ, документ + текущее → изменения.
import { ENTITIES, type Entity, type Value } from './oplog.ts';

export const FORMAT = 'grove-export';
export const FORMAT_VERSION = 1;
/** Настройки, которые переносятся вместе с данными (остальное в meta — служебное: курсоры, id устройства). */
export const SETTINGS_KEYS = ['reminders', 'capacity', 'day_budget', 'bedtime', 'max_experiments', 'review_day', 'hotkey'] as const;

type Row = Record<string, Value>;
export interface ExportDoc {
  format: typeof FORMAT;
  version: number;
  exported_at: string;
  data: Partial<Record<Entity, Row[]>>;
  settings: Partial<Record<(typeof SETTINGS_KEYS)[number], string>>;
}

const pick = (entity: Entity, r: Row): Row => {
  const out: Row = { id: r.id };
  for (const f of ENTITIES[entity]) if (f !== 'deleted' && f in r) out[f] = r[f];
  return out;
};

/** Живые записи всех таблиц (удалённые не выгружаем). */
export function makeExport(tables: Partial<Record<Entity, Row[]>>, settings: Record<string, string | null>, now: Date): ExportDoc {
  const data: ExportDoc['data'] = {};
  for (const e of Object.keys(ENTITIES) as Entity[]) data[e] = (tables[e] ?? []).filter((r) => !r.deleted).map((r) => pick(e, r));
  const s: ExportDoc['settings'] = {};
  for (const k of SETTINGS_KEYS) if (settings[k] != null) s[k] = settings[k]!;
  return { format: FORMAT, version: FORMAT_VERSION, exported_at: now.toISOString(), data, settings: s };
}

export class ImportError extends Error {}

/** Разбор файла с понятной ошибкой. Неизвестные таблицы и поля отбрасываются (имена идут в SQL). */
export function parseExport(text: string): ExportDoc {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new ImportError('Это не JSON — выбери файл, сохранённый кнопкой «Экспорт».');
  }
  const d = doc as Partial<ExportDoc>;
  if (!d || d.format !== FORMAT || typeof d.data !== 'object' || !d.data) throw new ImportError('Это не файл экспорта Grove.');
  if (typeof d.version !== 'number' || d.version > FORMAT_VERSION) throw new ImportError('Файл из более новой версии Grove — обнови приложение.');
  const data: ExportDoc['data'] = {};
  for (const e of Object.keys(ENTITIES) as Entity[]) {
    const rows = (d.data as Record<string, unknown>)[e];
    if (!Array.isArray(rows)) continue;
    data[e] = rows
      .filter((r): r is Row => !!r && typeof r === 'object' && typeof (r as Row).id === 'string')
      .map((r) => {
        const out: Row = { id: r.id };
        for (const f of ENTITIES[e]) {
          const v = r[f];
          if (f !== 'deleted' && (v === null || typeof v === 'string' || typeof v === 'number')) out[f] = v;
        }
        return out;
      });
  }
  const settings: ExportDoc['settings'] = {};
  for (const k of SETTINGS_KEYS) {
    const v = (d.settings as Record<string, unknown> | undefined)?.[k];
    if (typeof v === 'string') settings[k] = v;
  }
  return { format: FORMAT, version: d.version, exported_at: String(d.exported_at ?? ''), data, settings };
}

export type ImportItem = { op: 'create' | 'change'; entity: Entity; id: string; fields: Record<string, Value> };

/**
 * Что изменит импорт. Ничего не удаляет: новые записи создаются, существующие получают значения из файла,
 * удалённые здесь, но живые в файле — возвращаются.
 */
export function importPlan(doc: ExportDoc, current: Partial<Record<Entity, Row[]>>): { items: ImportItem[]; created: number; changed: number; same: number } {
  const items: ImportItem[] = [];
  let created = 0, changed = 0, same = 0;
  for (const e of Object.keys(ENTITIES) as Entity[]) {
    const have = new Map((current[e] ?? []).map((r) => [r.id as string, r]));
    for (const r of doc.data[e] ?? []) {
      const id = r.id as string;
      const fields: Record<string, Value> = {};
      for (const [k, v] of Object.entries(r)) if (k !== 'id') fields[k] = v;
      const old = have.get(id);
      if (!old) {
        items.push({ op: 'create', entity: e, id, fields: { ...fields, deleted: 0 } });
        created++;
        continue;
      }
      const diff: Record<string, Value> = {};
      for (const [k, v] of Object.entries(fields)) if (old[k] !== v) diff[k] = v;
      if (old.deleted) diff.deleted = 0;
      if (Object.keys(diff).length) {
        items.push({ op: 'change', entity: e, id, fields: diff });
        changed++;
      } else same++;
    }
  }
  return { items, created, changed, same };
}
