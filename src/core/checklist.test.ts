import { expect, it } from 'vitest';
import { checklistProgress, formatChecklist, parseChecklist } from './checklist.ts';

it('чек-лист: строка ↔ пункты, пустые выкидываются, мусор — пусто', () => {
  const s = formatChecklist([{ t: ' план ', done: true }, { t: '', done: false }, { t: 'черновик', done: false }]);
  expect(parseChecklist(s)).toEqual([{ t: 'план', done: true }, { t: 'черновик', done: false }]);
  expect(checklistProgress(s)).toEqual({ done: 1, total: 2 });
  expect(formatChecklist([])).toBe('');
  expect(parseChecklist('{сломано')).toEqual([]);
  expect(checklistProgress('')).toBeNull();
});
