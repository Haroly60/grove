// Сад-коллекция (SPEC §15.4, M12): выращенные цели — в день, когда сделана последняя задача.
import { addDays } from './checks.ts';
import { goalView, speciesOfGoal, type GoalLike, type GoalView } from './greenhouse.ts';
import type { SliceLike } from './plan.ts';
import { SPECIES, TREE_MIN_TASKS } from './plant.ts';

export interface Grown {
  view: GoalView;
  sphereId: string;
  /** день посадки (создания цели) */
  planted: string;
  /** день, когда сделана последняя задача */
  grown: string;
}

const dayOfMs = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Все выращенные цели (деревья и цветы), по дню роста. */
export function collection(tasks: GoalLike[], slices: SliceLike[], fedByTask?: Map<string, number>): Grown[] {
  const out: Grown[] = [];
  for (const t of tasks) {
    const mine = slices.filter((s) => s.task_id === t.id);
    if (!mine.length || !mine.every((s) => s.done_day)) continue;
    const view = goalView(t, slices, fedByTask?.get(t.id) ?? 0)!;
    out.push({ view, sphereId: t.sphere_id, planted: dayOfMs(t.created_at), grown: mine.map((s) => s.done_day!).sort().at(-1)! });
  }
  return out.sort((a, b) => a.grown.localeCompare(b.grown) || a.view.title.localeCompare(b.view.title));
}

/** Сетка месяца для календаря: недели с понедельника, дни чужого месяца — null. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const wd = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(wd).fill(null), ...Array.from({ length: days }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Виды (§15.3): открыт, если выращено хотя бы одно дерево этого вида. */
export function speciesBook(grown: Grown[]): { id: string; month: number; open: boolean; count: number }[] {
  return SPECIES.map((s) => {
    const count = grown.filter((g) => g.view.kind === 'tree' && g.view.total >= TREE_MIN_TASKS && g.view.species === s.id).length;
    return { id: s.id, month: s.month, open: count > 0, count };
  });
}

/** Самый ранний месяц, где что-то выросло (листать назад дальше незачем). */
export function firstMonth(grown: Grown[]): string | null {
  return grown[0]?.grown.slice(0, 7) ?? null;
}

export { speciesOfGoal };
