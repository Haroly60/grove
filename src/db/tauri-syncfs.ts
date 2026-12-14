import { invoke } from '@tauri-apps/api/core';
import type { SyncFs } from './sync.ts';

// Rust (std::fs) понимает «/» и на Windows — один разделитель на всех платформах.
export const tauriSyncFs: SyncFs = {
  sep: '/',
  list: (dir) => invoke<string[]>('sync_list', { dir }),
  readFrom: async (path, offset) => new Uint8Array(await invoke<ArrayBuffer>('sync_read_from', { path, offset })),
  append: (path, text) => invoke('sync_append', { path, text }),
  check: (dir) => invoke('sync_check', { dir }),
};
