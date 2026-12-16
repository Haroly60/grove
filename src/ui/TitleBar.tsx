// Своя полоса окна на Windows (владелец, 2026-12-17): системные кнопки прижаты к самому краю и
// отделены полосой другого цвета — окно выглядит «съеденным». Полоса продолжает цвета колонок,
// кнопки ниже края и с воздухом. Перетаскивание — по пустой полосе, двойной клик — развернуть.
import { useEffect, useState } from 'react';
import { Copy, Minus, Square, X } from 'lucide-react';
import { ru } from '../i18n/ru.ts';
import { isTauri } from '../db/tauri.ts';

type Win = Awaited<ReturnType<typeof win>>;
const win = () => import('@tauri-apps/api/window').then((m) => m.getCurrentWindow());

export function TitleBar({ cols, panel }: { cols: string; panel: boolean }) {
  const [w, setW] = useState<Win | null>(null);
  const [max, setMax] = useState(false);
  useEffect(() => {
    if (!isTauri()) return;
    let off: (() => void) | undefined;
    void win().then(async (x) => {
      setW(x);
      setMax(await x.isMaximized());
      off = await x.onResized(() => void x.isMaximized().then(setMax));
    });
    return () => off?.();
  }, []);
  const btn = 'flex h-8 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg';
  return (
    <div className={`relative grid h-11 shrink-0 ${cols}`} data-tauri-drag-region>
      <div className="bg-panel" data-tauri-drag-region />
      <div className="bg-bg" data-tauri-drag-region />
      {panel && <div className="bg-panel" data-tauri-drag-region />}
      <div className="absolute top-1.5 right-2 flex gap-1">
        <button type="button" className={btn} aria-label={ru.frame.min} title={ru.frame.min} onClick={() => void w?.minimize()}>
          <Minus size={16} strokeWidth={1.5} />
        </button>
        <button type="button" className={btn} aria-label={max ? ru.frame.restore : ru.frame.max} title={max ? ru.frame.restore : ru.frame.max} onClick={() => void w?.toggleMaximize()}>
          {max ? <Copy size={14} strokeWidth={1.5} className="-scale-x-100" /> : <Square size={14} strokeWidth={1.5} />}
        </button>
        <button type="button" className={`${btn} hover:!bg-danger hover:!text-bg`} aria-label={ru.frame.close} title={ru.frame.close} onClick={() => void w?.close()}>
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
