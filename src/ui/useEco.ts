// Балансы сада из записей (economy.ts) — пересчёт при любом изменении данных.
import { useMemo } from 'react';
import { economy } from '../core/economy.ts';
import { useApp } from '../store.ts';

export function useEco() {
  const rules = useApp((s) => s.rules);
  const checks = useApp((s) => s.checks);
  const tasks = useApp((s) => s.tasks);
  const slices = useApp((s) => s.slices);
  const sales = useApp((s) => s.sales);
  const feedings = useApp((s) => s.feedings);
  return useMemo(() => economy(rules, checks, tasks, slices, sales, feedings), [rules, checks, tasks, slices, sales, feedings]);
}
