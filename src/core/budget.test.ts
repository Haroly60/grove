import { describe, expect, it } from 'vitest';
import { budgetCapacity, budgetDay, DEFAULT_BUDGET, readBudget } from './budget.ts';

const b = { ...DEFAULT_BUDGET, wake: '07:30', meals: 120, fixed: [0, 360, 360, 360, 360, 360, 0], commute: 60, rest: 15, cap: [null, null, null, null, null, null, null] };

it('будний день с парами: сон, еда, пары, дорога, отдых', () => {
  const d = budgetDay(b, '23:30', 1);
  expect(d.sleep).toBe(480);
  // свободно 1440 − 480 − 120 − 360 − 60 = 420; T = (420 − 90) / 1.25 = 264 → 260
  expect(d.fits).toBe(260);
  expect(d.rest).toBe(155); // 0.25 · (360 + 260)
  expect(d.fixed + d.commute + d.sleep + d.meals + d.rest + d.fits).toBeLessThanOrEqual(1440);
});

it('потолок режет, отдых 0 — всё свободное', () => {
  expect(budgetDay({ ...b, cap: [240, 180, 180, 180, 180, 180, 240] }, '23:30', 1).capacity).toBe(180);
  expect(budgetDay({ ...b, rest: 0 }, '23:30', 1).fits).toBe(420);
  // выходной без дороги
  expect(budgetDay(b, '23:30', 0).commute).toBe(0);
});

it('отбой после полуночи и ночь без сна не ломают расчёт', () => {
  expect(budgetDay(b, '01:00', 1).sleep).toBe(390);
  expect(budgetDay({ ...b, fixed: [0, 1400, 0, 0, 0, 0, 0] }, '23:30', 1).capacity).toBe(0);
});

it('ёмкость по дням недели и чтение настроек', () => {
  expect(budgetCapacity(b, '23:30')).toHaveLength(7);
  expect(readBudget(null)).toBeNull();
  expect(readBudget('{"meals":90}')).toMatchObject({ meals: 90, rest: 15 });
  expect(readBudget('сломано')).toBeNull();
});

it('расписание на дату поверх недельного: каникулы, отмена', async () => {
  const { setFixedOn, budgetOn } = await import('./budget.ts');
  const { capOf } = await import('./plan.ts');
  // 2026-12-21 — понедельник, по неделе 6 ч пар
  let x = setFixedOn(b, '2026-12-21', 0, '2026-12-17');
  expect(x.fixedOn).toEqual({ '2026-12-21': 0 });
  expect(budgetOn(x, '23:30', '2026-12-21').fixed).toBe(0);
  const cap = budgetCapacity(x, '23:30');
  expect(capOf(cap, '2026-12-21')).toBeGreaterThan(capOf(cap, '2026-12-28'));
  // вернули как по неделе — запись убирается; прошедшие даты чистятся
  x = setFixedOn({ ...x, fixedOn: { ...x.fixedOn, '2026-12-01': 0 } }, '2026-12-21', 360, '2026-12-17');
  expect(x.fixedOn).toEqual({});
});

it('ритмы вычитаются из дня: спорт 3 раза по часу ≈ 25 мин в день', async () => {
  const { rhythmDaily } = await import('./budget.ts');
  const rules = [
    { status: 'habit', per_week: 3, rhythm_min: 60 },
    { status: 'archive', per_week: 7, rhythm_min: 60 }, // в архиве — не считается
    { status: 'experiment', per_week: null, rhythm_min: null },
  ];
  expect(rhythmDaily(rules)).toBe(25);
  expect(budgetDay(b, '23:30', 1, undefined, 25).fits).toBeLessThan(budgetDay(b, '23:30', 1).fits);
});

describe('ручной режим и ритмы', () => {
  it('время привычек с ритмом вычитается и из ручной ёмкости', async () => {
    const { manualCapacity, rhythmDaily } = await import('./budget.ts');
    const r = rhythmDaily([{ status: 'habit', per_week: 7, rhythm_min: 30 }]);
    expect(r).toBe(30);
    expect([...manualCapacity([120, 120, 120, 120, 120, 120, 20], r)]).toEqual([90, 90, 90, 90, 90, 90, 0]);
    expect(manualCapacity([120], 0)).toEqual([120]);
  });
});
