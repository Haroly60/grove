import { expect, it } from 'vitest';
import { dayOf } from './day.ts';

it('до 4:00 — ещё вчерашний день', () => {
  expect(dayOf(new Date(2026, 11, 15, 3, 59))).toEqual(new Date(2026, 11, 14));
  expect(dayOf(new Date(2026, 11, 15, 4, 0))).toEqual(new Date(2026, 11, 15));
  expect(dayOf(new Date(2026, 11, 15, 23, 30))).toEqual(new Date(2026, 11, 15));
});
