import { useEffect, useMemo } from 'react';
import { dayOf } from '../core/day.ts';
import { gardenTree } from '../core/garden.ts';
import { greenhouse } from '../core/greenhouse.ts';
import { layoutTree } from '../core/tree.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Act, Quiet } from '../ui/kit.tsx';
import { Greenhouse, type Fit } from '../ui/Greenhouse.tsx';
import { Tree } from '../ui/Tree.tsx';
import { useToday } from '../ui/useToday.ts';

function dateLine(now: Date): string {
  const s = dayOf(now).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  return s[0].toUpperCase() + s.slice(1);
}

export function TreePage() {
  const { spheres, rules, notes, focus, setFocus, open } = useApp();
  const checks = useApp((s) => s.checks);
  const tasks = useApp((s) => s.tasks);
  const slices = useApp((s) => s.slices);
  const today = useToday();
  const input = useMemo(() => gardenTree(spheres, rules, notes, checks, today, tasks, slices), [spheres, rules, notes, checks, today, tasks, slices]);
  const tree = useMemo(() => layoutTree(input), [input]);
  const sphere = focus ? spheres.find((s) => s.id === focus) : undefined;
  // Прототип M10: ?gh=all|big — теплица вместо дерева (выбор раскладки владельцем).
  const gh = new URLSearchParams(location.search).get('gh') as Fit | null;
  const shelves = useMemo(() => greenhouse(spheres, tasks, slices, rules, checks, today), [spheres, tasks, slices, rules, checks, today]);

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
          <div className="text-sm text-faint">{sphere ? ru.tree.sphere : dateLine(new Date())}</div>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.01em]">{sphere ? sphere.name : ru.tree.title}</h1>
        </div>
        {sphere && <Quiet onClick={() => setFocus(null)}>← {ru.tree.back}</Quiet>}
      </header>
      {/* Дерево вписано между заголовком и легендой (DESIGN.md §6), поэтому подписи их не пересекают. */}
      <div className="absolute top-24 right-4 bottom-14 left-4 max-[900px]:bottom-20" onClick={(e) => e.target === e.currentTarget && focus && setFocus(null)}>
        {gh ? (
          <Greenhouse shelves={shelves} fit={gh} onGoal={(id) => open({ kind: 'task', id })} onShelf={(id) => setFocus(focus === id ? null : id)} onPlant={(id) => open({ kind: 'task', sphereId: id })} />
        ) : (
          <Tree t={tree} focus={focus} onPick={(id) => setFocus(focus === id ? null : id)} />
        )}
        {tree.empty && (
          <p className="absolute bottom-4 w-full text-center text-muted">
            {ru.tree.empty} <Act onClick={() => open({ kind: 'sphere' })}>{ru.tree.emptyAction}</Act>
          </p>
        )}
      </div>
      <footer className="absolute right-8 bottom-5 left-8 flex flex-wrap gap-x-6 gap-y-1 text-xs whitespace-nowrap text-faint">
        {/* В легенде только то, что есть на дереве. */}
        {input.branches.some((b) => b.rules.length) && (
          <span className="flex items-center gap-2">
            <svg viewBox="0 0 16 16" className="size-4"><path d="M3 13c2-6 6-9 10-10-1 5-4 9-10 10z" fill="var(--accent)" /></svg>
            {ru.tree.legendLeaves}
          </span>
        )}
        {input.branches.some((b) => b.tasks.length) && (
          <span className="flex items-center gap-2">
            <svg viewBox="0 0 16 16" className="size-4"><circle cx="8" cy="8" r="5.5" fill="var(--fruit)" /></svg>
            {ru.tree.legendFruits}
          </span>
        )}
        {input.roots.total > 0 && (
          <span className="flex items-center gap-2">
            <svg viewBox="0 0 16 16" className="size-4">
              <path d="M8 2v5M8 7l-5 7M8 7l5 7M8 10l-1 5" stroke="var(--root)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            </svg>
            {ru.tree.legendRoots(input.roots.total, input.roots.toRules)}
          </span>
        )}
      </footer>
    </main>
  );
}
