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

/** 'YYYY-MM-DD' → 'дд.мм.гггг' — как пишут даты по-русски (системное поле даты на Linux показывает мм/дд). */
export function fmtDayInput(day: string): string {
  const [y, m, d] = day.split('-');
  return `${d}.${m}.${y}`;
}

/**
 * Дата, набранная руками: «20.12», «20.12.26», «20.12.2026» (разделители . / - пробел).
 * Без года — ближайшая такая дата не раньше today. Нет такой даты — null.
 */
export function parseDayInput(text: string, today: string): string | null {
  const m = text.trim().match(/^(\d{1,2})[./\-\s](\d{1,2})(?:[./\-\s](\d{2}|\d{4})?)?$/);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const ty = Number(today.slice(0, 4));
  let y = m[3] ? Number(m[3]) : ty;
  if (m[3]?.length === 2) y += 2000;
  const key = (yy: number) => `${yy}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const valid = (yy: number) => {
    const t = new Date(Date.UTC(yy, mo - 1, d));
    return t.getUTCFullYear() === yy && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
  };
  if (!m[3] && key(y) < today) y += 1;
  return valid(y) ? key(y) : null;
}

/**
 * Маска даты при наборе: точки ставятся сами («2812» → «28.12», «28» → «28.»).
 * Свои разделители (/, -, пробел, запятая) становятся точкой, двойные — одной.
 * Вызывать, только когда символы добавляются в конец (стирание не трогаем).
 */
export function typeDate(next: string): string {
  const s = next.replace(/[/\-\s,]/g, '.').replace(/[^\d.]/g, '').replace(/\.{2,}/g, '.').replace(/^\./, '');
  const max = [2, 2, 4];
  const groups: string[] = [];
  for (const part of s.split('.')) {
    let p = part;
    // лишние цифры в дне/месяце переходят в следующую часть
    while (groups.length < 3) {
      const cap = max[groups.length];
      if (p.length <= cap || groups.length === 2) {
        groups.push(p.slice(0, cap));
        break;
      }
      groups.push(p.slice(0, cap));
      p = p.slice(cap);
    }
  }
  const last = groups.length - 1;
  let out = groups.join('.');
  // Автоточка: день или месяц набран целиком.
  if (last < 2 && groups[last].length === 2) out += '.';
  // Точку поставили руками после дня/месяца из одной цифры — оставить.
  else if (last < 2 && s.endsWith('.') && groups[last] !== '') out += '.';
  return out.replace(/\.{2,}/g, '.');
}
