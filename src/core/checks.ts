// Проверки (SPEC §3.4, §7): что спрашивать вечером, стадии правил, состояние веток,
// итог дня (§7.2), подсказка утра (§7.3). Всё чистое: на входе данные, на выходе решение и текст.
import { daysBetween } from './day.ts';
import { plural } from './plural.ts';
import type { RuleLike } from './rules.ts';

export type Answer = 'yes' | 'partial' | 'no' | 'na';
export type Reason = 'tired' | 'forgot' | 'no_time' | 'didnt_want' | 'circumstances' | 'other';
export const REASONS: Reason[] = ['tired', 'forgot', 'no_time', 'didnt_want', 'circumstances', 'other'];

export interface CheckLike {
  id: string;
  target_id: string; // правило или намерение
  day: string;
  answer: Answer;
  reason: Reason | null;
}

/** id отметки детерминирован: две отметки одного правила за день с разных устройств сольются (LWW). */
export function checkId(targetId: string, day: string): string {
  return `c:${targetId}:${day}`;
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

const HABIT_RECHECK_DAYS = 30;

/** Какие правила спрашивать в этот день: эксперименты (начатые не позже дня) и привычки раз в 30 дней. */
export function dueRules<R extends RuleLike>(rules: R[], checks: CheckLike[], day: string): R[] {
  return rules.filter((r) => {
    if (r.status === 'experiment') return !r.exp_start || r.exp_start <= day;
    if (r.status !== 'habit') return false;
    // Ритм (§16.3) спрашивается каждый день: «было сегодня?» — иначе неделю не посчитать.
    if (r.per_week || r.per_day) return true;
    const last = checks.filter((c) => c.target_id === r.id && c.day < day).map((c) => c.day).sort().at(-1);
    const sameDay = checks.some((c) => c.target_id === r.id && c.day === day);
    return sameDay || !last || daysBetween(last, day) >= HABIT_RECHECK_DAYS;
  });
}

/** Привычка с количеством: сколько сделано → ответ. Всё — да, что-то — частично, ничего — нет. */
export function answerOfAmount(n: number, target: number): 'yes' | 'partial' | 'no' {
  return n >= target ? 'yes' : n > 0 ? 'partial' : 'no';
}

/** Соблюдение одной отметки: да = 1, частично = 0.5. «Не было повода» — не в счёт. */
export function score(a: Answer): number {
  return a === 'yes' ? 1 : a === 'partial' ? 0.5 : 0;
}

/** Стадия правила по накопленным соблюдениям (§7.1): 0 → 3 → 10 → 20; пропуски её не уменьшают. */
export function stageOf(rule: RuleLike, checks: CheckLike[], chainIds?: string[]): 0 | 1 | 2 | 3 | 4 {
  if (rule.status === 'habit') return 4;
  const ids = new Set(chainIds ?? [rule.id]);
  const kept = checks.filter((c) => ids.has(c.target_id)).reduce((s, c) => s + score(c.answer), 0);
  return kept >= 20 ? 3 : kept >= 10 ? 2 : kept >= 3 ? 1 : 0;
}

/** Доля соблюдения отметок с поводом. null — данных нет. */
export function share(checks: CheckLike[]): number | null {
  const real = checks.filter((c) => c.answer !== 'na');
  return real.length ? real.reduce((s, c) => s + score(c.answer), 0) / real.length : null;
}

export interface BranchState {
  keptToday: number;
  dueToday: number;
  /** 0…1, соблюдение за 4 недели, сглажено к 0.35 при малом числе отметок */
  growth: number;
  dormant: boolean;
}

/** Состояние ветки: «2 из 3» сегодня, рост за 4 недели, «в покое» (нет проверок 7+ дней). */
export function branchState(rules: RuleLike[], checks: CheckLike[], today: string): BranchState {
  const ids = new Set(rules.map((r) => r.id));
  const mine = checks.filter((c) => ids.has(c.target_id));
  const due = dueRules(rules, checks, today);
  const todays = mine.filter((c) => c.day === today);
  const recent = mine.filter((c) => daysBetween(c.day, today) < 28 && c.day <= today && c.answer !== 'na');
  const k = 6; // сглаживание: первые отметки не раскачивают длину ветки
  const growth = (recent.reduce((s, c) => s + score(c.answer), 0) + 0.35 * k) / (recent.length + k);
  const live = rules.filter((r) => r.status === 'experiment' || r.status === 'habit');
  const last = mine.map((c) => c.day).sort().at(-1);
  // Свежее правило ещё не успело получить проверки — это не покой.
  const started = live.map((r) => r.exp_start ?? '').filter(Boolean).sort().at(-1);
  const since = [last, started].filter(Boolean).sort().at(-1);
  const dormant = live.length > 0 && (!since || daysBetween(since, today) >= 7);
  return { keptToday: todays.filter((c) => c.answer === 'yes').length, dueToday: due.length, growth, dormant };
}

// ---------- Итог дня (§7.2) ----------

const WEEKDAY_ON = ['по воскресеньям', 'по понедельникам', 'по вторникам', 'по средам', 'по четвергам', 'по пятницам', 'по субботам'];
const WEEKDAY_FOR = ['воскресенья', 'понедельника', 'вторника', 'среды', 'четверга', 'пятницы', 'субботы'];
export const REASON_TEXT: Record<Reason, string> = {
  tired: 'устал',
  forgot: 'забыл',
  no_time: 'не было времени',
  didnt_want: 'не захотел',
  circumstances: 'обстоятельства',
  other: 'другое',
};

function weekday(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Сколько «сделано» за день: соблюдённые правила и намерения (частично = 0.5). Дольки и варианты добавятся в M3–M4. */
function doneOn(checks: CheckLike[], day: string): number {
  return checks.filter((c) => c.day === day).reduce((s, c) => s + score(c.answer), 0);
}

/**
 * Сравнение со средним за 4 недели по этому дню недели. null — сравнивать рано (< 7 дней с данными)
 * или нет таких же дней недели с данными.
 */
export function weekdayComparison(checks: CheckLike[], day: string): string | null {
  const days = new Set(checks.filter((c) => c.day < day).map((c) => c.day));
  if (days.size < 7) return null;
  const same = [7, 14, 21, 28].map((n) => addDays(day, -n)).filter((d) => days.has(d));
  if (!same.length) return null;
  const avg = same.reduce((s, d) => s + doneOn(checks, d), 0) / same.length;
  const now = doneOn(checks, day);
  const wd = weekday(day);
  if (now > avg + 0.5) return `Больше, чем обычно ${WEEKDAY_ON[wd]}.`;
  if (now < avg - 0.5) {
    const reasons = checks.filter((c) => c.day === day && c.reason).map((c) => c.reason!);
    const top = mostCommon(reasons);
    return `Меньше обычного для ${WEEKDAY_FOR[wd]}.` + (top ? ` Чаще всего мешало: ${REASON_TEXT[top]}.` : '');
  }
  return `Как обычно для ${WEEKDAY_FOR[wd]}.`;
}

function mostCommon<T>(xs: T[]): T | null {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  let best: T | null = null, n = 0;
  for (const [x, c] of m) if (c > n) [best, n] = [x, c];
  return best;
}

// ---------- Подсказка утра (§7.3) ----------

export interface TaskHint {
  id: string;
  name: string;
  /** личный дедлайн, ключ дня */
  personal_due: string | null;
  startedSlices: number;
}

export type Hint =
  | { kind: 'sphere'; key: string; sphereId: string; text: string }
  | { kind: 'task'; key: string; taskId: string; text: string }
  | { kind: 'rule'; key: string; ruleId: string; text: string }
  | { kind: 'inbox'; key: string; text: string };

export const HINT_SKIP_DAYS = 3;

export function morningHint(input: {
  today: string;
  spheres: { id: string; name: string }[];
  rules: RuleLike[];
  checks: CheckLike[];
  tasks: TaskHint[];
  inboxCount: number;
  /** key подсказки → день, когда нажали «Пропустить» */
  skipped: Record<string, string>;
}): Hint | null {
  const { today, spheres, rules, checks, tasks, inboxCount, skipped } = input;
  const y = addDays(today, -1);
  const fresh = (key: string) => !skipped[key] || daysBetween(skipped[key], today) >= HINT_SKIP_DAYS;
  const cands: Hint[] = [];

  // 1. Сфера, где вчера соблюдено < 50 % правил с поводом и это ниже её 14-дневного среднего.
  for (const s of spheres) {
    const ids = new Set(rules.filter((r) => r.sphere_id === s.id).map((r) => r.id));
    const mine = checks.filter((c) => ids.has(c.target_id));
    const yShare = share(mine.filter((c) => c.day === y));
    if (yShare == null || yShare >= 0.5) continue;
    const before = [...new Set(mine.filter((c) => c.day < y && daysBetween(c.day, y) <= 14).map((c) => c.day))];
    const avgs = before.map((d) => share(mine.filter((c) => c.day === d))).filter((v): v is number => v != null);
    if (!avgs.length) continue;
    const avg = avgs.reduce((a, b) => a + b, 0) / avgs.length;
    if (yShare >= avg) continue;
    const real = mine.filter((c) => c.day === y && c.answer !== 'na');
    const kept = real.filter((c) => c.answer === 'yes').length;
    cands.push({
      kind: 'sphere',
      key: `sphere:${s.id}`,
      sphereId: s.id,
      text: `Вчера по направлению «${s.name}» меньше обычного (${kept} из ${real.length}). Сделать его фокусом сегодня?`,
    });
  }

  // 2. Дело с личным дедлайном сегодня/завтра, у которого не начата ни одна долька.
  for (const t of tasks) {
    if (!t.personal_due || t.startedSlices > 0) continue;
    const d = daysBetween(today, t.personal_due);
    if (d < 0 || d > 1) continue;
    cands.push({ kind: 'task', key: `task:${t.id}`, taskId: t.id, text: `«${t.name}» — личный срок ${d === 0 ? 'сегодня' : 'завтра'}, а ни одна задача ещё не сделана.` });
  }

  // 3. Эксперимент заканчивается через ≤ 2 дня.
  for (const r of rules) {
    if (r.status !== 'experiment' || !r.exp_start) continue;
    const left = daysBetween(today, addDays(r.exp_start, r.exp_days - 1));
    if (left < 0 || left > 2) continue;
    const when = left === 0 ? 'сегодня' : left === 1 ? 'завтра' : 'послезавтра';
    cands.push({ kind: 'rule', key: `rule:${r.id}`, ruleId: r.id, text: `Эксперимент «${r.then_text}» заканчивается ${when}: дальше — привычка, новая версия или архив.` });
  }

  // 4. Входящие > 10.
  if (inboxCount > 10) {
    cands.push({ kind: 'inbox', key: 'inbox', text: `Во Входящих ${inboxCount} ${plural(inboxCount, ['запись', 'записи', 'записей'])}. Разобрать (≈${Math.ceil(inboxCount / 6)} мин)?` });
  }

  return cands.find((h) => fresh(h.key)) ?? null;
}

export interface ExperimentResult {
  from: string;
  to: string;
  /** закончился: сегодня позже последнего дня */
  ended: boolean;
  /** дней с поводом (ответ не «не было повода») */
  answered: number;
  /** соблюдено (частично = 0.5) */
  kept: number;
  /** частые причины срыва, по убыванию */
  reasons: { reason: Reason; n: number }[];
}

/** Итог эксперимента (§4.2): соблюдал X из Y дней с поводом, частые причины. null — эксперимента не было. */
export function experimentResult(rule: RuleLike, checks: CheckLike[], today: string): ExperimentResult | null {
  if (!rule.exp_start) return null;
  const end = addDays(rule.exp_start, rule.exp_days - 1);
  const to = today < end ? today : end;
  const mine = checks.filter((c) => c.target_id === rule.id && c.day >= rule.exp_start! && c.day <= to && c.answer !== 'na');
  const m = new Map<Reason, number>();
  for (const c of mine) if (c.reason && c.answer !== 'yes') m.set(c.reason, (m.get(c.reason) ?? 0) + 1);
  return {
    from: rule.exp_start,
    to,
    ended: today > end,
    answered: mine.length,
    kept: mine.reduce((a, c) => a + score(c.answer), 0),
    reasons: [...m.entries()].sort((a, b) => b[1] - a[1]).map(([reason, n]) => ({ reason, n })),
  };
}

/** Ритм (§16.3): сколько раз было на неделе дня (Пн–Вс) — «да» и «частично». */
export function rhythmWeek(ruleId: string, checks: CheckLike[], day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  const wd = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  const from = addDays(day, -wd), to = addDays(from, 6);
  return checks.filter((c) => c.target_id === ruleId && c.day >= from && c.day <= to && (c.answer === 'yes' || c.answer === 'partial')).length;
}
