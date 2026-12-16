// Чек-лист внутри задачи (§16.3): пункты не планируются по дням, только отмечаются. Хранится строкой JSON.
export interface CheckItem {
  t: string;
  done: boolean;
}

export function parseChecklist(s: string | null | undefined): CheckItem[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s) as unknown;
    return Array.isArray(v) ? v.filter((x): x is CheckItem => !!x && typeof (x as CheckItem).t === 'string').map((x) => ({ t: x.t, done: !!x.done })) : [];
  } catch {
    return [];
  }
}

export function formatChecklist(items: CheckItem[]): string {
  const clean = items.filter((x) => x.t.trim()).map((x) => ({ t: x.t.trim(), done: x.done }));
  return clean.length ? JSON.stringify(clean) : '';
}

/** «2 из 5» или null, если пунктов нет. */
export function checklistProgress(s: string | null | undefined): { done: number; total: number } | null {
  const items = parseChecklist(s);
  return items.length ? { done: items.filter((x) => x.done).length, total: items.length } : null;
}
