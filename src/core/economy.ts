// Экономика сада (SPEC §15.2, §15.6). Чистые функции: записи → балансы.
// Балансы не хранятся счётчиком: всё выводится из неизменяемых записей (отметки, продажи,
// подкормки, сделанные задачи) — так синхронизация двух устройств не теряет прибавок.
import type { CheckLike } from './checks.ts';
import type { SliceLike, TaskLike } from './plan.ts';
import { MAX_LUSH, TREE_MIN_TASKS } from './plant.ts';
import type { RuleLike } from './rules.ts';

/** Все числа баланса — здесь. Меняешь — смотри симуляцию в economy.test.ts. */
export const RATES = {
  /** плодов за соблюдённый день правила (да/частично) */
  fruit: 1,
  /** привычка (куст цветёт) — больше */
  fruitHabit: 2,
  /** за плод на рынке */
  fertPerFruit: 1,
  coinsPerFruit: 2,
  /** задача: монета за каждые 15 мин оценки, минимум 1 */
  minPerCoin: 15,
  coinsMaxPerTask: 8,
  /** выращенная цель: бонус — доля монет за её задачи (а не за «дерево»: дробить невыгодно) */
  bonusShare: 0.5,
  /** без оценки задача считается 30 мин */
  defaultMin: 30,
};

export interface SaleLike {
  sphere_id: string;
  /** продано всё, что выросло по этот день включительно */
  day: string;
}

export interface FeedingLike {
  task_id: string;
  sphere_id: string;
  amount: number;
}

/** Плоды за день: правило соблюдено (да/частично). «Нет» и «не было повода» — 0, без наказания. */
export function fruitsOf(rule: RuleLike, answer: string): number {
  if (answer !== 'yes' && answer !== 'partial') return 0;
  return rule.status === 'habit' ? RATES.fruitHabit : RATES.fruit;
}

/** Продано по день (включительно) для направления: последняя продажа. */
export function soldUntil(sales: SaleLike[], sphereId: string): string {
  let d = '';
  for (const s of sales) if (s.sphere_id === sphereId && s.day > d) d = s.day;
  return d;
}

/** Монеты за сделанную задачу — по оценке времени, не по числу задач (дробить невыгодно). */
export function taskCoins(minutes: number | null): number {
  const m = minutes ?? RATES.defaultMin;
  return Math.max(1, Math.min(RATES.coinsMaxPerTask, Math.round(m / RATES.minPerCoin)));
}

/** Сколько удобрения стоит один уровень пышности: по числу задач цели (§15.2). */
export function feedCost(totalTasks: number): number {
  return Math.max(TREE_MIN_TASKS, totalTasks);
}

export function lushOf(fed: number, totalTasks: number): number {
  return Math.min(MAX_LUSH, Math.floor(fed / feedCost(totalTasks)));
}

export interface SphereEco {
  /** урожай на кустах, ещё не проданный */
  unsold: number;
  /** удобрение этого направления (не переносится между направлениями) */
  fertilizer: number;
}

export interface Economy {
  /**
   * Монеты = заработано − потрачено. Может быть меньше нуля: задачу сняли с выполненных после покупки
   * (защита от накрутки — монеты за снятое уходят) или покупки на двух устройствах сразу.
   */
  coins: number;
  spheres: Map<string, SphereEco>;
  /** непроданные плоды по правилам — для кустов */
  unsoldByRule: Map<string, number>;
  /** подкормлено удобрения по целям */
  fedByTask: Map<string, number>;
}

/**
 * Балансы из записей. `spent` — траты монет (магазин, M13).
 * Удобрение не уходит в минус (подкормки на двух устройствах — редкость), монеты — могут (см. coins).
 */
export function economy(
  rules: RuleLike[],
  checks: CheckLike[],
  tasks: TaskLike[],
  slices: SliceLike[],
  sales: SaleLike[],
  feedings: FeedingLike[],
  spent = 0,
): Economy {
  const ruleById = new Map(rules.map((r) => [r.id, r]));
  const spheres = new Map<string, SphereEco>();
  const sph = (id: string) => {
    let s = spheres.get(id);
    if (!s) spheres.set(id, (s = { unsold: 0, fertilizer: 0 }));
    return s;
  };
  const until = new Map<string, string>();
  const unsoldByRule = new Map<string, number>();
  let soldFruits = 0;

  for (const c of checks) {
    const r = ruleById.get(c.target_id);
    if (!r) continue;
    const n = fruitsOf(r, c.answer);
    if (!n) continue;
    if (!until.has(r.sphere_id)) until.set(r.sphere_id, soldUntil(sales, r.sphere_id));
    const s = sph(r.sphere_id);
    if (c.day <= until.get(r.sphere_id)!) {
      s.fertilizer += n * RATES.fertPerFruit;
      soldFruits += n;
    } else {
      s.unsold += n;
      unsoldByRule.set(r.id, (unsoldByRule.get(r.id) ?? 0) + n);
    }
  }

  const fedByTask = new Map<string, number>();
  for (const f of feedings) {
    sph(f.sphere_id).fertilizer -= f.amount;
    fedByTask.set(f.task_id, (fedByTask.get(f.task_id) ?? 0) + f.amount);
  }
  for (const s of spheres.values()) s.fertilizer = Math.max(0, s.fertilizer);

  let coins = soldFruits * RATES.coinsPerFruit;
  const byTask = new Map<string, SliceLike[]>();
  for (const x of slices) byTask.set(x.task_id, [...(byTask.get(x.task_id) ?? []), x]);
  for (const t of tasks) {
    const mine = byTask.get(t.id) ?? [];
    if (!mine.length) continue;
    // оценка без своей у задачи — доля оценки цели
    const share = t.estimate_min ? Math.round(t.estimate_min / mine.length) : null;
    let earned = 0;
    for (const x of mine) if (x.done_day) earned += taskCoins(x.estimate_min ?? share);
    coins += earned;
    if (mine.every((x) => x.done_day)) coins += Math.ceil(earned * RATES.bonusShare);
  }

  return { coins: coins - spent, spheres, unsoldByRule, fedByTask };
}

/** Что даст продажа урожая направлений: для строки рынка. */
export function saleOffer(eco: Economy, sphereIds: string[]): { fruits: number; fertilizer: number; coins: number; by: { id: string; fruits: number }[] } {
  const by = sphereIds.map((id) => ({ id, fruits: eco.spheres.get(id)?.unsold ?? 0 })).filter((x) => x.fruits > 0);
  const fruits = by.reduce((a, x) => a + x.fruits, 0);
  return { fruits, fertilizer: fruits * RATES.fertPerFruit, coins: fruits * RATES.coinsPerFruit, by };
}
