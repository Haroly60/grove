// Ежедневная копия базы (M8): при старте и раз в час проверяем, есть ли копия за сегодня. Молчит; итог — в Настройках.
import { useEffect } from 'react';
import { dayKey } from '../core/day.ts';
import { isTauri } from '../db/tauri.ts';
import { useApp } from '../store.ts';

export interface BackupInfo {
  dir: string;
  count: number;
  last: string | null;
}

export function useBackup() {
  const ready = useApp((s) => s.status === 'ready');
  useEffect(() => {
    if (!ready || !isTauri()) return;
    const run = async () => {
      const { invoke } = await import('@tauri-apps/api/core');
      try {
        const info = await invoke<BackupInfo>('db_backup', { day: dayKey(new Date()) });
        useApp.setState({ backup: info, backupError: null });
      } catch (e) {
        useApp.setState({ backupError: String(e) });
      }
    };
    void run();
    const t = setInterval(() => void run(), 3_600_000);
    return () => clearInterval(t);
  }, [ready]);
}
