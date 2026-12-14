// Тема по системе. В браузере хватает prefers-color-scheme; в окне Tauri спрашиваем саму ОС:
// WebKitGTK вне GNOME не всегда передаёт системную тёмную тему в CSS.
import { isTauri } from '../db/tauri.ts';

export async function followSystemTheme(): Promise<void> {
  if (!isTauri()) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const w = getCurrentWindow();
  const apply = (t: string | null) => {
    if (t) document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
  };
  apply(await w.theme());
  await w.onThemeChanged(({ payload }) => apply(payload));
}
