import { expect, it } from 'vitest';
import { parseDuration, stepDuration } from './duration.ts';

it('время руками: минуты и часы', () => {
  expect(parseDuration('')).toBeNull();
  expect(parseDuration('45')).toBe(45);
  expect(parseDuration('1:30')).toBe(90);
  expect(parseDuration('1,5')).toBe(90);
  expect(parseDuration('1.5 ч')).toBe(90);
  expect(parseDuration('2ч')).toBe(120);
  expect(parseDuration('2 ч')).toBe(120);
  expect(parseDuration('1 ч 30')).toBe(90);
  expect(parseDuration('1ч30м')).toBe(90);
  expect(parseDuration('1 ч 30 мин')).toBe(90);
  expect(parseDuration('45 мин')).toBe(45);
  expect(parseDuration('1h30m')).toBe(90);
  expect(parseDuration('1:75')).toBe(false);
  expect(parseDuration('много')).toBe(false);
  expect(parseDuration('0')).toBeNull();
});

it('стрелки: 5 мин до часа, 15 до 4 ч, дальше 30', () => {
  expect(stepDuration(null, 1)).toBe(5);
  expect(stepDuration(5, -1)).toBeNull();
  expect(stepDuration(55, 1)).toBe(60);
  expect(stepDuration(60, 1)).toBe(75);
  expect(stepDuration(60, -1)).toBe(55);
  expect(stepDuration(62, 1)).toBe(75);
  expect(stepDuration(62, -1)).toBe(60);
  expect(stepDuration(240, 1)).toBe(270);
  expect(stepDuration(240, -1)).toBe(225);
  expect(stepDuration(33, 1)).toBe(35);
});
