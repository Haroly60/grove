import { describe, expect, it } from 'vitest';
import { compareHlc, formatHlc, parseHlc, receive, tick, zeroHlc, type Hlc } from './hlc.ts';

const T = 1_765_000_000_000;

describe('HLC', () => {
  it('монотонна при неизменных часах', () => {
    let h = zeroHlc('a');
    let prev = formatHlc(h);
    for (let i = 0; i < 1000; i++) {
      h = tick(h, T);
      const s = formatHlc(h);
      expect(compareHlc(prev, s)).toBe(-1);
      prev = s;
    }
    expect(h).toEqual({ wall: T, counter: 999, device: 'a' });
  });

  it('не идёт назад, когда системные часы отстали', () => {
    let h = tick(zeroHlc('a'), T);
    const before = formatHlc(h);
    h = tick(h, T - 60_000);
    expect(compareHlc(before, formatHlc(h))).toBe(-1);
    expect(h.wall).toBe(T);
  });

  it('часы ноутбука отстают на 10 мин: правка после синка всё равно позже (SPEC §12.6)', () => {
    const pc = tick(zeroHlc('pc'), T);
    let laptop = tick(zeroHlc('lap'), T - 600_000);
    laptop = receive(laptop, pc, T - 600_000 + 5);
    const edit = tick(laptop, T - 600_000 + 10);
    expect(compareHlc(formatHlc(pc), formatHlc(edit))).toBe(-1);
  });

  it('receive больше и своей, и чужой метки', () => {
    const local: Hlc = { wall: T, counter: 5, device: 'a' };
    const remote: Hlc = { wall: T, counter: 9, device: 'b' };
    const r = receive(local, remote, T - 1);
    expect(r).toEqual({ wall: T, counter: 10, device: 'a' });
    expect(receive(local, { wall: T + 3, counter: 2, device: 'b' }, T)).toEqual({ wall: T + 3, counter: 3, device: 'a' });
    expect(receive(local, remote, T + 50)).toEqual({ wall: T + 50, counter: 0, device: 'a' });
  });

  it('сравнение строк совпадает с числовым порядком', () => {
    const cases: [Hlc, Hlc][] = [
      [{ wall: 999, counter: 0, device: 'z' }, { wall: 1000, counter: 0, device: 'a' }],
      [{ wall: T, counter: 9, device: 'z' }, { wall: T, counter: 10, device: 'a' }],
      [{ wall: T, counter: 1, device: 'a' }, { wall: T, counter: 1, device: 'b' }],
    ];
    for (const [a, b] of cases) expect(compareHlc(formatHlc(a), formatHlc(b))).toBe(-1);
  });

  it('строка разбирается обратно', () => {
    const h: Hlc = { wall: T, counter: 42, device: '0a1b2c3d4e5f' };
    expect(formatHlc(h)).toBe(`00${T}.000042.0a1b2c3d4e5f`);
    expect(parseHlc(formatHlc(h))).toEqual(h);
    expect(() => parseHlc('мусор')).toThrow();
  });

  it('переполнение счётчика сдвигает wall', () => {
    const h = tick({ wall: T, counter: 999_999, device: 'a' }, T);
    expect(h).toEqual({ wall: T + 1, counter: 0, device: 'a' });
  });
});
