// Данные теплицы (SPEC §15.4): полка на направление — горшки целей и ящик кустов-правил.
import { addDays } from './checks.ts';
import { gardenTree } from './garden.ts';
import type { CheckLike } from './checks.ts';
import type { RuleLike } from './rules.ts';
import type { SliceLike, TaskLike } from './plan.ts';
import { flowerStageOf, POT_COLORS, speciesById, speciesOfMonth, stageOf, TREE_MIN_TASKS } from './plant.ts';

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

export function greenhouse(
  spheres: { id: string; name: string }[],
  tasks: GoalLike[],
  slices: SliceLike[],
  rules: RuleLike[],
  checks: CheckLike[],
  today: string,
): Shelf[] {
  const branches = gardenTree(spheres, rules, [], checks, today).branches;
  const since = addDays(today, -(FINISHED_DAYS - 1));
  return spheres.map((s, i) => {
    const b = branches[i];
    const goals = tasks
      .filter((t) => t.sphere_id === s.id)
      .map((t): GoalView | null => {
        const mine = slices.filter((x) => x.task_id === t.id);
        if (!mine.length) return null;
        const done = mine.filter((x) => x.done_day);
        const finished = done.length === mine.length;
        if (finished && !done.some((x) => x.done_day! >= since)) return null;
        const kind = mine.length >= TREE_MIN_TASKS ? 'tree' : 'flower';
        return {
          id: t.id,
          title: t.title,
          done: done.length,
          total: mine.length,
          kind,
          stage: kind === 'tree' ? stageOf(done.length, mine.length) : flowerStageOf(done.length, mine.length),
          species: speciesOfGoal(t),
          due: t.personal_due,
          finished,
        };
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
}
