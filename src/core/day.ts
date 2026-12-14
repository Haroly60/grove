// День заканчивается в 4:00 (SPEC §13): после полуночи и до 4:00 — ещё вчера.
export const DAY_ENDS_AT_HOUR = 4;

export function dayOf(now: Date): Date {
  const d = new Date(now.getTime() - DAY_ENDS_AT_HOUR * 3_600_000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
