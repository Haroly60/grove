import { describe, expect, it } from 'vitest';
import fixtures from './__fixtures__/scoring.json';
import { LIBRARY, libOptionId } from './library.ts';
import { effectiveness, minutesToBed, nothingFits, rankOptions, type Context, type Energy, type History, type OptionLike } from './scoring.ts';

const options = (p: number): OptionLike[] => LIBRARY[p].options.map((o, j) => ({ ...o, id: libOptionId(p, j) }));
const hm = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));

function run(sc: (typeof fixtures.scenarios)[number]) {
  const ctx: Context = { nowMin: hm(sc.now), toBedMin: sc.toBed, freeMin: sc.free, energy: sc.energy as Energy, urgent: sc.urgent as Context['urgent'] };
  const hist = new Map<string, History>(Object.entries(sc.history as Record<string, History>).map(([j, h]) => [libOptionId(sc.problem, Number(j)), h]));
  return { ctx, ranked: rankOptions(options(sc.problem), ctx, hist) };
}
const byName = (name: string) => run(fixtures.scenarios.find((s) => s.name === name)!);

describe('rankOptions: критерий M4', () => {
  it('при 40 мин до отбоя и усталости «Поспать 90 минут» не «Оптимально»', () => {
    for (const name of ['не выспался, 22:50, 40 мин до отбоя, сил мало', 'не выспался, 13:00, свободно 40 мин, сил мало']) {
      const r = byName(name).ranked.find((x) => x.option.title === 'Поспать 90 минут')!;
      expect(r.mark).toBeNull();
      expect(r.fits).toBe(false);
      expect(r.reasons[0]).toMatch(/свободно 40 мин|Подходит только до/);
    }
  });

  it('у каждого подходящего варианта есть причины текстом', () => {
    for (const sc of fixtures.scenarios)
      for (const r of run(sc).ranked) {
        expect(r.reasons.length).toBeGreaterThan(0);
        for (const t of r.reasons) expect(t).toMatch(/^[а-яА-ЯёЁ«(]/);
      }
  });
});

describe('rankOptions: поведение', () => {
  it('ровно один «Оптимально» или два «Оба хороши» и только среди подходящих', () => {
    for (const sc of fixtures.scenarios) {
      const r = run(sc).ranked;
      const best = r.filter((x) => x.mark === 'best'), both = r.filter((x) => x.mark === 'both');
      if (r.some((x) => x.fits)) expect(best.length === 1 || both.length === 2).toBe(true);
      expect([...best, ...both].every((x) => x.fits)).toBe(true);
    }
  });

  it('срочное дело: «закрывает_дело» выходит вперёд и объясняется', () => {
    const top = byName('не выспался, 20:30, отчёт завтра').ranked[0];
    expect(top.option.title).toBe('Сделать срочное и лечь на час раньше');
    expect(top.reasons).toContain('закрывает «Отчёт» с дедлайном завтра');
    expect(top.reasons).toContain('не сдвигает сон');
  });

  it('история: не помогал 0 из 4 — опускается; помогал 3 из 4 — первый с причиной', () => {
    const bad = byName('не могу начать, телефон не помогал 0 из 4').ranked;
    expect(bad.findIndex((r) => r.option.title.startsWith('Убрать телефон'))).toBe(bad.filter((r) => r.fits).length - 1);
    const good = byName('не могу начать, таймер помогал 3 из 4').ranked[0];
    expect(good.option.title).toBe('Таймер 5 минут «только начать»');
    // Новизна других (+0.05) почти уравнивает: по §5.3 это «Оба хороши», а не «Оптимально».
    expect(good.mark).not.toBeNull();
    expect(good.reasons[0]).toBe('помогало 3 из 4 раз');
  });

  it('ничего не влезает — сказано, сколько времени и что самое короткое', () => {
    const { ranked, ctx } = byName('перегружен, 23:10, свободно 5 мин');
    expect(nothingFits(ranked, ctx)).toBe('За 5 мин ничего из списка не успеть. Самое короткое — «Выписать всё из головы во Входящие» (10 мин).');
  });

  it('Beta-среднее с априором базовой эффективности', () => {
    const op = options(0)[0];
    expect(effectiveness(op, undefined)).toBeCloseTo(0.6);
    expect(effectiveness(op, { uses: 4, yes: 4, partial: 0 })).toBeCloseTo((2.4 + 4) / 8);
    expect(effectiveness(op, { uses: 2, yes: 0, partial: 2 })).toBeCloseTo((2.4 + 1) / 6);
  });

  it('минуты до отбоя через полночь', () => {
    expect(minutesToBed(hm('22:50'), '23:30')).toBe(40);
    expect(minutesToBed(hm('23:00'), '00:30')).toBe(90);
    expect(minutesToBed(hm('00:20'), '00:30')).toBe(10);
  });
});

it('снимок фикстур (меняешь WEIGHTS — сравни diff)', async () => {
  const out = fixtures.scenarios.map((sc) => ({
    name: sc.name,
    ranked: run(sc).ranked.map((r) => `${r.mark === 'best' ? '★ ' : r.mark === 'both' ? '≈ ' : r.fits ? '  ' : '× '}${r.option.title} · ${r.score.toFixed(3)} · ${r.reasons.join('; ')}`),
  }));
  await expect(JSON.stringify(out, null, 2) + '\n').toMatchFileSnapshot('./__fixtures__/scoring.snap.json');
});
