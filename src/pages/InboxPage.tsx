import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { ru } from '../i18n/ru.ts';
import type { Note } from '../db/grove.ts';
import { useApp } from '../store.ts';
import { Chip, inputCls, Quiet } from '../ui/kit.tsx';
import { hotkeyLabel } from '../ui/Panel.tsx';

type Tab = Note['kind'];

function when(ms: number): string {
  const d = new Date(ms), now = new Date();
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const dd = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((dd(now) - dd(d)) / 86_400_000);
  if (diff === 0) return `${ru.date.today}, ${time}`;
  if (diff === 1) return `${ru.date.yesterday}, ${time}`;
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

export function InboxPage() {
  const { notes, rules, hotkey, addNote, setNoteKind, deleteNote, open } = useApp();
  const [tab, setTab] = useState<Tab>('inbox');
  const [text, setText] = useState('');
  const list = notes.filter((n) => n.kind === tab);
  const count = (k: Tab) => notes.filter((n) => n.kind === k).length;
  const ruled = new Set(rules.map((r) => r.source_note_id));

  return (
    <main className="min-w-0 overflow-y-auto px-8 pt-7 pb-10">
      <div className="mx-auto max-w-[760px]">
        <h1 className="text-2xl font-semibold tracking-[-0.01em]">{ru.inbox.title}</h1>
        <form
          className="mt-6"
          onSubmit={(e) => {
            e.preventDefault();
            void addNote(text).then((ok) => {
              if (ok) {
                setText('');
                setTab('inbox');
              }
            });
          }}
        >
          <input className={inputCls} value={text} placeholder={ru.panel.capture} onChange={(e) => setText(e.target.value)} aria-label={ru.panel.capture} />
        </form>
        <div className="mt-6 flex gap-2" role="tablist">
          {(['inbox', 'self', 'idea'] as const).map((k) => (
            <Chip key={k} role="tab" aria-selected={tab === k} on={tab === k} onClick={() => setTab(k)}>
              {ru.inbox.tabs[k]}
              {count(k) > 0 && <span className="ml-1.5 text-faint">{count(k)}</span>}
            </Chip>
          ))}
        </div>
        <ul className="mt-4">
          {list.map((n) => (
            <li key={n.id} className="group flex min-h-14 items-center gap-4 border-t border-line py-2.5 first:border-t-0">
              <div className="min-w-0 flex-1">
                <div className="font-medium break-words">{n.text}</div>
                <div className="text-sm text-muted">
                  {when(n.created_at)}
                  {ruled.has(n.id) && <span className="text-faint"> · {ru.inbox.becameRule}</span>}
                </div>
              </div>
              <div className="flex shrink-0 items-center">
                <Quiet className="h-9 text-sm" onClick={() => open({ kind: 'rule', noteId: n.id })}>
                  {ru.inbox.toRule}
                </Quiet>
                {tab !== 'self' && (
                  <Quiet className="h-9 text-sm" onClick={() => void setNoteKind(n.id, 'self')}>
                    {ru.inbox.toSelf}
                  </Quiet>
                )}
                {tab !== 'idea' && (
                  <Quiet className="h-9 text-sm" onClick={() => void setNoteKind(n.id, 'idea')}>
                    {ru.inbox.toIdea}
                  </Quiet>
                )}
                {tab !== 'inbox' && (
                  <Quiet className="h-9 text-sm" onClick={() => void setNoteKind(n.id, 'inbox')}>
                    {ru.inbox.toInbox}
                  </Quiet>
                )}
                <Quiet className="h-9" aria-label={ru.inbox.delete} title={ru.inbox.delete} onClick={() => void deleteNote(n.id)}>
                  <Trash2 size={16} strokeWidth={1.5} />
                </Quiet>
              </div>
            </li>
          ))}
        </ul>
        {!list.length && <p className="mt-2 text-muted">{tab === 'inbox' ? ru.inbox.empty.inbox(hotkeyLabel(hotkey)) : ru.inbox.empty[tab]}</p>}
      </div>
    </main>
  );
}
