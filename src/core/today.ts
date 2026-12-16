// «Сегодня» (SPEC §16.2, M15): что предложить на свободное время дня. Без ИИ — давление, чередование, причины.
import { addDays } from './checks.ts';
import { daysBetween } from './day.ts';
import { capOf, fmtMin, overdueText, sliceDue, sliceMinutes, type Capacity, type SliceLike, type TaskLike } from './plan.ts';

export type TodayKind = 'carry' | 'min' | 'overdue' | 'due' | 'free';

export interface TodayItem {
  sliceId: string;
  taskId: string;
  sphereId: string;
  min: number;
  kind: TodayKind;
  /** почему предложено — одной строкой */
  reason: string;
  /** после этой задачи — перерыв N мин (коэффициент отдыха) */
  restAfter?: number;
}

export interface Shortfall {
  taskId: string;
  title: string;
  /** сколько минут не хватает до личного срока */
  lack: number;
  due: string;
}

export interface TodaySuggestion {
  /** время на задачи сегодня (ёмкость дня) */
  cap: number;
  items: TodayItem[];
  /** «Можно ещё»: следующие по давлению, не влезли или не выбраны */
  more: TodayItem[];
  short: Shortfall[];
}

export interface TodayInput {
  tasks: TaskLike[];
  slices: SliceLike[];
  cap: Capacity;
  today: string;
  spheres: { id: string; name: string }[];
  /** хотя бы N мин в день по направлению */
  sphereMin?: Record<string, number>;
  /** перенесено вечером на сегодня — первыми */
  carry?: string[];
  /** убранные из сегодня руками — не предлагать */
  removed?: string[];
  /** минут отдыха на час задач (бюджет дня) */
  rest?: number;
}

/** Чередование: другое направление берём, если его давление не ниже 2/3 лучшего. */
export const ALT_SHARE = 2 / 3;
/** Перерыв — после стольких минут задач подряд. */
export const REST_AFTER = 90;
const MORE_MAX = 5;

interface Goal {
  t: TaskLike;
  open: SliceLike[];
  mins: Map<string, number>;
  remaining: number;
  /** не больше одной задачи в день (повторы) */
  onePerDay: boolean;
  takenToday: number;
}

/** Самый тесный срок цели: работа со сроком не позже d / свободное время до d (свои сроки задач — §16.3). */
interface Bind {
  due: string;
  work: number;
  free: number;
  p: number;
}

export function suggestToday(input: TodayInput): TodaySuggestion {
  const { tasks, slices, cap, today } = input;
  const removed = new Set(input.removed ?? []);
  const names = new Map(input.spheres.map((s) => [s.id, s.name]));
  const freeCache = new Map<string, number>();
  const freeBetween = (to: string) => {
    if (to < today) return capOf(cap, today);
    let sum = freeCache.get(to);
    if (sum != null) return sum;
    sum = 0;
    for (let d = today; d <= to; d = addDays(d, 1)) sum += capOf(cap, d);
    freeCache.set(to, sum);
    return sum;
  };
  const taken = new Set<string>();
  const bind = (g: Goal): Bind | null => {
    const rest = g.open.filter((s) => !taken.has(s.id) && !removed.has(s.id));
    const dues = [...new Set(rest.map((s) => sliceDue(g.t, s)).filter((d): d is string => !!d))];
    let best: Bind | null = null;
    for (const due of dues) {
      const work = rest.filter((s) => (sliceDue(g.t, s) ?? '9') <= due).reduce((a, s) => a + (g.mins.get(s.id) ?? 0), 0);
      const free = freeBetween(due);
      const p = work / Math.max(1, free);
      if (!best || p > best.p) best = { due, work, free, p };
    }
    return best;
  };
  const pressure = (g: Goal) => bind(g)?.p ?? 0;

  const goals: Goal[] = [];
  let doneMin = 0;
  for (const t of tasks) {
    const mine = slices.filter((s) => s.task_id === t.id).sort((a, b) => a.position - b.position);
    const mins = sliceMinutes(t, mine);
    for (const s of mine) if (s.done_day === today) doneMin += mins.get(s.id) ?? 0;
    const open = mine.filter((s) => !s.done_day);
    if (!open.length) continue;
    const gap = t.repeat_gap && t.repeat_gap > 0;
    goals.push({
      t,
      open,
      mins,
      remaining: open.reduce((a, s) => a + (mins.get(s.id) ?? 0), 0),
      onePerDay: !!gap,
      takenToday: gap && mine.some((s) => s.done_day === today) ? 1 : 0,
    });
  }

  // Не успеть к личному сроку: по сроку, нарастающим итогом (раньше срок — раньше занимает время).
  const short: Shortfall[] = [];
  let acc = 0;
  const binds = goals.map((g) => ({ g, b: bind(g) })).filter((x): x is { g: Goal; b: Bind } => !!x.b && x.b.due >= today);
  for (const { g, b } of binds.sort((x, y) => (x.b.due < y.b.due ? -1 : 1))) {
    acc += b.work;
    const lack = acc - b.free;
    if (lack > 0) short.push({ taskId: g.t.id, title: g.t.title, lack, due: b.due });
  }

  const capToday = capOf(cap, today);
  let left = capToday - doneMin;
  const items: TodayItem[] = [];
  const bySphere = new Map<string, number>();
  let block = 0;

  const reasonOf = (g: Goal): { kind: TodayKind; reason: string } => {
    const b = bind(g);
    if (!b) return { kind: 'free', reason: 'без срока — есть свободное время' };
    if (b.due < today) return { kind: 'overdue', reason: overdueText(g.t, b.due, today) };
    const n = daysBetween(today, b.due);
    const when = n === 0 ? 'срок сегодня' : n === 1 ? 'срок завтра' : `срок ${b.due.slice(8)}.${b.due.slice(5, 7)}`;
    return { kind: 'due', reason: `${when}: осталось ${fmtMin(b.work)}, свободно ${fmtMin(b.free)}` };
  };
  // Следующей — задача с самым ранним сроком, при равных — по порядку в цели.
  const next = (g: Goal) => {
    if (g.onePerDay && g.takenToday > 0) return undefined;
    const rest = g.open.filter((s) => !removed.has(s.id) && !taken.has(s.id));
    return rest.sort((a, b) => (sliceDue(g.t, a) ?? '9').localeCompare(sliceDue(g.t, b) ?? '9') || a.position - b.position)[0];
  };
  const take = (g: Goal, s: SliceLike, kind?: TodayKind, reason?: string) => {
    const m = g.mins.get(s.id) ?? 0;
    const r = kind ? { kind, reason: reason! } : reasonOf(g);
    taken.add(s.id);
    const it: TodayItem = { sliceId: s.id, taskId: g.t.id, sphereId: g.t.sphere_id, min: m, ...r };
    items.push(it);
    left -= m;
    g.remaining -= m;
    g.takenToday++;
    bySphere.set(g.t.sphere_id, (bySphere.get(g.t.sphere_id) ?? 0) + m);
    block += m;
    if (input.rest && block >= REST_AFTER) {
      it.restAfter = Math.max(10, Math.round((input.rest * block) / 60 / 5) * 5);
      block = 0;
    }
  };
  const goalOf = (taskId: string) => goals.find((g) => g.t.id === taskId);

  // 1. Перенесённое вечером.
  for (const id of input.carry ?? []) {
    const s = slices.find((x) => x.id === id && !x.done_day);
    const g = s && goalOf(s.task_id);
    if (!s || !g || removed.has(id) || (g.mins.get(id) ?? 0) > left) continue;
    take(g, s, 'carry', 'перенесено со вчера');
  }

  // 2. Минимумы направлений.
  for (const [sphere, need] of Object.entries(input.sphereMin ?? {})) {
    while ((bySphere.get(sphere) ?? 0) < need) {
      const cands = goals.filter((g) => g.t.sphere_id === sphere && next(g)).sort((a, b) => pressure(b) - pressure(a));
      const g = cands.find((x) => (x.mins.get(next(x)!.id) ?? 0) <= left);
      if (!g) break;
      take(g, next(g)!, 'min', `«${names.get(sphere) ?? ''}»: хотя бы ${fmtMin(need)} в день`);
    }
  }

  // 3. Цели со сроком — своя доля на сегодня: сколько нужно в день, чтобы ровно успеть (давление × время дня),
  //    не меньше одной задачи. Просроченное и срок сегодня — целиком. По давлению, чередуя направления.
  const rank = (a: Goal, b: Goal) =>
    pressure(b) - pressure(a) || b.t.important - a.t.important || (a.t.personal_due ?? '9').localeCompare(b.t.personal_due ?? '9') || a.t.created_at - b.t.created_at;
  const fits = (g: Goal) => {
    const s = next(g);
    return !!s && (g.mins.get(s.id) ?? 0) <= left;
  };
  const quota = new Map<Goal, number>();
  for (const g of goals) {
    const b = bind(g);
    if (!b) continue;
    quota.set(g, b.due <= today ? b.work : Math.max(1, Math.ceil(b.p * capToday)));
  }
  const gotToday = new Map<Goal, number>();
  for (const it of items) {
    const g = goalOf(it.taskId);
    if (g) gotToday.set(g, (gotToday.get(g) ?? 0) + it.min);
  }
  for (;;) {
    const need = goals.filter((g) => quota.has(g) && (gotToday.get(g) ?? 0) < quota.get(g)! && fits(g)).sort(rank);
    if (!need.length) break;
    // чередуем, только если другое направление не сильно слабее по давлению
    let g = need[0];
    const last = items[items.length - 1]?.sphereId;
    if (last === g.t.sphere_id) g = need.find((x) => x.t.sphere_id !== last && pressure(x) >= pressure(g) * ALT_SHARE) ?? g;
    const m = g.mins.get(next(g)!.id) ?? 0;
    take(g, next(g)!);
    gotToday.set(g, (gotToday.get(g) ?? 0) + m);
  }

  // 4. Остальное время — по очереди между целями и направлениями (меньше получившая сегодня — первая).
  // важная цель получает вдвое больше времени, но не забирает весь день
  const share = (g: Goal) => (gotToday.get(g) ?? 0) / (g.t.important ? 2 : 1);
  const fill = (a: Goal, b: Goal) => share(a) - share(b) || b.t.important - a.t.important || rank(a, b);
  for (;;) {
    const fit = goals.filter(fits).sort(fill);
    if (!fit.length) break;
    // при равной доле — другое направление, чем у предыдущей задачи
    const last = items[items.length - 1]?.sphereId;
    const g = fit[0].t.sphere_id === last ? (fit.find((x) => x.t.sphere_id !== last && share(x) === share(fit[0])) ?? fit[0]) : fit[0];
    const m = g.mins.get(next(g)!.id) ?? 0;
    take(g, next(g)!);
    gotToday.set(g, (gotToday.get(g) ?? 0) + m);
  }

  // «Можно ещё»: следующая задача каждой цели, по давлению.
  const more = goals
    .filter((g) => next(g))
    .sort(rank)
    .slice(0, MORE_MAX)
    .map((g) => {
      const s = next(g)!;
      return { sliceId: s.id, taskId: g.t.id, sphereId: g.t.sphere_id, min: g.mins.get(s.id) ?? 0, ...reasonOf(g) };
    });

  return { cap: capToday, items, more, short };
}
