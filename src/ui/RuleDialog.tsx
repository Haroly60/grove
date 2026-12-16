import { useMemo, useRef, useState } from 'react';
import { dayKey } from '../core/day.ts';
import { experimentDay, experiments, IF_HINTS, planStart, vagueness, versionChain, type Status } from '../core/rules.ts';
import { experimentResult, REASON_TEXT, type ExperimentResult } from '../core/checks.ts';
import { ru } from '../i18n/ru.ts';
import { useApp, type RuleDraft } from '../store.ts';
import { Act, Chip, Primary, Quiet, inputCls, Modal, ruleText, TimeField } from './kit.tsx';

type Start = 'experiment' | 'queue' | 'idea';

function shortDate(ms: number): string {
  return new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

const dayShort = (d: string) => shortDate(Date.parse(d + 'T12:00:00'));
const fmt = (n: number) => String(n).replace('.', ',');

/** «соблюдал 9 из 12 дней с поводом» / «без отметок». */
export function resultText(r: ExperimentResult): string {
  return r.answered ? ru.rule.result(fmt(r.kept), r.answered) : ru.rule.noResult;
}

export function RuleDialog({ id, sphereId, noteId }: { id?: string; sphereId?: string; noteId?: string }) {
  const st = useApp();
  const rule = id ? st.rules.find((r) => r.id === id) : undefined;
  const note = noteId ? st.notes.find((n) => n.id === noteId) : undefined;
  const close = () => st.open(null);

  const [d, setD] = useState<RuleDraft>(() => ({
    sphere_id: rule?.sphere_id ?? sphereId ?? st.focus ?? (st.spheres.length === 1 ? st.spheres[0].id : ''),
    if_text: rule?.if_text ?? '',
    // Текст записи — обычно наблюдение («опять сижу в телефоне»), а не действие: показываем его сверху, поля пустые.
    then_text: rule?.then_text ?? '',
    why: rule?.why ?? '',
    per_week: rule?.per_week ?? null,
    rhythm_min: rule?.rhythm_min ?? null,
    per_day: rule?.per_day ?? null,
  }));
  const plan = planStart(st.rules.filter((r) => r.id !== id), st.maxExp);
  const [start, setStart] = useState<Start>(plan.kind === 'ok' ? 'experiment' : 'queue');
  const [demote, setDemote] = useState<string | null>(null);
  const [asVersion, setAsVersion] = useState(false);
  const [busy, setBusy] = useState(false);

  // Ритму «если» не нужно: он про время в неделе, а не про момент.
  const vague = d.per_week ? null : vagueness(d.if_text, d.then_text);
  const textChanged = !!rule && (rule.if_text !== d.if_text.trim() || rule.then_text !== d.then_text.trim());
  const chain = useMemo(() => (rule ? versionChain(st.rules, rule.id) : []), [rule, st.rules]);
  const set = (p: Partial<RuleDraft>) => setD((x) => ({ ...x, ...p }));

  // Нельзя начать эксперимент сверх лимита, не выбрав, что уходит в очередь (§4.2).
  const needsDemote = (want: Status) => want === 'experiment' && plan.kind === 'choose';
  const missing = !d.then_text.trim() ? ru.rule.needText : !d.sphere_id ? ru.rule.needSphere : null;
  const blockedByLimit = !rule && needsDemote(start) && !demote;

  async function submit() {
    if (missing || blockedByLimit) return;
    setBusy(true);
    let ok: boolean;
    if (!rule) ok = await st.createRule(d, start, { demote: demote ?? undefined, noteId });
    else if (asVersion && textChanged) ok = await st.newVersion(rule.id, d);
    else ok = await st.editRule(rule.id, d);
    setBusy(false);
    if (ok) close();
  }

  async function status(s: Status) {
    if (!rule) return;
    if (needsDemote(s) && !demote) {
      setStart('experiment');
      return;
    }
    if (await st.setRuleStatus(rule.id, s, s === 'experiment' ? (demote ?? undefined) : undefined)) close();
  }

  const today = dayKey(new Date());
  const day = rule ? experimentDay(rule, today) : null;
  const result = rule ? experimentResult(rule, st.checks, today) : null;
  const ended = !!rule && rule.status === 'experiment' && !!result?.ended;
  const thenRef = useRef<HTMLInputElement>(null);
  const showLimit = (!rule && start === 'experiment' && plan.kind === 'choose') || (!!rule && start === 'experiment' && plan.kind === 'choose' && rule.status !== 'experiment');

  return (
    <Modal
      title={rule ? ru.rule.title(rule.version) : ru.rule.titleNew}
      onClose={close}
      footer={
        <>
          {rule && (
            <Quiet danger className="-ml-2.5" onClick={() => void st.deleteRule(rule.id).then(close)}>
              {ru.rule.delete}
            </Quiet>
          )}
          <span className="flex-1 text-sm text-muted">{blockedByLimit ? ru.rule.needDemote : missing && (d.then_text || d.if_text) ? missing : ''}</span>
          <Quiet onClick={close}>{ru.rule.cancel}</Quiet>
          <Primary disabled={!!missing || blockedByLimit || busy} onClick={() => void submit()}>
            {rule ? ru.rule.save : ru.rule.create}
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
        {note && (
          <p className="text-sm text-muted">
            {ru.rule.fromNote}: «{note.text}»
          </p>
        )}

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

        <label className="block">
          <span className="mb-2 block text-sm text-muted">{ru.rule.if}</span>
          <input autoFocus={!rule} className={inputCls} value={d.if_text} placeholder={ru.rule.ifPlaceholder} onChange={(e) => set({ if_text: e.target.value })} />
          {!d.if_text && (
            <span className="mt-2 flex flex-wrap gap-1.5">
              {IF_HINTS.map((h) => (
                <button key={h} type="button" className="rounded-full bg-surface-2 px-2.5 py-0.5 text-sm text-muted hover:text-fg" onClick={() => set({ if_text: h })}>
                  {h}
                </button>
              ))}
            </span>
          )}
        </label>

        <label className="block">
          <span className="mb-2 block text-sm text-muted">{ru.rule.then}</span>
          <input ref={thenRef} className={inputCls} value={d.then_text} placeholder={ru.rule.thenPlaceholder} onChange={(e) => set({ then_text: e.target.value })} />
        </label>

        {vague && d.then_text.trim() && (
          <p className="flex gap-2.5 text-sm text-muted">
            <i className="mt-2 size-1.5 shrink-0 rounded-full bg-fruit" />
            <span>
              {ru.rule.vague} {vague.reason === 'marker' ? ru.rule.vagueWhy.marker(vague.word!) : ru.rule.vagueWhy[vague.reason]}
            </span>
          </p>
        )}

        <label className="block">
          <span className="mb-2 block text-sm text-muted">{ru.rule.why}</span>
          <input className={inputCls} value={d.why} placeholder={ru.rule.whyPlaceholder} onChange={(e) => set({ why: e.target.value })} />
        </label>

        <div>
          <div className="mb-2 flex justify-between text-sm text-muted">
            <span>{ru.perDay.title}</span>
            <span className="text-faint">{ru.perDay.hint}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Chip on={!d.per_day} onClick={() => set({ per_day: null })}>
              {ru.perDay.once}
            </Chip>
            {[2, 3, 4, 5, 6, 8].map((n) => (
              <Chip key={n} on={d.per_day === n} onClick={() => set({ per_day: n })}>
                {n}
              </Chip>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 flex justify-between text-sm text-muted">
            <span>{ru.rhythm.title}</span>
            <span className="text-faint">{ru.rhythm.hint}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Chip on={!d.per_week} onClick={() => set({ per_week: null })}>
              {ru.rhythm.none}
            </Chip>
            {[1, 2, 3, 4, 5, 7].map((n) => (
              <Chip key={n} on={d.per_week === n} onClick={() => set({ per_week: n, rhythm_min: d.rhythm_min ?? 60 })}>
                {ru.rhythm.times(n)}
              </Chip>
            ))}
          </div>
          {!!d.per_week && (
            <div className="mt-3 flex items-center gap-3 text-sm text-muted">
              {ru.rhythm.each}
              <TimeField small className="w-[124px]" value={d.rhythm_min ?? null} label={ru.rhythm.each} onChange={(v) => set({ rhythm_min: v })} />
              <span className="text-faint">{ru.rhythm.budget}</span>
            </div>
          )}
        </div>

        {!rule && (
          <div>
            <div className="mb-2 text-sm text-muted">{ru.rule.start}</div>
            <div className="flex flex-wrap gap-2">
              {(['experiment', 'queue', 'idea'] as const).map((s) => (
                <Chip key={s} on={start === s} onClick={() => setStart(s)}>
                  {s === 'experiment' ? ru.rule.asExperiment : s === 'queue' ? ru.rule.asQueue : ru.rule.asIdea}
                </Chip>
              ))}
            </div>
          </div>
        )}

        {ended && result && (
          <div className="rounded-xl bg-accent-soft p-4" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>
            <p className="mb-1 font-semibold">{ru.rule.endedTitle(rule!.exp_days)}</p>
            <p className="mb-3 text-muted">
              {resultText(result)}
              {result.reasons.length > 0 && `. ${ru.stats.reasons(result.reasons.slice(0, 2).map((x) => `${REASON_TEXT[x.reason]} (${x.n})`).join(', '))}`}
            </p>
            <div className="flex flex-wrap gap-2">
              <Chip onClick={() => void status('habit')}>{ru.rule.becameHabit}</Chip>
              <Chip
                onClick={() => {
                  setAsVersion(true);
                  thenRef.current?.focus();
                  thenRef.current?.select();
                }}
              >
                {ru.rule.change}
              </Chip>
              <Chip onClick={() => void status('archive')}>{ru.rule.archiveIt}</Chip>
            </div>
            {asVersion && !textChanged && <p className="mt-3 text-sm text-muted">{ru.rule.changeHint}</p>}
          </div>
        )}

        {rule && !ended && (
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm">
            <span className="mr-2 text-muted">
              {ru.rule.status[rule.status]}
              {day != null && ` · ${ru.panel.day(day, rule.exp_days)}`}
            </span>
            {rule.status !== 'experiment' && rule.status !== 'archive' && (
              <Quiet className="h-8 text-sm" onClick={() => void status('experiment')}>{ru.rule.toExperiment}</Quiet>
            )}
            {(rule.status === 'experiment' || rule.status === 'idea') && (
              <Quiet className="h-8 text-sm" onClick={() => void status('queue')}>{ru.rule.toQueue}</Quiet>
            )}
            {rule.status === 'queue' && <Quiet className="h-8 text-sm" onClick={() => void status('idea')}>{ru.rule.toIdea}</Quiet>}
            {rule.status === 'archive' ? (
              <Quiet className="h-8 text-sm" onClick={() => void status('queue')}>{ru.rule.fromArchive}</Quiet>
            ) : (
              <Quiet className="h-8 text-sm" onClick={() => void status('archive')}>{ru.rule.toArchive}</Quiet>
            )}
          </div>
        )}

        {showLimit && plan.kind === 'choose' && (
          <div className="rounded-xl bg-accent-soft p-4" ref={(el) => el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}>
            <p className="mb-3 text-sm">{ru.rule.full(experiments(st.rules).length)}</p>
            <div className="flex flex-col gap-2">
              {plan.active.map((r) => (
                <Chip key={r.id} on={demote === r.id} className="h-auto min-h-9 py-1.5 text-left whitespace-normal" onClick={() => setDemote(r.id)}>
                  {ruleText(r)}
                </Chip>
              ))}
            </div>
            {!demote && <p className="mt-3 text-sm text-muted">{ru.rule.chooseDemote}</p>}
            {rule && demote && (
              <Act className="mt-3 text-sm" onClick={() => void status('experiment')}>
                {ru.rule.toExperiment}
              </Act>
            )}
          </div>
        )}

        {rule && textChanged && rule.status !== 'idea' && (
          <label className="flex items-start gap-2.5 text-sm text-muted">
            <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={asVersion} onChange={(e) => setAsVersion(e.target.checked)} />
            {ru.rule.asVersion(rule.version + 1)}
          </label>
        )}

        {chain.length > 1 && (
          <div>
            <div className="mb-2 text-sm text-muted">{ru.rule.versions}</div>
            <ol className="flex flex-col">
              {chain.map((v) => (
                <li key={v.id} className={`flex gap-3 border-t border-line py-2.5 text-sm ${v.id === rule?.id ? 'text-fg' : 'text-muted'}`}>
                  <span className="w-7 shrink-0 text-faint">v{v.version}</span>
                  <span className="flex-1">{ruleText(v)}</span>
                  <span className="shrink-0 text-right text-faint">
                    {(() => {
                      // §4.2: у каждой версии даты и итог.
                      const r = experimentResult(v, st.checks, today);
                      return r ? `${dayShort(r.from)}–${dayShort(r.to)} · ${resultText(r)}` : shortDate(v.created_at);
                    })()}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
