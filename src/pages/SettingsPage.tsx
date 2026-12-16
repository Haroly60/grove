import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { MAX_EXPERIMENTS_LIMIT } from '../core/rules.ts';
import { isTauri } from '../db/tauri.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Act, Chip, inputCls, Primary, Quiet, SectionHead } from '../ui/kit.tsx';
import { agoText } from '../core/sync.ts';
import { ImportError, parseExport, type ExportDoc } from '../core/transfer.ts';
import { hotkeyLabel } from '../ui/Panel.tsx';

/** Сочетание из события клавиатуры в формате Tauri: «Ctrl+Alt+Space». null — пока только модификаторы. */
export function comboOf(e: KeyboardEvent): string | null {
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean) as string[];
  const c = e.code;
  let key: string | null = null;
  if (/^Key[A-Z]$/.test(c)) key = c.slice(3);
  else if (/^Digit\d$/.test(c)) key = c.slice(5);
  else if (/^F\d{1,2}$/.test(c)) key = c;
  else if (['Space', 'Enter', 'Backquote', 'Minus', 'Equal', 'Comma', 'Period', 'Slash', 'Semicolon', 'Quote', 'BracketLeft', 'BracketRight', 'Backslash'].includes(c)) key = c;
  if (!key) return null;
  // Без Ctrl/Alt/Super сочетание перехватит обычный набор текста.
  if (!mods.some((m) => m !== 'Shift') && !/^F\d/.test(key)) return null;
  return [...mods, key].join('+');
}

function SphereRow({ id, name, first, last }: { id: string; name: string; first: boolean; last: boolean }) {
  const { renameSphere, moveSphere, deleteSphere } = useApp();
  const [v, setV] = useState(name); // родитель меняет key при переименовании — состояние сбрасывается
  return (
    <li className="flex min-h-14 items-center gap-1 border-t border-line py-2 first:border-t-0">
      <input
        className="h-10 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2.5 font-medium hover:border-line focus:border-accent focus:outline-none"
        value={v}
        aria-label={ru.spheres.add}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => (v.trim() ? void renameSphere(id, v) : setV(name))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            setV(name);
            e.currentTarget.blur();
          }
        }}
      />
      <Quiet className="h-9" disabled={last} title={ru.spheres.up} aria-label={ru.spheres.up} onClick={() => void moveSphere(id, 1)}>
        <ArrowUp size={16} strokeWidth={1.5} />
      </Quiet>
      <Quiet className="h-9" disabled={first} title={ru.spheres.down} aria-label={ru.spheres.down} onClick={() => void moveSphere(id, -1)}>
        <ArrowDown size={16} strokeWidth={1.5} />
      </Quiet>
      <Quiet className="h-9" title={ru.spheres.delete} aria-label={ru.spheres.delete} onClick={() => void deleteSphere(id)}>
        <Trash2 size={16} strokeWidth={1.5} />
      </Quiet>
    </li>
  );
}

function Hotkey() {
  const { hotkey, setHotkey } = useApp();
  const [listening, setListening] = useState(false);
  const [err, setErr] = useState('');
  const [plat, setPlat] = useState<{ os: string; wayland: boolean; exe: string } | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    void import('@tauri-apps/api/core').then(({ invoke }) => invoke<{ os: string; wayland: boolean; exe: string }>('platform')).then(setPlat);
  }, []);
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return setListening(false);
      const c = comboOf(e);
      if (!c) return;
      setListening(false);
      void setHotkey(c).then((er) => setErr(er ?? ''));
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [listening, setHotkey]);

  return (
    <section>
      <SectionHead title={ru.settings.hotkey} />
      <div className="flex min-h-14 items-center gap-4">
        <kbd className="rounded-md border border-line px-2 py-0.5 font-sans text-sm">{listening ? ru.settings.press : hotkeyLabel(hotkey)}</kbd>
        {listening ? (
          <Quiet onClick={() => setListening(false)}>{ru.settings.cancel}</Quiet>
        ) : (
          <Act onClick={() => setListening(true)}>{ru.settings.change}</Act>
        )}
      </div>
      {err && <p className="text-sm text-danger">{err}</p>}
      <p className="text-sm text-muted">{ru.settings.hotkeyHint}</p>
      {plat?.wayland && (
        <div className="mt-3 text-sm text-muted">
          {ru.settings.wayland}
          <code className="mt-2 block rounded-lg bg-surface-2 px-3 py-2 break-all text-fg select-all">{plat.exe} --capture</code>
        </div>
      )}
    </section>
  );
}

function SyncSection() {
  const { grove, syncDir, syncLast, syncError, setSyncDir, syncNow } = useApp();
  const [path, setPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    await f();
    setBusy(false);
    setNow(Date.now());
  };
  const ago = agoText(syncLast, now);
  return (
    <section>
      <SectionHead title={ru.sync.title} />
      <p className="mb-3 text-sm text-muted">{ru.sync.hint}</p>
      {syncDir ? (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <code className="min-w-0 rounded-md border border-line px-2 py-1 text-sm break-all">{syncDir}</code>
            <Act disabled={busy} onClick={() => void run(syncNow)}>
              {ru.sync.now}
            </Act>
            <Act className="text-muted hover:text-fg" disabled={busy} onClick={() => void run(() => setSyncDir(null))}>
              {ru.sync.off}
            </Act>
          </div>
          <p className="mt-2 text-sm text-muted">
            {busy ? '…' : ago ? ru.sync.last(ago) : ru.sync.never}
          </p>
          {syncError && !busy && (
            <p className={`mt-1 text-sm ${syncError === ru.sync.noApp ? 'text-muted' : 'text-danger'}`}>{syncError === ru.sync.noApp ? ru.sync.noApp : ru.sync.error(syncError)}</p>
          )}
        </>
      ) : (
        <>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (path.trim()) void run(async () => (await setSyncDir(path), await syncNow()));
            }}
          >
            <input className={`${inputCls} !w-auto min-w-0 flex-1`} value={path} placeholder={ru.sync.placeholder} onChange={(e) => setPath(e.target.value)} aria-label={ru.sync.title} />
            <Primary type="submit" disabled={!path.trim() || busy}>
              {ru.sync.connect}
            </Primary>
          </form>
          <p className="mt-2 text-sm text-muted">{ru.sync.off_hint}</p>
        </>
      )}
      {grove && <p className="mt-2 text-sm text-faint">{ru.sync.device(grove.device)}</p>}
    </section>
  );
}

function DataSection() {
  const { grove, backup, backupError, exportData, importData } = useApp();
  const [pending, setPending] = useState<{ doc: ExportDoc; created: number; changed: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pick = async (f: File | undefined) => {
    setErr(null);
    setPending(null);
    if (!f || !grove) return;
    try {
      const doc = parseExport(await f.text());
      const { planImport } = await import('../db/transfer.ts');
      const p = await planImport(grove, doc);
      setPending({ doc, created: p.created, changed: p.changed });
    } catch (e) {
      setErr(e instanceof ImportError ? e.message : String(e));
    }
  };
  const fmt = (d: string) => new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  return (
    <section>
      <SectionHead title={ru.data.title} />
      <div className="flex flex-wrap gap-x-5 gap-y-2 py-2">
        <Act onClick={() => void exportData()}>{ru.data.export}</Act>
        <Act onClick={() => fileRef.current?.click()}>{ru.data.import}</Act>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      <p className="text-sm text-muted">{ru.data.exportHint}</p>
      {err && <p className="mt-2 text-sm text-danger">{err}</p>}
      {pending && (
        <div className="mt-3 rounded-xl border border-line p-4">
          <p className="mb-3">
            {pending.doc.exported_at && `${ru.data.from(fmt(pending.doc.exported_at))} `}
            {ru.data.plan(pending.created, pending.changed)}
          </p>
          <div className="flex gap-2">
            {(pending.created > 0 || pending.changed > 0) && (
              <Primary onClick={() => void importData(pending.doc).then((ok) => ok && setPending(null))}>{ru.data.apply}</Primary>
            )}
            <Quiet onClick={() => setPending(null)}>{ru.data.cancel}</Quiet>
          </div>
        </div>
      )}
      {backup && backup.last && (
        <p className="mt-3 text-sm text-muted">
          {ru.data.backups(backup.count, fmt(backup.last))} {ru.data.backupsIn} <code className="break-all text-faint">{backup.dir}</code>
        </p>
      )}
      {backupError && <p className="mt-2 text-sm text-danger">{ru.data.backupFailed(backupError)}</p>}
    </section>
  );
}

function ReviewDaySection() {
  const { reviewDay, setReviewDay } = useApp();
  return (
    <section>
      <SectionHead title={ru.review.day} />
      <div className="flex flex-wrap gap-2 py-2">
        {[1, 2, 3, 4, 5, 6, 0].map((wd) => (
          <Chip key={wd} on={reviewDay === wd} onClick={() => void setReviewDay(wd)}>
            {ru.tasks.week[wd]}
          </Chip>
        ))}
      </div>
      <p className="text-sm text-muted">{ru.review.dayHint}</p>
    </section>
  );
}

function CapacitySection() {
  const { capacity, setCapacity } = useApp();
  // Понедельник первым, как в календаре.
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <section>
      <SectionHead title={ru.tasks.capacity} />
      <div className="flex flex-wrap gap-2 pt-2">
        {order.map((wd) => (
          <label key={wd} className="flex flex-col items-center gap-1.5">
            <span className={`text-sm ${wd === 0 || wd === 6 ? 'text-faint' : 'text-muted'}`}>{ru.tasks.week[wd]}</span>
            <input
              className="h-10 w-14 rounded-lg border border-line bg-surface text-center text-fg focus:border-accent focus:outline-none"
              inputMode="decimal"
              defaultValue={String(capacity[wd] / 60).replace('.', ',')}
              aria-label={`${ru.tasks.week[wd]}, ${ru.tasks.h}`}
              onBlur={(e) => {
                const h = Number(e.target.value.replace(',', '.'));
                if (!Number.isFinite(h) || h < 0 || h > 16) {
                  e.target.value = String(capacity[wd] / 60).replace('.', ',');
                  return;
                }
                const next = [...capacity];
                next[wd] = Math.round(h * 60);
                if (next[wd] !== capacity[wd]) void setCapacity(next);
              }}
            />
          </label>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">{ru.tasks.capacityHint}</p>
    </section>
  );
}

function Reminders() {
  const { reminders, setReminders, bedtime, setBedtime, frame, setFrame } = useApp();
  const [auto, setAuto] = useState<boolean | null>(null);
  const grove = useApp((s) => s.grove);
  // null — не Tauri; по умолчанию как в lib.rs: Windows — в трей, остальные — выход
  const [tray, setTray] = useState<boolean | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    void import('@tauri-apps/plugin-autostart').then((a) => a.isEnabled()).then(setAuto, () => setAuto(null));
    void Promise.all([
      import('@tauri-apps/api/core').then(({ invoke }) => invoke<{ os: string }>('platform')),
      grove?.getMeta('close_to_tray'),
    ]).then(([p, v]) => setTray(v == null ? p.os === 'windows' : v === '1'), () => setTray(null));
  }, [grove]);
  const setClose = async (on: boolean) => {
    await grove?.setMeta('close_to_tray', on ? '1' : '0');
    setTray(on);
  };
  const toggle = async (on: boolean) => {
    const a = await import('@tauri-apps/plugin-autostart');
    await (on ? a.enable() : a.disable());
    setAuto(await a.isEnabled());
  };
  const time = (v: string, k: keyof typeof reminders) => (
    <input
      type="time"
      className="h-10 rounded-lg border border-line bg-surface px-2.5 text-fg focus:border-accent focus:outline-none"
      value={v}
      onChange={(e) => e.target.value && void setReminders({ [k]: e.target.value })}
    />
  );
  return (
    <section>
      <SectionHead title={ru.reminders.title} />
      <div className="flex min-h-14 items-center justify-between gap-4 border-b border-line">
        <span>{ru.reminders.morningAt}</span>
        {time(reminders.morning, 'morning')}
      </div>
      <div className="flex min-h-14 items-center justify-between gap-4 border-b border-line">
        <span>{ru.reminders.eveningAt}</span>
        {time(reminders.evening, 'evening')}
      </div>
      <div className="flex min-h-14 items-center justify-between gap-4 border-b border-line">
        <span>{ru.problems.bedtime}</span>
        <input
          type="time"
          className="h-10 rounded-lg border border-line bg-surface px-2.5 text-fg focus:border-accent focus:outline-none"
          value={bedtime}
          onChange={(e) => e.target.value && void setBedtime(e.target.value)}
        />
      </div>
      <div className="flex min-h-14 items-center justify-between gap-4">
        <span>{ru.reminders.quiet}</span>
        <span className="flex items-center gap-2 text-muted">
          {time(reminders.quietFrom, 'quietFrom')} {ru.reminders.quietTo} {time(reminders.quietTo, 'quietTo')}
        </span>
      </div>
      <p className="text-sm text-muted">{ru.reminders.hint}</p>
      {auto != null && (
        <>
          <div className="mt-4 flex min-h-14 items-center justify-between gap-4">
            <span>{ru.reminders.autostart}</span>
            <span className="flex gap-2">
              <Chip on={auto} onClick={() => void toggle(true)}>{ru.reminders.on}</Chip>
              <Chip on={!auto} onClick={() => void toggle(false)}>{ru.reminders.off}</Chip>
            </span>
          </div>
          <p className="text-sm text-muted">{ru.reminders.autostartHint}</p>
        </>
      )}
      {tray != null && (
        <>
          <div className="mt-4 flex min-h-14 items-center justify-between gap-4">
            <span>{ru.reminders.onClose}</span>
            <span className="flex gap-2">
              <Chip on={!tray} onClick={() => void setClose(false)}>{ru.reminders.closeQuit}</Chip>
              <Chip on={tray} onClick={() => void setClose(true)}>{ru.reminders.closeTray}</Chip>
            </span>
          </div>
          <p className="text-sm text-muted">{ru.reminders.onCloseHint}</p>
        </>
      )}
      {frame !== 'none' && (
        <>
          <div className="mt-4 flex min-h-14 items-center justify-between gap-4">
            <span>{ru.frame.title}</span>
            <span className="flex gap-2">
              <Chip on={frame === 'custom'} onClick={() => void setFrame(true)}>{ru.frame.custom}</Chip>
              <Chip on={frame === 'native'} onClick={() => void setFrame(false)}>{ru.frame.native}</Chip>
            </span>
          </div>
          <p className="text-sm text-muted">{ru.frame.hint}</p>
        </>
      )}
    </section>
  );
}

export function SettingsPage() {
  const { spheres, maxExp, setMaxExp, addSphere, open } = useApp();
  const [name, setName] = useState('');
  // Сверху — новые направления: порядок как у полок теплицы и в меню.
  const list = [...spheres].reverse();
  return (
    <main className="min-w-0 overflow-y-auto px-8 pt-7 pb-10">
      <div className="mx-auto flex max-w-[640px] flex-col gap-10">
        <h1 className="text-2xl font-semibold tracking-[-0.01em]">{ru.settings.title}</h1>

        <section>
          <SectionHead title={ru.settings.spheres} />
          <p className="mb-2 text-sm text-muted">{ru.settings.spheresHint}</p>
          <ul>
            {list.map((s, i) => (
              <SphereRow key={s.id + s.name} id={s.id} name={s.name} first={i === list.length - 1} last={i === 0} />
            ))}
          </ul>
          <form
            className="mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              void addSphere(name).then((id) => id && setName(''));
            }}
          >
            <input className={inputCls} value={name} placeholder={`${ru.spheres.add}: ${ru.spheres.addPlaceholder.toLowerCase()}`} onChange={(e) => setName(e.target.value)} />
          </form>
          <Act className="mt-3 text-sm" onClick={() => open({ kind: 'templates' })}>
            {ru.settings.templates}
          </Act>
        </section>

        <section>
          <SectionHead title={ru.settings.experiments} />
          <div className="flex gap-2 py-2">
            {Array.from({ length: MAX_EXPERIMENTS_LIMIT - 2 }, (_, i) => i + 3).map((n) => (
              <Chip key={n} on={maxExp === n} onClick={() => void setMaxExp(n)}>
                {n}
              </Chip>
            ))}
          </div>
          <p className="text-sm text-muted">{ru.settings.experimentsHint}</p>
        </section>

        <Hotkey />
        <Reminders />
        <ReviewDaySection />
        <SyncSection />
        <DataSection />
        <CapacitySection />
      </div>
    </main>
  );
}
