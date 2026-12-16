// «Сегодня» (SPEC §16.2, M15): что предложить на свободное время дня. Без ИИ — давление, чередование, причины.
import { addDays } from './checks.ts';
import { daysBetween } from './day.ts';
import { capOf, fmtMin, sliceMinutes, type Capacity, type SliceLike, type TaskLike } from './plan.ts';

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
  /** свободное время на задачи от сегодня до личного срока включительно */
  freeUntil: number;
  /** не больше одной задачи в день (повторы) */
  onePerDay: boolean;
  takenToday: number;
}

const pressure = (g: Goal) => (!g.t.personal_due ? 0 : g.remaining / Math.max(1, g.freeUntil));

export function suggestToday(input: TodayInput): TodaySuggestion {
  const { tasks, slices, cap, today } = input;
  const removed = new Set(input.removed ?? []);
  const names = new Map(input.spheres.map((s) => [s.id, s.name]));
  const freeBetween = (to: string) => {
    let sum = 0;
    for (let d = today; d <= to; d = addDays(d, 1)) sum += capOf(cap, d);
    return sum;
  };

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
      freeUntil: t.personal_due ? (t.personal_due < today ? capOf(cap, today) : freeBetween(t.personal_due)) : 0,
      onePerDay: !!gap,
      takenToday: gap && mine.some((s) => s.done_day === today) ? 1 : 0,
    });
  }

  // Не успеть к личному сроку: по сроку, нарастающим итогом (раньше срок — раньше занимает время).
  const short: Shortfall[] = [];
  let acc = 0;
  for (const g of [...goals].filter((x) => x.t.personal_due && x.t.personal_due >= today).sort((a, b) => (a.t.personal_due! < b.t.personal_due! ? -1 : 1))) {
    acc += g.remaining;
    const lack = acc - g.freeUntil;
    if (lack > 0) short.push({ taskId: g.t.id, title: g.t.title, lack, due: g.t.personal_due! });
  }

  const capToday = capOf(cap, today);
  let left = capToday - doneMin;
  const items: TodayItem[] = [];
  const bySphere = new Map<string, number>();
  let block = 0;

  const reasonOf = (g: Goal): { kind: TodayKind; reason: string } => {
    const due = g.t.personal_due;
    if (!due) return { kind: 'free', reason: 'без срока — есть свободное время' };
    if (due < today) return { kind: 'overdue', reason: 'личный срок прошёл' };
    const n = daysBetween(today, due);
    const when = n === 0 ? 'срок сегодня' : n === 1 ? 'срок завтра' : `срок ${due.slice(8)}.${due.slice(5, 7)}`;
    return { kind: 'due', reason: `${when}: осталось ${fmtMin(g.remaining)}, свободно ${fmtMin(g.freeUntil)}` };
  };
  const next = (g: Goal) => (g.onePerDay && g.takenToday > 0 ? undefined : g.open.find((s) => !removed.has(s.id) && !items.some((i) => i.sliceId === s.id)));
  const take = (g: Goal, s: SliceLike, kind?: TodayKind, reason?: string) => {
    const m = g.mins.get(s.id) ?? 0;
    const r = kind ? { kind, reason: reason! } : reasonOf(g);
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

  // 3. По давлению, чередуя направления.
  const rank = (a: Goal, b: Goal) =>
    pressure(b) - pressure(a) || b.t.important - a.t.important || (a.t.personal_due ?? '9') .localeCompare(b.t.personal_due ?? '9') || a.t.created_at - b.t.created_at;
  for (;;) {
    const fit = goals.filter((g) => {
      const s = next(g);
      return s && (g.mins.get(s.id) ?? 0) <= left;
    });
    if (!fit.length) break;
    fit.sort(rank);
    let g = fit[0];
    const last = items[items.length - 1]?.sphereId;
    if (last === g.t.sphere_id) {
      const alt = fit.find((x) => x.t.sphere_id !== last && pressure(x) >= pressure(g) * ALT_SHARE);
      if (alt) g = alt;
    }
    take(g, next(g)!);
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
