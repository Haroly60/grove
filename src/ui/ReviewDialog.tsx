// Недельный обзор (§3.5): ветки за неделю, частые причины, закончившиеся эксперименты, повторы, вопрос недели.
import { useMemo } from 'react';
import { REASON_TEXT } from '../core/checks.ts';
import { aimWeek, weekReview } from '../core/review.ts';
import { fmtMin } from '../core/plan.ts';
import { saleOffer } from '../core/economy.ts';
import { useEco } from './useEco.ts';
import { dayKey } from '../core/day.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Act, Chip, Modal, Primary, Quiet, ruleText, SectionHead } from './kit.tsx';
import { resultText } from './RuleDialog.tsx';

const fmtDay = (d: string, month = true) => new Date(d + 'T12:00:00').toLocaleDateString('ru-RU', month ? { day: 'numeric', month: 'long' } : { day: 'numeric' });
const pct = (x: number | null) => (x == null ? null : Math.round(x * 100));

export function ReviewDialog({ day }: { day: string }) {
  const st = useApp();
  const close = () => st.open(null);
  const data = useMemo(
    () =>
      weekReview({
        spheres: st.spheres,
        rules: st.rules,
        checks: st.checks,
        docs: st.notes.map((n) => ({ id: n.id, text: n.text, day: dayKey(new Date(n.created_at)) })),
        today: day,
      }),
    [st.spheres, st.rules, st.checks, st.notes, day],
  );
  const eco = useEco();
  // Рынок (§15.2): урожай всех направлений одной строкой и одной кнопкой.
  const offer = saleOffer(eco, st.spheres.map((s) => s.id));
  const nameOf = (id: string) => st.spheres.find((s) => s.id === id)?.name ?? '';
  const noteById = new Map(st.notes.map((n) => [n.id, n]));
  const aimLines = aimWeek(st.aims, st.tasks, st.slices, data.from, data.to);
  const quiet = !aimLines.length && !offer.fruits && !data.branches.length && !data.reasons.length && !data.ended.length && !data.repeats.length;
  const same = data.from.slice(0, 7) === data.to.slice(0, 7);

  const done = async () => {
    await st.finishReview(day);
    close();
  };

  return (
    <Modal
      wide
      title={ru.review.title(`${fmtDay(data.from, !same)} – ${fmtDay(data.to)}`)}
      onClose={close}
      footer={
        <>
          <span className="flex-1" />
          <Quiet onClick={close}>{ru.review.later}</Quiet>
          <Primary onClick={() => void done()}>{ru.review.done}</Primary>
        </>
      }
    >
      <div className="flex flex-col gap-7">
        {quiet && <p className="text-muted">{ru.review.quiet}</p>}

        {aimLines.length > 0 && (
          <section>
            <SectionHead title={ru.aims.title} />
            {aimLines.map((a) => (
              <p key={a.id}>{ru.aims.week(a.title, fmtMin(a.min), a.n)}</p>
            ))}
          </section>
        )}

        {offer.fruits > 0 && (
          <section>
            <SectionHead title={ru.eco.market} />
            <p>
              {ru.eco.offer(offer.by.map((x) => `${nameOf(x.id)} ${x.fruits}`).join(', '), offer.fertilizer, offer.coins)}{' '}
              <Act onClick={() => void st.sell(offer.by.map((x) => x.id))}>{ru.eco.sell}</Act>
            </p>
            <p className="mt-1 text-sm text-muted">{ru.eco.marketHint}</p>
          </section>
        )}

        {data.branches.length > 0 && (
          <section>
            <SectionHead title={ru.review.branches} />
            <ul>
              {data.branches.map((b) => (
                <li key={b.sphere.id} className="flex items-baseline gap-3 border-t border-line py-2.5 first:border-t-0">
                  <span className="w-32 shrink-0 font-medium">{b.sphere.name}</span>
                  <span className="text-muted">{ru.review.move(b.move, pct(b.now), pct(b.before))}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data.reasons.length > 0 && (
          <section>
            <SectionHead title={ru.review.reasons} aside={ru.review.reasonsAside} />
            <ul>
              {data.reasons.map((r) => (
                <li key={r.sphere.id} className="border-t border-line py-2.5 first:border-t-0">
                  <div>
                    «{REASON_TEXT[r.reason]}» {ru.review.times(r.n)} <span className="text-muted">· {r.sphere.name}</span>
                  </div>
                  <div className="text-sm text-muted">{r.hint}</div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data.ended.length > 0 && (
          <section>
            <SectionHead title={ru.review.ended} />
            <ul>
              {data.ended.map(({ rule, result }) => (
                <li key={rule.id} className="border-t border-line py-3 first:border-t-0">
                  <div className="font-medium">{ruleText(rule)}</div>
                  <div className="mb-2 text-sm text-muted">{resultText(result)}</div>
                  <div className="flex flex-wrap gap-2">
                    <Chip onClick={() => void st.setRuleStatus(rule.id, 'habit')}>{ru.rule.becameHabit}</Chip>
                    <Chip onClick={() => st.open({ kind: 'rule', id: rule.id })}>{ru.rule.change}</Chip>
                    <Chip onClick={() => void st.setRuleStatus(rule.id, 'archive')}>{ru.rule.archiveIt}</Chip>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data.repeats.length > 0 && (
          <section>
            <SectionHead title={ru.review.repeats} />
            <ul>
              {data.repeats.map((c) => {
                const last = noteById.get(c.ids.at(-1)!);
                return (
                  <li key={c.ids.join()} className="border-t border-line py-2.5 first:border-t-0">
                    <div>{ru.review.theme(c.theme, c.ids.length, c.first)}</div>
                    <div className="text-sm text-muted">
                      {ru.review.differently}{' '}
                      {last && <Act onClick={() => st.open({ kind: 'rule', noteId: last.id })}>{ru.review.makeRule}</Act>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section>
          <SectionHead title={ru.review.question} />
          <p className="mb-2 text-muted">{ru.review.questionSub}</p>
          <Act onClick={() => st.open({ kind: 'rule' })}>{ru.review.newRule}</Act>
        </section>
      </div>
    </Modal>
  );
}
