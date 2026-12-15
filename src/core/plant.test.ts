import { describe, expect, it } from 'vitest';
import { bounds, bush, MAX_LUSH, pot, seedOf, SPECIES, speciesOfMonth, STAGES, stageOf, tree } from './plant.ts';

describe('plant', () => {
  it('12 видов — по одному на месяц', () => {
    expect(SPECIES).toHaveLength(12);
    expect(new Set(SPECIES.map((s) => s.month)).size).toBe(12);
    expect(speciesOfMonth(4).id).toBe('sakura');
    expect(speciesOfMonth(12).id).toBe('fir');
  });

  it('стадия по задачам: посажено 1, сделано всё 6, первая задача — рост', () => {
    expect(stageOf(0, 12)).toBe(1);
    expect(stageOf(1, 12)).toBe(2);
    expect(stageOf(8, 12)).toBe(4);
    expect(stageOf(11, 12)).toBe(5);
    expect(stageOf(12, 12)).toBe(6);
    expect(stageOf(1, 1)).toBe(6);
    expect(stageOf(0, 0)).toBe(1);
    // не убывает с задачами
    for (let n = 1; n <= 50; n++) for (let k = 1; k <= n; k++) expect(stageOf(k, n)).toBeGreaterThanOrEqual(stageOf(k - 1, n));
  });

  it('один id — одна картинка', () => {
    const s = seedOf('0193f0a0-0000-7000-8000-000000000001');
    expect(tree(SPECIES[3], 5, 2, s)).toEqual(tree(SPECIES[3], 5, 2, s));
    expect(tree(SPECIES[3], 5, 2, s)).not.toEqual(tree(SPECIES[3], 5, 2, s + 1));
  });

  it('все виды × стадии × пышность: без NaN, растут, влезают в сцену', () => {
    for (const sp of SPECIES) {
      let prevH = 0;
      for (let st = 1; st <= STAGES; st++) {
        for (let l = 0; l <= MAX_LUSH; l++) {
          const ps = tree(sp, st, l, 42);
          for (const p of ps) {
            expect(p.fill).toMatch(/^#[0-9a-f]{6}$/);
            for (const [x, y] of p.pts) expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
          }
          const b = bounds(ps);
          expect(b.y1).toBeLessThanOrEqual(1); // не ниже земли
          expect(-b.y0).toBeLessThanOrEqual(300); // не выше сцены над горшком
          expect(b.x1 - b.x0).toBeLessThanOrEqual(250);
        }
        const h = -bounds(tree(sp, st, 0, 42)).y0;
        expect(h, `${sp.id} стадия ${st}`).toBeGreaterThan(prevH);
        prevH = h;
      }
      // пышность добавляет фигуры
      expect(tree(sp, 6, 3, 1).length).toBeGreaterThan(tree(sp, 6, 0, 1).length);
    }
  });

  it('горшок и куст', () => {
    expect(bounds(pot('#5a6f8f')).y1).toBeGreaterThan(50);
    expect(bush(4, 3, 7).length).toBeGreaterThan(bush(4, 0, 7).length);
    expect(bush(4, 99, 7).length).toBe(bush(4, 6, 7).length); // видно до 6 плодов
  });
});

it('ива: пряди не шире кроны', () => {
  const willow = SPECIES.find((s) => s.shape === 'weeping')!;
  for (let st = 3; st <= STAGES; st++)
    for (let l = 0; l <= MAX_LUSH; l++) {
      const all = tree(willow, st, l, 9);
      const strands = all.slice(2, 11); // ствол — 2 грани, потом 9 прядей
      const crown = bounds(all.slice(11));
      const b = bounds(strands);
      expect(b.x0).toBeGreaterThanOrEqual(crown.x0);
      expect(b.x1).toBeLessThanOrEqual(crown.x1);
    }
});
