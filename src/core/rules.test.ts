import { describe, expect, it } from 'vitest';
import { daysBetween } from './day.ts';
import { experimentDay, planStart, queue, queueEnd, queueFront, vagueness, versionChain, type RuleLike } from './rules.ts';

let n = 0;
function rule(p: Partial<RuleLike>): RuleLike {
  n++;
  return {
    id: `r${n}`, sphere_id: 's', if_text: 'если', then_text: 'то', why: '', version: 1, prev_id: null,
    status: 'idea', queue_pos: 0, exp_start: null, exp_days: 14, source_note_id: null, created_at: n, ...p,
  };
}

describe('размытость (§4.1)', () => {
  it('нет «если»', () => expect(vagueness('  ', 'ложусь спать')).toEqual({ reason: 'no-if' }));
  it('«то» длиннее 120', () => expect(vagueness('23:30', 'а'.repeat(121))?.reason).toBe('long-then'));
  it('слово-маркер без чисел', () => expect(vagueness('устал', 'Больше отдыхаю')).toEqual({ reason: 'marker', word: 'больше' }));
  it('маркер с числом — проверяемо', () => expect(vagueness('устал', 'сплю больше 8 часов')).toBeNull());
  it('маркер внутри слова не считается', () => expect(vagueness('сел за ПК', 'пишу план, меньшинство неважно')).toBeNull());
  it('ё → е', () => expect(vagueness('всё', 'нормально')?.reason).toBe('marker'));
  it('проверяемое правило', () => expect(vagueness('23:30', 'телефон на зарядку вне кровати')).toBeNull());
});

describe('лимит экспериментов (§4.2)', () => {
  it('четвёртый — только с выбором, что уходит в очередь', () => {
    const rs = [rule({ status: 'experiment' }), rule({ status: 'experiment' }), rule({ status: 'habit' })];
    expect(planStart(rs, 3)).toEqual({ kind: 'ok' });
    rs.push(rule({ status: 'experiment' }));
    const p = planStart(rs, 3);
    expect(p.kind).toBe('choose');
    if (p.kind === 'choose') expect(p.active).toHaveLength(3);
    expect(planStart(rs, 5)).toEqual({ kind: 'ok' });
  });

  it('очередь по порядку; вытесненный встаёт первым', () => {
    const rs = [rule({ status: 'queue', queue_pos: 2 }), rule({ status: 'queue', queue_pos: 1 }), rule({ status: 'idea', queue_pos: 0 })];
    expect(queue(rs).map((r) => r.queue_pos)).toEqual([1, 2]);
    expect(queueEnd(rs)).toBe(3);
    expect(queueFront(rs)).toBe(0);
    expect(queueEnd([])).toBe(1);
  });

  it('день эксперимента', () => {
    expect(experimentDay(rule({ status: 'experiment', exp_start: '2026-12-01' }), '2026-12-14')).toBe(14);
    expect(experimentDay(rule({ status: 'queue', exp_start: '2026-12-01' }), '2026-12-14')).toBeNull();
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2); // переход на летнее время не ломает счёт
  });
});

describe('версии', () => {
  it('цепочка от любой версии', () => {
    const v1 = rule({ status: 'archive' });
    const v2 = rule({ status: 'archive', version: 2, prev_id: v1.id });
    const v3 = rule({ status: 'experiment', version: 3, prev_id: v2.id });
    const other = rule({});
    const all = [v3, other, v1, v2];
    expect(versionChain(all, v2.id).map((r) => r.version)).toEqual([1, 2, 3]);
    expect(versionChain(all, other.id)).toEqual([other]);
  });
});
