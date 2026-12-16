// Главный экран — теплица (SPEC §15.4): все полки сразу, нажатие на полку — она крупно.
import { useEffect, useMemo } from 'react';
import { dayOf } from '../core/day.ts';
import { greenhouse } from '../core/greenhouse.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Act, Quiet } from '../ui/kit.tsx';
import { Greenhouse } from '../ui/Greenhouse.tsx';
import { useEco } from '../ui/useEco.ts';
import { useLook } from '../ui/useLook.ts';
import { useToday } from '../ui/useToday.ts';

function dateLine(now: Date): string {
  const s = dayOf(now).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  return s[0].toUpperCase() + s.slice(1);
}

export function TreePage() {
  const { spheres, rules, focus, setFocus, open, sell, aims } = useApp();
  const eco = useEco();
  const look = useLook();
  const go = useApp((s) => s.go);
  const checks = useApp((s) => s.checks);
  const tasks = useApp((s) => s.tasks);
  const slices = useApp((s) => s.slices);
  const today = useToday();
  const shelves = useMemo(() => greenhouse(spheres, tasks, slices, rules, checks, today, eco), [spheres, tasks, slices, rules, checks, today, eco]);
  const sphere = focus ? spheres.find((s) => s.id === focus) : undefined;

  useEffect(() => {
    if (!focus) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setFocus(null);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [focus, setFocus]);

  return (
    <main className="relative min-w-0 overflow-hidden">
      <header className="absolute top-7 right-8 left-8 z-10 flex items-start justify-between gap-4">
        <div>
          <div className="text-sm text-faint">{sphere ? [ru.tree.sphere, ...aims.filter((a) => a.sphere_id === sphere.id).map((a) => a.title)].join(' · ') : dateLine(new Date())}</div>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.01em]">{sphere ? sphere.name : ru.greenhouse.title}</h1>
        </div>
        <div className="flex items-center gap-5">
          <button type="button" className="text-sm text-muted hover:text-fg" title={ru.eco.coinsWhy} onClick={() => go('shop')}>
            {ru.eco.coins} <span className="font-medium text-fg tabular-nums">{eco.coins}</span>
          </button>
          {sphere && <Quiet onClick={() => setFocus(null)}>← {ru.tree.back}</Quiet>}
        </div>
      </header>
      <div className="absolute top-24 right-8 bottom-6 left-8">
        {spheres.length ? (
          <Greenhouse
            look={look}
            shelves={shelves}
            focus={focus}
            onGoal={(id) => open({ kind: 'task', id })}
            onShelf={(id) => setFocus(focus === id ? null : id)}
            onPlant={(id) => open({ kind: 'task', sphereId: id })}
            onSell={(id) => void sell([id])}
          />
        ) : (
          <p className="text-muted">
            {ru.tree.empty} <Act onClick={() => open({ kind: 'sphere' })}>{ru.tree.emptyAction}</Act>
          </p>
        )}
      </div>
    </main>
  );
}
