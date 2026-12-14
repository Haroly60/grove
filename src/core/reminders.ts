// Напоминания (SPEC §10): утро и вечер по времени, тихие часы, не больше 4 в день.
export interface ReminderSettings {
  morning: string; // 'HH:MM'
  evening: string;
  quietFrom: string;
  quietTo: string;
}
export const DEFAULT_REMINDERS: ReminderSettings = { morning: '08:00', evening: '21:30', quietFrom: '23:00', quietTo: '08:00' };
export const MAX_PER_DAY = 4;

export type Reminder = 'morning' | 'evening';

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export function isQuiet(now: Date, s: ReminderSettings): boolean {
  const t = now.getHours() * 60 + now.getMinutes(), a = mins(s.quietFrom), b = mins(s.quietTo);
  return a <= b ? t >= a && t < b : t >= a || t < b;
}

/**
 * Какое напоминание показать сейчас. sent — что уже показано за этот день.
 * Утро — только пока не наступил вечер; вечер — если есть что отметить и отметок ещё нет.
 */
export function dueReminder(now: Date, s: ReminderSettings, sent: Reminder[], state: { eveningPending: boolean }): Reminder | null {
  if (sent.length >= MAX_PER_DAY || isQuiet(now, s)) return null;
  const t = now.getHours() * 60 + now.getMinutes();
  if (state.eveningPending && t >= mins(s.evening) && !sent.includes('evening')) return 'evening';
  if (t >= mins(s.morning) && t < mins(s.evening) && !sent.includes('morning')) return 'morning';
  return null;
}
