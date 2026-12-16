import { describe, expect, it } from 'vitest';
import { suggestToday, type TodayInput } from './today.ts';
import type { Capacity, SliceLike, TaskLike } from './plan.ts';

// 2026-12-17 — четверг
const T = '2026-12-17';
const CAP: Capacity = [180, 180, 180, 180, 180, 180, 180];
let n = 0;
const task = (p: Partial<TaskLike> & { id: string }): TaskLike => ({ title: p.id, sphere_id: 'study', estimate_min: null, deadline: null, personal_due: null, important: 0, created_at: n++, ...p });
const sl = (taskId: string, mins: number[], done: (string | null)[] = []): SliceLike[] =>
  mins.map((m, i) => ({ id: `${taskId}-${i}`, task_id: taskId, title: `${taskId} ${i + 1}`, estimate_min: m, position: i, done_day: done[i] ?? null }));
const spheres = [{ id: 'study', name: 'Учёба' }, { id: 'health', name: 'Здоровье' }, { id: 'home', name: 'Дом' }];
const run = (p: Partial<TodayInput> & Pick<TodayInput, 'tasks' | 'slices'>) => suggestToday({ cap: CAP, today: T, spheres, ...p });
const ids = (r: ReturnType<typeof suggestToday>) => r.items.map((i) => i.sliceId);

describe('Сегодня', () => {
  it('срочное первым, без срока — в остаток; всё в пределах ёмкости', () => {
    const r = run({
      tasks: [task({ id: 'book', sphere_id: 'home' }), task({ id: 'essay', personal_due: '2026-12-19' })],
      slices: [...sl('book', [60]), ...sl('essay', [60, 60])],
    });
    expect(ids(r)[0]).toBe('essay-0');
    expect(r.items.reduce((a, i) => a + i.min, 0)).toBeLessThanOrEqual(180);
    expect(r.items.find((i) => i.taskId === 'book')?.reason).toBe('без срока — есть свободное время');
    expect(r.items[0].reason).toBe('срок 19.12: осталось 2 ч, свободно 9 ч');
  });

  it('далёкий срок берёт свою долю дня, остальное — другим направлениям (не весь день одной цели)', () => {
    const r = run({
      tasks: [
        task({ id: 'study', personal_due: '2026-12-31' }), // 14 дней, 8 × 45 мин = 6 ч → ≈ 26 мин в день
        task({ id: 'run', sphere_id: 'health' }),
        task({ id: 'clean', sphere_id: 'home' }),
      ],
      slices: [...sl('study', [45, 45, 45, 45, 45, 45, 45, 45]), ...sl('run', [30, 30, 30]), ...sl('clean', [30, 30])],
    });
    const by = (s: string) => r.items.filter((i) => i.sphereId === s).length;
    expect(r.items[0].taskId).toBe('study');
    expect(by('health')).toBeGreaterThan(0);
    expect(by('home')).toBeGreaterThan(0);
    expect(by('study')).toBeLessThan(4);
  });

  it('важная цель без срока получает больше, но не весь день', () => {
    const r = run({
      tasks: [task({ id: 'imp', important: 1 }), task({ id: 'other', sphere_id: 'health' })],
      slices: [...sl('imp', [30, 30, 30, 30, 30, 30]), ...sl('other', [30, 30, 30, 30])],
    });
    const n = (t: string) => r.items.filter((i) => i.taskId === t).length;
    expect(r.items[0].taskId).toBe('imp');
    expect(n('imp')).toBeGreaterThan(n('other'));
    expect(n('other')).toBeGreaterThan(0);
  });

  it('чередует направления при близком давлении', () => {
    const r = run({
      tasks: [task({ id: 'a', personal_due: '2026-12-20' }), task({ id: 'b', sphere_id: 'health', personal_due: '2026-12-21' })],
      slices: [...sl('a', [45, 45, 45]), ...sl('b', [45, 45])],
    });
    expect(r.items.map((i) => i.sphereId).slice(0, 3)).toEqual(['study', 'health', 'study']);
  });

  it('не чередует, если другое намного спокойнее', () => {
    const r = run({
      tasks: [task({ id: 'a', personal_due: T }), task({ id: 'b', sphere_id: 'health', personal_due: '2026-12-30' })],
      slices: [...sl('a', [60, 60]), ...sl('b', [60])],
    });
    expect(ids(r).slice(0, 2)).toEqual(['a-0', 'a-1']);
  });

  it('минимум направления — первым, перенесённое — ещё раньше', () => {
    const r = run({
      tasks: [task({ id: 'a', personal_due: '2026-12-18' }), task({ id: 'run', sphere_id: 'health' }), task({ id: 'c', sphere_id: 'home' })],
      slices: [...sl('a', [60, 60]), ...sl('run', [30]), ...sl('c', [20])],
      sphereMin: { health: 30 },
      carry: ['c-0'],
    });
    expect(ids(r).slice(0, 2)).toEqual(['c-0', 'run-0']);
    expect(r.items[0].kind).toBe('carry');
    expect(r.items[1].reason).toBe('«Здоровье»: хотя бы 30 мин в день');
  });

  it('убранное руками не предлагается; не влезшее — в «Можно ещё»', () => {
    const r = run({
      tasks: [task({ id: 'a', personal_due: '2026-12-18' }), task({ id: 'big', personal_due: '2026-12-25' })],
      slices: [...sl('a', [60, 60]), ...sl('big', [240])],
      removed: ['a-0'],
    });
    expect(ids(r)).not.toContain('a-0');
    expect(r.more.map((i) => i.sliceId)).toContain('big-0');
  });

  it('не хватает времени до личного срока — с учётом более ранних сроков', () => {
    const r = run({
      tasks: [task({ id: 'a', personal_due: '2026-12-18' }), task({ id: 'b', personal_due: '2026-12-18' })],
      slices: [...sl('a', [180, 60]), ...sl('b', [180])],
    });
    // до 18.12 свободно 6 ч, работы 7 ч
    expect(r.short).toEqual([{ taskId: 'b', title: 'b', lack: 60, due: '2026-12-18' }]);
  });

  it('перерыв после 1,5 ч задач подряд по коэффициенту отдыха', () => {
    const r = run({ tasks: [task({ id: 'a', personal_due: '2026-12-18' })], slices: sl('a', [45, 45, 45]), rest: 15 });
    expect(r.items[1].restAfter).toBe(25); // 15 мин на час · 90 мин ≈ 22 → 25 (шаг 5)
    expect(r.items[0].restAfter).toBeUndefined();
  });

  it('повторы — не больше одной в день; сделанное сегодня занимает время', () => {
    const r = run({ tasks: [task({ id: 'gym', sphere_id: 'health', repeat_gap: 1 })], slices: sl('gym', [60, 60, 60]) });
    expect(ids(r)).toEqual(['gym-0']);
    const done = run({ tasks: [task({ id: 'gym', sphere_id: 'health', repeat_gap: 1 }), task({ id: 'x' })], slices: [...sl('gym', [60, 60], [T]), ...sl('x', [60, 60, 60])] });
    expect(ids(done)).toEqual(['x-0', 'x-1']); // 3 ч − 1 ч сделано = 2 ч
  });
});

it('свой срок задачи: эссе к завтра — первым, хотя цель к концу месяца', () => {
  const ss = sl('sess', [60, 60]);
  ss[1].due = '2026-12-18';
  const r = run({ tasks: [task({ id: 'sess', personal_due: '2026-12-30' }), task({ id: 'b', sphere_id: 'health', personal_due: '2026-12-22' })], slices: [...ss, ...sl('b', [60, 60])] });
  expect(ids(r)[0]).toBe('sess-1');
  expect(r.items[0].reason).toBe('срок завтра: осталось 1 ч, свободно 6 ч');
});
