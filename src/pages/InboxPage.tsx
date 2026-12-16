import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { ru } from '../i18n/ru.ts';
import type { Note } from '../db/grove.ts';
import { useApp } from '../store.ts';
import { Chip, inputCls, Quiet, ruleText } from '../ui/kit.tsx';
import { hotkeyLabel } from '../ui/Panel.tsx';
import { similarTo } from '../core/similarity.ts';
import { RULE_PREFIX, useSimilarIndex } from '../ui/useSimilar.ts';
import { Act } from '../ui/kit.tsx';
import { parseHlc } from '../core/hlc.ts';

type Tab = Note['kind'] | 'trash';

function when(ms: number): string {
  const d = new Date(ms),
    now = new Date();
  const time = d.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const dd = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((dd(now) - dd(d)) / 86_400_000);
  if (diff === 0) return `${ru.date.today}, ${time}`;
  if (diff === 1) return `${ru.date.yesterday}, ${time}`;
  return d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

export function InboxPage() {
  const { notes, trash, rules, hotkey, addNote, setNoteKind, deleteNote, restoreNote, open, markedNew, markNew } = useApp();
  const ix = useSimilarIndex();
  const [flash, setFlash] = useState<string | null>(null);
  /** §9: похоже на запись или правило старше недели — ненавязчивая строка под записью. */
  const like = (id: string) => {
    if (markedNew.includes(id)) return null;
    const m = similarTo(ix, id);
    if (!m) return null;
    if (m.id.startsWith(RULE_PREFIX)) {
      const r = rules.find((x) => RULE_PREFIX + x.id === m.id);
      return r
        ? {
            text: ruleText(r),
            when: ru.inbox.likeRule,
            open: () => open({ kind: 'rule', id: r.id }),
          }
        : null;
    }
    const n = notes.find((x) => x.id === m.id);
    return n
      ? {
          text: n.text,
          when: ru.inbox.likeNote(
            new Date(n.created_at).toLocaleDateString('ru-RU', {
              day: 'numeric',
              month: 'long',
            }),
          ),
          open: () => {
            setTab(n.kind);
            setFlash(n.id);
            setTimeout(() => setFlash(null), 1600);
          },
        }
      : null;
  };
  const [tab, setTab] = useState<Tab>('inbox');
  const [text, setText] = useState('');
  const list = tab === 'trash' ? trash : notes.filter((n) => n.kind === tab);
  const count = (k: Tab) => (k === 'trash' ? trash.length : notes.filter((n) => n.kind === k).length);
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
          {(['inbox', 'self', 'idea', 'trash'] as const).map((k) => (
            <Chip key={k} role="tab" aria-selected={tab === k} on={tab === k} onClick={() => setTab(k)}>
              {ru.inbox.tabs[k]}
              {count(k) > 0 && <span className="ml-1.5 text-faint">{count(k)}</span>}
            </Chip>
          ))}
        </div>
        <ul className="mt-4">
          {list.map((n) => (
            <li
              key={n.id}
              ref={(el) => {
                if (flash === n.id) el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
              }}
              className={`group flex min-h-14 items-center gap-4 border-t border-line py-2.5 transition-colors duration-300 first:border-t-0 ${flash === n.id ? 'bg-accent-soft' : ''}`}
            >
              <div className="min-w-0 flex-1">
                <div className="font-medium break-words">{n.text}</div>
                <div className="text-sm text-muted">
                  {tab === 'trash' ? ru.inbox.deletedAt(when(parseHlc(n.updated_at).wall)) : when(n.created_at)}
                  {ruled.has(n.id) && <span className="text-faint"> · {ru.inbox.becameRule}</span>}
                </div>
                {tab === 'inbox' &&
                  (() => {
                    const l = like(n.id);
                    return (
                      l && (
                        <div className="mt-1 text-sm text-muted">
                          {l.when}: «{l.text}» <Act onClick={l.open}>{ru.inbox.likeOpen}</Act>
                          <span className="text-faint"> · </span>
                          <Act className="text-muted hover:text-fg" onClick={() => void markNew(n.id)}>
                            {ru.inbox.likeNew}
                          </Act>
                        </div>
                      )
                    );
                  })()}
              </div>
              {tab === 'trash' ? (
                <Quiet className="h-9 shrink-0 text-sm" onClick={() => void restoreNote(n.id)}>
                  {ru.inbox.restore}
                </Quiet>
              ) : (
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
              )}
            </li>
          ))}
        </ul>
        {tab === 'trash' && list.length > 0 && <p className="mt-3 text-sm text-faint">{ru.inbox.trashHint}</p>}
        {!list.length && <p className="mt-2 text-muted">{tab === 'inbox' ? ru.inbox.empty.inbox(hotkeyLabel(hotkey)) : ru.inbox.empty[tab]}</p>}
      </div>
    </main>
  );
}
