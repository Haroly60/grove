import { useEffect, useState } from 'react';
import { dayKey } from '../core/day.ts';

/** Ключ текущего дня; меняется в 4:00 без перезапуска. */
export function useToday(): string {
  const [d, setD] = useState(() => dayKey(new Date()));
  useEffect(() => {
    const t = setInterval(() => setD(dayKey(new Date())), 60_000);
    return () => clearInterval(t);
  }, []);
  return d;
}
