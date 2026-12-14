import { invoke } from '@tauri-apps/api/core';
import type { Db } from './types.ts';

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export const tauriDb: Db = {
  select: (sql, params = []) => invoke('db_select', { sql, params }),
  batch: (stmts) => invoke('db_batch', { stmts: stmts.map((s) => ({ sql: s.sql, params: s.params ?? [] })) }),
};
