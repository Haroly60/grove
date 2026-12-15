import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { fmtDayInput, parseDayInput } from '../core/day.ts';
import type { Status } from '../core/rules.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';

type Btn = ButtonHTMLAttributes<HTMLButtonElement>;

/** Основная кнопка: одна на экран (DESIGN §7). */
export function Primary({ className = '', ...p }: Btn) {
  return (
    <button
      type="button"
      {...p}
      className={`h-[38px] shrink-0 rounded-lg bg-accent px-4 font-medium whitespace-nowrap text-accent-fg disabled:opacity-40 ${className}`}
    />
  );
}

/** Тихая кнопка: без фона, muted → fg. */
export function Quiet({ className = '', danger, ...p }: Btn & { danger?: boolean }) {
  return (
    <button
      type="button"
      {...p}
      className={`h-[38px] shrink-0 rounded-lg px-2.5 whitespace-nowrap disabled:opacity-40 ${danger ? 'text-danger' : 'text-muted hover:text-fg'} ${className}`}
    />
  );
}

/** Ссылка-действие внутри текста. */
export function Act({ className = '', ...p }: Btn) {
  return <button type="button" {...p} className={`font-medium text-accent hover:underline disabled:opacity-40 disabled:no-underline ${className}`} />;
}

export function Chip({ on, className = '', ...p }: Btn & { on?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      {...p}
      className={`h-9 shrink-0 rounded-full border px-3.5 text-sm whitespace-nowrap ${
        on ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-surface text-muted hover:text-fg'
      } ${className}`}
    />
  );
}

export function SectionHead({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <h2 className="mb-1 flex items-baseline justify-between gap-3 text-sm font-semibold text-muted">
      {title}
      {aside != null && <span className="font-normal text-faint">{aside}</span>}
    </h2>
  );
}

export const inputCls =
  'h-11 w-full rounded-lg border border-line bg-surface px-3.5 text-fg placeholder:text-faint focus:border-accent focus:outline-none';

/**
 * Поле даты «дд.мм.гггг»: день, потом месяц — на любой платформе
 * (нативное type=date на Linux/английской локали показывает мм/дд/гггг).
 */
export function DateField({ value, onChange, today, min, max, hint }: { value: string | null; onChange: (v: string | null) => void; today: string; min?: string; max?: string; hint?: ReactNode }) {
  const [text, setText] = useState(value ? fmtDayInput(value) : '');
  const [bad, setBad] = useState<string | null>(null);
  // Значение поменяли снаружи (личный дедлайн следует за общим) — показать его.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (parseDayInput(text, today) !== value) {
      setText(value ? fmtDayInput(value) : '');
      setBad(null);
    }
  }
  const check = (t: string): string | null | false => {
    if (!t.trim()) return null;
    const v = parseDayInput(t, today);
    if (!v) return false;
    if (min && v < min) return false;
    if (max && v > max) return false;
    return v;
  };
  const why = (t: string) => {
    const v = parseDayInput(t, today);
    if (!v) return ru.dateField.bad;
    if (min && v < min) return ru.dateField.early;
    return ru.dateField.late;
  };
  return (
    <>
      <input
        className={inputCls}
        inputMode="numeric"
        placeholder={ru.dateField.placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const v = check(e.target.value);
          if (v !== false) {
            setBad(null);
            if (v !== value) onChange(v);
          }
        }}
        onBlur={() => {
          if (check(text) === false) setBad(why(text));
          else if (value) setText(fmtDayInput(value));
        }}
      />
      <span className={`mt-1.5 block text-sm ${bad ? 'text-danger' : 'text-faint'}`}>{bad ?? hint}</span>
    </>
  );
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onMouseDown={(e) => e.target === ref.current && onClose()}
      className={`m-auto max-h-[calc(100vh-48px)] w-[calc(100vw-48px)] overflow-hidden rounded-xl border border-line bg-surface p-0 text-fg shadow-[0_12px_40px_var(--bg)] backdrop:bg-bg/70 ${
        wide ? 'max-w-[640px]' : 'max-w-[560px]'
      }`}
    >
      <div className="flex max-h-[calc(100vh-48px)] flex-col">
        <h2 className="px-6 pt-6 pb-4 text-lg font-semibold">{title}</h2>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-2">{children}</div>
        <div className="flex items-center gap-2 px-6 pt-4 pb-6">{footer}</div>
      </div>
    </dialog>
  );
}

/** Тост: снизу справа, 4 с, «Отменить» для обратимых действий (DESIGN §7). */
export function ToastHost() {
  const toast = useApp((s) => s.toast);
  const panel = useApp((s) => s.page === 'tree' && s.status === 'ready');
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => useApp.setState((s) => (s.toast?.id === toast.id ? { toast: null } : {})), toast.error ? 8000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast) return null;
  return (
    <div
      role="status"
      className={`fixed bottom-6 z-50 flex ${panel ? 'right-[404px] max-[1100px]:right-[364px]' : 'right-6'} max-w-[420px] items-center gap-4 rounded-xl border border-line bg-surface py-3 pr-3 pl-4 shadow-[0_8px_28px_var(--bg)] ${
        toast.error ? 'text-danger' : ''
      }`}
    >
      <span className="text-sm">{toast.text}</span>
      {toast.undo && (
        <Act
          className="text-sm"
          onClick={() => {
            const u = toast.undo!;
            useApp.setState({ toast: null });
            void u();
          }}
        >
          {ru.undo}
        </Act>
      )}
    </div>
  );
}

/** Значок правила в списках: пучок листьев по статусу, привычка — с цветком. */
export function RuleIcon({ status }: { status: Status }) {
  const live = status === 'experiment' || status === 'habit';
  const a = live ? 'var(--accent)' : 'var(--dormant)';
  const b = live ? 'var(--accent-2)' : 'var(--dormant)';
  const leaf = (rot: number, fill: string) => (
    <path d="M0 0C3 -4.5 8 -4 11 0C8 4 3 4.5 0 0Z" fill={fill} transform={`translate(15 22) rotate(${rot})`} />
  );
  return (
    <svg viewBox="0 0 30 30" className="size-[30px] shrink-0" aria-hidden>
      {leaf(-150, a)}
      {leaf(-90, b)}
      {leaf(-30, a)}
      {status === 'habit' && (
        <>
          {[0, 72, 144, 216, 288].map((d) => (
            <circle key={d} cx={15 + Math.sin((d * Math.PI) / 180) * 3} cy={6 - Math.cos((d * Math.PI) / 180) * 3} r={2.2} fill="var(--fg)" />
          ))}
          <circle cx={15} cy={6} r={1.3} fill="var(--accent)" />
        </>
      )}
    </svg>
  );
}

/** «Если … — …» одной строкой. */
export function ruleText(r: { if_text: string; then_text: string }): string {
  return r.if_text.trim() ? `Если ${r.if_text.trim()} — ${r.then_text.trim()}` : r.then_text.trim();
}

/** Отметка шага: круг, сделанный — галочка на accent-soft. */
export function CheckDot({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      className={`grid size-6 shrink-0 place-items-center rounded-full border transition-colors duration-200 ${on ? 'border-accent bg-accent-soft text-accent' : 'border-faint text-transparent hover:border-muted'}`}
      onClick={onToggle}
    >
      <Check size={14} strokeWidth={2} />
    </button>
  );
}
