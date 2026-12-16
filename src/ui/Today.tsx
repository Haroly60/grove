// Утро и вечер в правой панели (SPEC §3.2, §3.4): подсказка дня, намерения, карточка вечерней проверки.
import { useEffect, useMemo, useState } from 'react';
import { isTauri } from '../db/tauri.ts';
import { Minus, Plus, X } from 'lucide-react';
import { addDays, dueRules, experimentResult, morningHint } from '../core/checks.ts';
import { resultText } from './RuleDialog.tsx';
import { reviewDue } from '../core/review.ts';
import { sliceMinutes, fmtMin } from '../core/plan.ts';
import { suggestToday } from '../core/today.ts';
import { rhythmDaily } from '../core/budget.ts';

const fmtDayShort = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}`;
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
/** Отмечено ли за день. Привычка с количеством, набранная не до конца днём («+1»), — ещё нет: вечером спросим итог. */
export function isAnswered(st: ReturnType<typeof useApp.getState>, id: string, day: string): boolean {
  const c = st.checks.find((x) => x.target_id === id && x.day === day);
  if (!c) return false;
  const per = st.rules.find((r) => r.id === id)?.per_day;
  return !per || c.amount == null || c.amount >= per || !!c.reason;
}

export function eveningState(st: ReturnType<typeof useApp.getState>, day: string) {
  const ids = [
    ...dueRules(st.rules, st.checks, day).map((r) => r.id),
    ...st.intentions.filter((i) => i.day === day).map((i) => i.id),
    ...st.applications.filter((a) => a.day === day).map((a) => a.id),
  ];
  const answered = ids.filter((id) => isAnswered(st, id, day)).length;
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
  // Срочные задачи подсказка утра больше не называет: их показывает «Сегодня» с причиной (§16.2).
  const hint = morningHint({ today, spheres: st.spheres, rules: st.rules, checks: st.checks, tasks: [], inboxCount: inbox, skipped: st.skips });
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

/**
 * «Сегодня» (SPEC §16.2): предложение на свободное время закрепляется при первом показе за день;
 * убрать (×) и взять из «Можно ещё» — руками, планировщик выбранное больше не переставляет.
 */
export function TodayTasks({ today }: { today: string }) {
  const st = useApp();
  const [more, setMore] = useState(false);
  const tp = st.todayPlan?.day === today ? st.todayPlan : null;
  const carry = st.todayCarry?.day === today ? st.todayCarry.ids : undefined;
  const sug = useMemo(
    () => suggestToday({ tasks: st.tasks, slices: st.slices, cap: st.cap, today, spheres: st.spheres, sphereMin: st.budget?.sphereMin, carry, removed: tp?.removed, rest: st.budget?.rest }),
    [st.tasks, st.slices, st.cap, today, st.spheres, st.budget, carry, tp?.removed],
  );
  const fresh = useMemo(() => sug.items.map((i) => ({ id: i.sliceId, reason: i.reason, ...(i.restAfter ? { rest: i.restAfter } : {}) })), [sug]);
  const { setTodayPlan } = st;
  const rhythms = rhythmDaily(st.rules);
  useEffect(() => {
    if (!tp && fresh.length) void setTodayPlan({ day: today, items: fresh, removed: [] });
  }, [tp, fresh, today, setTodayPlan]);

  if (!st.tasks.length)
    return (
      <p className="text-muted">
        {ru.tasks.todayEmpty} <Act onClick={() => st.open({ kind: 'task' })}>{ru.tasks.add}</Act>
      </p>
    );
  const items = tp ? tp.items : fresh;
  const inPlan = new Set(items.map((i) => i.id));
  // Отмеченные сегодня вне плана (из диалога цели) — тоже здесь, чтобы снять отметку.
  const extra = st.slices.filter((s) => s.done_day === today && !inPlan.has(s.id)).map((s) => ({ id: s.id, reason: '', rest: undefined as number | undefined }));
  const rows = [...items, ...extra]
    .map((i) => ({ ...i, s: st.slices.find((x) => x.id === i.id) }))
    .filter((r) => r.s && (!r.s.done_day || r.s.done_day === today));
  const minsOf = (sliceId: string) => {
    const s = st.slices.find((x) => x.id === sliceId)!;
    const t = st.tasks.find((x) => x.id === s.task_id)!;
    return sliceMinutes(t, st.slices.filter((x) => x.task_id === t.id)).get(sliceId) ?? 0;
  };
  const planned = rows.reduce((a, r) => a + minsOf(r.id), 0);
  const extraMore = sug.more.filter((m) => !inPlan.has(m.sliceId));
  const plan0 = tp ?? { day: today, items: fresh, removed: [] };
  const remove = (id: string) => void setTodayPlan({ ...plan0, items: plan0.items.filter((i) => i.id !== id), removed: [...plan0.removed, id] });
  const add = (id: string, reason: string) => void setTodayPlan({ ...plan0, items: [...plan0.items, { id, reason }], removed: plan0.removed.filter((x) => x !== id) });
  if (!rows.length && !extraMore.length && !sug.short.length) return null;
  return (
    <section>
      <SectionHead title={ru.today.title} aside={ru.today.of(fmtMin(planned), fmtMin(sug.cap))} />
      {rhythms > 0 && <p className="pb-1 text-sm text-faint">{ru.today.rhythms(fmtMin(rhythms))}</p>}
      {sug.short.slice(0, 2).map((x) => (
        <p key={x.taskId} className="flex gap-2.5 py-1.5 text-sm text-muted">
          <i className="mt-2 size-1.5 shrink-0 rounded-full bg-fruit" />
          <span>
            {ru.today.short(x.title, fmtMin(x.lack), fmtDayShort(x.due))} <Act onClick={() => st.open({ kind: 'task', id: x.taskId })}>{ru.today.change}</Act>
          </span>
        </p>
      ))}
      {!rows.length && <p className="py-2 text-muted">{ru.today.nothing}</p>}
      {rows.map(({ id, s, reason, rest }) => {
        const t = st.tasks.find((x) => x.id === s!.task_id)!;
        const one = st.slices.filter((x) => x.task_id === t.id).length === 1;
        return (
          <div key={id}>
            <div className="group flex items-start gap-2.5 border-t border-line py-2 first:border-t-0">
              <span className="mt-0.5">
                <CheckDot on={!!s!.done_day} label={`${t.title}: ${s!.title}`} onToggle={() => void st.toggleSlice(id, s!.done_day ? null : today)} />
              </span>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => st.open({ kind: 'task', id: t.id })}>
                <span className={`block ${s!.done_day ? 'text-faint line-through' : ''}`}>{one ? t.title : s!.title}</span>
                <span className="block text-sm text-pretty text-faint">{one ? reason : reason ? `${t.title} · ${reason}` : t.title}</span>
              </button>
              <span className="mt-0.5 text-sm text-faint tabular-nums">{fmtMin(minsOf(id))}</span>
              {!s!.done_day && reason && (
                <Quiet className="-mr-1.5 h-6 px-1 opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={ru.today.remove} title={ru.today.remove} onClick={() => remove(id)}>
                  <X size={14} strokeWidth={1.5} />
                </Quiet>
              )}
            </div>
            {rest && !s!.done_day ? <p className="pb-2 pl-[34px] text-sm text-faint">{ru.today.rest(fmtMin(rest))}</p> : null}
          </div>
        );
      })}
      {extraMore.length > 0 && (
        <div className="mt-1">
          <button type="button" className="text-sm text-muted hover:text-fg" aria-expanded={more} onClick={() => setMore(!more)}>
            {ru.today.more(extraMore.length)}
          </button>
          {more &&
            extraMore.map((m) => {
              const t = st.tasks.find((x) => x.id === m.taskId)!;
              const s = st.slices.find((x) => x.id === m.sliceId)!;
              const one = st.slices.filter((x) => x.task_id === t.id).length === 1;
              return (
                <div key={m.sliceId} className="flex items-start gap-2.5 border-t border-line py-2 first:mt-1">
                  <div className="min-w-0 flex-1">
                    <span className="block text-muted">{one ? t.title : s.title}</span>
                    <span className="block text-sm text-pretty text-faint">{one ? m.reason : `${t.title} · ${m.reason}`}</span>
                  </div>
                  <span className="mt-0.5 text-sm text-faint tabular-nums">{fmtMin(m.min)}</span>
                  <Act className="mt-0.5 text-sm" onClick={() => add(m.sliceId, m.reason)}>
                    {ru.today.take}
                  </Act>
                </div>
              );
            })}
        </div>
      )}
    </section>
  );
}

/** Выбранные сегодня варианты против проблем — «в плане дня» (§5.3), вечером спросим «помогло?». */
/** Привычки с количеством («3 стакана воды»): отметка в течение дня — «+1», без вечернего вопроса. */
export function TodayCounts({ today }: { today: string }) {
  const st = useApp();
  const list = st.rules.filter((r) => r.per_day && (r.status === 'experiment' || r.status === 'habit') && (!r.exp_start || r.exp_start <= today));
  if (!list.length) return null;
  const amount = (id: string) => st.checks.find((c) => c.target_id === id && c.day === today)?.amount ?? 0;
  return (
    <section>
      <SectionHead title={ru.perDay.today} />
      {list.map((r) => {
        const n = amount(r.id);
        const full = n >= r.per_day!;
        return (
          <div key={r.id} className="flex min-h-12 items-center gap-2 border-t border-line py-1.5 first:border-t-0">
            <span className="min-w-0 flex-1">
              <span className="block truncate">{r.then_text}</span>
              <span className={`text-sm ${full ? 'text-accent' : 'text-muted'}`}>{ru.perDay.of(n, r.per_day!)}</span>
            </span>
            <span className="flex gap-1" aria-hidden>
              {Array.from({ length: r.per_day! }, (_, i) => (
                <i key={i} className={`size-2 rounded-full ${i < n ? 'bg-accent' : 'bg-line'}`} />
              ))}
            </span>
            {n > 0 && (
              <Quiet className="size-9 px-0" aria-label={ru.perDay.minus} title={ru.perDay.minus} onClick={() => void st.count(r.id, today, n - 1)}>
                <Minus size={16} strokeWidth={1.5} />
              </Quiet>
            )}
            <Quiet className="size-9 px-0" aria-label={ru.perDay.plus} title={ru.perDay.plus} onClick={() => void st.count(r.id, today, n + 1)}>
              <Plus size={16} strokeWidth={1.5} />
            </Quiet>
          </div>
        );
      })}
    </section>
  );
}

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
