import { Apple, ChartColumn, Inbox, Lightbulb, Settings, TreeDeciduous, type LucideIcon } from 'lucide-react';
import { ru } from '../i18n/ru.ts';
import { useMemo } from 'react';
import { useApp, type Page } from '../store.ts';
import { demoTree } from './demo.ts';

const ITEMS: [Page, LucideIcon, string][] = [
  ['tree', TreeDeciduous, ru.nav.tree],
  ['tasks', Apple, ru.nav.tasks],
  ['problem', Lightbulb, ru.nav.problem],
  ['inbox', Inbox, ru.nav.inbox],
  ['stats', ChartColumn, ru.nav.stats],
];

function Item({ page, Icon, label }: { page: Page; Icon: LucideIcon; label: string }) {
  const { page: cur, go } = useApp();
  const on = cur === page;
  return (
    <button
      type="button"
      onClick={() => go(page)}
      title={label}
      aria-current={on ? 'page' : undefined}
      className={`flex h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left font-medium transition-colors max-[1100px]:justify-center ${
        on ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg'
      }`}
    >
      <Icon size={18} strokeWidth={1.5} className="shrink-0" />
      <span className="max-[1100px]:hidden">{label}</span>
    </button>
  );
}

export function Nav() {
  const spheres = useApp((s) => s.spheres);
  const branches = useMemo(() => demoTree(spheres, ru.tree.dormant).branches, [spheres]);
  return (
    <nav className="flex min-h-0 flex-col gap-0.5 bg-panel px-3 pt-5 pb-4">
      <div className="flex items-center gap-2 px-2.5 pb-5 text-lg font-semibold max-[1100px]:justify-center max-[1100px]:px-0">
        <svg viewBox="0 0 20 20" className="size-5 shrink-0" aria-hidden>
          <path d="M10 18V9" stroke="var(--bark)" strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="10" cy="7" r="5.5" fill="var(--accent)" />
          <circle cx="13.5" cy="9.5" r="2.2" fill="var(--fruit)" />
        </svg>
        <span className="max-[1100px]:hidden">{ru.app}</span>
      </div>
      {ITEMS.map(([p, I, l]) => (
        <Item key={p} page={p} Icon={I} label={l} />
      ))}
      <div className="px-2.5 pt-5 pb-2 text-xs font-medium text-faint max-[1100px]:hidden">{ru.nav.spheres}</div>
      <div className="min-h-0 overflow-y-auto max-[1100px]:hidden">
        {branches.map((b) => (
          <div key={b.id} className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-muted">
            <i className={`size-2 shrink-0 rounded-full ${b.dormant ? 'bg-dormant' : 'bg-accent'}`} />
            <span className="truncate">{b.name}</span>
            <span className="ml-auto shrink-0 text-xs text-faint">{b.today}</span>
          </div>
        ))}
      </div>
      <div className="flex-1" />
      <Item page="settings" Icon={Settings} label={ru.nav.settings} />
    </nav>
  );
}
