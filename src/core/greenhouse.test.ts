import { describe, expect, it } from 'vitest';
import { goalView, greenhouse, grownSpecies, plantable, speciesOfGoal, type GoalLike } from './greenhouse.ts';
import type { SliceLike } from './plan.ts';

const TODAY = '2026-12-15';
const goal = (id: string, sphere_id = 's1', o: Partial<GoalLike> = {}): GoalLike => ({
  id, title: id, sphere_id, estimate_min: null, deadline: null, personal_due: null, important: 0, created_at: Date.UTC(2026, 11, 1), ...o,
});
const sl = (task: string, n: number, done: (string | null)[] = []): SliceLike[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${task}-${i}`, task_id: task, title: `${i}`, estimate_min: null, position: i, done_day: done[i] ?? null }));

describe('теплица (§15)', () => {
  it('от 3 задач — дерево, меньше — цветок; стадии по задачам', () => {
    expect(goalView(goal('a'), sl('a', 2, ['2026-12-14']))).toMatchObject({ kind: 'flower', stage: 1 });
    expect(goalView(goal('b'), sl('b', 3))).toMatchObject({ kind: 'tree', stage: 1 });
    expect(goalView(goal('c'), sl('c', 12, Array(12).fill('2026-12-14')))).toMatchObject({ kind: 'tree', stage: 6, finished: true });
    expect(goalView(goal('d'), [])).toBeNull();
  });

  it('вид: выбранный или дерево месяца посадки', () => {
    expect(speciesOfGoal(goal('a'))).toBe('fir'); // декабрь
    expect(speciesOfGoal(goal('a', 's1', { created_at: Date.UTC(2026, 3, 5) }))).toBe('sakura');
    expect(speciesOfGoal(goal('a', 's1', { species: 'oak' }))).toBe('oak');
  });

  it('сделанная цель стоит на полке 3 дня, потом уходит', () => {
    const sp = [{ id: 's1', name: 'Работа' }];
    const fresh = greenhouse(sp, [goal('a')], sl('a', 3, ['2026-12-13', '2026-12-13', '2026-12-13']), [], [], TODAY);
    expect(fresh[0].goals).toHaveLength(1);
    const old = greenhouse(sp, [goal('a')], sl('a', 3, ['2026-12-12', '2026-12-12', '2026-12-12']), [], [], TODAY);
    expect(old[0].goals).toHaveLength(0);
  });

  it('на полке: в работе по сроку, без срока после, сделанные в конце; полки — новые сверху', () => {
    const sp = [{ id: 's1', name: 'Работа' }, { id: 's2', name: 'Сон' }];
    const tasks = [goal('late', 's1', { personal_due: '2026-12-30' }), goal('done'), goal('free'), goal('soon', 's1', { personal_due: '2026-12-16' })];
    const slices = [...sl('late', 3), ...sl('done', 3, [TODAY, TODAY, TODAY]), ...sl('free', 3), ...sl('soon', 3)];
    const sh = greenhouse(sp, tasks, slices, [], [], TODAY);
    expect(sh.map((s) => s.name)).toEqual(['Сон', 'Работа']);
    expect(sh[1].goals.map((g) => g.id)).toEqual(['soon', 'late', 'free', 'done']);
  });

  it('выращенные виды открываются для посадки, дерево месяца — всегда', () => {
    const tasks = [goal('a', 's1', { species: 'oak' }), goal('b', 's1', { species: 'maple' }), goal('c', 's1', { species: 'birch' })];
    const slices = [...sl('a', 3, [TODAY, TODAY, TODAY]), ...sl('b', 3, [TODAY]), ...sl('c', 2, [TODAY, TODAY])];
    expect(grownSpecies(tasks, slices)).toEqual(['oak']); // клён не дорос, берёза — цветок (2 задачи)
    expect(plantable(12, ['oak'])).toEqual(['oak', 'fir']);
    expect(plantable(4, [], 'maple')).toEqual(['sakura', 'maple']); // уже выбранный не пропадает
  });
});
