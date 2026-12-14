import { useMemo } from 'react';
import { Apple, ChartColumn, Inbox, Lightbulb, Settings, TreeDeciduous, type LucideIcon } from 'lucide-react';
import { gardenTree } from '../core/garden.ts';
import { ru } from '../i18n/ru.ts';
import { useApp, type Page } from '../store.ts';
import { useToday } from './useToday.ts';

const ITEMS: [Page, LucideIcon, string][] = [
  ['tree', TreeDeciduous, ru.nav.tree],
  ['tasks', Apple, ru.nav.tasks],
  ['problem', Lightbulb, ru.nav.problem],
  ['inbox', Inbox, ru.nav.inbox],
  ['stats', ChartColumn, ru.nav.stats],
];

// Меню сворачивается в иконки: при < 1100 px, когда справа панель (DESIGN §6), иначе при < 900 px.
// Классы целиком, чтобы Tailwind их нашёл.
const NARROW = {
  panel: { hide: 'max-[1100px]:hidden', center: 'max-[1100px]:justify-center max-[1100px]:px-0' },
  plain: { hide: 'max-[900px]:hidden', center: 'max-[900px]:justify-center max-[900px]:px-0' },
};

function Item({ page, Icon, label, count = 0, n }: { page: Page; Icon: LucideIcon; label: string; count?: number; n: typeof NARROW.plain }) {
  const { page: cur, go, focus, setFocus } = useApp();
  const on = cur === page && !(page === 'tree' && focus);
  return (
    <button
      type="button"
      onClick={() => (page === 'tree' ? setFocus(null) : go(page))}
      title={label}
      aria-current={on ? 'page' : undefined}
      className={`flex h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left font-medium ${n.center} ${on ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg'}`}
    >
      <Icon size={18} strokeWidth={1.5} className="shrink-0" />
      <span className={n.hide}>{label}</span>
      {count > 0 && <span className={`ml-auto text-xs font-normal text-faint ${n.hide}`}>{count}</span>}
    </button>
  );
}

export function Nav({ compact }: { compact: boolean }) {
  const { spheres, rules, notes, focus, page, setFocus } = useApp();
  const checks = useApp((s) => s.checks);
  const tasks = useApp((s) => s.tasks);
  const slices = useApp((s) => s.slices);
  const today = useToday();
  const branches = useMemo(() => gardenTree(spheres, rules, notes, checks, today, tasks, slices).branches, [spheres, rules, notes, checks, today, tasks, slices]);
  const inbox = notes.filter((x) => x.kind === 'inbox').length;
  const n = compact ? NARROW.panel : NARROW.plain;
  return (
    <nav className="flex min-h-0 flex-col gap-0.5 bg-panel px-3 pt-5 pb-4">
      <div className={`flex items-center gap-2 px-2.5 pb-5 text-lg font-semibold ${n.center}`}>
        <svg viewBox="0 0 20 20" className="size-5 shrink-0" aria-hidden>
          <path d="M10 18V9" stroke="var(--bark)" strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="10" cy="7" r="5.5" fill="var(--accent)" />
          <circle cx="13.5" cy="9.5" r="2.2" fill="var(--fruit)" />
        </svg>
        <span className={n.hide}>{ru.app}</span>
      </div>
      {ITEMS.map(([p, I, l]) => (
        <Item key={p} page={p} Icon={I} label={l} count={p === 'inbox' ? inbox : 0} n={n} />
      ))}
      <div className={`px-2.5 pt-5 pb-2 text-xs font-medium text-faint ${n.hide}`}>{ru.nav.spheres}</div>
      <div className={`min-h-0 overflow-y-auto ${n.hide}`}>
        {[...branches].reverse().map((b) => {
          const on = page === 'tree' && focus === b.id;
          return (
            <button
              type="button"
              key={b.id}
              onClick={() => setFocus(on ? null : b.id)}
              aria-current={on ? 'true' : undefined}
              className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left ${on ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg'}`}
            >
              <i className={`size-2 shrink-0 rounded-full ${b.dormant ? 'bg-dormant' : 'bg-accent'}`} />
              <span className="max-w-[62%] shrink-0 truncate">{b.name}</span>
              <span className="ml-auto min-w-0 truncate text-xs text-faint">{b.today}</span>
            </button>
          );
        })}
      </div>
      <div className="flex-1" />
      <Item page="settings" Icon={Settings} label={ru.nav.settings} n={n} />
    </nav>
  );
}
