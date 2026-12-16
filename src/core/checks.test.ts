import { describe, expect, it } from 'vitest';
import { rhythmWeek, addDays, branchState, checkId, dueRules, experimentResult, morningHint, stageOf, weekdayComparison, type CheckLike, type Answer } from './checks.ts';
import type { RuleLike } from './rules.ts';

const TODAY = '2026-12-15'; // вторник
let n = 0;
function rule(p: Partial<RuleLike> = {}): RuleLike {
  n++;
  return {
    id: `r${n}`, sphere_id: 's1', if_text: 'если', then_text: `правило ${n}`, why: '', version: 1, prev_id: null,
    status: 'experiment', queue_pos: 0, exp_start: '2026-12-01', exp_days: 14, source_note_id: null, created_at: n, ...p,
  };
}
const check = (r: { id: string }, day: string, answer: Answer, reason: CheckLike['reason'] = null): CheckLike =>
  ({ id: checkId(r.id, day), target_id: r.id, day, answer, reason });

describe('что спрашивать вечером', () => {
  it('эксперименты, не начатые позже дня; привычки — раз в 30 дней', () => {
    const exp = rule(), later = rule({ exp_start: '2026-12-20' }), idea = rule({ status: 'idea' });
    const habit = rule({ status: 'habit' }), habitChecked = rule({ status: 'habit' });
    const checks = [check(habit, '2026-11-10', 'yes'), check(habitChecked, '2026-12-01', 'yes')];
    expect(dueRules([exp, later, idea, habit, habitChecked], checks, TODAY).map((r) => r.id)).toEqual([exp.id, habit.id]);
  });
});

describe('стадии и ветки', () => {
  it('стадия растёт по соблюдениям и не падает от пропусков', () => {
    const r = rule();
    const days = (k: number, a: Answer) => Array.from({ length: k }, (_, i) => check(r, addDays('2026-10-01', i), a));
    expect(stageOf(r, days(2, 'yes'))).toBe(0);
    expect(stageOf(r, days(3, 'yes'))).toBe(1);
    expect(stageOf(r, [...days(10, 'yes'), ...Array.from({ length: 20 }, (_, i) => check(r, addDays('2026-11-01', i), 'no'))])).toBe(2);
    expect(stageOf(r, days(40, 'partial'))).toBe(3);
    expect(stageOf(rule({ status: 'habit' }), [])).toBe(4);
  });

  it('«в покое» — нет проверок 7+ дней; свежее правило — не покой', () => {
    const old = rule({ exp_start: '2026-11-01' });
    expect(branchState([old], [check(old, '2026-12-07', 'yes')], TODAY).dormant).toBe(true);
    expect(branchState([old], [check(old, '2026-12-10', 'yes')], TODAY).dormant).toBe(false);
    expect(branchState([rule({ exp_start: '2026-12-14' })], [], TODAY).dormant).toBe(false);
  });

  it('сегодня: соблюдено из положенных', () => {
    const a = rule(), b = rule(), c = rule();
    const s = branchState([a, b, c], [check(a, TODAY, 'yes'), check(b, TODAY, 'no', 'tired')], TODAY);
    expect([s.keptToday, s.dueToday]).toEqual([1, 3]);
  });
});

describe('итог дня: сравнение по дню недели (§7.2)', () => {
  const r1 = rule(), r2 = rule(), r3 = rule();
  const history = (perDay: number, days: number) =>
    Array.from({ length: days }, (_, i) => addDays(TODAY, -(i + 1))).flatMap((d) => [r1, r2, r3].slice(0, perDay).map((r) => check(r, d, 'yes')));

  it('меньше 7 дней данных — сравнения нет', () => {
    expect(weekdayComparison([...history(2, 6), check(r1, TODAY, 'yes')], TODAY)).toBeNull();
  });
  it('больше обычного', () => {
    expect(weekdayComparison([...history(1, 28), check(r1, TODAY, 'yes'), check(r2, TODAY, 'yes'), check(r3, TODAY, 'yes')], TODAY)).toBe('Больше, чем обычно по вторникам.');
  });
  it('меньше обычного — нейтрально и с причиной', () => {
    expect(weekdayComparison([...history(3, 28), check(r1, TODAY, 'no', 'tired'), check(r2, TODAY, 'no', 'tired'), check(r3, TODAY, 'no', 'forgot')], TODAY)).toBe(
      'Меньше обычного для вторника. Чаще всего мешало: устал.',
    );
  });
});

describe('подсказка утра (§7.3): все 4 ветки и порядок', () => {
  const spheres = [{ id: 's1', name: 'Сон' }, { id: 's2', name: 'Работа' }];
  const base = { today: TODAY, spheres, rules: [] as RuleLike[], checks: [] as CheckLike[], tasks: [], inboxCount: 0, skipped: {} };
  const y = addDays(TODAY, -1);
  // Сон: обычно соблюдается, вчера 1 из 3.
  const s = [rule(), rule(), rule()];
  const good = Array.from({ length: 10 }, (_, i) => addDays(y, -(i + 1))).flatMap((d) => s.map((r) => check(r, d, 'yes')));
  const sphereCase = { rules: s, checks: [...good, check(s[0], y, 'yes'), check(s[1], y, 'no', 'tired'), check(s[2], y, 'no', 'forgot')] };
  const task = { id: 't1', name: 'Отчёт', personal_due: addDays(TODAY, 1), startedSlices: 0 };
  const ending = rule({ sphere_id: 's2', exp_start: addDays(TODAY, -12), exp_days: 14 });

  it('1. сфера ниже обычного', () => {
    const h = morningHint({ ...base, ...sphereCase });
    expect(h).toMatchObject({ kind: 'sphere', sphereId: 's1' });
    expect(h!.text).toBe('Вчера по направлению «Сон» меньше обычного (1 из 3). Сделать его фокусом сегодня?');
  });
  it('1. вчера плохо, но это обычно для сферы — не подсказка', () => {
    const bad = Array.from({ length: 10 }, (_, i) => addDays(y, -(i + 1))).flatMap((d) => s.map((r) => check(r, d, 'no')));
    expect(morningHint({ ...base, rules: s, checks: [...bad, check(s[0], y, 'yes'), check(s[1], y, 'no'), check(s[2], y, 'no')] })).toBeNull();
  });
  it('2. дело с личным сроком завтра без начатых шагов', () => {
    expect(morningHint({ ...base, tasks: [task] })).toMatchObject({ kind: 'task', taskId: 't1' });
    expect(morningHint({ ...base, tasks: [{ ...task, startedSlices: 1 }] })).toBeNull();
    expect(morningHint({ ...base, tasks: [{ ...task, personal_due: addDays(TODAY, 3) }] })).toBeNull();
  });
  it('3. эксперимент заканчивается через ≤ 2 дня', () => {
    expect(morningHint({ ...base, rules: [ending] })).toMatchObject({ kind: 'rule', ruleId: ending.id });
    expect(morningHint({ ...base, rules: [rule({ exp_start: TODAY })] })).toBeNull();
  });
  it('4. во Входящих больше 10', () => {
    expect(morningHint({ ...base, inboxCount: 11 })).toMatchObject({ kind: 'inbox' });
    expect(morningHint({ ...base, inboxCount: 10 })).toBeNull();
  });
  it('показывается только первая по приоритету', () => {
    const all = { ...base, rules: [...s, ending], checks: sphereCase.checks, tasks: [task], inboxCount: 30 };
    expect(morningHint(all)?.kind).toBe('sphere');
    expect(morningHint({ ...all, skipped: { 'sphere:s1': y } })?.kind).toBe('task');
  });
  it('«Пропустить» прячет подсказку на 3 дня', () => {
    expect(morningHint({ ...base, inboxCount: 20, skipped: { inbox: addDays(TODAY, -2) } })).toBeNull();
    expect(morningHint({ ...base, inboxCount: 20, skipped: { inbox: addDays(TODAY, -3) } })).toMatchObject({ kind: 'inbox' });
  });
});

describe('итог эксперимента', () => {
  it('X из Y дней с поводом в окне эксперимента, причины, закончился', () => {
    const rule = { id: 'r', sphere_id: 's', if_text: '', then_text: 'x', why: '', status: 'experiment' as const, exp_start: '2026-12-01', exp_days: 14, queue_pos: 0, created_at: 0, version: 1, prev_id: null, source_note_id: null };
    const cs = [
      { id: '1', target_id: 'r', day: '2026-12-01', answer: 'yes' as const, reason: null },
      { id: '2', target_id: 'r', day: '2026-12-02', answer: 'no' as const, reason: 'tired' as const },
      { id: '3', target_id: 'r', day: '2026-12-03', answer: 'partial' as const, reason: 'tired' as const },
      { id: '4', target_id: 'r', day: '2026-12-04', answer: 'na' as const, reason: null },
      { id: '5', target_id: 'r', day: '2026-12-20', answer: 'yes' as const, reason: null },
    ];
    const r = experimentResult(rule, cs, '2026-12-15')!;
    expect(r).toMatchObject({ from: '2026-12-01', to: '2026-12-14', ended: true, answered: 3, kept: 1.5, reasons: [{ reason: 'tired', n: 2 }] });
    expect(experimentResult(rule, cs, '2026-12-14')!.ended).toBe(false);
  });
});

it('ритм: спрашивается каждый день и считает неделю Пн–Вс', () => {
  const r = { id: 'r', sphere_id: 's', if_text: '', then_text: 'спорт', why: '', version: 1, prev_id: null, status: 'habit' as const, queue_pos: 0, exp_start: '2026-11-01', exp_days: 14, source_note_id: null, created_at: 0, per_week: 3, rhythm_min: 60 };
  const c = (day: string, answer: Answer) => ({ id: `c:r:${day}`, target_id: 'r', day, answer, reason: null, reason_text: '' });
  const checks = [c('2026-12-13', 'yes'), c('2026-12-14', 'yes'), c('2026-12-16', 'partial'), c('2026-12-17', 'no')];
  expect(dueRules([r], checks, '2026-12-18')).toHaveLength(1); // привычка без ритма спросилась бы раз в 30 дней
  expect(rhythmWeek('r', checks, '2026-12-18')).toBe(2); // 13.12 — прошлое воскресенье
});

describe('привычка с количеством', () => {
  it('сколько сделано → ответ; спрашивается каждый день', async () => {
    const { answerOfAmount, dueRules } = await import('./checks.ts');
    expect([answerOfAmount(3, 3), answerOfAmount(5, 3), answerOfAmount(1, 3), answerOfAmount(0, 3)]).toEqual(['yes', 'yes', 'partial', 'no']);
    const r = { id: 'w', status: 'habit', exp_start: null, per_day: 3 } as never;
    expect(dueRules([r], [{ target_id: 'w', day: '2026-12-16', answer: 'yes' } as never], '2026-12-17')).toHaveLength(1);
  });
});
