import { describe, expect, it } from 'vitest';
import { addDays, type CheckLike } from './checks.ts';
import { economy, feedCost, lushOf, RATES, saleOffer, taskCoins, type FeedingLike, type SaleLike } from './economy.ts';
import type { SliceLike, TaskLike } from './plan.ts';
import type { RuleLike } from './rules.ts';

const rule = (id: string, sphere_id: string, status: RuleLike['status'] = 'experiment'): RuleLike =>
  ({ id, sphere_id, if_text: '', then_text: '', why: '', version: 1, prev_id: null, status, queue_pos: 0, exp_start: null, exp_days: 14, source_note_id: null, created_at: 0 }) as RuleLike;
const check = (target_id: string, day: string, answer: CheckLike['answer'] = 'yes'): CheckLike => ({ id: `c:${target_id}:${day}`, target_id, day, answer, reason: null });
const task = (id: string, sphere_id = 'work', estimate_min: number | null = null): TaskLike => ({ id, title: id, sphere_id, estimate_min, deadline: null, personal_due: null, important: 0, created_at: 0 });
const slices = (task_id: string, n: number, done: number, min: number | null = 45, day = '2026-12-10'): SliceLike[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${task_id}-${i}`, task_id, title: '', estimate_min: min, position: i, done_day: i < done ? day : null }));

describe('урожай, рынок, удобрение (§15.2)', () => {
  const rules = [rule('r1', 'sleep'), rule('r2', 'sleep', 'habit'), rule('r3', 'health')];
  const checks = [
    check('r1', '2026-12-10'), check('r1', '2026-12-11', 'partial'), check('r1', '2026-12-12', 'no'), check('r1', '2026-12-13', 'na'),
    check('r2', '2026-12-10'), // привычка — 2 плода
    check('r3', '2026-12-12'),
    check('intention-x', '2026-12-12'), // не правило — не урожай
  ];

  it('да/частично — плоды, нет/не было повода — 0; привычка — 2', () => {
    const e = economy(rules, checks, [], [], [], []);
    expect(e.spheres.get('sleep')).toEqual({ unsold: 4, fertilizer: 0 });
    expect(e.spheres.get('health')).toEqual({ unsold: 1, fertilizer: 0 });
    expect(e.unsoldByRule.get('r2')).toBe(2);
    expect(e.coins).toBe(0);
  });

  it('продажа по день: урожай → удобрение своего направления и монеты; новое после — снова на кустах', () => {
    const sales: SaleLike[] = [{ sphere_id: 'sleep', day: '2026-12-10' }];
    const e = economy(rules, checks, [], [], sales, []);
    expect(e.spheres.get('sleep')).toEqual({ unsold: 1, fertilizer: 3 }); // 10-е: r1 1 + r2 2; 11-е осталось
    expect(e.spheres.get('health')!.fertilizer).toBe(0); // удобрение не переносится между направлениями
    expect(e.coins).toBe(3 * RATES.coinsPerFruit);
  });

  it('продажа на двух устройствах не удваивает: считается последний день', () => {
    const one = economy(rules, checks, [], [], [{ sphere_id: 'sleep', day: '2026-12-11' }], []);
    const two = economy(rules, checks, [], [], [{ sphere_id: 'sleep', day: '2026-12-11' }, { sphere_id: 'sleep', day: '2026-12-10' }], []);
    expect(two).toEqual(one);
  });

  it('подкормка тратит удобрение направления, пышность — по числу задач цели', () => {
    const sales: SaleLike[] = [{ sphere_id: 'sleep', day: '2026-12-31' }];
    const feed: FeedingLike[] = [{ task_id: 't', sphere_id: 'sleep', amount: 3 }];
    const e = economy(rules, checks, [], [], sales, feed);
    expect(e.spheres.get('sleep')!.fertilizer).toBe(4 - 3);
    expect(e.fedByTask.get('t')).toBe(3);
    expect(feedCost(12)).toBe(12);
    expect(feedCost(1)).toBe(3);
    expect(lushOf(24, 12)).toBe(2);
    expect(lushOf(99, 12)).toBe(3);
    // перерасход с двух устройств — не в минус
    expect(economy(rules, checks, [], [], sales, [...feed, ...feed]).spheres.get('sleep')!.fertilizer).toBe(0);
  });
});

describe('монеты за задачи', () => {
  it('по оценке времени, не по числу задач: дробить невыгодно', () => {
    expect(taskCoins(15)).toBe(1);
    expect(taskCoins(60)).toBe(4);
    expect(taskCoins(5)).toBe(1);
    expect(taskCoins(600)).toBe(RATES.coinsMaxPerTask);
    expect(taskCoins(null)).toBe(2);
    // час одной задачей ≈ час из четырёх по 15
    const one = economy([], [], [task('a')], slices('a', 1, 1, 60), [], []).coins;
    const four = economy([], [], [task('b')], slices('b', 4, 4, 15), [], []).coins;
    expect(four).toBe(one); // и бонус за цель — по работе, а не за то, что вышло дерево
  });

  it('выращенная цель — бонус: половина монет за её задачи', () => {
    expect(economy([], [], [task('t')], slices('t', 4, 4, 60), [], []).coins).toBe(16 + 8);
    expect(economy([], [], [task('t')], slices('t', 4, 3, 60), [], []).coins).toBe(12); // не выращена — без бонуса
  });

  it('оценка цели делится на задачи без своей оценки', () => {
    const e = economy([], [], [task('t', 'work', 120)], slices('t', 4, 2, null), [], []);
    expect(e.coins).toBe(2 * taskCoins(30));
  });
});

it('симуляция месяца: горшок (≈ 60 монет) — примерно за неделю обычной жизни', () => {
  // 3 правила, соблюдаются ~70% дней; ~5 ч задач в неделю по 45 мин; цель-дерево раз в 2 недели; рынок — раз в неделю.
  const rules = [rule('a', 'sleep'), rule('b', 'health'), rule('c', 'work')];
  const checks: CheckLike[] = [];
  const start = '2026-11-02';
  for (let d = 0; d < 28; d++) for (const [k, r] of rules.entries()) if ((d * 7 + k * 3) % 10 < 7) checks.push(check(r.id, addDays(start, d)));
  const tasks: TaskLike[] = [];
  const sl: SliceLike[] = [];
  for (let w = 0; w < 4; w++) {
    const id = `g${w}`;
    tasks.push(task(id));
    // 7 задач по 45 мин в неделю; цели по 7 задач — дерево каждую неделю сделано наполовину… берём честно: 2 недели на цель
    sl.push(...slices(id, 7, w < 3 ? 7 : 3, 45, addDays(start, w * 7 + 3)));
  }
  const sales: SaleLike[] = ['sleep', 'health', 'work'].map((s) => ({ sphere_id: s, day: addDays(start, 27) }));
  const e = economy(rules, checks, tasks, sl, sales, []);
  const perWeek = e.coins / 4;
  expect(perWeek).toBeGreaterThan(45);
  expect(perWeek).toBeLessThan(85);
});

it('строка рынка', () => {
  const rules = [rule('r1', 'sleep'), rule('r3', 'health')];
  const e = economy(rules, [check('r1', '2026-12-10'), check('r3', '2026-12-10'), check('r3', '2026-12-11')], [], [], [], []);
  expect(saleOffer(e, ['sleep', 'health', 'work'])).toEqual({
    fruits: 3, fertilizer: 3, coins: 6, by: [{ id: 'sleep', fruits: 1 }, { id: 'health', fruits: 2 }],
  });
});
