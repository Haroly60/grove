// Индекс повторов (§9) по записям и правилам — пересчитывается при изменении данных.
import { useMemo } from 'react';
import { dayKey } from '../core/day.ts';
import { buildIndex, type Index } from '../core/similarity.ts';
import { ruleText } from './kit.tsx';
import { useApp } from '../store.ts';

export const RULE_PREFIX = 'rule:';

export function useSimilarIndex(): Index {
  const notes = useApp((s) => s.notes);
  const rules = useApp((s) => s.rules);
  return useMemo(
    () =>
      buildIndex([
        ...notes.map((n) => ({ id: n.id, text: n.text, day: dayKey(new Date(n.created_at)) })),
        ...rules.map((r) => ({ id: RULE_PREFIX + r.id, text: ruleText(r), day: dayKey(new Date(r.created_at)) })),
      ]),
    [notes, rules],
  );
}
