import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

/** Только `vite dev`: настоящая SQLite (node:sqlite) за HTTP, чтобы проходить интерфейс в обычном браузере. */
function devDb(): Plugin {
  return {
    name: 'grove-dev-db',
    apply: 'serve',
    async configureServer(server) {
      const { nodeDb } = await import('./src/db/node-sqlite.ts');
      // Соединение по текущему GROVE_DEV_DB: скрипт скриншотов переключает базы, не перезапуская сервер.
      const open = new Map<string, ReturnType<typeof nodeDb>>();
      const conn = () => {
        const path = process.env.GROVE_DEV_DB ?? ':memory:';
        if (!open.has(path)) open.set(path, nodeDb(path));
        return open.get(path)!;
      };
      server.middlewares.use('/__grove/db', (req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', async () => {
          try {
            const m = JSON.parse(body);
            const db = conn();
            const out = m.op === 'select' ? await db.select(m.sql, m.params) : await db.batch(m.stmts);
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify(out ?? null));
          } catch (e) {
            res.statusCode = 500;
            res.end(e instanceof Error ? e.message : String(e));
          }
        });
      });
    },
  };
}

// Tauri ждёт фиксированный порт; 127.0.0.1, а не localhost (на Windows localhost → ::1).
export default defineConfig({
  plugins: [react(), tailwindcss(), devDb()],
  clearScreen: false,
  server: { host: '127.0.0.1', port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  build: {
    target: ['es2022', 'safari16'],
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), capture: resolve(import.meta.dirname, 'capture.html') } },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
