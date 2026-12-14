// Утро и вечер в правой панели (SPEC §3.2, §3.4): подсказка дня, намерения, карточка вечерней проверки.
import { useEffect, useState } from 'react';
import { isTauri } from '../db/tauri.ts';
import { X } from 'lucide-react';
import { addDays, dueRules, experimentResult, morningHint } from '../core/checks.ts';
import { resultText } from './RuleDialog.tsx';
import { reviewDue } from '../core/review.ts';
import { isDone, plan, sliceMinutes, fmtMin, todayTasks } from '../core/plan.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Act, CheckDot, inputCls, Primary, Quiet, SectionHead } from './kit.tsx';

function Line({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5 text-muted">
      <i className="mt-[9px] size-1.5 shrink-0 rounded-full bg-accent" />
      <div>{children}</div>
    </div>
  );
}

/** Сколько пунктов вечером и сколько уже отмечено. */
export function eveningState(st: ReturnType<typeof useApp.getState>, day: string) {
  const ids = [
    ...dueRules(st.rules, st.checks, day).map((r) => r.id),
    ...st.intentions.filter((i) => i.day === day).map((i) => i.id),
    ...st.applications.filter((a) => a.day === day).map((a) => a.id),
  ];
  const answered = ids.filter((id) => st.checks.some((c) => c.target_id === id && c.day === day)).length;
  return { total: ids.length, answered };
}

/** Вечерняя карточка видна за 3 часа до времени вечера, после полуночи (день ещё не кончился) или если уже начали отмечать. */
export function eveningVisible(evening: string, now: Date, started: boolean): boolean {
  const [h, m] = evening.split(':').map(Number);
  const t = now.getHours() * 60 + now.getMinutes();
  return started || t >= h * 60 + m - 180 || now.getHours() < 4;
}

export function Morning({ today }: { today: string }) {
  const st = useApp();
  const y = addDays(today, -1);
  const yState = eveningState(st, y);
  const inbox = st.notes.filter((n) => n.kind === 'inbox').length;

  // §13: пропущенный вечер — утром предложение отметить вчера; позже день считается «без данных».
  if (yState.total > 0 && yState.answered === 0 && !st.skips[`yesterday:${y}`]) {
    return (
      <Line>
        {ru.evening.yesterday} <Act onClick={() => st.open({ kind: 'evening', day: y })}>{ru.evening.yesterdayAct}</Act>{' '}
        <Quiet className="h-auto px-1 text-sm" onClick={() => void st.skipHint(`yesterday:${y}`)}>
          {ru.morning.skip}
        </Quiet>
      </Line>
    );
  }
  // Отложенное «на завтра утро» напоминается в тот день; не открыл — дальше не преследует.
  const later = st.problemLater && st.problemLater.day === today ? st.problems.find((p) => p.id === st.problemLater!.problemId) : undefined;
  if (later)
    return (
      <Line>
        {ru.problems.later(later.name)} <Act onClick={() => st.go('problem')}>{ru.problems.open}</Act>
      </Line>
    );
  if (st.dayFocus?.day === today) {
    const s = st.spheres.find((x) => x.id === st.dayFocus!.sphereId);
    if (s) return <Line>{ru.morning.focused(s.name)}</Line>;
  }
  const tasks = st.tasks
    .filter((t) => !isDone(t.id, st.slices))
    .map((t) => ({ id: t.id, name: t.title, personal_due: t.personal_due, startedSlices: st.slices.filter((s) => s.task_id === t.id && s.done_day).length }));
  const hint = morningHint({ today, spheres: st.spheres, rules: st.rules, checks: st.checks, tasks, inboxCount: inbox, skipped: st.skips });
  if (!hint) return null;
  const act =
    hint.kind === 'sphere' ? (
      <Act onClick={() => void st.focusDay(hint.sphereId)}>{ru.morning.focus}</Act>
    ) : hint.kind === 'rule' ? (
      <Act onClick={() => st.open({ kind: 'rule', id: hint.ruleId })}>{ru.morning.open}</Act>
    ) : hint.kind === 'task' ? (
      <Act onClick={() => st.open({ kind: 'task', id: hint.taskId })}>{ru.morning.firstStep}</Act>
    ) : hint.kind === 'inbox' ? (
      <Act onClick={() => st.go('inbox')}>{ru.morning.sortInbox}</Act>
    ) : null;
  return (
    <Line>
      {hint.text} {act}{' '}
      <Quiet className="h-auto px-1 text-sm" onClick={() => void st.skipHint(hint.key)}>
        {ru.morning.skip}
      </Quiet>
    </Line>
  );
}

export function Intentions({ today }: { today: string }) {
  const { intentions, addIntention, removeIntention } = useApp();
  const [text, setText] = useState('');
  const mine = intentions.filter((i) => i.day === today);
  return (
    <section>
      <SectionHead title={ru.morning.intentions} aside={mine.length ? undefined : ru.morning.intentionsHint} />
      {mine.map((i) => (
        <div key={i.id} className="group flex min-h-11 items-center gap-3 border-t border-line first:border-t-0">
          <span className="flex-1">{i.text}</span>
          <Quiet className="h-8 px-1.5 opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={ru.inbox.delete} onClick={() => void removeIntention(i.id)}>
            <X size={16} strokeWidth={1.5} />
          </Quiet>
        </div>
      ))}
      {mine.length < 3 && (
        <form
          className="mt-1"
          onSubmit={(e) => {
            e.preventDefault();
            void addIntention(text, today).then(() => setText(''));
          }}
        >
          <input className={`${inputCls} h-10`} value={text} placeholder={ru.morning.intentionPlaceholder} onChange={(e) => setText(e.target.value)} />
        </form>
      )}
    </section>
  );
}

export function EveningCard({ today }: { today: string }) {
  const st = useApp();
  const { total, answered } = eveningState(st, today);
  if (!total) return null;
  const left = total - answered;
  return (
    <div className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4">
      <div className="flex-1">
        <div className="font-semibold">{ru.evening.card}</div>
        <div className="text-sm text-muted">{left ? ru.evening.cardSub(left) : ru.evening.cardDone}</div>
      </div>
      {left ? (
        <Primary onClick={() => st.open({ kind: 'evening', day: today })}>{ru.evening.start}</Primary>
      ) : (
        <Act onClick={() => st.open({ kind: 'evening', day: today })}>{ru.evening.summary}</Act>
      )}
    </div>
  );
}

/** §10: автозапуск включается при первом запуске — только с согласия, один раз спрашиваем. */
export function AutostartAsk() {
  const st = useApp();
  const [asked, setAsked] = useState<boolean | null>(null);
  useEffect(() => {
    if (!isTauri() || !st.grove) return;
    void st.grove.getMeta('autostart_asked').then((v) => setAsked(!!v));
  }, [st.grove]);
  if (asked !== false) return null;
  const answer = async (yes: boolean) => {
    setAsked(true);
    try {
      if (yes) await (await import('@tauri-apps/plugin-autostart')).enable();
      await st.grove!.setMeta('autostart_asked', '1');
    } catch (e) {
      st.say(ru.errors.save(String(e)));
    }
  };
  return (
    <Line>
      {ru.reminders.ask} <Act onClick={() => void answer(true)}>{ru.reminders.on}</Act>{' '}
      <Quiet className="h-auto px-1 text-sm" onClick={() => void answer(false)}>
        {ru.reminders.off}
      </Quiet>
    </Line>
  );
}

/** «Собрать сегодня» (DESIGN §6, SPEC §3.2): до трёх дел из плана, их шаги на сегодня — отметка одним нажатием. */
export function TodayTasks({ today }: { today: string }) {
  const st = useApp();
  const p = plan(st.tasks, st.slices, st.capacity, today);
  // Дела дня по плану + те, где сегодня уже что-то отмечено (чтобы можно было снять отметку).
  const doneToday = st.slices.filter((s) => s.done_day === today).map((s) => s.task_id);
  const ids = [...new Set([...todayTasks(p, today), ...doneToday])].slice(0, 3);
  if (!st.tasks.length)
    return (
      <p className="text-muted">
        {ru.tasks.todayEmpty} <Act onClick={() => st.open({ kind: 'task' })}>{ru.tasks.add}</Act>
      </p>
    );
  if (!ids.length) return null;
  const planned = new Set(p.days[0]?.items.map((i) => i.sliceId));
  return (
    <section>
      <SectionHead title={ru.tasks.today} aside={p.days[0] ? ru.tasks.loadOf(fmtMin(p.days[0].load), fmtMin(p.days[0].cap)) : undefined} />
      {ids.map((id) => {
        const t = st.tasks.find((x) => x.id === id)!;
        const mine = st.slices.filter((s) => s.task_id === id);
        const mins = sliceMinutes(t, mine);
        const rows = mine.filter((s) => planned.has(s.id) || s.done_day === today);
        return (
          <div key={id} className="border-t border-line py-2 first:border-t-0">
            <button className="text-left font-medium hover:text-accent" onClick={() => st.open({ kind: 'task', id })}>
              {t.title}
            </button>
            {rows.map((s) => (
              <div key={s.id} className="mt-1.5 flex items-center gap-2.5 text-muted">
                <CheckDot on={!!s.done_day} label={`${t.title}: ${s.title}`} onToggle={() => void st.toggleSlice(s.id, s.done_day ? null : today)} />
                <span className={`flex-1 ${s.done_day ? 'text-faint line-through' : ''}`}>{mine.length > 1 ? s.title : ru.tasks.oneStep}</span>
                <span className="text-sm text-faint">{fmtMin(mins.get(s.id) ?? 0)}</span>
              </div>
            ))}
          </div>
        );
      })}
    </section>
  );
}

/** Выбранные сегодня варианты против проблем — «в плане дня» (§5.3), вечером спросим «помогло?». */
export function ChosenToday({ today }: { today: string }) {
  const { applications, options, checks, go } = useApp();
  // Уже ответили «помогло?» — обещание «вечером спрошу» выполнено, строка больше не нужна.
  const titles = applications
    .filter((a) => a.day === today && !checks.some((c) => c.target_id === a.id && c.day === today)).map((a) => options.find((o) => o.id === a.option_id)?.title ?? '').filter(Boolean);
  if (!titles.length) return null;
  return (
    <Line>
      {ru.problems.today(titles)} <Act onClick={() => go('problem')}>{ru.problems.open}</Act>
    </Line>
  );
}

/** Закончившийся эксперимент (§4.2): итог одной строкой и переход к решению. */
export function EndedExperiment({ today }: { today: string }) {
  const { rules, checks, open } = useApp();
  for (const r of rules) {
    if (r.status !== 'experiment') continue;
    const res = experimentResult(r, checks, today);
    if (!res?.ended) continue;
    return (
      <Line>
        {ru.rule.endedLine(r.then_text, resultText(res))} <Act onClick={() => open({ kind: 'rule', id: r.id })}>{ru.rule.decide}</Act>
      </Line>
    );
  }
  return null;
}

/** §3.5: в день обзора (и на следующий, если не сделан) — одна строка. */
export function ReviewLine({ today }: { today: string }) {
  const { reviewDay, reviewDone, open } = useApp();
  const due = reviewDue(today, reviewDay, reviewDone);
  if (!due) return null;
  return (
    <Line>
      {due === today ? ru.review.line : ru.review.lineLate} <Act onClick={() => open({ kind: 'review', day: today })}>{ru.review.start}</Act>
    </Line>
  );
}
