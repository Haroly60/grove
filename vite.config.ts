import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Tauri ждёт фиксированный порт; 127.0.0.1, а не localhost (на Windows localhost → ::1).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: { host: '127.0.0.1', port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  build: { target: ['es2022', 'safari16'] },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
