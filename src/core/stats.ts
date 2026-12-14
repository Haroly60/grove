// Статистика (SPEC §7.4): по правилу — соблюдение по неделям и причины срыва; по направлению — тренд
// за 12 недель; по проблемам — какие варианты помогают. Только факты и доли, без оценок.
import { addDays, score, REASON_TEXT, type CheckLike, type Reason } from './checks.ts';
import { weekday } from './plan.ts';

export const WEEKS = 12;

/** Понедельник недели, в которую попадает день. */
export function weekStart(day: string): string {
  return addDays(day, -((weekday(day) + 6) % 7));
}

export interface WeekBar {
  /** понедельник */
  week: string;
  /** соблюдено (частично = 0.5) */
  kept: number;
  /** дней с ответом, кроме «не было повода» */
  answered: number;
}

/** Последние n недель (включая текущую) по целям: соблюдение и число отвеченных дней. */
export function weekly(targetIds: string[], checks: CheckLike[], today: string, n = WEEKS): WeekBar[] {
  const ids = new Set(targetIds);
  const first = addDays(weekStart(today), -7 * (n - 1));
  const out: WeekBar[] = Array.from({ length: n }, (_, i) => ({ week: addDays(first, 7 * i), kept: 0, answered: 0 }));
  for (const c of checks) {
    if (!ids.has(c.target_id) || c.answer === 'na' || c.day < first || c.day > today) continue;
    const i = Math.floor((Date.parse(weekStart(c.day)) - Date.parse(first)) / (7 * 86_400_000));
    out[i].kept += score(c.answer);
    out[i].answered++;
  }
  return out;
}

/** Причины срыва (Нет/Частично) — от частых к редким. */
export function reasons(targetIds: string[], checks: CheckLike[]): { reason: Reason; text: string; n: number }[] {
  const ids = new Set(targetIds);
  const m = new Map<Reason, number>();
  for (const c of checks) if (ids.has(c.target_id) && c.reason && (c.answer === 'no' || c.answer === 'partial')) m.set(c.reason, (m.get(c.reason) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([reason, n]) => ({ reason, text: REASON_TEXT[reason], n }));
}

/** Доля соблюдения за неделю или null, если отвечать было не о чем. */
export const share = (w: WeekBar) => (w.answered ? w.kept / w.answered : null);

/** «стало чаще» / «стало реже» / «как было»: последние 4 недели против 4 перед ними; null — мало данных. */
export function trend(bars: WeekBar[]): 'up' | 'down' | 'flat' | null {
  const sum = (xs: WeekBar[]) => xs.reduce((a, w) => ({ k: a.k + w.kept, n: a.n + w.answered }), { k: 0, n: 0 });
  const last = sum(bars.slice(-4)), prev = sum(bars.slice(-8, -4));
  if (last.n < 5 || prev.n < 5) return null;
  const d = last.k / last.n - prev.k / prev.n;
  return d > 0.1 ? 'up' : d < -0.1 ? 'down' : 'flat';
}

export interface OptionHelp {
  optionId: string;
  uses: number;
  yes: number;
  partial: number;
}

/** Какие варианты помогают: «Поспать 20 мин: помогло 6 из 8». Только применённые. */
export function optionHelp(
  apps: { id: string; option_id: string; day: string }[],
  checks: CheckLike[],
): OptionHelp[] {
  const m = new Map<string, OptionHelp>();
  for (const a of apps) {
    const c = checks.find((x) => x.target_id === a.id && x.day === a.day);
    if (!c || c.answer === 'na') continue;
    const h = m.get(a.option_id) ?? { optionId: a.option_id, uses: 0, yes: 0, partial: 0 };
    h.uses++;
    if (c.answer === 'yes') h.yes++;
    if (c.answer === 'partial') h.partial++;
    m.set(a.option_id, h);
  }
  return [...m.values()].sort((a, b) => b.yes + b.partial / 2 - (a.yes + a.partial / 2) || b.uses - a.uses);
}
