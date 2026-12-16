import { expect, it } from 'vitest';
import { collection, monthGrid, speciesBook } from './collection.ts';
import type { GoalLike } from './greenhouse.ts';
import type { SliceLike } from './plan.ts';

const goal = (id: string, created: Date, species: string | null = null): GoalLike => ({ id, title: id, sphere_id: 's', estimate_min: null, deadline: null, personal_due: null, important: 0, created_at: created.getTime(), species });
const sl = (task: string, done: (string | null)[]): SliceLike[] => done.map((d, i) => ({ id: `${task}${i}`, task_id: task, title: `${i}`, estimate_min: 30, position: i, done_day: d }));

it('в саду — только выращенные, в день последней задачи', () => {
  const g = collection(
    [goal('fir', new Date(2026, 11, 1)), goal('half', new Date(2026, 11, 1)), goal('fl', new Date(2026, 10, 3))],
    [...sl('fir', ['2026-12-03', '2026-12-10', '2026-12-07']), ...sl('half', ['2026-12-03', null, null]), ...sl('fl', ['2026-11-20'])],
  );
  expect(g.map((x) => [x.view.id, x.grown, x.view.kind])).toEqual([['fl', '2026-11-20', 'flower'], ['fir', '2026-12-10', 'tree']]);
  expect(g[1].planted).toBe('2026-12-01');
  expect(g[1].view.stage).toBe(6);
});

it('сетка месяца с понедельника', () => {
  const w = monthGrid(2026, 12); // 1 декабря 2026 — вторник
  expect(w[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  expect(w.flat().filter(Boolean)).toHaveLength(31);
  expect(w.every((x) => x.length === 7)).toBe(true);
});

it('виды открываются выращенным деревом, цветок не открывает', () => {
  const g = collection([goal('a', new Date(2026, 11, 1)), goal('b', new Date(2026, 3, 1))], [...sl('a', ['2026-12-03', '2026-12-04', '2026-12-05']), ...sl('b', ['2026-04-02'])]);
  const book = speciesBook(g);
  expect(book.find((s) => s.id === 'fir')).toMatchObject({ open: true, count: 1 });
  expect(book.find((s) => s.id === 'sakura')!.open).toBe(false);
});
