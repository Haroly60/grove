import { describe, expect, it } from 'vitest';
import { DEFAULT_REMINDERS as S, dueReminder, isQuiet } from './reminders.ts';

const at = (h: number, m = 0) => new Date(2026, 11, 15, h, m);

describe('напоминания (§10)', () => {
  it('тихие часы через полночь', () => {
    expect(isQuiet(at(23, 30), S)).toBe(true);
    expect(isQuiet(at(7, 59), S)).toBe(true);
    expect(isQuiet(at(8, 0), S)).toBe(false);
  });
  it('утро один раз и только до вечера', () => {
    expect(dueReminder(at(7, 30), S, [], { eveningPending: true })).toBeNull();
    expect(dueReminder(at(9), S, [], { eveningPending: true })).toBe('morning');
    expect(dueReminder(at(9), S, ['morning'], { eveningPending: true })).toBeNull();
  });
  it('вечер — если есть что отметить', () => {
    expect(dueReminder(at(21, 30), S, ['morning'], { eveningPending: true })).toBe('evening');
    expect(dueReminder(at(21, 30), S, ['morning'], { eveningPending: false })).toBeNull();
    expect(dueReminder(at(22), S, ['morning', 'evening'], { eveningPending: true })).toBeNull();
  });
  it('не больше 4 в день и не в тихие часы', () => {
    expect(dueReminder(at(21, 30), S, ['morning', 'morning', 'morning', 'morning'], { eveningPending: true })).toBeNull();
    expect(dueReminder(at(23, 10), S, [], { eveningPending: true })).toBeNull();
  });
});
