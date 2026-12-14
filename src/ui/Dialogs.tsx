import { useState } from 'react';
import { experiments, TEMPLATES } from '../core/rules.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { inputCls, Modal, Primary, Quiet } from './kit.tsx';
import { EveningDialog } from './EveningDialog.tsx';
import { RuleDialog } from './RuleDialog.tsx';
import { ReviewDialog } from './ReviewDialog.tsx';
import { TaskDialog } from './TaskDialog.tsx';

function Templates() {
  const st = useApp();
  const close = () => st.open(null);
  const [picked, setPicked] = useState<number[]>([]);
  const free = Math.max(0, st.maxExp - experiments(st.rules).length);
  const groups = [...new Set(TEMPLATES.map((t) => t.sphere))];
  const has = (i: number) => st.rules.some((r) => r.then_text === TEMPLATES[i].then_text && r.status !== 'archive');
  return (
    <Modal
      title={ru.rules.templatesTitle}
      onClose={close}
      footer={
        <>
          <span className="flex-1" />
          <Quiet onClick={close}>{ru.rule.cancel}</Quiet>
          <Primary disabled={!picked.length} onClick={() => void st.addTemplates(picked).then((ok) => ok && close())}>
            {ru.rules.templatesAdd(picked.length)}
          </Primary>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted">{ru.rules.templatesHint(free)}</p>
      {groups.map((g) => (
        <div key={g} className="mb-4">
          <div className="mb-1 text-sm font-semibold text-muted">{g}</div>
          {TEMPLATES.map((t, i) =>
            t.sphere !== g ? null : (
              <label key={i} className={`flex min-h-12 items-center gap-3 border-t border-line py-2 ${has(i) ? 'text-faint' : ''}`}>
                <input
                  type="checkbox"
                  disabled={has(i)}
                  className="size-4 accent-[var(--accent)]"
                  checked={picked.includes(i)}
                  onChange={(e) => setPicked((p) => (e.target.checked ? [...p, i] : p.filter((x) => x !== i)))}
                />
                <span>
                  Если {t.if_text} — {t.then_text}
                </span>
              </label>
            ),
          )}
        </div>
      ))}
    </Modal>
  );
}

function NewSphere() {
  const st = useApp();
  const [name, setName] = useState('');
  const close = () => st.open(null);
  const save = async () => {
    const id = await st.addSphere(name);
    if (id) close();
  };
  return (
    <Modal
      title={ru.spheres.dialogTitle}
      onClose={close}
      footer={
        <>
          <span className="flex-1" />
          <Quiet onClick={close}>{ru.rule.cancel}</Quiet>
          <Primary disabled={!name.trim()} onClick={() => void save()}>
            {ru.rule.create}
          </Primary>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input autoFocus className={inputCls} value={name} placeholder="Сон, Работа, Здоровье…" onChange={(e) => setName(e.target.value)} />
      </form>
    </Modal>
  );
}

export function Dialogs() {
  const d = useApp((s) => s.dialog);
  if (!d) return null;
  if (d.kind === 'rule') return <RuleDialog key={d.id ?? 'new'} id={d.id} sphereId={d.sphereId} noteId={d.noteId} />;
  if (d.kind === 'templates') return <Templates />;
  if (d.kind === 'task') return <TaskDialog key={d.id ?? 'new'} id={d.id} sphereId={d.sphereId} />;
  if (d.kind === 'evening') return <EveningDialog key={d.day} day={d.day} />;
  if (d.kind === 'review') return <ReviewDialog key={d.day} day={d.day} />;
  return <NewSphere />;
}
