// Экран «Дела» (SPEC §6): нагрузка на 14 дней с конкретными предложениями при перегрузе и список дел.
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { daysBetween } from '../core/day.ts';
import { goalView } from '../core/greenhouse.ts';
import { fmtMin, inDay, isDone, overloaded, overloadText, plan, sliceMinutes, suggestShift, weekday, type DayPlan } from '../core/plan.ts';
import type { Task } from '../db/grove.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Act, Primary, Quiet, SectionHead } from '../ui/kit.tsx';
import { parseHlc } from '../core/hlc.ts';
import { PlantIcon } from '../ui/PlantIcon.tsx';
import { useToday } from '../ui/useToday.ts';

function shortDay(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d}.${String(m).padStart(2, '0')}`;
}

/** Срок на теге: «сегодня», «завтра», «к пт», «к 24.12». */
function dueLabel(day: string, today: string): string {
  const n = daysBetween(today, day);
  if (n === 0) return 'сегодня';
  if (n === 1) return 'завтра';
  return ru.tasks.due(n < 7 ? ru.tasks.week[weekday(day)].toLowerCase() : shortDay(day));
}

/** Строка дела (DESIGN §7): плод, название, под ним направление · шаги · остаток; справа срок. */
export function TaskRow({ t, today, sphere = true }: { t: Task; today: string; sphere?: boolean }) {
  const { slices, spheres, open } = useApp();
  const mine = slices.filter((s) => s.task_id === t.id);
  const done = mine.filter((s) => s.done_day).length;
  const mins = sliceMinutes(t, mine);
  const left = mine.filter((s) => !s.done_day).reduce((a, s) => a + (mins.get(s.id) ?? 0), 0);
  const finished = isDone(t.id, slices);
  const sub = [sphere ? spheres.find((s) => s.id === t.sphere_id)?.name : '', mine.length > 1 ? ru.tasks.progress(done, mine.length) : '', !finished && left ? ru.tasks.left(fmtMin(left)) : ''].filter(
    Boolean,
  );
  const late = !finished && t.personal_due && t.personal_due < today;
  const view = goalView(t, slices);
  return (
    <button className="flex min-h-14 w-full items-center gap-3 border-t border-line py-2 text-left first:border-t-0 hover:bg-surface/50" onClick={() => open({ kind: 'task', id: t.id })}>
      {view && <PlantIcon g={view} />}
      <span className="min-w-0 flex-1">
        <span className={`block font-medium ${finished ? 'text-faint line-through' : ''}`}>{t.title}</span>
        {sub.length > 0 && <span className="block text-sm text-muted">{sub.join(' · ')}</span>}
      </span>
      {!finished && t.personal_due && (
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="rounded-full bg-fruit-soft px-2 py-0.5 text-xs font-medium text-fruit">{late ? (t.deadline && t.deadline < today ? ru.tasks.deadlinePassed : t.deadline && t.deadline !== t.personal_due ? ru.tasks.personalPassed : ru.tasks.overdue) : dueLabel(t.personal_due, today)}</span>
          {t.deadline && t.deadline !== t.personal_due && <span className="text-xs text-faint">{ru.tasks.ext(shortDay(t.deadline))}</span>}
        </span>
      )}
    </button>
  );
}

function LoadBars({ days, today }: { days: DayPlan[]; today: string }) {
  const max = Math.max(...days.map((d) => Math.max(d.cap, d.load)), 60);
  const H = 96;
  return (
    <div className="grid grid-cols-14 gap-1.5" role="list">
      {days.map((d) => {
        const over = d.load > d.cap;
        const capH = (d.cap / max) * H,
          loadH = (Math.min(d.load, d.cap) / max) * H,
          overH = (Math.max(0, d.load - d.cap) / max) * H;
        const wd = weekday(d.day);
        return (
          <div key={d.day} role="listitem" className="flex flex-col items-center gap-1.5" title={`${inDay(d.day, today)}: ${ru.tasks.loadOf(fmtMin(d.load), fmtMin(d.cap))}`}>
            {/* Столбец не шире 24 px — остальное воздух; фон-ёмкость той же ширины, скругление только сверху. */}
            <div className="relative w-6" style={{ height: H }}>
              <div className="absolute bottom-0 w-full rounded-t bg-surface-2" style={{ height: capH }} />
              <div className={`absolute bottom-0 w-full rounded-t ${over ? 'bg-fruit' : 'bg-accent'}`} style={{ height: loadH + overH }} />
            </div>
            <span className={`text-xs ${d.day === today ? 'font-semibold text-fg' : wd === 0 || wd === 6 ? 'text-faint' : 'text-muted'}`}>{ru.tasks.week[wd]}</span>
            <span className="-mt-1.5 text-xs text-faint">{d.day.slice(8).replace(/^0/, '')}</span>
          </div>
        );
      })}
    </div>
  );
}

export function TasksPage() {
  const st = useApp();
  const { tasks, slices, cap: capacity, open } = st;
  const today = useToday();
  const [showDone, setShowDone] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const p = useMemo(() => plan(tasks, slices, capacity, today), [tasks, slices, capacity, today]);
  const over = overloaded(p);
  const issues = useMemo(
    () => over.slice(0, 3).map((d) => ({ d, shift: suggestShift(tasks, slices, capacity, today, d.day) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p],
  );
  const active = tasks.filter((t) => !isDone(t.id, slices));
  const done = tasks.filter((t) => isDone(t.id, slices));
  const order = (a: Task, b: Task) => ((a.personal_due ?? '9999') < (b.personal_due ?? '9999') ? -1 : (a.personal_due ?? '9999') > (b.personal_due ?? '9999') ? 1 : b.important - a.important);
  const dated = active.filter((t) => t.personal_due).sort(order);
  const free = active.filter((t) => !t.personal_due);
  /** Самое большое дело дня — его и предлагаем «снизить оценку или убрать шаг». */
  const biggest = (d: DayPlan) => {
    const by = new Map<string, number>();
    for (const i of d.items) by.set(i.taskId, (by.get(i.taskId) ?? 0) + i.min);
    const imp = (id: string) => tasks.find((t) => t.id === id)?.important ?? 0;
    // Снизить оценку проще у обычного дела: сначала обычные, потом по объёму.
    const id = [...by.entries()].sort((a, b) => imp(a[0]) - imp(b[0]) || b[1] - a[1])[0]?.[0];
    return tasks.find((t) => t.id === id);
  };

  return (
    <main className="min-h-0 min-w-0 overflow-y-auto px-8 pt-7 pb-10">
      <div className="mx-auto max-w-[760px]">
        <div className="mb-7 flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-[-0.01em]">{ru.tasks.title}</h1>
          <Primary onClick={() => open({ kind: 'task' })}>{ru.tasks.add}</Primary>
        </div>

        {!tasks.length ? (
          <p className="text-muted">{ru.tasks.empty}</p>
        ) : (
          <>
            <section className="mb-8">
              <SectionHead title={ru.tasks.load} />
              <div className="pt-3">
                <LoadBars days={p.days} today={today} />
              </div>
              {issues.length > 0 && (
                <div className="mt-4 flex flex-col gap-2">
                  {issues.map(({ d, shift }) => {
                    const big = biggest(d);
                    return (
                      <div key={d.day} className="flex gap-2.5 text-muted">
                        <i className="mt-[9px] size-1.5 shrink-0 rounded-full bg-fruit" />
                        <div>
                          {overloadText(d, today, shift)} {shift && <Act onClick={() => void st.shiftTask(shift.taskId, shift.to)}>{ru.tasks.shift}</Act>}
                          {big && (
                            <>
                              {shift && <span className="text-faint"> · </span>}
                              <Act onClick={() => open({ kind: 'task', id: big.id })} title={ru.tasks.editHint}>
                                {ru.tasks.edit(big.title)}
                              </Act>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {dated.length > 0 && (
              <section className="mb-6">
                {dated.map((t) => (
                  <TaskRow key={t.id} t={t} today={today} />
                ))}
              </section>
            )}
            {free.length > 0 && (
              <section className="mb-6">
                <SectionHead title={ru.tasks.emptyFree} />
                {free.map((t) => (
                  <TaskRow key={t.id} t={t} today={today} />
                ))}
              </section>
            )}
            {done.length > 0 && (
              <section>
                <button className="flex items-center gap-1 py-2 text-sm font-semibold text-muted hover:text-fg" onClick={() => setShowDone(!showDone)}>
                  {showDone ? <ChevronDown size={16} strokeWidth={1.5} /> : <ChevronRight size={16} strokeWidth={1.5} />}
                  {ru.tasks.done(done.length)}
                </button>
                {showDone && done.map((t) => <TaskRow key={t.id} t={t} today={today} />)}
              </section>
            )}
          </>
        )}
        {st.taskTrash.length > 0 && (
          <section className="mt-2">
            <button className="flex items-center gap-1 py-2 text-sm font-semibold text-muted hover:text-fg" onClick={() => setShowTrash(!showTrash)}>
              {showTrash ? <ChevronDown size={16} strokeWidth={1.5} /> : <ChevronRight size={16} strokeWidth={1.5} />}
              {ru.tasks.trash(st.taskTrash.length)}
            </button>
            {showTrash && (
              <>
                {st.taskTrash.map((t) => (
                  <div key={t.id} className="flex min-h-14 items-center gap-3 border-t border-line py-2 first:border-t-0">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-muted">{t.title}</span>
                      <span className="block text-sm text-faint">
                        {[st.spheres.find((s) => s.id === t.sphere_id)?.name, ru.tasks.deletedAt(new Date(parseHlc(t.updated_at).wall).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }))]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <Quiet className="h-9 shrink-0 text-sm" onClick={() => void st.restoreTask(t.id)}>
                      {ru.tasks.restore}
                    </Quiet>
                  </div>
                ))}
                <p className="mt-2 text-sm text-faint">{ru.tasks.trashHint}</p>
              </>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
