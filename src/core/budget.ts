// Бюджет дня (SPEC §16.1, M14): сколько времени на задачи остаётся после сна, еды, расписания и отдыха.
import { weekday, type Capacity } from './plan.ts';

export interface DayBudget {
  /** подъём 'HH:MM'; отбой — общий `bedtime` */
  wake: string;
  /** еда и готовка, мин в день */
  meals: number;
  /** расписание (пары, работа), мин по дням недели, 0 — воскресенье */
  fixed: number[];
  /** расписание на конкретные даты (каникулы, отмены, переносы) — поверх недельного */
  fixedOn: Record<string, number>;
  /** дорога, мин — только в дни с расписанием */
  commute: number;
  /** минут отдыха на час расписания и задач */
  rest: number;
  /** потолок задач, мин по дням недели; null — без потолка */
  cap: (number | null)[];
  /** не больше N мин в день задач направления */
  sphereMax: Record<string, number>;
  /** хотя бы N мин в день задач направления — «Сегодня» ставит их первыми */
  sphereMin: Record<string, number>;
}

export const REST_OPTIONS = [0, 10, 15, 20];

export const DEFAULT_BUDGET: DayBudget = {
  wake: '07:30',
  meals: 120,
  fixed: [0, 0, 0, 0, 0, 0, 0],
  commute: 0,
  rest: 15,
  // Без потолка выходной даёт ~11 ч, и планировщик кладёт всё в последний день перед сроком.
  cap: [240, 180, 180, 180, 180, 180, 240],
  sphereMax: {},
  sphereMin: {},
  fixedOn: {},
};

const hm = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

export interface BudgetDay {
  sleep: number;
  meals: number;
  fixed: number;
  commute: number;
  rest: number;
  /** сколько влезает задач с отдыхом, без потолка */
  fits: number;
  cap: number | null;
  /** ритмы (спорт 3 раза в неделю по часу) — в среднем за день */
  rhythms: number;
  /** итог: ёмкость дня для планировщика */
  capacity: number;
}

const floor5 = (m: number) => Math.max(0, Math.floor(m / 5) * 5);

/**
 * 24 ч − сон − еда − расписание − дорога = свободно; из свободного задачи T и отдых r·(расписание + T):
 * T = (свободно − r·расписание) / (1 + r). Потом потолок.
 */
export function budgetDay(b: DayBudget, bedtime: string, wd: number, fixedOverride?: number, rhythms = 0): BudgetDay {
  const sleep = (hm(b.wake) - hm(bedtime) + 1440) % 1440;
  const fixed = fixedOverride ?? b.fixed[wd] ?? 0;
  const commute = fixed > 0 ? b.commute : 0;
  const free = 1440 - sleep - b.meals - fixed - commute - rhythms;
  const r = b.rest / 60;
  const fits = floor5((free - r * fixed) / (1 + r));
  const rest = Math.max(0, Math.min(free - fits, Math.round((r * (fixed + fits)) / 5) * 5));
  const cap = b.cap[wd] ?? null;
  return { sleep, meals: b.meals, fixed, commute, rhythms, rest, fits, cap, capacity: cap == null ? fits : Math.min(fits, cap) };
}

/** Бюджет конкретной даты: расписание даты, если задано, иначе недельное. */
export function budgetOn(b: DayBudget, bedtime: string, day: string, rhythms = 0): BudgetDay {
  return budgetDay(b, bedtime, weekday(day), b.fixedOn[day], rhythms);
}

/** Ритмы живых правил (эксперимент, привычка): минут в день в среднем — раз в неделю × минуты / 7. */
export function rhythmDaily(rules: { status: string; per_week?: number | null; rhythm_min?: number | null }[]): number {
  const week = rules.filter((r) => (r.status === 'experiment' || r.status === 'habit') && r.per_week && r.rhythm_min).reduce((a, r) => a + r.per_week! * r.rhythm_min!, 0);
  return Math.round(week / 7 / 5) * 5;
}

/** Ручная ёмкость минус привычки с ритмом (вариант 1 владельца: время привычек — раньше задач и в ручном режиме). */
export function manualCapacity(manual: Capacity, rhythms: number): Capacity {
  if (!rhythms) return manual;
  const week = manual.map((m) => Math.max(0, m - rhythms));
  return Object.assign(week, { ...(manual.days ? { days: Object.fromEntries(Object.entries(manual.days).map(([d, m]) => [d, Math.max(0, m - rhythms)])) } : {}), ...(manual.sphereMax ? { sphereMax: manual.sphereMax } : {}) });
}

/** Ёмкость для планировщика: по дням недели + даты с особым расписанием + потолки направлений. */
export function budgetCapacity(b: DayBudget, bedtime: string, rhythms = 0): Capacity {
  const week = [0, 1, 2, 3, 4, 5, 6].map((wd) => budgetDay(b, bedtime, wd, undefined, rhythms).capacity);
  const days: Record<string, number> = {};
  for (const day of Object.keys(b.fixedOn)) days[day] = budgetOn(b, bedtime, day, rhythms).capacity;
  return Object.assign(week, { days, sphereMax: b.sphereMax });
}

/** Расписание даты: совпало с недельным — убрать; прошедшие даты не хранить. */
export function setFixedOn(b: DayBudget, day: string, min: number, today: string): DayBudget {
  const fixedOn: Record<string, number> = {};
  for (const [d, m] of Object.entries(b.fixedOn)) if (d >= today && d !== day) fixedOn[d] = m;
  if (min !== (b.fixed[weekday(day)] ?? 0)) fixedOn[day] = min;
  return { ...b, fixedOn };
}

/** Разбор сохранённого (meta `day_budget`): недостающие поля — по умолчанию. */
export function readBudget(json: string | null): DayBudget | null {
  if (!json) return null;
  try {
    return { ...DEFAULT_BUDGET, ...(JSON.parse(json) as Partial<DayBudget>) };
  } catch {
    return null;
  }
}
