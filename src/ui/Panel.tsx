import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { experimentDay, experiments, queue } from '../core/rules.ts';
import type { Rule } from '../db/grove.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Act, inputCls, Primary, Quiet, RuleIcon, ruleText, SectionHead } from './kit.tsx';
import { AutostartAsk, ChosenToday, EndedExperiment, ReviewLine, EveningCard, eveningState, eveningVisible, Intentions, Morning, TodayCounts, TodayTasks } from './Today.tsx';
import { TaskRow } from '../pages/TasksPage.tsx';
import { isDone } from '../core/plan.ts';
import { rhythmWeek } from '../core/checks.ts';
import { useToday } from './useToday.ts';

export function hotkeyLabel(hk: string): string {
  return hk.replaceAll('+', ' ');
}

function CaptureField() {
  const { addNote, hotkey } = useApp();
  const [text, setText] = useState('');
  return (
    <form
      className="relative"
      onSubmit={(e) => {
        e.preventDefault();
        void addNote(text).then((ok) => ok && setText(''));
      }}
    >
      <input className={`${inputCls} pr-32`} value={text} placeholder={ru.panel.capture} onChange={(e) => setText(e.target.value)} aria-label={ru.panel.capture} />
      <kbd className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-[5px] border border-line px-1.5 font-sans text-xs text-faint">
        {hotkeyLabel(hotkey)}
      </kbd>
    </form>
  );
}

function RuleRow({ r, sub }: { r: Rule; sub: string }) {
  const open = useApp((s) => s.open);
  return (
    <button
      type="button"
      onClick={() => open({ kind: 'rule', id: r.id })}
      className="flex min-h-14 w-full items-center gap-3 border-t border-line py-2.5 text-left first:border-t-0 hover:[&_.t]:text-accent"
    >
      <RuleIcon status={r.status} />
      <span className="min-w-0 flex-1">
        <span className="t line-clamp-2 font-medium">{ruleText(r)}</span>
        <span className="block text-sm text-muted">{sub}</span>
      </span>
    </button>
  );
}

function Group({ title, aside, rules, sub }: { title: string; aside?: string; rules: Rule[]; sub: (r: Rule, i: number) => string }) {
  if (!rules.length) return null;
  return (
    <section>
      <SectionHead title={title} aside={aside} />
      {rules.map((r, i) => (
        <RuleRow key={r.id} r={r} sub={sub(r, i)} />
      ))}
    </section>
  );
}

/** Правая панель главного экрана (DESIGN §6): быстрая запись и правила — всего дерева или выбранной ветки. */
export function Panel() {
  const st = useApp();
  const { rules, spheres, focus, maxExp, open, reminders } = st;
  const today = useToday();
  const ev = eveningState(st, today);
  // Одна основная кнопка на экран: вечером это «Начать», а «Новое правило» становится тихой.
  const evening = ev.total > 0 && eveningVisible(reminders.evening, new Date(), ev.answered > 0);
  const sphereName = (id: string) => spheres.find((s) => s.id === id)?.name ?? '';
  const day = (r: Rule) => {
    // Ритм (§16.3): прогресс недели важнее дня эксперимента.
    if (r.per_week) return ru.rhythm.week(rhythmWeek(r.id, st.checks, today), r.per_week);
    if (r.per_day && r.status === 'habit') return ru.perDay.of(st.checks.find((c) => c.target_id === r.id && c.day === today)?.amount ?? 0, r.per_day);
    const d = experimentDay(r, today);
    if (d != null && d > r.exp_days) return ru.rule.endedSub;
    return d == null ? '' : ru.panel.day(d, r.exp_days);
  };
  const join = (...xs: string[]) => xs.filter(Boolean).join(' · ');

  if (focus) {
    const mine = rules.filter((r) => r.sphere_id === focus);
    const archived = mine.filter((r) => r.status === 'archive');
    const sphereTasks = st.tasks.filter((t) => t.sphere_id === focus && !isDone(t.id, st.slices));
    return (
      <aside className="flex min-h-0 flex-col gap-6 overflow-y-auto bg-panel px-6 pt-6">
        <CaptureField />
        {mine.length === archived.length && !sphereTasks.length && <p className="text-muted">{ru.panel.sphereEmpty}</p>}
        <Group title={ru.panel.experiments} rules={experiments(mine)} sub={(r) => day(r)} />
        <Group title={ru.panel.habits} rules={mine.filter((r) => r.status === 'habit')} sub={() => ru.rule.status.habit} />
        <Group title={ru.panel.queue} rules={queue(mine)} sub={() => ru.rule.status.queue} />
        <Group title={ru.panel.ideas} rules={mine.filter((r) => r.status === 'idea')} sub={() => ru.rule.status.idea} />
        <Archive rules={archived} />
        <Aims sphereId={focus} />
        {sphereTasks.length > 0 && (
          <section>
            <SectionHead title={ru.tasks.sphereTasks} />
            {sphereTasks.map((t) => (
              <TaskRow key={t.id} t={t} today={today} sphere={false} />
            ))}
          </section>
        )}
        <div className="sticky bottom-0 -mx-6 mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line bg-panel px-6 pt-3 pb-5 [&>*]:whitespace-nowrap">
          <Primary onClick={() => open({ kind: 'rule', sphereId: focus })}>{ru.panel.addRule}</Primary>
          <Act onClick={() => open({ kind: 'task', sphereId: focus })}>{ru.tasks.add}</Act>
          <Act onClick={() => st.go('problem')}>{ru.problems.title}</Act>
        </div>
      </aside>
    );
  }

  const exps = experiments(rules);
  const q = queue(rules);
  return (
    <aside className="flex min-h-0 flex-col gap-6 overflow-y-auto bg-panel px-6 pt-6">
      <CaptureField />
      <AutostartAsk />
      <EndedExperiment today={today} />
      <ReviewLine today={today} />
      <Morning today={today} />
      {evening && <EveningCard today={today} />}
      <TodayTasks today={today} />
      <TodayCounts today={today} />
      <ChosenToday today={today} />
      <Intentions today={today} />
      <section>
        <SectionHead title={ru.panel.experiments} aside={ru.panel.of(exps.length, maxExp)} />
        {exps.length ? (
          exps.map((r) => <RuleRow key={r.id} r={r} sub={join(sphereName(r.sphere_id), day(r))} />)
        ) : (
          <p className="py-2 text-muted">
            {rules.length ? ru.panel.noExperiments : ru.panel.noRules}{' '}
            {!rules.length && <Act onClick={() => open({ kind: 'templates' })}>{ru.panel.fromTemplates}</Act>}
          </p>
        )}
      </section>
      <Group title={ru.panel.queue} rules={q} sub={(r, i) => join(sphereName(r.sphere_id), i === 0 ? ru.panel.next : '')} />
      <div className="sticky bottom-0 -mx-6 mt-auto border-t border-line bg-panel px-6 pt-3 pb-5">
        {evening ? (
          <Act onClick={() => open({ kind: 'rule' })}>+ {ru.panel.newRule}</Act>
        ) : (
          <Primary onClick={() => open({ kind: 'rule' })}>{ru.panel.newRule}</Primary>
        )}
      </div>
    </aside>
  );
}

function Archive({ rules }: { rules: Rule[] }) {
  const [shown, setShown] = useState(false);
  if (!rules.length) return null;
  return (
    <section>
      <button type="button" className="mb-1 text-sm font-semibold text-muted hover:text-fg" aria-expanded={shown} onClick={() => setShown(!shown)}>
        {ru.panel.archive(rules.length)}
      </button>
      {shown && rules.map((r) => <RuleRow key={r.id} r={r} sub={`v${r.version}`} />)}
    </section>
  );
}

/** Ориентиры направления (§16.3): до двух, без задач; цели привязываются в диалоге цели. */
function Aims({ sphereId }: { sphereId: string }) {
  const { aims, addAim, renameAim, deleteAim } = useApp();
  const [text, setText] = useState('');
  const mine = aims.filter((a) => a.sphere_id === sphereId);
  return (
    <section>
      <SectionHead title={ru.aims.title} />
      {mine.map((a) => (
        <div key={a.id} className="group flex min-h-11 items-center gap-2 border-t border-line first:border-t-0">
          <input
            key={a.title}
            className="min-w-0 flex-1 rounded-lg bg-transparent py-2 text-fg focus:outline-none"
            defaultValue={a.title}
            aria-label={ru.aims.title}
            onBlur={(e) => e.target.value.trim() !== a.title && void renameAim(a.id, e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          <Quiet className="h-8 px-1.5 opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={ru.inbox.delete} title={ru.inbox.delete} onClick={() => void deleteAim(a.id)}>
            <Trash2 size={14} strokeWidth={1.5} />
          </Quiet>
        </div>
      ))}
      {mine.length < 2 ? (
        <form
          className="mt-1"
          onSubmit={(e) => {
            e.preventDefault();
            void addAim(sphereId, text).then(() => setText(''));
          }}
        >
          <input className={`${inputCls} !h-10`} value={text} placeholder={ru.aims.placeholder} aria-label={ru.aims.add} onChange={(e) => setText(e.target.value)} />
        </form>
      ) : null}
      {!mine.length && <p className="mt-1.5 text-sm text-faint">{ru.aims.hint}</p>}
    </section>
  );
}
