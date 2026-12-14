// Дело: название, направление, шаги-дольки, оценка, дедлайн и личный дедлайн (SPEC §6).
import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { daysBetween } from '../core/day.ts';
import {
  defaultPersonalDue,
  fmtMin,
  MAX_SLICES,
  overloaded,
  overloadText,
  plan,
  SPLIT_HINT_MIN,
  suggestShift,
  type SliceLike,
  type TaskLike,
} from '../core/plan.ts';
import { ru } from '../i18n/ru.ts';
import { useApp, type TaskDraft } from '../store.ts';
import { Act, CheckDot, Chip, inputCls, Modal, Primary, Quiet } from './kit.tsx';
import { useToday } from './useToday.ts';

const PRESETS = [15, 30, 60, 120, 240];
const DRAFT = '__draft__';

const numOrNull = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.round(Number(v))) || null);

export function TaskDialog({ id, sphereId }: { id?: string; sphereId?: string }) {
  const st = useApp();
  const today = useToday();
  const task = id ? st.tasks.find((t) => t.id === id) : undefined;
  const mine = useMemo(() => st.slices.filter((s) => s.task_id === id), [st.slices, id]);
  const close = () => st.open(null);

  const [d, setD] = useState<TaskDraft>(() => ({
    title: task?.title ?? '',
    sphere_id: task?.sphere_id ?? sphereId ?? st.focus ?? (st.spheres.length === 1 ? st.spheres[0].id : ''),
    estimate_min: task?.estimate_min ?? null,
    deadline: task?.deadline ?? null,
    personal_due: task?.personal_due ?? null,
    important: !!task?.important,
    // Одна долька с названием дела — это «без шагов»: в форме показываем пустой список.
    steps: mine.length === 1 && mine[0].title === task?.title && mine[0].estimate_min == null ? [] : mine.map((s) => ({ id: s.id, title: s.title, estimate_min: s.estimate_min })),
  }));
  // Личный дедлайн следует за дедлайном, пока его не тронули руками.
  const [pdTouched, setPdTouched] = useState(!!task?.personal_due && task.personal_due !== (task.deadline ? defaultPersonalDue(today, task.deadline) : null));
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<TaskDraft>) => setD((x) => ({ ...x, ...p }));

  const stepsSum = d.steps.reduce((a, s) => a + (s.estimate_min ?? 0), 0);
  const total = d.steps.length ? (stepsSum || null) : d.estimate_min;
  const missing = !d.title.trim() ? ru.tasks.needName : !d.sphere_id ? ru.tasks.needSphere : null;

  // Конфликт (§6.3): с этим делом какой-то день перегружен — показываем сразу, до сохранения.
  const conflict = useMemo(() => {
    if (!d.title.trim()) return null;
    const tid = id ?? DRAFT;
    const draft: TaskLike = { id: tid, title: d.title.trim(), sphere_id: d.sphere_id, estimate_min: d.estimate_min, deadline: d.deadline, personal_due: d.personal_due, important: d.important ? 1 : 0, created_at: task?.created_at ?? Number.MAX_SAFE_INTEGER };
    const steps = d.steps.filter((s) => s.title.trim());
    const draftSlices: SliceLike[] = (steps.length ? steps : [{ id: undefined, title: d.title, estimate_min: null }]).map((s, i) => ({
      id: s.id ?? `${DRAFT}${i}`,
      task_id: tid,
      title: s.title,
      estimate_min: s.estimate_min,
      position: i,
      done_day: mine.find((m) => m.id === s.id)?.done_day ?? null,
    }));
    const tasks = [...st.tasks.filter((t) => t.id !== tid), draft];
    const slices = [...st.slices.filter((s) => s.task_id !== tid), ...draftSlices];
    const before = new Set(overloaded(plan(st.tasks, st.slices, st.capacity, today)).map((x) => x.day));
    const p = plan(tasks, slices, st.capacity, today);
    const day = overloaded(p).find((x) => !before.has(x.day) || x.items.some((i) => i.taskId === tid));
    if (!day) return null;
    const shift = suggestShift(tasks, slices, st.capacity, today, day.day);
    return { text: overloadText(day, today, shift), shift, self: shift?.taskId === tid };
  }, [d, id, mine, st.tasks, st.slices, st.capacity, today, task?.created_at]);

  function setDeadline(v: string | null) {
    const p: Partial<TaskDraft> = { deadline: v };
    if (!pdTouched) p.personal_due = v ? defaultPersonalDue(today, v) : null;
    set(p);
  }

  async function submit() {
    if (missing) return;
    setBusy(true);
    const ok = await st.saveTask(d, id);
    setBusy(false);
    if (ok) close();
  }

  const step = (i: number, p: Partial<TaskDraft['steps'][number]>) => set({ steps: d.steps.map((s, k) => (k === i ? { ...s, ...p } : s)) });
  const doneOf = (sid?: string) => mine.find((m) => m.id === sid)?.done_day ?? null;
  const pdBack = d.deadline && d.personal_due ? daysBetween(d.personal_due, d.deadline) : 0;

  return (
    <Modal
      title={task ? ru.tasks.titleEdit : ru.tasks.titleNew}
      onClose={close}
      footer={
        <>
          {task && (
            <Quiet danger className="-ml-2.5" onClick={() => void st.deleteTask(task.id).then(close)}>
              {ru.tasks.delete}
            </Quiet>
          )}
          <span className="flex-1 text-sm text-muted">{missing && d.title ? missing : ''}</span>
          <Quiet onClick={close}>{ru.tasks.cancel}</Quiet>
          <Primary disabled={!!missing || busy} onClick={() => void submit()}>
            {task ? ru.tasks.save : ru.tasks.create}
          </Primary>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="block">
          <span className="mb-2 block text-sm text-muted">{ru.tasks.name}</span>
          <input autoFocus={!task} className={inputCls} value={d.title} placeholder={ru.tasks.namePlaceholder} onChange={(e) => set({ title: e.target.value })} />
        </label>

        <div>
          <div className="mb-2 text-sm text-muted">{ru.rule.sphere}</div>
          {st.spheres.length ? (
            <div className="flex flex-wrap gap-2">
              {st.spheres.map((s) => (
                <Chip key={s.id} on={d.sphere_id === s.id} onClick={() => set({ sphere_id: s.id })}>
                  {s.name}
                </Chip>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">{ru.rule.noSpheres}</p>
          )}
        </div>

        <div>
          <div className="mb-2 flex justify-between text-sm text-muted">
            <span>{ru.tasks.steps}</span>
            <span className="text-faint">{d.steps.length ? (stepsSum ? ru.tasks.estimateSteps(fmtMin(stepsSum)) : '') : ru.tasks.stepsHint}</span>
          </div>
          {d.steps.map((s, i) => {
            const done = doneOf(s.id);
            return (
              <div key={s.id ?? `n${i}`} className="mb-2 flex items-center gap-2">
                {task && s.id ? (
                  <CheckDot on={!!done} label={s.title} onToggle={() => void st.toggleSlice(s.id!, done ? null : today)} />
                ) : (
                  <span className="w-6 shrink-0 text-center text-sm text-faint">{i + 1}</span>
                )}
                <input
                  autoFocus={!s.title && !s.id}
                  className={`${inputCls} !w-auto min-w-0 flex-1 ${done ? 'text-faint line-through' : ''}`}
                  value={s.title}
                  placeholder={ru.tasks.stepPlaceholder(i + 1)}
                  onChange={(e) => step(i, { title: e.target.value })}
                />
                <input
                  className={`${inputCls} !w-[72px] shrink-0 text-right`}
                  inputMode="numeric"
                  value={s.estimate_min ?? ''}
                  placeholder={ru.tasks.min}
                  aria-label={ru.tasks.min}
                  onChange={(e) => step(i, { estimate_min: numOrNull(e.target.value) })}
                />
                <Quiet className="h-8 px-1.5" aria-label={ru.inbox.delete} onClick={() => set({ steps: d.steps.filter((_, k) => k !== i) })}>
                  <X size={16} strokeWidth={1.5} />
                </Quiet>
              </div>
            );
          })}
          {d.steps.length < MAX_SLICES && (
            <Act className="text-sm" onClick={() => set({ steps: [...d.steps, { title: '', estimate_min: null }] })}>
              {ru.tasks.addStep}
            </Act>
          )}
        </div>

        {!d.steps.length && (
          <div>
            <div className="mb-2 text-sm text-muted">{ru.tasks.estimate}</div>
            <div className="flex flex-wrap items-center gap-2">
              {PRESETS.map((m) => (
                <Chip key={m} on={d.estimate_min === m} onClick={() => set({ estimate_min: d.estimate_min === m ? null : m })}>
                  {fmtMin(m)}
                </Chip>
              ))}
              <input
                className={`${inputCls} !h-9 !w-[88px]`}
                inputMode="numeric"
                placeholder={ru.tasks.min}
                aria-label={ru.tasks.estimate}
                value={d.estimate_min != null && !PRESETS.includes(d.estimate_min) ? d.estimate_min : ''}
                onChange={(e) => set({ estimate_min: numOrNull(e.target.value) })}
              />
            </div>
            {(total ?? 0) > SPLIT_HINT_MIN && (
              <p className="mt-3 flex gap-2.5 text-sm text-muted">
                <i className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                <span>
                  {ru.tasks.split}{' '}
                  <Act onClick={() => set({ steps: [{ title: '', estimate_min: null }, { title: '', estimate_min: null }] })}>{ru.tasks.splitAct}</Act>
                </span>
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            <span className="mb-2 flex justify-between text-sm text-muted">
              {ru.tasks.deadline}
              {d.deadline ? (
                <button type="button" className="text-faint hover:text-fg" onClick={() => setDeadline(null)}>
                  {ru.tasks.clear}
                </button>
              ) : (
                <span className="text-faint">{ru.tasks.deadlineHint}</span>
              )}
            </span>
            <input type="date" className={inputCls} min={today} value={d.deadline ?? ''} onChange={(e) => setDeadline(e.target.value || null)} />
          </label>
          <label className="block">
            <span className="mb-2 flex justify-between text-sm text-muted">
              {ru.tasks.personal}
              {d.personal_due && pdTouched ? (
                <button
                  type="button"
                  className="text-faint hover:text-fg"
                  onClick={() => {
                    setPdTouched(false);
                    set({ personal_due: d.deadline ? defaultPersonalDue(today, d.deadline) : null });
                  }}
                >
                  {ru.tasks.clear}
                </button>
              ) : null}
            </span>
            <input
              type="date"
              className={inputCls}
              min={today}
              max={d.deadline ?? undefined}
              value={d.personal_due ?? ''}
              onChange={(e) => {
                setPdTouched(true);
                set({ personal_due: e.target.value || null });
              }}
            />
            <span className="mt-1.5 block text-sm text-faint">{d.deadline ? (!pdTouched && pdBack > 0 ? ru.tasks.personalHint(pdBack) : '') : ru.tasks.personalFree}</span>
          </label>
        </div>

        <div>
          <Chip on={d.important} onClick={() => set({ important: !d.important })}>
            {ru.tasks.important}
          </Chip>
        </div>

        {conflict && (
          <p className="flex gap-2.5 text-sm text-muted" ref={(el) => el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}>
            <i className="mt-2 size-1.5 shrink-0 rounded-full bg-fruit" />
            <span>
              {ru.tasks.conflict} {conflict.text}{' '}
              {conflict.shift && (
                <Act
                  onClick={() => {
                    if (conflict.self) {
                      setPdTouched(true);
                      set({ personal_due: conflict.shift!.to });
                    } else void st.shiftTask(conflict.shift!.taskId, conflict.shift!.to);
                  }}
                >
                  {ru.tasks.shift}
                </Act>
              )}
            </span>
          </p>
        )}
      </form>
    </Modal>
  );
}
