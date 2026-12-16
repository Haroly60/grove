import { describe, expect, it } from 'vitest';
import type { CheckLike } from './checks.ts';
import type { RuleLike } from './rules.ts';
import { reviewDue, weekReview } from './review.ts';

const rule = (id: string, sphere: string, extra: Partial<RuleLike> = {}): RuleLike => ({
  id, sphere_id: sphere, if_text: '', then_text: id, why: '', status: 'experiment', exp_start: '2026-11-20', exp_days: 14, queue_pos: 0, created_at: 0, version: 1, prev_id: null, source_note_id: null, ...extra,
});
const ck = (t: string, day: string, answer: CheckLike['answer'], reason: CheckLike['reason'] = null): CheckLike => ({ id: `${t}${day}`, target_id: t, day, answer, reason });

describe('недельный обзор', () => {
  const today = '2026-12-13';
  const spheres = [{ id: 's', name: 'Сон' }, { id: 'w', name: 'Работа' }];
  const rules = [rule('a', 's', { status: 'habit' }), rule('b', 'w', { exp_start: '2026-12-10' })];
  const checks = [
    ...['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'].map((d) => ck('a', d, 'no', 'forgot')),
    ...['2026-12-08', '2026-12-09', '2026-12-10'].map((d) => ck('a', d, 'yes')),
  ];
  const r = weekReview({ spheres, rules, checks, docs: [], today });

  it('ветки: выросла по сравнению с прошлой неделей; без отметок — нет оценки', () => {
    expect(r.branches.find((b) => b.sphere.id === 's')).toMatchObject({ now: 1, before: 0, move: 'up' });
    expect(r.branches.find((b) => b.sphere.id === 'w')!.move).toBeNull();
  });

  it('частая причина «забыл» даёт подсказку про триггер', () => {
    expect(r.reasons).toHaveLength(1);
    expect(r.reasons[0]).toMatchObject({ reason: 'forgot', n: 4 });
    expect(r.reasons[0].hint).toMatch(/триггер/);
  });

  it('закончившиеся эксперименты', () => {
    const r2 = weekReview({ spheres, rules: [rule('c', 's', { exp_start: '2026-11-20' })], checks, docs: [], today });
    expect(r2.ended.map((e) => e.rule.id)).toEqual(['c']);
  });

  it('напоминание: в день обзора и на следующий, пока не сделан', () => {
    expect(reviewDue('2026-12-13', 0, null)).toBe('2026-12-13');
    expect(reviewDue('2026-12-14', 0, null)).toBe('2026-12-13');
    expect(reviewDue('2026-12-14', 0, '2026-12-13')).toBeNull();
    expect(reviewDue('2026-12-15', 0, null)).toBeNull();
  });
});

it('ориентир: сделанное за неделю по привязанным целям', async () => {
  const { aimWeek } = await import('./review.ts');
  const t = { id: 't', title: 'Сессия', sphere_id: 's', estimate_min: null, deadline: null, personal_due: null, important: 0, created_at: 0, aim_id: 'a' };
  const sl = (id: string, m: number, done: string | null) => ({ id, task_id: 't', title: id, estimate_min: m, position: 0, done_day: done });
  const r = aimWeek([{ id: 'a', title: 'Стипендия' }, { id: 'b', title: 'Пусто' }], [t], [sl('1', 60, '2026-12-15'), sl('2', 30, '2026-12-01'), sl('3', 45, null)], '2026-12-11', '2026-12-17');
  expect(r).toEqual([{ id: 'a', title: 'Стипендия', min: 60, n: 1 }]);
});
