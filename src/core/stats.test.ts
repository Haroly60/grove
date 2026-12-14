import { describe, expect, it } from 'vitest';
import { addDays, type CheckLike } from './checks.ts';
import { optionHelp, reasons, trend, weekly, weekStart } from './stats.ts';

const TODAY = '2026-12-16'; // среда
const c = (target_id: string, day: string, answer: CheckLike['answer'], reason: CheckLike['reason'] = null): CheckLike => ({ id: `${target_id}${day}`, target_id, day, answer, reason });

describe('статистика', () => {
  it('неделя начинается с понедельника', () => {
    expect(weekStart('2026-12-16')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
  });

  it('по неделям: частично = 0.5, «не было повода» не считается', () => {
    const w = weekly(['r'], [c('r', '2026-12-14', 'yes'), c('r', '2026-12-15', 'partial'), c('r', '2026-12-16', 'na'), c('r', '2026-12-07', 'no'), c('x', '2026-12-14', 'yes')], TODAY);
    expect(w).toHaveLength(12);
    expect(w.at(-1)).toEqual({ week: '2026-12-14', kept: 1.5, answered: 2 });
    expect(w.at(-2)).toEqual({ week: '2026-12-07', kept: 0, answered: 1 });
  });

  it('причины срыва от частых к редким', () => {
    const r = reasons(['r'], [c('r', '2026-12-01', 'no', 'tired'), c('r', '2026-12-02', 'no', 'tired'), c('r', '2026-12-03', 'partial', 'forgot'), c('r', '2026-12-04', 'yes')]);
    expect(r.map((x) => [x.text, x.n])).toEqual([['устал', 2], ['забыл', 1]]);
  });

  it('тренд: 4 недели против 4 перед ними, мало данных — null', () => {
    const checks: CheckLike[] = [];
    for (let i = 0; i < 56; i++) checks.push(c('r', addDays(TODAY, -i), i < 28 ? 'yes' : i % 2 ? 'yes' : 'no'));
    expect(trend(weekly(['r'], checks, TODAY))).toBe('up');
    expect(trend(weekly(['r'], checks.slice(0, 3), TODAY))).toBeNull();
  });

  it('варианты: помогло N из M, без «не успел»', () => {
    const apps = [{ id: 'a1', option_id: 'o', day: '2026-12-01' }, { id: 'a2', option_id: 'o', day: '2026-12-02' }, { id: 'a3', option_id: 'o', day: '2026-12-03' }];
    expect(optionHelp(apps, [c('a1', '2026-12-01', 'yes'), c('a2', '2026-12-02', 'no'), c('a3', '2026-12-03', 'na')])).toEqual([{ optionId: 'o', uses: 2, yes: 1, partial: 0 }]);
  });
});
