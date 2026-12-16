// Планировщик напоминаний в главном окне (оно живёт и спрятанным в трей). Решение — чистая dueReminder.
import { useEffect } from 'react';
import { dayKey } from '../core/day.ts';
import { dueReminder, type Reminder } from '../core/reminders.ts';
import { dueSoon, isDone } from '../core/plan.ts';
import { reviewDue } from '../core/review.ts';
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
        // §10: личные дедлайны — за день и утром в день; приходят вместе с утренним напоминанием (лимит 4 в день).
        const due = st.tasks.filter((t) => !isDone(t.id, st.slices) && dueSoon(t, day)).map((t) => `«${t.title}» — ${t.personal_due! <= day ? ru.reminders.dueToday : ru.reminders.dueTomorrow}`);
        // День обзора недели — строкой в вечернем уведомлении (отдельное превысило бы 4 в день).
        const review = reviewDue(day, st.reviewDay, st.reviewDone) ? ru.reminders.review : '';
        const body = r === 'evening' ? [ru.reminders.evening(ev.total - ev.answered), review].filter(Boolean).join('\n') : [ru.reminders.morning, ...due, review].filter(Boolean).join('\n');
        if (ok) n.sendNotification({ title: ru.app, body });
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
      const a = await listen('open-evening', () => useApp.getState().open({ kind: 'evening', day: dayKey(new Date()) }));
      const b = await listen('open-problem', () => {
        useApp.getState().open(null);
        useApp.getState().go('problem');
      });
      off = () => (a(), b());
    });
    return () => {
      clearInterval(t);
      off?.();
    };
  }, []);
}
