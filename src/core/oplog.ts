// Операции op-log (SPEC §8): одна операция = одно поле одной записи.
import { formatHlc, type Hlc } from './hlc.ts';
import { uuidv7 } from './ids.ts';

export type Value = string | number | null;

export interface Op {
  op_id: string;
  hlc: string;
  device: string;
  entity: string;
  entity_id: string;
  field: string;
  value: Value;
}

/** Синхронизируемые таблицы и их поля. Только отсюда имена попадают в SQL. */
export const ENTITIES = {
  spheres: ['name', 'position', 'deleted'],
  aims: ['sphere_id', 'title', 'position', 'created_at', 'deleted'],
  notes: ['text', 'kind', 'created_at', 'deleted'],
  checks: ['target_id', 'day', 'answer', 'reason', 'reason_text', 'amount', 'deleted'],
  intentions: ['day', 'text', 'position', 'deleted'],
  tasks: ['sphere_id', 'title', 'estimate_min', 'deadline', 'personal_due', 'important', 'created_at', 'species', 'repeat_gap', 'aim_id', 'deleted'],
  slices: ['task_id', 'title', 'estimate_min', 'position', 'done_day', 'due', 'checklist', 'deleted'],
  problems: ['name', 'sphere_id', 'position', 'deleted'],
  options: ['problem_id', 'title', 'duration_min', 'energy', 'window_to', 'effects', 'cost', 'base', 'position', 'deleted'],
  applications: ['option_id', 'problem_id', 'day', 'deleted'],
  sales: ['sphere_id', 'day', 'deleted'],
  feedings: ['task_id', 'sphere_id', 'amount', 'day', 'deleted'],
  purchases: ['item', 'price', 'day', 'deleted'],
  looks: ['value', 'deleted'],
  rules: [
    'sphere_id', 'if_text', 'then_text', 'why', 'version', 'prev_id', 'status',
    'queue_pos', 'exp_start', 'exp_days', 'source_note_id', 'created_at', 'per_week', 'rhythm_min', 'per_day', 'deleted',
  ],
} as const;

export type Entity = keyof typeof ENTITIES;

export function checkFields(entity: Entity, fields: Record<string, Value>): void {
  const allowed: readonly string[] = ENTITIES[entity];
  if (!allowed) throw new Error(`Неизвестная сущность: ${entity}`);
  for (const f of Object.keys(fields)) {
    if (!allowed.includes(f)) throw new Error(`Поле ${entity}.${f} не синхронизируется`);
  }
}

/** Все операции одного изменения получают одну метку HLC. */
export function opsForChange(
  entity: Entity,
  entityId: string,
  fields: Record<string, Value>,
  hlc: Hlc,
  now: number,
): Op[] {
  checkFields(entity, fields);
  const s = formatHlc(hlc);
  return Object.entries(fields).map(([field, value]) => ({
    op_id: uuidv7(now),
    hlc: s,
    device: hlc.device,
    entity,
    entity_id: entityId,
    field,
    value,
  }));
}
