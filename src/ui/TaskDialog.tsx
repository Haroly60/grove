// Дело: название, направление, шаги-дольки, оценка, дедлайн и личный дедлайн (SPEC §6).
import { useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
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
import { grownSpecies, plantable } from '../core/greenhouse.ts';
import { bounds, MAX_LUSH, speciesById, speciesOfMonth, STAGES, toSvg, tree, TREE_MIN_TASKS } from '../core/plant.ts';
import { feedCost, lushOf } from '../core/economy.ts';
import { useEco } from './useEco.ts';
import { ru } from '../i18n/ru.ts';
import { useApp, type TaskDraft } from '../store.ts';
import { Act, CheckDot, Chip, DateField, inputCls, Modal, Primary, Quiet, TimeField } from './kit.tsx';
import { useToday } from './useToday.ts';

const PRESETS = [15, 30, 60, 120, 240];
const DRAFT = '__draft__';

const numOrNull = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.round(Number(v))) || null);
/** Enter в поле ввода (не на кнопке) — свой обработчик вместо отправки всей формы. */
const enterIn = (e: React.KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT';

/** Взрослое дерево выбранного вида — чтобы выбор был не по названию. */
function SpeciesPreview({ id, lush }: { id: string; lush: number }) {
  const polys = tree(speciesById(id), STAGES, lush, 7);
  const b = bounds(polys);
  return (
    <svg viewBox={`${b.x0 - 4} ${b.y0 - 4} ${b.x1 - b.x0 + 8} ${b.y1 - b.y0 + 8}`} className="h-[72px] w-[64px] shrink-0" aria-hidden dangerouslySetInnerHTML={{ __html: toSvg(polys) }} />
  );
}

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
    species: task?.species ?? null,
    repeat_gap: task?.repeat_gap ?? null,
    // Одна долька с названием дела — это «без шагов»: в форме показываем пустой список.
    steps: mine.length === 1 && mine[0].title === task?.title && mine[0].estimate_min == null ? [] : mine.map((s) => ({ id: s.id, title: s.title, estimate_min: s.estimate_min })),
  }));
  // Личный дедлайн следует за дедлайном, пока его не тронули руками.
  const [pdTouched, setPdTouched] = useState(!!task?.personal_due && task.personal_due !== (task.deadline ? defaultPersonalDue(today, task.deadline) : null));
  const [busy, setBusy] = useState(false);
  // «Повторить N раз» (§15.1): N одинаковых задач и «не чаще раза в N дней».
  const [rep, setRep] = useState<{ title: string; n: number; min: number | null; gap: number } | null>(null);
  // Строка «Новая задача»: Enter, кнопка или уход из строки (клик в любое место) — задача в списке.
  const [nw, setNw] = useState<{ title: string; min: number | null }>({ title: '', min: null });
  const newRef = useRef<HTMLInputElement>(null);
  const [month] = useState(() => new Date(task?.created_at ?? Date.now()).getMonth() + 1);
  const grown = useMemo(() => grownSpecies(st.tasks, st.slices), [st.tasks, st.slices]);
  const kinds = plantable(month, grown, d.species);
  const species = d.species ?? speciesOfMonth(month).id;
  const isTree = d.steps.filter((x) => x.title.trim()).length >= TREE_MIN_TASKS;
  // Пышность (§15.2): удобрение направления цели, уровень стоит столько, сколько задач.
  const eco = useEco();
  const lush = task ? lushOf(eco.fedByTask.get(task.id) ?? 0, mine.length) : 0;
  const cost = feedCost(mine.length);
  const have = task ? (eco.spheres.get(task.sphere_id)?.fertilizer ?? 0) : 0;
  const sphereName = st.spheres.find((s) => s.id === task?.sphere_id)?.name ?? '';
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

  const repSteps = (r: NonNullable<typeof rep>) => Array.from({ length: r.n }, (_, i) => ({ title: `${r.title.trim()} ${i + 1}`, estimate_min: r.min }));
  function commitNew() {
    if (!nw.title.trim()) return;
    setD((x) => (x.steps.length >= MAX_SLICES ? x : { ...x, steps: [...x.steps, { title: nw.title.trim(), estimate_min: nw.min }] }));
    setNw({ title: '', min: null });
  }
  function commitRep() {
    if (!rep || !rep.title.trim() || rep.n < 1) return;
    setD((x) => ({ ...x, steps: [...x.steps.filter((s) => s.title.trim() || s.id), ...repSteps(rep)], repeat_gap: rep.gap }));
    setRep(null);
  }

  async function submit() {
    if (missing) return;
    setBusy(true);
    // Набранное, но ещё не добавленное, — тоже в цель (нажали «Добавить» сразу после ввода).
    let draft = d;
    if (nw.title.trim()) draft = { ...draft, steps: [...draft.steps, { title: nw.title.trim(), estimate_min: nw.min }] };
    if (rep && rep.title.trim() && rep.n > 0) draft = { ...draft, steps: [...draft.steps, ...repSteps(rep)], repeat_gap: rep.gap };
    draft = { ...draft, steps: draft.steps.slice(0, MAX_SLICES) };
    const ok = await st.saveTask(draft, id);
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
              <div
                key={s.id ?? `n${i}`}
                className="mb-2 flex items-center gap-2"
                onKeyDown={(e) => {
                  if (!enterIn(e)) return;
                  e.preventDefault();
                  newRef.current?.focus();
                }}
              >
                {task && s.id ? (
                  <CheckDot on={!!done} label={s.title} onToggle={() => void st.toggleSlice(s.id!, done ? null : today)} />
                ) : (
                  <span className="w-6 shrink-0 text-center text-sm text-faint">{i + 1}</span>
                )}
                <input
                  className={`${inputCls} !w-auto min-w-0 flex-1 ${done ? 'text-faint line-through' : ''}`}
                  value={s.title}
                  placeholder={ru.tasks.stepPlaceholder(i + 1)}
                  onChange={(e) => step(i, { title: e.target.value })}
                />
                <TimeField className="w-[124px]" value={s.estimate_min} placeholder={ru.tasks.min} label={ru.tasks.estimate} onChange={(v) => step(i, { estimate_min: v })} />
                <Quiet className="h-8 px-1.5" aria-label={ru.inbox.delete} onClick={() => set({ steps: d.steps.filter((_, k) => k !== i) })}>
                  <X size={16} strokeWidth={1.5} />
                </Quiet>
              </div>
            );
          })}
          {d.steps.length < MAX_SLICES && !rep && (
            <div
              className="mb-2 flex items-center gap-2"
              onKeyDown={(e) => {
                if (!enterIn(e)) return;
                e.preventDefault();
                commitNew();
                newRef.current?.focus();
              }}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commitNew();
              }}
            >
              <span className="w-6 shrink-0 text-center text-sm text-faint">{d.steps.length + 1}</span>
              <input
                ref={newRef}
                autoFocus={!!task && !d.steps.length}
                className={`${inputCls} !w-auto min-w-0 flex-1`}
                value={nw.title}
                placeholder={d.steps.length ? ru.tasks.newStep : ru.tasks.firstStep}
                aria-label={ru.tasks.addStep}
                onChange={(e) => setNw({ ...nw, title: e.target.value })}
              />
              <TimeField className="w-[124px]" value={nw.min} placeholder={ru.tasks.min} label={ru.tasks.estimate} onChange={(v) => setNw((x) => ({ ...x, min: v }))} />
              <Quiet className="h-8 px-1.5" aria-label={ru.tasks.addStep} title={ru.tasks.addStep} disabled={!nw.title.trim()} onClick={commitNew}>
                <Plus size={16} strokeWidth={1.5} />
              </Quiet>
            </div>
          )}
          <div className="flex gap-5">
            {!rep && d.steps.length < MAX_SLICES && (
              <Act className="text-sm" onClick={() => setRep({ title: '', n: 10, min: null, gap: d.repeat_gap ?? 1 })}>
                {ru.tasks.repeat}
              </Act>
            )}
          </div>
          {rep && (
            <div
              className="mt-3 flex flex-col gap-3 border-l border-line pl-4"
              onKeyDown={(e) => {
                if (!enterIn(e)) return;
                e.preventDefault();
                commitRep();
              }}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commitRep();
              }}
            >
              <div className="flex items-center gap-2">
                <input
                  autoFocus
                  className={`${inputCls} !w-auto min-w-0 flex-1`}
                  value={rep.title}
                  placeholder={ru.tasks.repeatWhat}
                  onChange={(e) => setRep({ ...rep, title: e.target.value })}
                />
                <span className="text-faint">×</span>
                <input
                  className={`${inputCls} !w-[64px] text-right`}
                  inputMode="numeric"
                  aria-label="N"
                  value={rep.n || ''}
                  onChange={(e) => setRep({ ...rep, n: Math.min(MAX_SLICES - d.steps.length, numOrNull(e.target.value) ?? 0) })}
                />
                <TimeField className="w-[124px]" value={rep.min} placeholder={ru.tasks.min} label={ru.tasks.estimate} onChange={(v) => setRep({ ...rep, min: v })} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-sm text-muted">{ru.tasks.gap}</span>
                {ru.tasks.gaps.map(([g, label]) => (
                  <Chip key={g} on={rep.gap === g} onClick={() => setRep({ ...rep, gap: g })}>
                    {label}
                  </Chip>
                ))}
              </div>
              <div className="flex gap-4">
                <Act className="text-sm" disabled={!rep.title.trim() || rep.n < 1} onClick={commitRep}>
                  {ru.tasks.repeatAdd(rep.n)}
                </Act>
                <Quiet className="h-auto px-0 text-sm" onClick={() => setRep(null)}>
                  {ru.tasks.cancel}
                </Quiet>
              </div>
            </div>
          )}
          {!rep && d.repeat_gap != null && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-sm text-muted">{ru.tasks.gap}</span>
              {ru.tasks.gaps.map(([g, label]) => (
                <Chip key={g} on={d.repeat_gap === g} onClick={() => set({ repeat_gap: g })}>
                  {label}
                </Chip>
              ))}
              <Chip on={false} onClick={() => set({ repeat_gap: null })}>
                {ru.tasks.gapNone}
              </Chip>
            </div>
          )}
        </div>

        {isTree && (
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex justify-between text-sm text-muted">
                <span>{ru.tasks.species}</span>
                <span className="text-faint">{ru.tasks.speciesHint}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {kinds.map((k) => (
                  <Chip key={k} on={species === k} onClick={() => set({ species: k })}>
                    {speciesById(k).name}
                  </Chip>
                ))}
              </div>
              {task && mine.length >= TREE_MIN_TASKS && (
                <div className="mt-4">
                  <div className="text-sm">
                    <span className="text-muted">{ru.eco.lush(lush, MAX_LUSH)}</span>
                    {lush < MAX_LUSH && have >= cost && (
                      <>
                        {' · '}
                        <Act onClick={() => void st.feed(task.id)}>{ru.eco.feed(cost)}</Act>
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-faint">
                    {lush >= MAX_LUSH ? ru.eco.feedFull : have < cost ? ru.eco.feedNeed(cost, have, sphereName) : ru.eco.lushWhy}
                  </p>
                </div>
              )}
            </div>
            <SpeciesPreview id={species} lush={lush} />
          </div>
        )}

        {!d.steps.length && (
          <div>
            <div className="mb-2 text-sm text-muted">{ru.tasks.estimate}</div>
            <div className="flex flex-wrap items-center gap-2">
              {PRESETS.map((m) => (
                <Chip key={m} on={d.estimate_min === m} onClick={() => set({ estimate_min: d.estimate_min === m ? null : m })}>
                  {fmtMin(m)}
                </Chip>
              ))}
              <TimeField small className="w-[124px]" value={d.estimate_min} placeholder={ru.time.own} label={ru.tasks.estimate} onChange={(v) => set({ estimate_min: v })} />
            </div>
            {(total ?? 0) > SPLIT_HINT_MIN && (
              <p className="mt-3 flex gap-2.5 text-sm text-muted">
                <i className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                <span>
                  {ru.tasks.split}{' '}
                  <Act onClick={() => newRef.current?.focus()}>{ru.tasks.splitAct}</Act>
                </span>
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div>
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
            <DateField
              today={today}
              min={today}
              max={d.deadline ?? undefined}
              value={d.personal_due}
              onChange={(v) => {
                setPdTouched(true);
                set({ personal_due: v });
              }}
              hint={d.deadline ? (!pdTouched && pdBack > 0 ? ru.tasks.personalHint(pdBack) : '') : ru.tasks.personalFree}
            />
          </div>
          <div>
            <span className="mb-2 flex justify-between text-sm text-muted">
              {ru.tasks.deadline}
              {d.deadline && (
                <button type="button" className="text-faint hover:text-fg" onClick={() => setDeadline(null)}>
                  {ru.tasks.clear}
                </button>
              )}
            </span>
            <DateField today={today} min={today} value={d.deadline} onChange={setDeadline} hint={d.deadline ? '' : ru.tasks.deadlineHint} />
          </div>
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
