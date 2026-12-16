import { expect, it } from 'vitest';
import { dayOf, fmtDayInput, parseDayInput } from './day.ts';

it('до 4:00 — ещё вчерашний день', () => {
  expect(dayOf(new Date(2026, 11, 15, 3, 59))).toEqual(new Date(2026, 11, 14));
  expect(dayOf(new Date(2026, 11, 15, 4, 0))).toEqual(new Date(2026, 11, 15));
  expect(dayOf(new Date(2026, 11, 15, 23, 30))).toEqual(new Date(2026, 11, 15));
});

it('дата руками: день, потом месяц', () => {
  const t = '2026-12-15';
  expect(parseDayInput('20.12', t)).toBe('2026-12-20');
  expect(parseDayInput('20.12.', t)).toBe('2026-12-20'); // после автоточки
  expect(parseDayInput('5.1', t)).toBe('2027-01-05'); // без года — ближайшая впереди
  expect(parseDayInput('15.12', t)).toBe('2026-12-15');
  expect(parseDayInput('20.12.26', t)).toBe('2026-12-20');
  expect(parseDayInput(' 01/03/2027 ', t)).toBe('2027-03-01');
  expect(parseDayInput('29.02.2027', t)).toBeNull();
  expect(parseDayInput('29.02.2028', t)).toBe('2028-02-29');
  expect(parseDayInput('12.31', t)).toBeNull();
  expect(parseDayInput('завтра', t)).toBeNull();
  expect(fmtDayInput('2027-01-05')).toBe('05.01.2027');
});

it('точки в дате ставятся сами', async () => {
  const { typeDate } = await import('./day.ts');
  const typing = (s: string) => [...s].reduce((acc, ch) => typeDate(acc + ch), '');
  expect(typing('28122026')).toBe('28.12.2026');
  expect(typing('2812')).toBe('28.12.');
  expect(typing('28')).toBe('28.');
  expect(typing('28.12')).toBe('28.12.'); // точку руками после автоточки — не двоит
  expect(typing('5.1')).toBe('5.1');
  expect(typing('5.')).toBe('5.');
  expect(typing('5/12')).toBe('5.12.');
  expect(typeDate('28122026')).toBe('28.12.2026'); // вставка
  expect(typeDate('281')).toBe('28.1');
  expect(typing('28.12.26')).toBe('28.12.26');
  expect(typing('28.12.202699')).toBe('28.12.2026');
});
