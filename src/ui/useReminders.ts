// Планировщик напоминаний в главном окне (оно живёт и спрятанным в трей). Решение — чистая dueReminder.
import { useEffect } from 'react';
import { dayKey } from '../core/day.ts';
import { dueReminder, type Reminder } from '../core/reminders.ts';
import { isTauri } from '../db/tauri.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { eveningState } from './Today.tsx';

export function useReminders(): void {
  useEffect(() => {
    if (!isTauri()) return;
    let busy = false;
    const tick = async () => {
      const st = useApp.getState();
      if (busy || !st.grove || st.status !== 'ready') return;
      busy = true;
      try {
        const now = new Date(), day = dayKey(now);
        const raw = await st.grove.getMeta('reminders_sent');
        let sent: { day: string; list: Reminder[] } = raw ? JSON.parse(raw) : { day, list: [] };
        if (sent.day !== day) sent = { day, list: [] };
        const ev = eveningState(st, day);
        const r = dueReminder(now, st.reminders, sent.list, { eveningPending: ev.total > ev.answered });
        if (!r) return;
        // Отмечаем до показа: даже если уведомления запрещены, не спрашиваем каждые 30 с.
        sent.list.push(r);
        await st.grove.setMeta('reminders_sent', JSON.stringify(sent));
        const n = await import('@tauri-apps/plugin-notification');
        let ok = await n.isPermissionGranted();
        if (!ok) ok = (await n.requestPermission()) === 'granted';
        if (ok) n.sendNotification({ title: ru.app, body: r === 'evening' ? ru.reminders.evening(ev.total - ev.answered) : ru.reminders.morning });
        // Клик по уведомлению на Windows/Linux плагин не передаёт — готовим проверку к открытию окна.
        if (r === 'evening' && !st.dialog) st.open({ kind: 'evening', day });
      } catch {
        // Напоминание — фоновая работа, которой никто не ждёт: молчит (CLAUDE.md).
      } finally {
        busy = false;
      }
    };
    void tick();
    const t = setInterval(() => void tick(), 30_000);
    let off: (() => void) | undefined;
    void import('@tauri-apps/api/event').then(async ({ listen }) => {
      off = await listen('open-evening', () => useApp.getState().open({ kind: 'evening', day: dayKey(new Date()) }));
    });
    return () => {
      clearInterval(t);
      off?.();
    };
  }, []);
}
