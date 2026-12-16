import { useMemo, useState } from 'react';
import { addDays, dueRules, rhythmWeek, REASON_TEXT, REASONS, weekdayComparison, type Answer, type Reason } from '../core/checks.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Act, Chip, inputCls, Modal, Primary, Quiet, ruleText } from './kit.tsx';
import { isAnswered } from './Today.tsx';

export interface Step {
  id: string;
  text: string;
  sub: string;
  /** вариант против проблемы: «помогло?», без «что помешало» */
  option?: boolean;
  /** привычка с количеством: спрашиваем «сколько из N» */
  perDay?: number;
}

const ANSWERS: [Answer, string][] = [
  ['yes', 'Да'],
  ['partial', 'Частично'],
  ['no', 'Нет'],
  ['na', 'Не было повода'],
];

/** Пункты дня: правила с поводом, намерения, выбранные варианты против проблем. */
export function daySteps(st: ReturnType<typeof useApp.getState>, day: string): Step[] {
  const sphere = (id: string) => st.spheres.find((s) => s.id === id)?.name ?? '';
  return [
      ...dueRules(st.rules, st.checks, day).map((r) => ({
        id: r.id,
        text: ruleText(r),
        perDay: r.per_day ?? undefined,
        sub: r.per_week
          ? `${sphere(r.sphere_id)} · ${ru.rhythm.week(rhythmWeek(r.id, st.checks.filter((c) => c.day !== day), day), r.per_week)}`
          : r.status === 'habit'
            ? `${sphere(r.sphere_id)} · ${ru.evening.habitCheck}`
            : sphere(r.sphere_id),
      })),
      ...st.intentions.filter((i) => i.day === day).map((i) => ({ id: i.id, text: i.text, sub: ru.evening.intention })),
      ...st.applications
        .filter((a) => a.day === day)
        .map((a) => ({
          id: a.id,
          text: st.options.find((o) => o.id === a.option_id)?.title ?? '',
          sub: `${st.problems.find((p) => p.id === a.problem_id)?.name ?? ''} · ${ru.problems.helped}`,
          option: true,
        })),
  ];
}

/** Вечерняя проверка (SPEC §3.4): ответ одним нажатием, при «Нет»/«Частично» — одна причина, потом итог дня. */
export function EveningDialog({ day }: { day: string }) {
  const st = useApp();
  const close = () => st.open(null);
  // Шаги фиксируются при открытии: ответы не должны перестраивать список на ходу.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const steps: Step[] = useMemo(() => daySteps(st, day), [day]);
  const answerOf = (id: string) => st.checks.find((c) => c.target_id === id && c.day === day);
  const firstOpen = steps.findIndex((s) => !isAnswered(st, s.id, day));
  const [i, setI] = useState(firstOpen < 0 ? steps.length : firstOpen);
  const [phase, setPhase] = useState<'answer' | 'reason' | 'other'>('answer');
  const [other, setOther] = useState('');
  const step = steps[i];
  const cur = step ? answerOf(step.id) : undefined;

  const next = () => {
    setPhase('answer');
    setOther('');
    setI((x) => x + 1);
  };

  async function pick(a: Answer) {
    if (!(await st.answer(step.id, day, a))) return;
    if (!step.option && (a === 'no' || a === 'partial')) setPhase('reason');
    else next();
  }

  async function count(n: number) {
    if (!(await st.count(step.id, day, n))) return;
    if (n < step.perDay!) setPhase('reason');
    else next();
  }

  async function reason(r: Reason) {
    if (r === 'other') return setPhase('other');
    if (await st.answer(step.id, day, cur?.answer ?? 'no', r)) next();
  }

  if (!step) return <Summary day={day} steps={steps} onClose={close} />;

  return (
    <Modal
      title={ru.evening.title(day)}
      onClose={close}
      footer={
        <>
          {i > 0 && (
            <Quiet className="-ml-2.5" onClick={() => (setPhase('answer'), setI(i - 1))}>
              ← {ru.evening.back}
            </Quiet>
          )}
          <span className="flex-1" />
          <Quiet onClick={next}>{ru.evening.skip}</Quiet>
        </>
      }
    >
      <div className="mb-6 flex gap-1.5" aria-hidden>
        {steps.map((s, k) => (
          <i key={s.id} className={`h-[3px] flex-1 rounded-full ${isAnswered(st, s.id, day) || k < i ? 'bg-accent' : 'bg-line'}`} />
        ))}
      </div>
      <div className="text-sm text-faint">{step.sub}</div>
      <p className="mt-1 mb-6 text-xl font-medium">{step.text}</p>

      {phase === 'answer' && step.perDay && (
        <>
          <div className="mb-3 text-muted">{ru.perDay.ask(step.perDay)}</div>
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: step.perDay + 1 }, (_, n) => (
              <Chip key={n} on={cur?.amount === n} className="h-[42px] min-w-[52px] justify-center px-4 text-base" onClick={() => void count(n)}>
                {n}
              </Chip>
            ))}
          </div>
        </>
      )}

      {phase === 'answer' && !step.perDay && (
        <div className="flex flex-wrap gap-2">
          {ANSWERS.map(([a, label]) => (
            <Chip key={a} on={cur?.answer === a} className="h-[42px] px-4 text-base" onClick={() => void pick(a)}>
              {step.option && a === 'na' ? ru.problems.notDone : label}
            </Chip>
          ))}
        </div>
      )}

      {phase === 'reason' && (
        <>
          <div className="mb-3 text-muted">{ru.evening.why}</div>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <Chip key={r} on={cur?.reason === r} onClick={() => void reason(r)}>
                {REASON_TEXT[r]}
              </Chip>
            ))}
          </div>
          <Act className="mt-4 text-sm" onClick={next}>
            {ru.evening.noReason}
          </Act>
        </>
      )}

      {phase === 'other' && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void st.answer(step.id, day, cur?.answer ?? 'no', 'other', other).then((ok) => ok && next());
          }}
        >
          <input autoFocus className={inputCls} value={other} placeholder={ru.evening.otherPlaceholder} onChange={(e) => setOther(e.target.value)} />
          <Primary type="submit">{ru.evening.next}</Primary>
        </form>
      )}
    </Modal>
  );
}

function Summary({ day, steps, onClose }: { day: string; steps: Step[]; onClose: () => void }) {
  return (
    <Modal title={ru.evening.summary} onClose={onClose} footer={<><span className="flex-1" /><Primary onClick={onClose}>{ru.evening.done}</Primary></>}>
      <DaySummary day={day} steps={steps} onLeave={onClose} />
    </Modal>
  );
}

/** Итог дня (§7.2): списком, не процентами; сравнение с тем же днём недели. */
export function DaySummary({ day, steps, onLeave, empty = ru.evening.nothing }: { day: string; steps: Step[]; onLeave?: () => void; empty?: string }) {
  const { checks, notes, go, slices, tasks } = useApp();
  // §7.2: сделанные дольки дня — тем же списком.
  const doneSlices = slices
    .filter((s) => s.done_day === day)
    .map((s) => {
      const t = tasks.find((x) => x.id === s.task_id);
      const one = slices.filter((x) => x.task_id === s.task_id).length === 1;
      return { id: s.id, text: one || !t ? (t?.title ?? s.title) : `${t.title}: ${s.title}` };
    });
  const mine = steps.map((s) => ({ s, c: checks.find((c) => c.target_id === s.id && c.day === day) }));
  // Применённый вариант — «сделано», даже если не помог (это данные для «помогло?», а не срыв).
  const done = mine.filter((x) => x.c && (x.c.answer === 'yes' || x.c.answer === 'partial' || (x.s.option && x.c.answer === 'no')));
  const missed = mine.filter((x) => x.c && x.c.answer === 'no' && !x.s.option);
  const cmp = weekdayComparison(checks, day);
  const inbox = notes.filter((n) => n.kind === 'inbox').length;
  return (
    <>
      {!done.length && !missed.length && !doneSlices.length && <p className="mb-4 text-muted">{steps.length ? ru.evening.noAnswers : empty}</p>}
      {(done.length > 0 || doneSlices.length > 0) && (
        <section className="mb-5">
          <div className="mb-1 text-sm font-semibold text-muted">{ru.evening.kept}</div>
          {done.map(({ s, c }) => (
            <div key={s.id} className="flex items-baseline gap-3 border-t border-line py-2.5 first:border-t-0">
              <i className="size-[5px] shrink-0 translate-y-[-2px] rounded-full bg-accent" />
              <span className="flex-1">{s.text}</span>
              {s.option ? (
                <span className="text-sm text-faint">{ru.evening.helped[c!.answer as 'yes' | 'partial' | 'no']}</span>
              ) : (
                c!.answer === 'partial' && <span className="text-sm text-faint">{ru.evening.partial}</span>
              )}
            </div>
          ))}
          {doneSlices.map((s) => (
            <div key={s.id} className="flex items-baseline gap-3 border-t border-line py-2.5 first:border-t-0">
              <i className="size-[5px] shrink-0 translate-y-[-2px] rounded-full bg-fruit" />
              <span className="flex-1">{s.text}</span>
            </div>
          ))}
        </section>
      )}
      {missed.length > 0 && (
        <section className="mb-5">
          <div className="mb-1 text-sm font-semibold text-muted">{ru.evening.missed}</div>
          {missed.map(({ s, c }) => (
            <div key={s.id} className="flex items-baseline gap-3 border-t border-line py-2.5 text-muted first:border-t-0">
              <span className="flex-1">{s.text}</span>
              {c!.reason && <span className="text-sm text-faint">{c!.reason === 'other' && c!.reason_text ? c!.reason_text : REASON_TEXT[c!.reason]}</span>}
            </div>
          ))}
        </section>
      )}
      <CarryLine day={day} />
      {cmp && <p className="mb-4">{cmp}</p>}
      {inbox > 0 && (
        <p className="text-muted">
          {ru.evening.inbox(inbox)}{' '}
          <Act
            onClick={() => {
              onLeave?.();
              go('inbox');
            }}
          >
            {ru.evening.sort}
          </Act>
        </p>
      )}
    </>
  );
}

/** Вечер (§16.2): несделанное из плана дня — первыми завтра. Не нажал — завтра предложение посчитается заново. */
function CarryLine({ day }: { day: string }) {
  const { todayPlan, todayCarry, slices, carryTo } = useApp();
  if (todayPlan?.day !== day) return null;
  const left = todayPlan.items.map((i) => i.id).filter((id) => slices.some((s) => s.id === id && !s.done_day));
  if (!left.length) return null;
  const tomorrow = addDays(day, 1);
  const done = todayCarry?.day === tomorrow;
  return (
    <p className="mb-4 text-muted">
      {ru.today.left(left.length)} {done ? <span className="text-faint">{ru.today.carriedLine}</span> : <Act onClick={() => void carryTo(tomorrow, left)}>{ru.today.carry}</Act>}
    </p>
  );
}
