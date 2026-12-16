// Дела, личные дедлайны, ёмкость и нагрузка (SPEC §6). Чистые функции: данные → план по дням.
import { addDays } from './checks.ts';
import { daysBetween } from './day.ts';

export interface TaskLike {
  id: string;
  title: string;
  sphere_id: string;
  /** оценка на всё дело, мин; используется для шагов без своей оценки */
  estimate_min: number | null;
  /** внешний дедлайн, ключ дня */
  deadline: string | null;
  /** личный дедлайн, ключ дня */
  personal_due: string | null;
  important: number;
  created_at: number;
  /** повторы (§15.1, «Тренировка ×12»): задачи этой цели — не чаще раза в N дней */
  repeat_gap?: number | null;
  /** ориентир (§16.3) */
  aim_id?: string | null;
}

export interface SliceLike {
  id: string;
  task_id: string;
  title: string;
  estimate_min: number | null;
  position: number;
  /** день, когда долька сделана */
  done_day: string | null;
  /** свой срок задачи (§16.3) — не позже личного дедлайна цели */
  due?: string | null;
}

/** Срок задачи: свой или личный дедлайн цели — что раньше. */
export function sliceDue(t: TaskLike, s: SliceLike): string | null {
  if (s.due && t.personal_due) return s.due < t.personal_due ? s.due : t.personal_due;
  return s.due ?? t.personal_due;
}

const dm = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}`;

/**
 * Что именно прошло (due < today): личный срок — не дедлайн, путать нельзя.
 * due — срок, по которому просрочено (свой срок задачи или личный срок цели).
 */
export function overdueText(t: TaskLike, due: string, today: string): string {
  if (t.deadline && t.deadline < today) return 'дедлайн прошёл';
  const own = !!t.personal_due && due < t.personal_due; // свой срок задачи раньше личного срока цели
  const what = own ? 'срок задачи прошёл' : t.deadline && t.deadline !== due ? 'личный срок прошёл' : 'срок прошёл';
  return t.deadline && t.deadline !== due ? `${what}, дедлайн ${dm(t.deadline)}` : what;
}

/** Минуты по дням недели, 0 — воскресенье; `sphereMax` — потолок задач направления в день (бюджет дня, §16.1). */
export type Capacity = number[] & { sphereMax?: Record<string, number>; days?: Record<string, number> };
export const DEFAULT_CAPACITY: Capacity = [240, 120, 120, 120, 120, 120, 240];
export const HORIZON = 14;
/** Оценка шага, если не задано ничего. */
export const DEFAULT_SLICE_MIN = 30;
export const MAX_SLICES = 50;
/** «Разбить на шаги?» — для дел дольше часа (§6.1). */
export const SPLIT_HINT_MIN = 60;

export function weekday(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function capOf(cap: Capacity, day: string): number {
  return cap.days?.[day] ?? cap[weekday(day)] ?? 0;
}

/** §6.2: дедлайн − max(1 день, 20% времени от создания до дедлайна), но не раньше дня создания. */
export function defaultPersonalDue(createdDay: string, deadline: string): string {
  const span = daysBetween(createdDay, deadline);
  if (span <= 0) return deadline;
  const back = Math.max(1, Math.round(span * 0.2));
  return span - back < 0 ? createdDay : addDays(deadline, -back);
}

/** Минуты каждой дольки: своя оценка; иначе остаток оценки дела поровну; иначе 30 мин. */
export function sliceMinutes(task: TaskLike, slices: SliceLike[]): Map<string, number> {
  const own = slices.filter((s) => s.estimate_min != null);
  const rest = slices.filter((s) => s.estimate_min == null);
  const left = task.estimate_min != null ? task.estimate_min - own.reduce((a, s) => a + s.estimate_min!, 0) : null;
  const each = left != null && rest.length ? Math.max(5, Math.round(left / rest.length)) : DEFAULT_SLICE_MIN;
  return new Map(slices.map((s) => [s.id, s.estimate_min ?? each]));
}

export function taskMinutes(task: TaskLike, slices: SliceLike[]): number {
  let sum = 0;
  for (const m of sliceMinutes(task, slices).values()) sum += m;
  return sum;
}

export interface PlanItem {
  taskId: string;
  sliceId: string;
  min: number;
}
export interface DayPlan {
  day: string;
  cap: number;
  load: number;
  items: PlanItem[];
}
export interface Plan {
  days: DayPlan[];
  /** день каждой несделанной дольки; нет в карте — не влезла в горизонт (дело без дедлайна) */
  at: Map<string, string>;
}

const byPos = (a: SliceLike, b: SliceLike) => a.position - b.position || (a.id < b.id ? -1 : 1);

/** Порядок раскладки: сначала дела с личным дедлайном (важные, затем ближайшие), потом без него. */
function order(tasks: TaskLike[]): TaskLike[] {
  const key = (t: TaskLike) => [t.personal_due ? 0 : 1, -t.important, t.personal_due ?? '', t.created_at, t.id] as const;
  return [...tasks].sort((a, b) => {
    const x = key(a), y = key(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  });
}

/**
 * §6.3: оставшиеся дольки раскладываются назад от личного дедлайна — каждая в самый поздний день,
 * где ещё есть место (и не позже следующей дольки того же дела). Не влезло — ложится на крайний
 * допустимый день, и этот день становится перегруженным. Просроченное — на сегодня.
 * Дела без личного дедлайна заполняют свободное место вперёд от сегодня.
 */
export function plan(tasks: TaskLike[], slices: SliceLike[], cap: Capacity, today: string, horizon = HORIZON): Plan {
  const load = new Map<string, number>();
  const sphereLoad = new Map<string, number>();
  const max = cap.sphereMax ?? {};
  const items = new Map<string, PlanItem[]>();
  const at = new Map<string, string>();
  let sphere = '';
  const put = (day: string, it: PlanItem) => {
    load.set(day, (load.get(day) ?? 0) + it.min);
    sphereLoad.set(`${sphere}|${day}`, (sphereLoad.get(`${sphere}|${day}`) ?? 0) + it.min);
    items.set(day, [...(items.get(day) ?? []), it]);
    at.set(it.sliceId, day);
  };
  const fits = (day: string, m: number) =>
    (load.get(day) ?? 0) + m <= capOf(cap, day) && (max[sphere] == null || (sphereLoad.get(`${sphere}|${day}`) ?? 0) + m <= max[sphere]);

  for (const t of order(tasks)) {
    sphere = t.sphere_id;
    const mine = slices.filter((s) => s.task_id === t.id).sort(byPos);
    const mins = sliceMinutes(t, mine);
    const open = mine.filter((s) => !s.done_day);
    if (!open.length) continue;
    // Повторы: между задачами не меньше gap дней; сделанная сегодня сдвигает следующую.
    const gap = t.repeat_gap && t.repeat_gap > 0 ? t.repeat_gap : 0;
    const earliest = gap && mine.some((s) => s.done_day === today) ? addDays(today, gap) : today;
    // Свои сроки задач: цель без личного дедлайна раскладывается к самому позднему из них.
    const due = t.personal_due ?? open.map((s) => s.due).filter((d): d is string => !!d).sort().at(-1) ?? null;
    if (due) {
      let bound = due < earliest ? earliest : due;
      for (const s of [...open].reverse()) {
        const m = mins.get(s.id)!;
        if (s.due && s.due < bound) bound = s.due;
        // не влезло по дням — на самый ранний допустимый (перегруз покажет, что дней мало)
        if (bound < earliest) bound = earliest;
        let day = bound;
        for (let d = bound; d >= earliest; d = addDays(d, -1)) {
          if (fits(d, m)) {
            day = d;
            break;
          }
        }
        put(day, { taskId: t.id, sliceId: s.id, min: m });
        bound = gap ? addDays(day, -gap) : day;
      }
    } else {
      let from = earliest;
      for (const s of open) {
        const m = mins.get(s.id)!;
        let day: string | null = null;
        for (let i = 0, d = from; i < horizon * 4 && daysBetween(today, d) < horizon * 4; i++, d = addDays(d, 1)) {
          if (fits(d, m)) {
            day = d;
            break;
          }
        }
        if (!day) break;
        put(day, { taskId: t.id, sliceId: s.id, min: m });
        from = gap ? addDays(day, gap) : day;
      }
    }
  }

  const days: DayPlan[] = [];
  for (let i = 0; i < horizon; i++) {
    const day = addDays(today, i);
    days.push({ day, cap: capOf(cap, day), load: load.get(day) ?? 0, items: items.get(day) ?? [] });
  }
  return { days, at };
}

export const overloaded = (p: Plan) => p.days.filter((d) => d.load > d.cap);

export interface Shift {
  taskId: string;
  title: string;
  /** новый личный дедлайн */
  to: string;
  /** если сдвигается не дело перегруженного дня — какое дело дня встаёт на освободившееся место */
  frees?: { title: string; day: string };
}

/**
 * Конкретное предложение для перегруженного дня (§6.3): какому делу сдвинуть личный дедлайн и на какой день.
 * Планировщик уже ищет место раньше, поэтому перегруз значит «до дедлайна всё занято»: помогает сдвиг
 * этого или другого дела (освобождает место). Порядок кандидатов: дела этого дня, потом остальные;
 * обычные прежде важных. Дни — ближайшие к прежнему личному дедлайну, раньше прежде позже; позже —
 * не дальше внешнего дедлайна. Принимается сдвиг, после которого день не перегружен и перегруженных дней
 * стало меньше. Нет такого — null: остаются «снизить оценку» и «убрать дольку».
 */
export function suggestShift(tasks: TaskLike[], slices: SliceLike[], cap: Capacity, today: string, day: string): Shift | null {
  const base = plan(tasks, slices, cap, today);
  const before = overloaded(base).length;
  const here = base.days.find((d) => d.day === day);
  if (!here || here.load <= here.cap) return null;
  const ofDay = new Set(here.items.map((i) => i.taskId));
  const planned = new Set([...base.days.flatMap((d) => d.items.map((i) => i.taskId))]);
  const cands = tasks
    .filter((t) => planned.has(t.id) && t.personal_due)
    .sort((a, b) => Number(ofDay.has(b.id)) - Number(ofDay.has(a.id)) || a.important - b.important || (a.personal_due! < b.personal_due! ? 1 : -1));
  for (const t of cands) {
    const from = t.personal_due! < today ? today : t.personal_due!;
    for (let k = 1; k < HORIZON; k++) {
      for (const to of [addDays(from, -k), addDays(from, k)]) {
        if (to < today || daysBetween(today, to) >= HORIZON) continue;
        if (t.deadline && to > t.deadline) continue;
        const next = plan(
          tasks.map((x) => (x.id === t.id ? { ...x, personal_due: to } : x)),
          slices,
          cap,
          today,
        );
        const nd = next.days.find((d) => d.day === day)!;
        if (nd.load <= nd.cap && overloaded(next).length < before) {
          if (ofDay.has(t.id)) return { taskId: t.id, title: t.title, to };
          // Объяснимость: сдвиг «чужого» дела понятен, только если сказать, что встаёт на его место.
          const left = new Set(nd.items.map((i) => i.taskId));
          const moved = [...ofDay].find((id) => !left.has(id));
          const it = moved ? next.days.find((d) => d.items.some((i) => i.taskId === moved && i.min > 0)) : undefined;
          const mt = tasks.find((x) => x.id === moved);
          return { taskId: t.id, title: t.title, to, ...(mt && it ? { frees: { title: mt.title, day: it.day } } : {}) };
        }
      }
    }
  }
  return null;
}

/** Дела на сегодня (§3.2): по плану сегодняшнего дня, не больше трёх. */
export function todayTasks(p: Plan, today: string, max = 3): string[] {
  const d = p.days.find((x) => x.day === today);
  return [...new Set((d?.items ?? []).map((i) => i.taskId))].slice(0, max);
}

/** Личный дедлайн сегодня/завтра или уже прошёл — кольцо на плоде, напоминание. */
export function dueSoon(t: TaskLike, today: string): boolean {
  return !!t.personal_due && t.personal_due <= addDays(today, 1);
}

export function isDone(taskId: string, slices: SliceLike[]): boolean {
  const mine = slices.filter((s) => s.task_id === taskId);
  return mine.length > 0 && mine.every((s) => s.done_day);
}

// ——— текст ———

const IN = ['в воскресенье', 'в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу'];
const ON = ['на воскресенье', 'на понедельник', 'на вторник', 'на среду', 'на четверг', 'на пятницу', 'на субботу'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

function dateTail(day: string, today: string): string {
  if (daysBetween(today, day) < 7) return '';
  const [, m, d] = day.split('-').map(Number);
  return `, ${d} ${MONTHS[m - 1]}`;
}

/** «в четверг» / «сегодня» / «завтра» (+ дата, если дальше недели). */
export function inDay(day: string, today: string): string {
  const n = daysBetween(today, day);
  if (n === 0) return 'сегодня';
  if (n === 1) return 'завтра';
  return IN[weekday(day)] + dateTail(day, today);
}

/** «на среду» / «на сегодня» / «на завтра». */
export function onDay(day: string, today: string): string {
  const n = daysBetween(today, day);
  if (n === 0) return 'на сегодня';
  if (n === 1) return 'на завтра';
  return ON[weekday(day)] + dateTail(day, today);
}

export function fmtMin(m: number): string {
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return `${r} мин`;
  return r ? `${h} ч ${r} мин` : `${h} ч`;
}

/** «В четверг 3 ч 20 мин при ёмкости 2 ч. Сдвинуть «Отчёт» на среду?» */
export function overloadText(d: DayPlan, today: string, shift: Shift | null): string {
  const when = inDay(d.day, today);
  const head = `${when[0].toUpperCase()}${when.slice(1)} ${fmtMin(d.load)} при ёмкости ${fmtMin(d.cap)}.`;
  if (!shift) return head;
  const why = shift.frees ? ` Тогда «${shift.frees.title}» встанет ${inDay(shift.frees.day, today)}.` : '';
  return `${head} Сдвинуть «${shift.title}» ${onDay(shift.to, today)}?${why}`;
}
