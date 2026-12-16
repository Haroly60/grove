// «Что-то мешает» (SPEC §5, DESIGN §7): проблема → контекст → «Лучше всего сейчас» с причинами,
// остальные варианты списком, неподходящие серым с причиной.
import { useMemo, useState } from 'react';
import { ChevronRight, Plus, X } from 'lucide-react';
import type { OptionRow } from '../db/grove.ts';
import { addDays } from '../core/checks.ts';
import { fmtMin, plan } from '../core/plan.ts';
import { historyOf, minutesToBed, nothingFits, rankOptions, type Context, type Effect, type Energy, type OptionLike, type Ranked } from '../core/scoring.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Act, Chip, Primary, Quiet, SectionHead, TimeField } from '../ui/kit.tsx';
import { useToday } from '../ui/useToday.ts';

/** Контекст §5.2 из данных приложения. */
export function useProblemContext(energy: Energy): Context {
  const { tasks, slices, cap: capacity, bedtime } = useApp();
  const today = useToday();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const toBedMin = minutesToBed(nowMin, bedtime);
  return useMemo(() => {
    const tomorrow = addDays(today, 1);
    const urgentIds = new Set(tasks.filter((t) => t.personal_due && t.personal_due <= tomorrow).map((t) => t.id));
    // Свободно = до отбоя минус оставшееся на сегодня по делам со сроком сегодня/завтра.
    const p = plan(tasks, slices, capacity, today);
    const busy = (p.days[0]?.items ?? []).filter((i) => urgentIds.has(i.taskId)).reduce((a, i) => a + i.min, 0);
    const urgent = tasks
      .filter((t) => urgentIds.has(t.id) && slices.some((s) => s.task_id === t.id && !s.done_day))
      .sort((a, b) => (a.personal_due! < b.personal_due! ? -1 : 1))
      .map((t) => ({ title: t.title, due: (t.personal_due! <= today ? 'сегодня' : 'завтра') as 'сегодня' | 'завтра' }));
    return { nowMin, toBedMin, freeMin: Math.max(0, toBedMin - busy), energy, urgent };
    // nowMin меняется каждую минуту — пересчитываем вместе с данными, этого достаточно.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, slices, capacity, today, energy, toBedMin]);
}

function Option({ r, onPick, chosen }: { r: Ranked; onPick: () => void; chosen: boolean }) {
  return (
    <div className={`flex min-h-14 items-center gap-4 border-t border-line py-2.5 first:border-t-0 ${r.fits ? '' : 'text-faint'}`}>
      <div className="min-w-0 flex-1">
        <div className={r.fits ? 'font-medium' : ''}>{r.option.title}</div>
        <div className={`text-sm ${r.fits ? 'text-muted' : 'text-faint'}`}>{r.reasons.join(' · ')}</div>
      </div>
      <span className="shrink-0 text-sm text-faint">{fmtMin(r.option.duration_min)}</span>
      {r.fits && (chosen ? <span className="w-[68px] shrink-0 text-right text-sm text-accent">{ru.problems.chosen}</span> : <Act className="w-[68px] shrink-0 text-right" onClick={onPick}>{ru.problems.pick}</Act>)}
    </div>
  );
}

const EFFECTS: Effect[] = ['restores', 'closes_task', 'protects_sleep', 'reduces_load'];
const input = 'h-10 rounded-lg border border-line bg-surface px-3 outline-none focus:border-accent';

/** Строка, которая сохраняется по Enter и при уходе из поля. */
function Line({ value, onSave, className = '', placeholder, label }: { value: string; onSave: (v: string) => void; className?: string; placeholder?: string; label: string }) {
  const [v, setV] = useState(value);
  const commit = () => v.trim() && v.trim() !== value && onSave(v);
  return (
    <input
      aria-label={label}
      className={`${input} ${className}`}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
    />
  );
}

function OptionEdit({ o }: { o: OptionRow }) {
  const st = useApp();
  const effects = o.effects ? (o.effects.split(',') as Effect[]) : [];
  const ch = (f: Parameters<typeof st.changeOption>[1]) => void st.changeOption(o.id, f);
  const e = ru.problems.edit;
  return (
    <div className="border-t border-line py-4 first:border-t-0">
      <div className="flex items-center gap-2">
        <Line key={o.title} label={ru.problems.edit.options} className="min-w-0 flex-1 font-medium" value={o.title} onSave={(title) => ch({ title })} />
        <Quiet className="px-2" aria-label={e.removeOption} title={e.removeOption} onClick={() => void st.deleteOption(o.id)}>
          <X size={16} strokeWidth={1.5} />
        </Quiet>
      </div>
      <div className="mt-3 grid grid-cols-[110px_1fr] items-center gap-x-3 gap-y-2.5 text-sm">
        <span className="text-muted">{e.duration}</span>
        <TimeField small label={e.duration} className="w-36" value={o.duration_min} onChange={(v) => v && ch({ duration_min: v })} />
        <span className="text-muted">{e.energy}</span>
        <span className="flex gap-2">
          {(['low', 'mid', 'high'] as const).map((x) => (
            <Chip key={x} on={o.energy === x} className="h-8 px-3 text-sm" onClick={() => ch({ energy: x })}>
              {ru.problems.energyLevels[x]}
            </Chip>
          ))}
        </span>
        <span className="text-muted">{e.until}</span>
        <span className="flex items-center gap-3">
          <input type="time" aria-label={e.until} className={`${input} h-8 w-28`} value={o.window_to ?? ''} onChange={(ev) => ch({ window_to: ev.target.value || null })} />
          <span className="text-faint">{e.untilHint}</span>
        </span>
        <span className="text-muted">{e.effects}</span>
        <span className="flex flex-wrap gap-2">
          {EFFECTS.map((x) => (
            <Chip key={x} on={effects.includes(x)} className="h-8 px-3 text-sm" onClick={() => ch({ effects: (effects.includes(x) ? effects.filter((y) => y !== x) : [...effects, x]).join(',') })}>
              {e.effectNames[x]}
            </Chip>
          ))}
        </span>
        <span className="text-muted">{e.cost}</span>
        <span className="flex flex-wrap gap-2">
          {e.costNames.map((n, i) => (
            <Chip key={n} on={o.cost === i} className="h-8 px-3 text-sm" onClick={() => ch({ cost: i })}>
              {n}
            </Chip>
          ))}
        </span>
      </div>
    </div>
  );
}

function ProblemEdit({ problemId, onDone, onDeleted }: { problemId: string; onDone: () => void; onDeleted: () => void }) {
  const st = useApp();
  const p = st.problems.find((x) => x.id === problemId)!;
  const opts = st.options.filter((o) => o.problem_id === problemId);
  const [nw, setNw] = useState('');
  const e = ru.problems.edit;
  return (
    <>
      <div className="mb-6 flex items-center gap-3">
        <Line key={p.name} label={e.name} className="min-w-0 flex-1 text-xl font-semibold" value={p.name} onSave={(name) => void st.changeProblem(p.id, { name })} />
        <Primary onClick={onDone}>{e.done}</Primary>
      </div>
      <div className="mb-8 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm text-muted">{e.sphere}</span>
        <Chip on={!p.sphere_id} className="h-8 px-3 text-sm" onClick={() => void st.changeProblem(p.id, { sphere_id: null })}>
          {e.noSphere}
        </Chip>
        {st.spheres.map((s) => (
          <Chip key={s.id} on={p.sphere_id === s.id} className="h-8 px-3 text-sm" onClick={() => void st.changeProblem(p.id, { sphere_id: s.id })}>
            {s.name}
          </Chip>
        ))}
      </div>
      <SectionHead title={e.options} />
      {!opts.length && <p className="py-3 text-muted">{e.empty}</p>}
      {opts.map((o) => (
        <OptionEdit key={o.id} o={o} />
      ))}
      <div className="flex items-center gap-2 border-t border-line pt-4">
        <input
          aria-label={e.optionPlaceholder}
          className={`${input} min-w-0 flex-1`}
          placeholder={e.optionPlaceholder}
          value={nw}
          onChange={(ev) => setNw(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === 'Enter' && nw.trim()) {
              void st.addOption(p.id, nw);
              setNw('');
            }
          }}
        />
        <Quiet className="px-2" aria-label={e.optionPlaceholder} disabled={!nw.trim()} onClick={() => (void st.addOption(p.id, nw), setNw(''))}>
          <Plus size={16} strokeWidth={1.5} />
        </Quiet>
      </div>
      <Quiet danger className="mt-8 -ml-2.5" onClick={() => (void st.deleteProblem(p.id), onDeleted())}>
        {e.remove}
      </Quiet>
    </>
  );
}

function ProblemView({ problemId, onBack, editing, setEditing }: { problemId: string; onBack: () => void; editing: boolean; setEditing: (v: boolean) => void }) {
  const st = useApp();
  const today = useToday();
  const [energy, setEnergy] = useState<Energy>('mid');
  const ctx = useProblemContext(energy);
  const problem = st.problems.find((p) => p.id === problemId)!;
  const opts: OptionLike[] = st.options
    .filter((o) => o.problem_id === problemId)
    .map((o) => ({ ...o, effects: o.effects ? (o.effects.split(',') as Effect[]) : [] }));
  const history = useMemo(() => historyOf(st.applications, st.checks), [st.applications, st.checks]);
  const ranked = rankOptions(opts, ctx, history);
  const none = nothingFits(ranked, ctx);
  const top = ranked.filter((r) => r.mark);
  const rest = ranked.filter((r) => !r.mark);
  const chosenToday = new Set(st.applications.filter((a) => a.day === today && a.problem_id === problemId).map((a) => a.option_id));

  async function pick(r: Ranked) {
    if (await st.chooseOption(problemId, r.option.id)) {
      const app = useApp.getState().applications.find((a) => a.option_id === r.option.id && a.day === today);
      st.say(ru.problems.picked(r.option.title), app ? () => st.cancelApplication(app.id) : undefined);
    }
  }

  const tags = [
    ru.problems.toBed(fmtMin(Math.max(0, ctx.toBedMin)), st.bedtime),
    ctx.freeMin < ctx.toBedMin ? ru.problems.free(fmtMin(ctx.freeMin)) : '',
    ctx.urgent[0] ? ru.problems.urgent(ctx.urgent[0].title, ctx.urgent[0].due) : '',
  ].filter(Boolean);

  if (editing)
    return (
      <>
        <Quiet className="-ml-2.5 mb-2" onClick={onBack}>
          ← {ru.problems.all}
        </Quiet>
        <ProblemEdit problemId={problemId} onDone={() => setEditing(false)} onDeleted={onBack} />
      </>
    );

  return (
    <>
      <Quiet className="-ml-2.5 mb-2" onClick={onBack}>
        ← {ru.problems.all}
      </Quiet>
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-[-0.01em]">{problem.name}</h1>
        <Quiet onClick={() => setEditing(true)}>{ru.problems.edit.open}</Quiet>
      </div>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {tags.map((t) => (
          <span key={t} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-sm text-muted">
            {t}
          </span>
        ))}
        <span className="ml-2 text-sm text-muted">{ru.problems.energy}</span>
        {(['low', 'mid', 'high'] as const).map((e) => (
          <Chip key={e} on={energy === e} className="h-8 px-3 text-sm" onClick={() => setEnergy(e)}>
            {ru.problems.energyLevels[e]}
          </Chip>
        ))}
      </div>

      {none ? (
        <div className="mb-8 rounded-[14px] bg-surface p-5">
          <p className="mb-4">{none}</p>
          <Primary
            onClick={() => {
              void st.deferProblem(problemId);
              st.say(ru.problems.deferred);
              onBack();
            }}
          >
            {ru.problems.defer}
          </Primary>
        </div>
      ) : (
        top.length > 0 && (
          <div className="mb-8 rounded-[14px] bg-accent-soft p-5">
            <div className="mb-2 text-sm font-semibold text-accent">{top[0].mark === 'best' ? ru.problems.best : ru.problems.both}</div>
            {top.map((r, i) => (
              <div key={r.option.id} className={`flex items-center gap-4 ${i ? 'mt-4 border-t border-accent/20 pt-4' : ''}`}>
                <div className="min-w-0 flex-1">
                  <div className="text-xl font-semibold">{r.option.title}</div>
                  <div className="mt-1 text-muted">{[fmtMin(r.option.duration_min), ...r.reasons].join(' · ')}</div>
                </div>
                {chosenToday.has(r.option.id) ? (
                  <span className="text-accent">{ru.problems.chosen}</span>
                ) : i === 0 ? (
                  <Primary onClick={() => void pick(r)}>{ru.problems.pick}</Primary>
                ) : (
                  <Act onClick={() => void pick(r)}>{ru.problems.pick}</Act>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {rest.length > 0 && (
        <section>
          {!none && <SectionHead title={ru.problems.others} />}
          {rest.map((r) => (
            <Option key={r.option.id} r={r} chosen={chosenToday.has(r.option.id)} onPick={() => void pick(r)} />
          ))}
        </section>
      )}
    </>
  );
}

export function ProblemsPage() {
  const st = useApp();
  const today = useToday();
  const [sel, setSel] = useState<string | null>(st.problemLater && st.problemLater.day === today ? st.problemLater.problemId : null);
  const [editing, setEditing] = useState(false);
  const [nw, setNw] = useState('');
  const sphere = (id: string | null) => st.spheres.find((s) => s.id === id)?.name;
  const todayApps = st.applications.filter((a) => a.day === today && !st.checks.some((c) => c.target_id === a.id && c.day === today));

  if (sel && st.problems.some((p) => p.id === sel))
    return (
      <main className="min-h-0 min-w-0 overflow-y-auto px-8 pt-7 pb-10">
        <div className="mx-auto max-w-[760px]">
          <ProblemView
            problemId={sel}
            editing={editing}
            setEditing={setEditing}
            onBack={() => {
              setSel(null);
              setEditing(false);
              if (st.problemLater?.problemId === sel && st.problemLater.day === today) void st.deferProblem(null);
            }}
          />
        </div>
      </main>
    );

  return (
    <main className="min-h-0 min-w-0 overflow-y-auto px-8 pt-7 pb-10">
      <div className="mx-auto max-w-[760px]">
        <h1 className="mb-2 text-2xl font-semibold tracking-[-0.01em]">{ru.problems.title}</h1>
        <p className="mb-6 text-muted">{ru.problems.ask}</p>
        {todayApps.length > 0 && (
          <div className="mb-6 flex gap-2.5 text-muted">
            <i className="mt-[9px] size-1.5 shrink-0 rounded-full bg-accent" />
            <div>{ru.problems.today(todayApps.map((a) => st.options.find((o) => o.id === a.option_id)?.title ?? '').filter(Boolean))}</div>
          </div>
        )}
        {st.problems.map((p) => {
          const n = st.options.filter((o) => o.problem_id === p.id).length;
          return (
            <button key={p.id} className="flex min-h-14 w-full items-center gap-3 border-t border-line py-2 text-left first:border-t-0 hover:bg-surface/50" onClick={() => setSel(p.id)}>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{p.name}</span>
                <span className="block text-sm text-muted">{[sphere(p.sphere_id), ru.problems.count(n)].filter(Boolean).join(' · ')}</span>
              </span>
              <ChevronRight size={16} strokeWidth={1.5} className="text-faint" />
            </button>
          );
        })}
        <div className="mt-6 flex items-center gap-2">
          <input
            aria-label={ru.problems.edit.add}
            className={`${input} min-w-0 flex-1`}
            placeholder={ru.problems.edit.addPlaceholder}
            value={nw}
            onChange={(e) => setNw(e.target.value)}
            onKeyDown={async (e) => {
              if (e.key !== 'Enter' || !nw.trim()) return;
              const id = await st.addProblem(nw);
              setNw('');
              if (id) {
                setSel(id);
                setEditing(true);
              }
            }}
          />
        </div>
      </div>
    </main>
  );
}
