// Окно быстрой записи (SPEC §3.1): одно поле, Enter — во Входящие, окно прячется.
import '@fontsource-variable/onest';
import './styles/tokens.css';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { connect } from './db/connect.ts';
import type { Grove } from './db/grove.ts';
import { isTauri } from './db/tauri.ts';
import { ru } from './i18n/ru.ts';

async function hide() {
  if (!isTauri()) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('hide_capture');
}

function Capture() {
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'saved' | 'error'>('idle');
  const [err, setErr] = useState('');
  const grove = useRef<Promise<Grove> | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    grove.current = connect(); // заранее: к нажатию Enter база уже открыта
    const focus = () => {
      setState('idle');
      input.current?.focus();
      input.current?.select();
    };
    focus();
    if (!isTauri()) return;
    let off: (() => void) | undefined;
    void import('@tauri-apps/api/event').then(async ({ listen }) => {
      off = await listen('capture:open', focus);
    });
    // Ушли в другое окно — прячемся, черновик остаётся.
    const onBlur = () => void hide();
    addEventListener('blur', onBlur);
    return () => {
      off?.();
      removeEventListener('blur', onBlur);
    };
  }, []);

  async function save() {
    const t = text.trim();
    if (!t) return;
    try {
      const g = await grove.current!;
      await g.create('notes', { text: t, kind: 'inbox', created_at: Date.now() });
      if (isTauri()) {
        const { emit } = await import('@tauri-apps/api/event');
        await emit('grove:changed');
      }
      setText('');
      setState('saved');
      setTimeout(() => void hide(), 500);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setState('error');
    }
  }

  return (
    <form
      className="flex h-screen flex-col justify-center gap-2 bg-panel px-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex items-center gap-3">
      <input
        ref={input}
        className="h-11 min-w-0 flex-1 bg-transparent text-lg text-fg placeholder:text-faint focus:outline-none"
        value={text}
        placeholder={ru.capture.placeholder}
        onChange={(e) => {
          setText(e.target.value);
          setState('idle');
        }}
        onKeyDown={(e) => e.key === 'Escape' && void hide()}
        aria-label={ru.capture.placeholder}
      />
      {state === 'saved' && <span className="shrink-0 text-sm text-accent">{ru.capture.saved}</span>}
      </div>
      {state === 'error' ? (
        <span className="text-sm text-danger">{ru.errors.save(err)}</span>
      ) : (
        <span className="text-xs text-faint">{ru.capture.hint}</span>
      )}
    </form>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Capture />
  </StrictMode>,
);
