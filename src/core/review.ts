// Недельный обзор (SPEC §3.5): чистая сборка данных, без React и БД.
import { addDays, experimentResult, REASON_TEXT, share, type CheckLike, type ExperimentResult, type Reason } from './checks.ts';
import type { RuleLike } from './rules.ts';
import { buildIndex, clusters, type Doc } from './similarity.ts';
import { sliceMinutes, type SliceLike, type TaskLike } from './plan.ts';

export const REVIEW_DEFAULT_DAY = 0; // воскресенье
/** Причина считается частой, если встретилась столько раз за 4 недели. */
export const FREQUENT_REASON = 3;

export interface SphereLike {
  id: string;
  name: string;
}

export interface BranchWeek {
  sphere: SphereLike;
  /** соблюдение за эту неделю и прошлую (null — отметок с поводом нет) */
  now: number | null;
  before: number | null;
  move: 'up' | 'down' | 'flat' | 'rest' | null;
}

export interface ReasonNote {
  sphere: SphereLike;
  reason: Reason;
  n: number;
  hint: string;
}

export interface ReviewData {
  /** 7 дней, заканчивая today */
  from: string;
  to: string;
  branches: BranchWeek[];
  reasons: ReasonNote[];
  ended: { rule: RuleLike; result: ExperimentResult }[];
  repeats: { theme: string; ids: string[]; first: string; last: string }[];
}

const HINT: Record<Reason, string> = {
  forgot: 'Возможно, нужен триггер-напоминание, или правилу не хватает момента «если».',
  tired: 'Может, правило слишком тяжёлое для вечера: попробуй облегчённую версию или другое время.',
  no_time: 'Попробуй меньший шаг: что-то, что занимает 2 минуты.',
  didnt_want: 'Стоит проверить «зачем»: правило всё ещё твоё?',
  circumstances: 'Подумай, можно ли заранее подготовиться к этим обстоятельствам.',
  other: 'Посмотри записи этих дней: может, причина повторяется.',
};

const inRange = (d: string, from: string, to: string) => d >= from && d <= to;

export function weekReview(input: {
  spheres: SphereLike[];
  rules: RuleLike[];
  checks: CheckLike[];
  /** записи и правила для повторов: id, текст, день */
  docs: Doc[];
  today: string;
}): ReviewData {
  const { spheres, rules, checks, docs, today } = input;
  const from = addDays(today, -6);
  const prevFrom = addDays(today, -13), prevTo = addDays(today, -7);
  const monthFrom = addDays(today, -27);

  const branches: BranchWeek[] = [];
  const reasons: ReasonNote[] = [];
  for (const sphere of spheres) {
    const ids = new Set(rules.filter((r) => r.sphere_id === sphere.id).map((r) => r.id));
    if (!ids.size) continue;
    const mine = checks.filter((c) => ids.has(c.target_id));
    const now = share(mine.filter((c) => inRange(c.day, from, today)));
    const before = share(mine.filter((c) => inRange(c.day, prevFrom, prevTo)));
    const any = mine.some((c) => inRange(c.day, from, today));
    const move = !any ? (mine.length ? 'rest' : null) : now == null || before == null ? null : now - before > 0.1 ? 'up' : before - now > 0.1 ? 'down' : 'flat';
    branches.push({ sphere, now, before, move });

    const m = new Map<Reason, number>();
    for (const c of mine) if (c.reason && c.answer !== 'yes' && inRange(c.day, monthFrom, today)) m.set(c.reason, (m.get(c.reason) ?? 0) + 1);
    const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= FREQUENT_REASON) reasons.push({ sphere, reason: top[0], n: top[1], hint: HINT[top[0]] });
  }

  const ended = rules
    .filter((r) => r.status === 'experiment')
    .map((rule) => ({ rule, result: experimentResult(rule, checks, today)! }))
    .filter((x) => x.result?.ended);

  // Повторы: кластеры, в которые попало что-то за эту неделю — иначе тема уже обсуждалась.
  const repeats = clusters(buildIndex(docs)).filter((c) => c.last >= from);

  return { from, to: today, branches, reasons: reasons.sort((a, b) => b.n - a.n), ended, repeats };
}

export const reasonLabel = (r: Reason) => REASON_TEXT[r];

/** Показывать ли напоминание об обзоре: в выбранный день и следующий, если обзор этой недели не сделан. */
export function reviewDue(today: string, reviewDay: number, doneFor: string | null): string | null {
  const wd = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay();
  for (const back of [0, 1]) {
    const d = addDays(today, -back);
    if (wd(d) === reviewDay) return doneFor === d ? null : d;
  }
  return null;
}

/** §16.3: сделано ради ориентира за неделю — задачи целей, привязанных к нему (минуты по оценке). */
export function aimWeek(
  aims: { id: string; title: string }[],
  tasks: TaskLike[],
  slices: SliceLike[],
  from: string,
  to: string,
): { id: string; title: string; min: number; n: number }[] {
  return aims
    .map((a) => {
      let min = 0, n = 0;
      for (const t of tasks.filter((x) => x.aim_id === a.id)) {
        const mine = slices.filter((s) => s.task_id === t.id);
        const mins = sliceMinutes(t, mine);
        for (const s of mine)
          if (s.done_day && inRange(s.done_day, from, to)) {
            min += mins.get(s.id) ?? 0;
            n++;
          }
      }
      return { id: a.id, title: a.title, min, n };
    })
    .filter((x) => x.n > 0);
}
