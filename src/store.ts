import { create } from 'zustand';
import { DEFAULT_SPHERES, openGrove, type Grove, type Sphere } from './db/grove.ts';
import { isTauri, tauriDb } from './db/tauri.ts';

export type Page = 'tree' | 'tasks' | 'problem' | 'inbox' | 'stats' | 'settings';

interface AppState {
  page: Page;
  status: 'loading' | 'ready' | 'error';
  error: string;
  spheres: Sphere[];
  grove: Grove | null;
  go(page: Page): void;
  load(): Promise<void>;
}

export const useApp = create<AppState>((set) => ({
  page: 'tree',
  status: 'loading',
  error: '',
  spheres: [],
  grove: null,
  go: (page) => set({ page }),
  async load() {
    if (!isTauri()) {
      // Страница в обычном браузере (скриншоты, вёрстка): без базы, направления по умолчанию.
      const spheres = DEFAULT_SPHERES.map((s, i) => ({ ...s, position: i, updated_at: '', deleted: 0 }));
      set({ status: 'ready', spheres });
      return;
    }
    try {
      const grove = await openGrove(tauriDb);
      set({ grove, spheres: await grove.spheres(), status: 'ready' });
    } catch (e) {
      set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  },
}));
