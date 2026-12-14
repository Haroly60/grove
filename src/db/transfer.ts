// Экспорт/импорт поверх базы: снимок таблиц и применение плана одной транзакцией через op-log (уйдёт в синхронизацию).
import { ENTITIES, type Entity, type Value } from '../core/oplog.ts';
import { importPlan, makeExport, SETTINGS_KEYS, type ExportDoc } from '../core/transfer.ts';
import type { Grove } from './grove.ts';

type Row = Record<string, Value>;

async function snapshot(g: Grove): Promise<Partial<Record<Entity, Row[]>>> {
  const out: Partial<Record<Entity, Row[]>> = {};
  for (const e of Object.keys(ENTITIES) as Entity[]) out[e] = await g.db.select<Row>(`SELECT * FROM ${e} ORDER BY id`);
  return out;
}

export async function exportGrove(g: Grove, now = new Date()): Promise<ExportDoc> {
  const settings: Record<string, string | null> = {};
  for (const k of SETTINGS_KEYS) settings[k] = await g.getMeta(k);
  return makeExport(await snapshot(g), settings, now);
}

export async function planImport(g: Grove, doc: ExportDoc) {
  return importPlan(doc, await snapshot(g));
}

export async function applyImport(g: Grove, doc: ExportDoc): Promise<{ created: number; changed: number }> {
  const plan = await planImport(g, doc);
  // Порядок: сначала то, на что ссылаются (направления, проблемы…), — так он и идёт в ENTITIES.
  if (plan.items.length) await g.apply(plan.items);
  for (const [k, v] of Object.entries(doc.settings)) if (v != null) await g.setMeta(k, v);
  return { created: plan.created, changed: plan.changed };
}
