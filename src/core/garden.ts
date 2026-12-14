// Данные приложения → вход раскладки дерева. Проверок пока нет (M2): все правила — семена,
// привычка — цветок, ветки одной длины.
import { plural } from './plural.ts';
import type { RuleLike } from './rules.ts';
import type { TreeIn } from './tree.ts';

export function gardenTree(
  spheres: { id: string; name: string }[],
  rules: RuleLike[],
  notes: { id: string; kind: string }[],
): TreeIn {
  const self = notes.filter((n) => n.kind === 'self');
  const toRules = new Set(rules.map((r) => r.source_note_id).filter(Boolean));
  return {
    branches: spheres.map((s) => {
      const live = rules.filter((r) => r.sphere_id === s.id && (r.status === 'experiment' || r.status === 'habit'));
      const waiting = rules.filter((r) => r.sphere_id === s.id && (r.status === 'queue' || r.status === 'idea')).length;
      return {
        id: s.id,
        name: s.name,
        // Пока нет проверок (M2) — сколько правил растёт; если ни одного, но есть ждущие — сколько ждут.
        today: live.length
          ? `${live.length} ${plural(live.length, ['правило', 'правила', 'правил'])}`
          : waiting
            ? `${waiting} ${plural(waiting, ['ждёт', 'ждут', 'ждут'])}`
            : 'нет правил',
        growth: 0.35,
        dormant: false,
        rules: live.map((r) => ({ id: r.id, stage: r.status === 'habit' ? 4 : 0, keptToday: false })),
        tasks: [],
      };
    }),
    roots: { total: self.length, toRules: self.filter((n) => toRules.has(n.id)).length },
    kept: 0,
  };
}
