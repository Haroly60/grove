// Данные теплицы (SPEC §15.4): полка на направление — горшки целей и ящик кустов-правил.
import { addDays } from './checks.ts';
import { sphereStates } from './garden.ts';
import type { CheckLike } from './checks.ts';
import type { RuleLike } from './rules.ts';
import type { SliceLike, TaskLike } from './plan.ts';
import { flowerStageOf, POT_COLORS, SPECIES, speciesById, speciesOfMonth, stageOf, TREE_MIN_TASKS } from './plant.ts';

export type GoalLike = TaskLike & { species?: string | null };

export interface GoalView {
  id: string;
  title: string;
  done: number;
  total: number;
  kind: 'tree' | 'flower';
  stage: number; // дерево 1…6, цветок 0…2
  species: string;
  due: string | null;
  finished: boolean;
}

export interface Shelf {
  id: string;
  name: string;
  today: string; // «2 из 3», «в покое» — как раньше у ветки
  dormant: boolean;
  pot: string;
  goals: GoalView[];
  bushes: { id: string; stage: number; keptToday: boolean }[];
}

/** Сделанная цель стоит на полке ещё столько дней, потом уходит в «Сделанные» (до сада M12). */
export const FINISHED_DAYS = 3;

/** Вид дерева цели: выбранный или дерево месяца посадки. */
export function speciesOfGoal(t: GoalLike): string {
  return t.species ? speciesById(t.species).id : speciesOfMonth(new Date(t.created_at).getMonth() + 1).id;
}

/** Выращенные виды (§15.3): у целей-деревьев, где сделаны все задачи. Остаются навсегда. */
export function grownSpecies(tasks: GoalLike[], slices: SliceLike[]): string[] {
  const out = new Set<string>();
  for (const t of tasks) {
    const mine = slices.filter((x) => x.task_id === t.id);
    if (mine.length >= TREE_MIN_TASKS && mine.every((x) => x.done_day)) out.add(speciesOfGoal(t));
  }
  return [...out];
}

/** Что можно посадить: дерево текущего месяца и выращенные, в порядке месяцев. */
export function plantable(month: number, grown: string[], current?: string | null): string[] {
  const ids = new Set([speciesOfMonth(month).id, ...grown, ...(current ? [current] : [])]);
  return SPECIES.filter((s) => ids.has(s.id)).map((s) => s.id);
}

/** Цель → её растение: дерево (от 3 задач) или цветок, стадия, вид. Без задач — null. */
export function goalView(t: GoalLike, slices: SliceLike[]): GoalView | null {
  const mine = slices.filter((x) => x.task_id === t.id);
  if (!mine.length) return null;
  const done = mine.filter((x) => x.done_day).length;
  const kind = mine.length >= TREE_MIN_TASKS ? 'tree' : 'flower';
  return {
    id: t.id,
    title: t.title,
    done,
    total: mine.length,
    kind,
    stage: kind === 'tree' ? stageOf(done, mine.length) : flowerStageOf(done, mine.length),
    species: speciesOfGoal(t),
    due: t.personal_due,
    finished: done === mine.length,
  };
}

export function greenhouse(
  spheres: { id: string; name: string }[],
  tasks: GoalLike[],
  slices: SliceLike[],
  rules: RuleLike[],
  checks: CheckLike[],
  today: string,
): Shelf[] {
  const branches = sphereStates(spheres, rules, checks, today);
  const since = addDays(today, -(FINISHED_DAYS - 1));
  // Сверху — новые направления, как в меню и Настройках.
  const shelves = spheres.map((s, i) => {
    const b = branches[i];
    const goals = tasks
      .filter((t) => t.sphere_id === s.id)
      .map((t) => {
        const g = goalView(t, slices);
        if (!g) return null;
        // сделанная уходит с полки через FINISHED_DAYS
        if (g.finished && !slices.some((x) => x.task_id === t.id && x.done_day && x.done_day >= since)) return null;
        return g;
      })
      .filter((g): g is GoalView => !!g)
      // в работе — по сроку, без срока — после, сделанные — в конце
      .sort((a, b) => Number(a.finished) - Number(b.finished) || (a.due ?? '9999').localeCompare(b.due ?? '9999'));
    return {
      id: s.id,
      name: s.name,
      today: b.today,
      dormant: b.dormant,
      pot: POT_COLORS[i % POT_COLORS.length],
      goals,
      bushes: b.rules.map((r) => ({ id: r.id, stage: r.stage, keptToday: r.keptToday })),
    };
  });
  return shelves.reverse();
}
