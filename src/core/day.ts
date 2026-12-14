// День заканчивается в 4:00 (SPEC §13): после полуночи и до 4:00 — ещё вчера.
export const DAY_ENDS_AT_HOUR = 4;

export function dayOf(now: Date): Date {
  const d = new Date(now.getTime() - DAY_ENDS_AT_HOUR * 3_600_000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Ключ дня 'YYYY-MM-DD' (с учётом конца дня в 4:00). */
export function dayKey(now: Date): string {
  const d = dayOf(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Сколько дней от a до b (ключи дней). */
export function daysBetween(a: string, b: string): number {
  const p = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((p(b) - p(a)) / 86_400_000);
}
