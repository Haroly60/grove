// Балансы сада из записей (economy.ts) — пересчёт при любом изменении данных.
import { useMemo } from 'react';
import { economy } from '../core/economy.ts';
import { spentOf } from '../core/shop.ts';
import { useApp } from '../store.ts';

export function useEco() {
  const rules = useApp((s) => s.rules);
  const checks = useApp((s) => s.checks);
  const tasks = useApp((s) => s.tasks);
  const slices = useApp((s) => s.slices);
  const sales = useApp((s) => s.sales);
  const feedings = useApp((s) => s.feedings);
  const purchases = useApp((s) => s.purchases);
  return useMemo(() => economy(rules, checks, tasks, slices, sales, feedings, spentOf(purchases)), [rules, checks, tasks, slices, sales, feedings, purchases]);
}
