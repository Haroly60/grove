// «Итоги» (SPEC §7.2, §7.4): итог дня, правила по неделям и причины срыва, направления за 12 недель,
// какие варианты против проблем помогают. Числа — фактами («18 из 22»), без процентов-оценок.
import { useMemo } from 'react';
import { stageOf } from '../core/checks.ts';
import { versionChain } from '../core/rules.ts';
import { optionHelp, reasons, share, trend, weekly, WEEKS, type WeekBar } from '../core/stats.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { DaySummary, daySteps } from '../ui/EveningDialog.tsx';
import { Act, ruleText, SectionHead } from '../ui/kit.tsx';
import { useToday } from '../ui/useToday.ts';

const BAR = 8, GAP = 4, H = 32;

function shortWeek(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d}.${String(m).padStart(2, '0')}`;
}

/** 12 недель столбиками: высота — доля соблюдения; неделя без ответов — штрих у основания. Подсказка у каждого. */
function WeekBars({ bars, label }: { bars: WeekBar[]; label: string }) {
  const w = bars.length * (BAR + GAP) - GAP;
  return (
    <svg width={w} height={H + 1} viewBox={`0 0 ${w} ${H + 1}`} role="img" aria-label={label} className="shrink-0 overflow-visible">
      <line x1={0} x2={w} y1={H + 0.5} y2={H + 0.5} stroke="var(--line)" strokeWidth={1} />
      {bars.map((b, i) => {
        const v = share(b), x = i * (BAR + GAP);
        const tip = `${ru.stats.week(shortWeek(b.week))}: ${b.answered ? ru.stats.of(fmt(b.kept), b.answered) : ru.stats.noData}`;
        if (v == null)
          return (
            <g key={b.week}>
              <title>{tip}</title>
              <rect x={x} y={H - 2} width={BAR} height={2} fill="var(--surface-2)" />
              <rect x={x - GAP / 2} y={0} width={BAR + GAP} height={H} fill="transparent" />
            </g>
          );
        const h = Math.max(3, v * H);
        return (
          <g key={b.week}>
            <title>{tip}</title>
            <path d={`M${x},${H} v${-(h - 2)} q0,-2 2,-2 h${BAR - 4} q2,0 2,2 v${h - 2} z`} fill="var(--accent)" />
            <rect x={x - GAP / 2} y={0} width={BAR + GAP} height={H} fill="transparent" />
          </g>
        );
      })}
    </svg>
  );
}

const fmt = (n: number) => String(n).replace('.', ',');

function last4(bars: WeekBar[]): string {
  const xs = bars.slice(-4);
  const k = xs.reduce((a, w) => a + w.kept, 0), n = xs.reduce((a, w) => a + w.answered, 0);
  return n ? ru.stats.last4(fmt(k), n) : ru.stats.noData4;
}

export function StatsPage() {
  const st = useApp();
  const today = useToday();
  const steps = useMemo(() => daySteps(st, today), [st, today]);
  const live = st.rules.filter((r) => r.status === 'experiment' || r.status === 'habit');
  const help = useMemo(() => optionHelp(st.applications, st.checks), [st.applications, st.checks]);
  const anyChecks = st.checks.some((c) => st.rules.some((r) => r.id === c.target_id));

  return (
    <main className="min-h-0 min-w-0 overflow-y-auto px-8 pt-7 pb-10">
      <div className="mx-auto max-w-[760px]">
        <div className="mb-7 flex items-baseline justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-[-0.01em]">{ru.stats.title}</h1>
          <Act onClick={() => st.open({ kind: 'review', day: today })}>{ru.review.open}</Act>
        </div>

        <section className="mb-9">
          <SectionHead title={ru.stats.today} />
          <div className="pt-3">
            <DaySummary day={today} steps={steps} empty={ru.stats.todayEmpty} />
          </div>
        </section>

        {!anyChecks ? (
          <p className="text-muted">{ru.stats.empty}</p>
        ) : (
          <>
            <section className="mb-9">
              <SectionHead title={ru.stats.rules} aside={ru.stats.weeks(WEEKS)} />
              {live.map((r) => {
                const ids = versionChain(st.rules, r.id).map((v) => v.id);
                const bars = weekly(ids, st.checks, today);
                const why = reasons(ids, st.checks).slice(0, 3);
                const stage = stageOf(r, st.checks, ids);
                return (
                  <div key={r.id} className="flex min-h-14 items-center gap-6 border-t border-line py-3 first:border-t-0">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{ruleText(r)}</div>
                      <div className="text-sm text-muted">
                        {[st.spheres.find((s) => s.id === r.sphere_id)?.name, ru.stats.stage[stage], last4(bars)].filter(Boolean).join(' · ')}
                      </div>
                      {why.length > 0 && <div className="text-sm text-faint">{ru.stats.reasons(why.map((x) => `${x.text} (${x.n})`).join(', '))}</div>}
                    </div>
                    <WeekBars bars={bars} label={`${ruleText(r)}: ${last4(bars)}`} />
                  </div>
                );
              })}
            </section>

            <section className="mb-9">
              <SectionHead title={ru.stats.spheres} aside={ru.stats.weeks(WEEKS)} />
              {st.spheres.map((s) => {
                const ids = st.rules.filter((r) => r.sphere_id === s.id).map((r) => r.id);
                const bars = weekly(ids, st.checks, today);
                if (!bars.some((b) => b.answered)) return null;
                const t = trend(bars);
                return (
                  <div key={s.id} className="flex min-h-14 items-center gap-6 border-t border-line py-3 first:border-t-0">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{s.name}</div>
                      <div className="text-sm text-muted">{[last4(bars), t ? ru.stats.trend[t] : ''].filter(Boolean).join(' · ')}</div>
                    </div>
                    <WeekBars bars={bars} label={`${s.name}: ${last4(bars)}`} />
                  </div>
                );
              })}
            </section>
          </>
        )}

        {help.length > 0 && (
          <section>
            <SectionHead title={ru.stats.helps} />
            {st.problems.map((p) => {
              const mine = help.filter((h) => st.options.find((o) => o.id === h.optionId)?.problem_id === p.id);
              if (!mine.length) return null;
              return (
                <div key={p.id} className="border-t border-line py-3 first:border-t-0">
                  <div className="mb-1 font-medium">{p.name}</div>
                  {mine.map((h) => (
                    <div key={h.optionId} className="flex justify-between gap-4 text-muted">
                      <span>{st.options.find((o) => o.id === h.optionId)?.title}</span>
                      <span className="shrink-0 text-sm">{ru.stats.helped(h.yes, h.partial, h.uses)}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
