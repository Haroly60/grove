// Синхронизация в фоне (§8): при старте и раз в 10 с, только в главном окне. Фоновая работа молчит;
// ошибка видна в Настройках.
import { useEffect } from 'react';
import { useApp } from '../store.ts';

export const SYNC_EVERY_MS = 10_000;

export function useSync() {
  const ready = useApp((s) => s.status === 'ready');
  const dir = useApp((s) => s.syncDir);
  const syncNow = useApp((s) => s.syncNow);
  useEffect(() => {
    if (!ready || !dir) return;
    void syncNow();
    const t = setInterval(() => void syncNow(), SYNC_EVERY_MS);
    return () => clearInterval(t);
  }, [ready, dir, syncNow]);
}
