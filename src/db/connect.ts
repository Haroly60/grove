import { openGrove, type Grove } from './grove.ts';
import { isTauri, tauriDb } from './tauri.ts';

export async function connect(): Promise<Grove> {
  if (isTauri()) return openGrove(tauriDb);
  if (import.meta.env.DEV) return openGrove((await import('./devhttp.ts')).devDb);
  throw new Error('Grove работает только в своём окне');
}
