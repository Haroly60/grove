// Время задачи руками: минуты или часы («90», «1:30», «1,5», «1 ч 30», «2ч», «45 мин»), стрелки с шагом.

/** Текст → минуты; пусто → null; не понять → false. Голое целое — минуты. */
export function parseDuration(text: string): number | null | false {
  const t = text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!t) return null;
  let m: RegExpMatchArray | null;
  const ok = (v: number) => (Number.isFinite(v) && v >= 0 && v <= 24 * 60 ? Math.round(v) || null : false);
  if ((m = t.match(/^(\d+)$/))) return ok(Number(m[1]));
  if ((m = t.match(/^(\d+):(\d{1,2})$/))) return Number(m[2]) < 60 ? ok(Number(m[1]) * 60 + Number(m[2])) : false;
  if ((m = t.match(/^(\d+)[.,](\d+) ?(ч|час|часа|часов|h)?$/))) return ok(Number(`${m[1]}.${m[2]}`) * 60);
  if ((m = t.match(/^(?:(\d+(?:[.,]\d+)?) ?(?:ч|час|часа|часов|h)\.?)? ?(?:(\d+) ?(?:м|мин|минут|минуты|m|min)?\.?)?$/)) && (m[1] || m[2])) {
    // «1 ч 30», «2ч», «45 мин», «1h30m»; голое число без ч — уже разобрано выше
    if (!m[1] && !/[мm]/.test(t)) return false;
    return ok(Number((m[1] ?? '0').replace(',', '.')) * 60 + Number(m[2] ?? 0));
  }
  return false;
}

/** Шаг стрелок: до часа по 5 мин, до 4 ч по 15, дальше по 30. */
export function durationStep(min: number, dir: 1 | -1): number {
  const at = dir > 0 ? min : min - 1;
  return at < 60 ? 5 : at < 240 ? 15 : 30;
}

/** Стрелка вверх/вниз: следующая «круглая» величина по сетке шага. Ниже 5 мин — пусто. */
export function stepDuration(min: number | null, dir: 1 | -1): number | null {
  const cur = min ?? 0;
  const s = durationStep(cur, dir);
  const next = dir > 0 ? Math.floor(cur / s) * s + s : Math.ceil(cur / s) * s - s;
  if (next < 5) return null;
  return Math.min(next, 24 * 60);
}
