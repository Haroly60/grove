export type Param = string | number | null;

export interface Stmt {
  sql: string;
  params?: Param[];
}

/** Доступ к SQLite. `batch` выполняет все выражения в одной транзакции: всё или ничего. */
export interface Db {
  select<T = Record<string, unknown>>(sql: string, params?: Param[]): Promise<T[]>;
  batch(stmts: Stmt[]): Promise<void>;
}
