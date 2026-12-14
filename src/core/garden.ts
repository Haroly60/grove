// Данные приложения → вход раскладки дерева (DESIGN §8.1).
import { branchState, dueRules, stageOf, score, type CheckLike } from './checks.ts';
import { versionChain, type RuleLike } from './rules.ts';
import { dueSoon, type SliceLike, type TaskLike } from './plan.ts';
import type { TreeIn } from './tree.ts';

export function gardenTree(
  spheres: { id: string; name: string }[],
  rules: RuleLike[],
  notes: { id: string; kind: string }[],
  checks: CheckLike[],
  today: string,
  tasks: TaskLike[] = [],
  slices: SliceLike[] = [],
): TreeIn {
  const self = notes.filter((n) => n.kind === 'self');
  const toRules = new Set(rules.map((r) => r.source_note_id).filter(Boolean));
  const ruleIds = new Set(rules.map((r) => r.id));
  return {
    branches: spheres.map((s) => {
      const mine = rules.filter((r) => r.sphere_id === s.id);
      const live = mine.filter((r) => r.status === 'experiment' || r.status === 'habit');
      const st = branchState(mine, checks, today);
      const due = new Set(dueRules(live, checks, today).map((r) => r.id));
      const waiting = mine.filter((r) => r.status === 'queue' || r.status === 'idea').length;
      return {
        id: s.id,
        name: s.name,
        today: st.dormant ? 'в покое' : due.size ? `${st.keptToday} из ${due.size}` : live.length ? (live.every((r) => r.status === 'habit') ? (live.length > 1 ? 'привычки' : 'привычка') : 'не сегодня') : waiting ? `${waiting} ждут` : 'нет правил',
        growth: live.length ? st.growth : 0.3,
        dormant: st.dormant,
        rules: live.map((r) => ({
          id: r.id,
          // Новая версия наследует соблюдения прошлых: правило то же, формулировка точнее.
          stage: stageOf(r, checks, versionChain(rules, r.id).map((v) => v.id)),
          keptToday: checks.some((c) => c.target_id === r.id && c.day === today && c.answer === 'yes'),
        })),
        // Плоды: несобранные дела и собранные сегодня (видно, что сделано).
        tasks: tasks
          .filter((t) => t.sphere_id === s.id)
          .map((t) => {
            const mine = slices.filter((x) => x.task_id === t.id);
            const done = mine.filter((x) => x.done_day);
            return { t, mine, done };
          })
          .filter(({ mine, done }) => mine.length && (done.length < mine.length || done.some((x) => x.done_day === today)))
          .map(({ t, mine, done }) => ({ id: t.id, slices: mine.length, done: done.length, dueSoon: done.length < mine.length && dueSoon(t, today) })),
      };
    }),
    roots: { total: self.length, toRules: self.filter((n) => toRules.has(n.id)).length },
    kept: checks.filter((c) => ruleIds.has(c.target_id)).reduce((a, c) => a + score(c.answer), 0),
  };
}
