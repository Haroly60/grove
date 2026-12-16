// Правила (SPEC §4): размытость формулировки, лимит экспериментов, очередь, версии.
import { daysBetween } from './day.ts';

export type Status = 'idea' | 'queue' | 'experiment' | 'habit' | 'archive';

export interface RuleLike {
  id: string;
  sphere_id: string;
  if_text: string;
  then_text: string;
  why: string;
  version: number;
  prev_id: string | null;
  status: Status;
  queue_pos: number;
  exp_start: string | null;
  exp_days: number;
  source_note_id: string | null;
  created_at: number;
  per_week?: number | null;
  rhythm_min?: number | null;
  /** сколько раз в день (привычка с количеством); null — обычное */
  per_day?: number | null;
}

export const DEFAULT_MAX_EXPERIMENTS = 3;
export const MAX_EXPERIMENTS_LIMIT = 5;
export const EXPERIMENT_DAYS = 14;
const THEN_MAX = 120;
const MARKERS = ['всегда', 'никогда', 'нормально', 'больше', 'меньше'];

function words(s: string): string[] {
  return s.toLowerCase().replaceAll('ё', 'е').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export type Vague = 'no-if' | 'long-then' | 'marker';

/** Почему правило сложно проверить (§4.1). null — формулировка проверяемая. Сохранение не блокирует. */
export function vagueness(ifText: string, thenText: string): { reason: Vague; word?: string } | null {
  if (!ifText.trim()) return { reason: 'no-if' };
  if (thenText.trim().length > THEN_MAX) return { reason: 'long-then' };
  const all = `${ifText} ${thenText}`;
  if (!/\d/.test(all)) {
    const w = words(all).find((x) => MARKERS.includes(x));
    if (w) return { reason: 'marker', word: w };
  }
  return null;
}

export function experiments<R extends RuleLike>(rules: R[]): R[] {
  return rules.filter((r) => r.status === 'experiment');
}

export function queue<R extends RuleLike>(rules: R[]): R[] {
  return rules.filter((r) => r.status === 'queue').sort((a, b) => a.queue_pos - b.queue_pos || a.created_at - b.created_at);
}

/** Можно ли начать ещё один эксперимент. Если мест нет — нужен выбор, что уходит в очередь (§4.2). */
export function planStart<R extends RuleLike>(rules: R[], max: number): { kind: 'ok' } | { kind: 'choose'; active: R[] } {
  const active = experiments(rules);
  return active.length < max ? { kind: 'ok' } : { kind: 'choose', active };
}

/** Позиция в конце очереди. */
export function queueEnd(rules: RuleLike[]): number {
  return Math.max(0, ...queue(rules).map((r) => r.queue_pos)) + 1;
}

/** Позиция в начале очереди: вытесненный эксперимент возвращается первым. */
export function queueFront(rules: RuleLike[]): number {
  return Math.min(1, ...queue(rules).map((r) => r.queue_pos)) - 1;
}

/** Какой день эксперимента идёт (1…exp_days), или null. */
export function experimentDay(r: RuleLike, today: string): number | null {
  if (r.status !== 'experiment' || !r.exp_start) return null;
  return daysBetween(r.exp_start, today) + 1;
}

/** Цепочка версий v1 → … → последняя, в которой есть данное правило. */
export function versionChain<R extends RuleLike>(rules: R[], id: string): R[] {
  const byId = new Map(rules.map((r) => [r.id, r]));
  let cur = byId.get(id);
  if (!cur) return [];
  const seen = new Set<string>();
  while (cur.prev_id && byId.has(cur.prev_id) && !seen.has(cur.id)) {
    seen.add(cur.id);
    cur = byId.get(cur.prev_id)!;
  }
  const chain = [cur];
  for (;;) {
    const last: R = chain[chain.length - 1];
    const next = rules.find((r) => r.prev_id === last.id);
    if (!next || chain.includes(next)) break;
    chain.push(next);
  }
  return chain;
}

/** Шаблоны первого запуска (§4.3): направление по названию. */
export const TEMPLATES: { sphere: string; if_text: string; then_text: string; per_day?: number }[] = [
  { sphere: 'Здоровье', if_text: 'в течение дня', then_text: 'пью стакан чистой воды', per_day: 3 },
  { sphere: 'Сон', if_text: '23:30', then_text: 'телефон на зарядку вне кровати' },
  { sphere: 'Сон', if_text: 'не выспался', then_text: 'не пью кофе после 14:00' },
  { sphere: 'Продуктивный день', if_text: 'сел за ПК утром', then_text: 'сначала пишу план на день (3 пункта)' },
  { sphere: 'Продуктивный день', if_text: 'задача больше 30 минут', then_text: 'записываю первый шаг' },
  { sphere: 'Проблемы', if_text: 'появилась проблема', then_text: 'в тот же день записываю её и один шаг' },
  { sphere: 'Проблемы', if_text: 'хочу отложить', then_text: 'откладываю на конкретное время, а не «потом»' },
];

/** Подсказки начала «если» (§4.1: редактор подсказывает форму шаблонами). */
export const IF_HINTS = ['23:30', 'сел за ПК', 'проснулся', 'хочу отложить', 'устал'];
