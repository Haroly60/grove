// Тестовые данные для дерева до M1–M5: правила, дела и соблюдения ещё не хранятся.
import type { Sphere } from '../db/grove.ts';
import type { BranchIn, RuleIn, TaskIn, TreeIn } from '../core/tree.ts';

const DEMO: Record<string, { growth: number; dormant?: boolean; rules: [number, boolean][]; tasks: [number, number, boolean][] }> = {
  'Сон': { growth: 0.58, rules: [[2, false], [1, true], [0, false]], tasks: [] },
  'Работа': { growth: 0.92, rules: [[4, true], [2, true], [3, false]], tasks: [[5, 3, true], [3, 0, false]] },
  'Здоровье': { growth: 0.38, dormant: true, rules: [[2, false]], tasks: [[4, 1, false]] },
  'Близкие': { growth: 0.48, rules: [[1, true]], tasks: [[1, 0, false]] },
};

export function demoTree(spheres: Sphere[], dormantLabel: string): TreeIn {
  const branches: BranchIn[] = spheres.map((s) => {
    const d = DEMO[s.name] ?? { growth: 0.3, rules: [], tasks: [] };
    const rules: RuleIn[] = d.rules.map(([stage, kept], j) => ({ id: `${s.id}:r${j}`, stage: stage as RuleIn['stage'], keptToday: kept }));
    const tasks: TaskIn[] = d.tasks.map(([slices, done, due], j) => ({ id: `${s.id}:t${j}`, slices, done, dueSoon: due }));
    const kept = rules.filter((r) => r.keptToday).length;
    return {
      id: s.id,
      name: s.name,
      today: d.dormant ? dormantLabel : `${kept} из ${rules.length}`,
      growth: d.growth,
      dormant: !!d.dormant,
      rules,
      tasks,
    };
  });
  return { branches, roots: { total: 14, toRules: 6 }, kept: 140 };
}
