import { useMemo } from 'react';
import { dayOf } from '../core/day.ts';
import { layoutTree } from '../core/tree.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { demoTree } from '../ui/demo.ts';
import { Tree } from '../ui/Tree.tsx';

function dateLine(now: Date): string {
  const s = dayOf(now).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  return s[0].toUpperCase() + s.slice(1);
}

export function TreePage() {
  const spheres = useApp((s) => s.spheres);
  const input = useMemo(() => demoTree(spheres, ru.tree.dormant), [spheres]);
  const tree = useMemo(() => layoutTree(input), [input]);
  return (
    <main className="relative min-w-0 overflow-hidden">
      <header className="absolute top-7 left-8">
        <div className="text-sm text-faint">
          {dateLine(new Date())} · {ru.tree.demo}
        </div>
        <h1 className="mt-1 text-2xl font-semibold tracking-[-0.01em]">{ru.tree.title}</h1>
      </header>
      {/* Дерево вписано между заголовком и легендой (DESIGN.md §6), поэтому подписи их не пересекают. */}
      <div className="absolute top-24 right-4 bottom-14 left-4 max-[900px]:bottom-20">
        <Tree t={tree} />
        {tree.empty && (
          <p className="absolute bottom-4 w-full text-center text-muted">{ru.tree.empty}</p>
        )}
      </div>
      <footer className="absolute right-8 bottom-5 left-8 flex flex-wrap gap-x-6 gap-y-1 text-xs whitespace-nowrap text-faint">
        <span className="flex items-center gap-2">
          <svg viewBox="0 0 16 16" className="size-4"><path d="M3 13c2-6 6-9 10-10-1 5-4 9-10 10z" fill="var(--accent)" /></svg>
          {ru.tree.legendLeaves}
        </span>
        <span className="flex items-center gap-2">
          <svg viewBox="0 0 16 16" className="size-4"><circle cx="8" cy="8" r="5.5" fill="var(--fruit)" /></svg>
          {ru.tree.legendFruits}
        </span>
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
