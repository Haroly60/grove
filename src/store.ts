import { create } from 'zustand';
import { dayKey } from './core/day.ts';
import { uuidv7 } from './core/ids.ts';
import type { Value } from './core/oplog.ts';
import { DEFAULT_MAX_EXPERIMENTS, queueEnd, queueFront, TEMPLATES, type Status } from './core/rules.ts';
import { connect } from './db/connect.ts';
import type { Aim, Application, Check, Feeding, Grove, Intention, Item, Look, Note, OptionRow, Problem, Purchase, Rule, Sale, Slice, Sphere, Task } from './db/grove.ts';
import { itemById, lookKey, purchaseId, spentOf, type Kind } from './core/shop.ts';
import { economy, feedCost } from './core/economy.ts';
import { DEFAULT_CAPACITY, type Capacity } from './core/plan.ts';
import { answerOfAmount, checkId, type Answer, type Reason } from './core/checks.ts';
import { REVIEW_DEFAULT_DAY } from './core/review.ts';
import type { ExportDoc } from './core/transfer.ts';
import { DEFAULT_REMINDERS, type ReminderSettings } from './core/reminders.ts';
import { isTauri } from './db/tauri.ts';
import { budgetCapacity, manualCapacity, readBudget, rhythmDaily, type DayBudget } from './core/budget.ts';
import { parseChecklist } from './core/checklist.ts';
import { ru } from './i18n/ru.ts';

export type Page = 'tree' | 'garden' | 'shop' | 'tasks' | 'problem' | 'inbox' | 'stats' | 'settings' | 'help';

export type Dialog =
  | { kind: 'rule'; id?: string; sphereId?: string; noteId?: string }
  | { kind: 'templates' }
  | { kind: 'evening'; day: string }
  | { kind: 'task'; id?: string; sphereId?: string }
  | { kind: 'sphere' }
  | { kind: 'review'; day: string };

export interface Toast {
  id: number;
  text: string;
  undo?: () => Promise<void>;
  error?: boolean;
}

export interface RuleDraft {
  sphere_id: string;
  if_text: string;
  then_text: string;
  why: string;
  /** ритм (§16.3): раз в неделю и минут за раз; null — обычное правило */
  per_week?: number | null;
  rhythm_min?: number | null;
  /** сколько раз в день: «3 стакана воды» */
  per_day?: number | null;
}

interface AppState {
  page: Page;
  status: 'loading' | 'ready' | 'error';
  error: string;
  grove: Grove | null;
  spheres: Sphere[];
  rules: Rule[];
  /** Рамка окна: своя полоса с кнопками (Windows, по умолчанию), системная или не бывает (Linux, браузер). */
  frame: 'none' | 'custom' | 'native';
  setFrame(custom: boolean): Promise<void>;
  notes: Note[];
  /** корзина Входящих: удалённые записи за TRASH_DAYS дней */
  trash: Note[];
  /** удалённые цели, 30 дней */
  taskTrash: Task[];
  checks: Check[];
  intentions: Intention[];
  tasks: Task[];
  aims: Aim[];
  addAim(sphereId: string, title: string): Promise<void>;
  renameAim(id: string, title: string): Promise<void>;
  deleteAim(id: string): Promise<void>;
  /** «Сделать целью» (§16.3): задача становится отдельной целью, пункты чек-листа — её задачами */
  promoteSlice(sliceId: string): Promise<string | null>;
  slices: Slice[];
  problems: Problem[];
  options: OptionRow[];
  applications: Application[];
  sales: Sale[];
  feedings: Feeding[];
  purchases: Purchase[];
  looks: Look[];
  bedtime: string;
  /** записи, о которых сказали «Это новое» — им не показываем «похоже» */
  markedNew: string[];
  /** день недели обзора (0 — воскресенье) и день, за который обзор сделан */
  /** папка синхронизации (§8), время последнего прохода и ошибка последнего прохода */
  syncDir: string | null;
  backup: { dir: string; count: number; last: string | null } | null;
  backupError: string | null;
  syncLast: number | null;
  syncError: string | null;
  reviewDay: number;
  reviewDone: string | null;
  /** проблема, отложенная «на завтра утро» */
  problemLater: { problemId: string; day: string } | null;
  /** план дня (meta `today_plan`): закреплён при первом показе, правки руками */
  todayPlan: TodayPlan | null;
  /** вечером «Завтра» (meta `today_carry`): задачи встанут первыми в этот день */
  todayCarry: { day: string; ids: string[] } | null;
  setTodayPlan(p: TodayPlan): Promise<void>;
  carryTo(day: string, ids: string[]): Promise<void>;
  /** ёмкость «вручную» (meta `capacity`) */
  capacity: Capacity;
  /** бюджет дня (meta `day_budget`); null — режим «вручную» */
  budget: DayBudget | null;
  /** ёмкость, по которой планировать: из бюджета дня или ручная */
  cap: Capacity;
  skips: Record<string, string>;
  dayFocus: { day: string; sphereId: string } | null;
  reminders: ReminderSettings;
  maxExp: number;
  hotkey: string;
  focus: string | null;
  dialog: Dialog | null;
  toast: Toast | null;

  go(page: Page): void;
  setFocus(id: string | null): void;
  open(d: Dialog | null): void;
  say(text: string, undo?: () => Promise<void>): void;
  load(): Promise<void>;
  reload(): Promise<void>;

  addNote(text: string): Promise<boolean>;
  setNoteKind(id: string, kind: Note['kind']): Promise<void>;
  deleteNote(id: string): Promise<void>;
  restoreNote(id: string): Promise<void>;
  restoreTask(id: string): Promise<void>;

  addSphere(name: string): Promise<string | null>;
  renameSphere(id: string, name: string): Promise<void>;
  moveSphere(id: string, dir: -1 | 1): Promise<void>;
  deleteSphere(id: string): Promise<void>;

  createRule(d: RuleDraft, status: Status, opts?: { demote?: string; noteId?: string }): Promise<boolean>;
  editRule(id: string, d: RuleDraft): Promise<boolean>;
  newVersion(id: string, d: RuleDraft): Promise<boolean>;
  setRuleStatus(id: string, status: Status, demote?: string): Promise<boolean>;
  moveInQueue(id: string, dir: -1 | 1): Promise<void>;
  deleteRule(id: string): Promise<void>;
  addTemplates(indexes: number[]): Promise<boolean>;

  answer(targetId: string, day: string, answer: Answer, reason?: Reason | null, reasonText?: string): Promise<boolean>;
  /** Привычка с количеством: сколько сделано за день (ответ выводится сам). */
  count(ruleId: string, day: string, amount: number): Promise<boolean>;
  addIntention(text: string, day: string): Promise<void>;
  removeIntention(id: string): Promise<void>;
  skipHint(key: string): Promise<void>;
  focusDay(sphereId: string): Promise<void>;
  setReminders(r: Partial<ReminderSettings>): Promise<void>;
  saveTask(d: TaskDraft, id?: string): Promise<boolean>;
  toggleSlice(id: string, day: string | null): Promise<void>;
  /** рынок (§15.2): продать урожай направлений по сегодня */
  sell(sphereIds: string[]): Promise<void>;
  /** подкормить цель: уровень пышности за удобрение её направления */
  feed(taskId: string): Promise<void>;
  /** Купить вещь (если монет хватает) и сразу выбрать её; sphereId — для горшка и украшения. */
  buy(item: string, sphereId?: string): Promise<void>;
  /** Выбрать купленную вещь. */
  choose(kind: Kind, item: string, sphereId?: string): Promise<void>;
  shiftTask(id: string, personalDue: string): Promise<void>;
  deleteTask(id: string): Promise<void>;
  setCapacity(c: Capacity): Promise<void>;
  setBudget(b: DayBudget | null): Promise<void>;
  chooseOption(problemId: string, optionId: string): Promise<boolean>;
  cancelApplication(id: string): Promise<void>;
  deferProblem(problemId: string | null): Promise<void>;
  /** Правка «Что-то мешает» (§5.1 «всё редактируемо»). */
  addProblem(name: string): Promise<string | null>;
  changeProblem(id: string, fields: { name?: string; sphere_id?: string | null }): Promise<void>;
  deleteProblem(id: string): Promise<void>;
  addOption(problemId: string, title: string): Promise<void>;
  changeOption(id: string, fields: Partial<Pick<OptionRow, 'title' | 'duration_min' | 'energy' | 'window_to' | 'effects' | 'cost'>>): Promise<void>;
  deleteOption(id: string): Promise<void>;
  setBedtime(t: string): Promise<void>;
  markNew(noteId: string): Promise<void>;
  setReviewDay(d: number): Promise<void>;
  setSyncDir(dir: string | null): Promise<void>;
  syncNow(): Promise<boolean>;
  exportData(): Promise<void>;
  /** применить разобранный файл экспорта */
  importData(doc: ExportDoc): Promise<boolean>;
  finishReview(day: string): Promise<void>;
  setMaxExp(n: number): Promise<void>;
  setHotkey(hk: string): Promise<string | null>;
}

export interface TaskDraft {
  title: string;
  sphere_id: string;
  estimate_min: number | null;
  deadline: string | null;
  personal_due: string | null;
  important: boolean;
  steps: { id?: string; title: string; estimate_min: number | null; due?: string | null; checklist?: string }[];
  /** ориентир (§16.3) */
  aim_id?: string | null;
  /** вид дерева (plant.ts); null — дерево месяца посадки */
  species: string | null;
  /** повторы: задачи не чаще раза в N дней */
  repeat_gap: number | null;
}

let toastSeq = 0;
let syncing = false;
let loading = false;
/** Сколько дней удалённая запись лежит в корзине Входящих. */
export const TRASH_DAYS = 30;

const today = () => dayKey(new Date());

export interface TodayPlan {
  day: string;
  /** задачи (дольки) дня по порядку, с причиной и перерывом после */
  items: { id: string; reason: string; rest?: number }[];
  /** убранные руками — не предлагать снова сегодня */
  removed: string[];
}

export const useApp = create<AppState>((set, get) => {
  /** Любое действие с базой: ошибка — понятный тост, а не тишина. */
  async function run(fn: (g: Grove) => Promise<void>): Promise<boolean> {
    const g = get().grove;
    if (!g) return false;
    try {
      await fn(g);
      await get().reload();
      notifyOthers();
      return true;
    } catch (e) {
      set({ toast: { id: ++toastSeq, text: ru.errors.save(e instanceof Error ? e.message : String(e)), error: true } });
      return false;
    }
  }

  /** Поля статуса: эксперимент начинается сегодня, очередь — в конец. */
  function statusFields(status: Status): Record<string, Value> {
    if (status === 'experiment') return { status, exp_start: today() };
    if (status === 'queue') return { status, queue_pos: queueEnd(get().rules) };
    return { status };
  }

  function demoteItem(id: string): Item {
    return { op: 'change', entity: 'rules', id, fields: { status: 'queue', queue_pos: queueFront(get().rules) } };
  }

  return {
    page: 'tree',
    status: 'loading',
    error: '',
    grove: null,
    spheres: [],
    rules: [],
    frame: 'none',
    notes: [],
    trash: [],
    taskTrash: [],
    checks: [],
    intentions: [],
    tasks: [],
    aims: [],
    slices: [],
    problems: [],
    options: [],
    applications: [],
    sales: [],
    feedings: [],
    purchases: [],
    looks: [],
    bedtime: '23:30',
    markedNew: [],
    syncDir: null,
    backup: null,
    backupError: null,
    syncLast: null,
    syncError: null,
    reviewDay: REVIEW_DEFAULT_DAY,
    reviewDone: null,
    problemLater: null,
    capacity: DEFAULT_CAPACITY,
    budget: null,
    todayPlan: null,
    todayCarry: null,
    cap: DEFAULT_CAPACITY,
    skips: {},
    dayFocus: null,
    reminders: DEFAULT_REMINDERS,
    maxExp: DEFAULT_MAX_EXPERIMENTS,
    hotkey: 'Ctrl+Alt+Space',
    focus: null,
    dialog: null,
    toast: null,

    go: (page) => set({ page, focus: page === 'tree' ? get().focus : null }),
    setFocus: (focus) => set({ focus, page: 'tree' }),
    open: (dialog) => set({ dialog }),
    say: (text, undo) => set({ toast: { id: ++toastSeq, text, undo } }),

    async load() {
      // StrictMode вызывает эффект дважды — открываем базу один раз.
      if (get().grove || loading) return;
      loading = true;
      try {
        const grove = await connect();
        set({ grove });
        await get().reload();
        set({ status: 'ready' });
        if (isTauri()) {
          const { listen } = await import('@tauri-apps/api/event');
          await listen('grove:changed', () => void get().reload());
          const { invoke } = await import('@tauri-apps/api/core');
          const p = await invoke<{ os: string }>('platform');
          // Рамку снимает lib.rs при старте; здесь только рисуем свою полосу (Windows).
          if (p.os === 'windows') set({ frame: (await grove.getMeta('titlebar')) === 'native' ? 'native' : 'custom' });
        } else if (new URLSearchParams(location.search).get('frame') === 'custom') set({ frame: 'custom' }); // снимки
      } catch (e) {
        set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
      }
    },

    async reload() {
      const g = get().grove;
      if (!g) return;
      const [spheres, rules, notes, checks, intentions, maxExp, hotkey, skips, reminders] = await Promise.all([
        g.spheres(),
        g.rules(),
        g.notes(),
        g.checks(),
        g.intentions(),
        g.getMeta('max_experiments'),
        g.getMeta('hotkey'),
        g.getMeta('hint_skips'),
        g.getMeta('reminders'),
      ]);
      const [df, tasks, slices, capacity, budgetJson, tp, tc] = await Promise.all([g.getMeta('day_focus'), g.tasks(), g.slices(), g.getMeta('capacity'), g.getMeta('day_budget'), g.getMeta('today_plan'), g.getMeta('today_carry')]);
      const [sales, feedings, trash, aims, purchases, looks, taskTrash] = await Promise.all([g.sales(), g.feedings(), g.trashNotes(TRASH_DAYS), g.aims(), g.purchases(), g.looks(), g.trashTasks(TRASH_DAYS)]);
      const [problems, options, applications, bedtime, later, markedNew, reviewDay, reviewDone, syncDir, syncLast] = await Promise.all([g.problems(), g.options(), g.applications(), g.getMeta('bedtime'), g.getMeta('problem_later'), g.getMeta('marked_new'), g.getMeta('review_day'), g.getMeta('review_done'), g.getMeta('sync_dir'), g.getMeta('sync_last')]);
      const live = new Set(spheres.map((s) => s.id));
      const manual: Capacity = capacity ? JSON.parse(capacity) : DEFAULT_CAPACITY;
      const budget = readBudget(budgetJson);
      const liveTasks = tasks.filter((t) => live.has(t.sphere_id));
      const taskIds = new Set(liveTasks.map((t) => t.id));
      set({
        tasks: liveTasks,
        aims: aims.filter((a) => live.has(a.sphere_id)),
        slices: slices.filter((s) => taskIds.has(s.task_id)),
        capacity: manual,
        todayPlan: tp ? JSON.parse(tp) : null,
        todayCarry: tc ? JSON.parse(tc) : null,
        budget,
        cap: budget ? budgetCapacity(budget, bedtime ?? '23:30', rhythmDaily(rules)) : manualCapacity(manual, rhythmDaily(rules)),
        problems,
        options,
        applications,
        sales,
        feedings,
        purchases,
        looks,
        bedtime: bedtime ?? '23:30',
        markedNew: markedNew ? JSON.parse(markedNew) : [],
        reviewDay: reviewDay ? Number(reviewDay) : REVIEW_DEFAULT_DAY,
        reviewDone,
        syncDir: syncDir || null,
        syncLast: syncLast ? Number(syncLast) : null,
        problemLater: later ? JSON.parse(later) : null,
        spheres,
        // Правила удалённого направления скрыты, но не стёрты: «Отменить» вернёт их вместе с веткой.
        rules: rules.filter((r) => live.has(r.sphere_id)),
        notes,
        trash,
        taskTrash: taskTrash.filter((t) => live.has(t.sphere_id)),
        checks,
        intentions,
        skips: skips ? JSON.parse(skips) : {},
        dayFocus: df ? JSON.parse(df) : null,
        reminders: { ...DEFAULT_REMINDERS, ...(reminders ? JSON.parse(reminders) : {}) },
        maxExp: maxExp ? Number(maxExp) : DEFAULT_MAX_EXPERIMENTS,
        hotkey: hotkey ?? 'Ctrl+Alt+Space',
        focus: get().focus && live.has(get().focus!) ? get().focus : null,
      });
    },

    async addNote(text) {
      const t = text.trim();
      if (!t) return false;
      let id = '';
      const ok = await run(async (g) => {
        id = await g.create('notes', { text: t, kind: 'inbox', created_at: Date.now() });
      });
      if (ok) get().say(ru.inbox.saved, () => get().grove!.remove('notes', id).then(get().reload));
      return ok;
    },

    async setNoteKind(id, kind) {
      const prev = get().notes.find((n) => n.id === id)?.kind;
      const ok = await run((g) => g.change('notes', id, { kind }));
      if (ok && prev) get().say(ru.inbox.moved[kind], () => get().grove!.change('notes', id, { kind: prev }).then(get().reload));
    },

    async deleteNote(id) {
      const ok = await run((g) => g.remove('notes', id));
      if (ok) get().say(ru.inbox.deleted, () => get().grove!.change('notes', id, { deleted: 0 }).then(get().reload));
    },

    async setFrame(custom) {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().setDecorations(!custom);
      await get().grove?.setMeta('titlebar', custom ? 'custom' : 'native');
      set({ frame: custom ? 'custom' : 'native' });
    },

    async restoreTask(id) {
      const ok = await run((g) => g.change('tasks', id, { deleted: 0 }));
      if (ok) get().say(ru.tasks.restored);
    },

    async restoreNote(id) {
      const ok = await run((g) => g.change('notes', id, { deleted: 0 }));
      if (ok) get().say(ru.inbox.restored);
    },

    async addSphere(name) {
      const n = name.trim();
      if (!n) return null;
      let id: string | null = null;
      const pos = Math.max(-1, ...get().spheres.map((s) => s.position)) + 1;
      await run(async (g) => {
        id = await g.create('spheres', { name: n, position: pos });
      });
      return id;
    },

    async renameSphere(id, name) {
      const n = name.trim();
      const cur = get().spheres.find((s) => s.id === id);
      if (!n || !cur || cur.name === n) return;
      await run((g) => g.change('spheres', id, { name: n }));
    },

    async moveSphere(id, dir) {
      const list = get().spheres;
      const i = list.findIndex((s) => s.id === id), j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return;
      await run((g) =>
        g.apply([
          { op: 'change', entity: 'spheres', id: list[i].id, fields: { position: list[j].position } },
          { op: 'change', entity: 'spheres', id: list[j].id, fields: { position: list[i].position } },
        ]),
      );
    },

    async deleteSphere(id) {
      const name = get().spheres.find((s) => s.id === id)?.name ?? '';
      const ok = await run((g) => g.remove('spheres', id));
      if (ok) get().say(ru.spheres.deleted(name), () => get().grove!.change('spheres', id, { deleted: 0 }).then(get().reload));
    },

    async createRule(d, status, opts = {}) {
      const id = uuidv7();
      const items: Item[] = [
        {
          op: 'create',
          entity: 'rules',
          id,
          fields: {
            sphere_id: d.sphere_id,
            if_text: d.if_text.trim(),
            then_text: d.then_text.trim(),
            why: d.why.trim(),
            per_week: d.per_week ?? null,
            rhythm_min: d.per_week ? (d.rhythm_min ?? null) : null,
            per_day: d.per_day && d.per_day > 1 ? d.per_day : null,
            version: 1,
            source_note_id: opts.noteId ?? null,
            created_at: Date.now(),
            ...statusFields(status),
          },
        },
      ];
      if (opts.demote) items.push(demoteItem(opts.demote));
      // Записи из Входящих, ставшие правилом, уходят из Входящих; «о себе» остаются корнем.
      const note = opts.noteId ? get().notes.find((n) => n.id === opts.noteId) : null;
      if (note && note.kind === 'inbox') items.push({ op: 'change', entity: 'notes', id: note.id, fields: { kind: 'self' } });
      const ok = await run((g) => g.apply(items));
      if (ok && note) get().say(ru.rule.fromNoteDone);
      return ok;
    },

    editRule(id, d) {
      return run((g) =>
        g.change('rules', id, { sphere_id: d.sphere_id, if_text: d.if_text.trim(), then_text: d.then_text.trim(), why: d.why.trim(), per_week: d.per_week ?? null, rhythm_min: d.per_week ? (d.rhythm_min ?? null) : null, per_day: d.per_day && d.per_day > 1 ? d.per_day : null }),
      );
    },

    newVersion(id, d) {
      const old = get().rules.find((r) => r.id === id);
      if (!old) return Promise.resolve(false);
      const status: Status = old.status === 'archive' ? 'queue' : old.status;
      return run((g) =>
        g.apply([
          { op: 'change', entity: 'rules', id, fields: { status: 'archive' } },
          {
            op: 'create',
            entity: 'rules',
            id: uuidv7(),
            fields: {
              sphere_id: d.sphere_id,
              if_text: d.if_text.trim(),
              then_text: d.then_text.trim(),
              why: d.why.trim(),
              per_week: d.per_week ?? null,
              rhythm_min: d.per_week ? (d.rhythm_min ?? null) : null,
              per_day: d.per_day && d.per_day > 1 ? d.per_day : null,
              version: old.version + 1,
              prev_id: old.id,
              source_note_id: old.source_note_id,
              created_at: Date.now(),
              // Новая версия — новый эксперимент: счёт дней заново.
              ...(status === 'queue' ? { status, queue_pos: old.queue_pos } : statusFields(status)),
            },
          },
        ]),
      );
    },

    setRuleStatus(id, status, demote) {
      const items: Item[] = [{ op: 'change', entity: 'rules', id, fields: statusFields(status) }];
      if (demote) items.push(demoteItem(demote));
      return run((g) => g.apply(items));
    },

    async moveInQueue(id, dir) {
      const q = get().rules.filter((r) => r.status === 'queue').sort((a, b) => a.queue_pos - b.queue_pos);
      const i = q.findIndex((r) => r.id === id), j = i + dir;
      if (i < 0 || j < 0 || j >= q.length) return;
      // Позиции могут совпадать (вытеснение в начало) — переставляем по индексам.
      await run((g) =>
        g.apply([
          { op: 'change', entity: 'rules', id: q[i].id, fields: { queue_pos: j } },
          { op: 'change', entity: 'rules', id: q[j].id, fields: { queue_pos: i } },
          ...q.filter((_, k) => k !== i && k !== j).map((r): Item => ({ op: 'change', entity: 'rules', id: r.id, fields: { queue_pos: q.indexOf(r) } })),
        ]),
      );
    },

    async deleteRule(id) {
      const ok = await run((g) => g.remove('rules', id));
      if (ok) get().say(ru.rules.deleted, () => get().grove!.change('rules', id, { deleted: 0 }).then(get().reload));
    },

    addTemplates(indexes) {
      const st = get();
      const items: Item[] = [];
      const sphereIds = new Map(st.spheres.map((s) => [s.name, s.id]));
      let pos = Math.max(-1, ...st.spheres.map((s) => s.position)) + 1;
      let free = Math.max(0, st.maxExp - st.rules.filter((r) => r.status === 'experiment').length);
      let qpos = queueEnd(st.rules);
      for (const i of indexes) {
        const t = TEMPLATES[i];
        let sid = sphereIds.get(t.sphere);
        if (!sid) {
          sid = uuidv7();
          sphereIds.set(t.sphere, sid);
          items.push({ op: 'create', entity: 'spheres', id: sid, fields: { name: t.sphere, position: pos++ } });
        }
        const status: Record<string, Value> = free > 0 ? (free--, { status: 'experiment', exp_start: today() }) : { status: 'queue', queue_pos: qpos++ };
        items.push({
          op: 'create',
          entity: 'rules',
          id: uuidv7(),
          fields: { sphere_id: sid, if_text: t.if_text, then_text: t.then_text, why: '', version: 1, created_at: Date.now(), per_day: t.per_day ?? null, ...status },
        });
      }
      return run((g) => g.apply(items));
    },

    answer(targetId, day, answer, reason = null, reasonText = '') {
      return run((g) =>
        g.upsert('checks', checkId(targetId, day), {
          target_id: targetId,
          day,
          answer,
          reason: answer === 'no' || answer === 'partial' ? reason : null,
          reason_text: reason === 'other' ? reasonText.trim() : '',
        }),
      );
    },

    count(ruleId, day, amount) {
      const r = get().rules.find((x) => x.id === ruleId);
      if (!r?.per_day) return Promise.resolve(false);
      const n = Math.max(0, Math.min(r.per_day * 3, amount));
      const answer = answerOfAmount(n, r.per_day);
      const prev = get().checks.find((c) => c.target_id === ruleId && c.day === day);
      return run((g) =>
        g.upsert('checks', checkId(ruleId, day), {
          target_id: ruleId,
          day,
          answer,
          amount: n,
          reason: answer === 'yes' ? null : (prev?.reason ?? null),
          reason_text: answer === 'yes' ? '' : (prev?.reason_text ?? ''),
        }),
      );
    },

    async addIntention(text, day) {
      const t = text.trim();
      if (!t) return;
      const pos = get().intentions.filter((i) => i.day === day).length;
      await run(async (g) => {
        await g.create('intentions', { day, text: t, position: pos });
      });
    },

    async removeIntention(id) {
      await run((g) => g.remove('intentions', id));
    },

    async skipHint(key) {
      const skips = { ...get().skips, [key]: today() };
      await run((g) => g.setMeta('hint_skips', JSON.stringify(skips)));
    },

    async focusDay(sphereId) {
      await run((g) => g.setMeta('day_focus', JSON.stringify({ day: today(), sphereId })));
      get().setFocus(sphereId);
    },

    saveTask(d, id) {
      const items: Item[] = [];
      const tid = id ?? uuidv7();
      const fields: Record<string, Value> = {
        sphere_id: d.sphere_id,
        title: d.title.trim(),
        estimate_min: d.estimate_min,
        deadline: d.deadline,
        personal_due: d.personal_due,
        important: d.important ? 1 : 0,
        species: d.species,
        repeat_gap: d.repeat_gap,
        aim_id: d.aim_id ?? null,
      };
      items.push(id ? { op: 'change', entity: 'tasks', id, fields } : { op: 'create', entity: 'tasks', id: tid, fields: { ...fields, created_at: Date.now() } });
      // Без шагов дело — одна долька с его названием.
      const steps = d.steps.filter((s) => s.title.trim());
      const want = steps.length ? steps : [{ id: d.steps.find((s) => s.id)?.id, title: d.title.trim(), estimate_min: null }];
      const old = get().slices.filter((s) => s.task_id === tid);
      want.forEach((s, position) => {
        const f: Record<string, Value> = { title: s.title.trim(), estimate_min: s.estimate_min, position, due: s.due ?? null, checklist: s.checklist ?? '' };
        if (s.id && old.some((o) => o.id === s.id)) items.push({ op: 'change', entity: 'slices', id: s.id, fields: f });
        else items.push({ op: 'create', entity: 'slices', id: uuidv7(), fields: { ...f, task_id: tid, done_day: null } });
      });
      for (const o of old) if (!want.some((s) => s.id === o.id)) items.push({ op: 'change', entity: 'slices', id: o.id, fields: { deleted: 1 } });
      return run((g) => g.apply(items));
    },

    async toggleSlice(id, day) {
      const coins = () => {
        const x = get();
        return economy(x.rules, x.checks, x.tasks, x.slices, x.sales, x.feedings, spentOf(x.purchases)).coins;
      };
      const before = coins();
      const prev = get().slices.find((s) => s.id === id)?.done_day ?? null;
      const ok = await run((g) => g.change('slices', id, { done_day: day }));
      // Видно, что сделанное дало: «+4 монеты» (а за последнюю задачу — и бонус цели). Нажал случайно — «Отменить».
      const gain = coins() - before;
      if (ok && gain > 0) get().say(ru.eco.earned(gain), () => get().grove!.change('slices', id, { done_day: prev }).then(get().reload));
      if (ok && gain < 0) get().say(ru.eco.lost(-gain));
    },

    async sell(sphereIds) {
      const day = today();
      const ids = sphereIds.map((s) => `sale:${s}:${day}`);
      const ok = await run(async (g) => {
        for (const [i, s] of sphereIds.entries()) await g.upsert('sales', ids[i], { sphere_id: s, day, deleted: 0 });
      });
      if (ok)
        get().say(ru.eco.sold, async () => {
          for (const id of ids) await get().grove!.change('sales', id, { deleted: 1 });
          await get().reload();
        });
    },

    async feed(taskId) {
      const x = get();
      const t = x.tasks.find((t) => t.id === taskId);
      if (!t) return;
      const total = x.slices.filter((s) => s.task_id === taskId).length;
      const amount = feedCost(total);
      const have = economy(x.rules, x.checks, x.tasks, x.slices, x.sales, x.feedings).spheres.get(t.sphere_id)?.fertilizer ?? 0;
      if (have < amount) return;
      let fid = '';
      const ok = await run(async (g) => {
        fid = await g.create('feedings', { task_id: taskId, sphere_id: t.sphere_id, amount, day: today() });
      });
      if (ok) get().say(ru.eco.fed, () => get().grove!.change('feedings', fid, { deleted: 1 }).then(get().reload));
    },

    async buy(item, sphereId) {
      const it = itemById(item);
      const x = get();
      if (!it || x.purchases.some((p) => p.item === item)) return;
      const coins = economy(x.rules, x.checks, x.tasks, x.slices, x.sales, x.feedings, spentOf(x.purchases)).coins;
      if (coins < it.price) return;
      const key = lookKey(it.kind, sphereId);
      const prev = x.looks.find((l) => l.id === key)?.value ?? null;
      const id = purchaseId(item);
      const ok = await run(async (g) => {
        await g.upsert('purchases', id, { item, price: it.price, day: today(), deleted: 0 });
        await g.upsert('looks', key, { value: item, deleted: 0 });
      });
      if (ok)
        get().say(ru.shop.bought(it.name, it.price), async () => {
          const g = get().grove!;
          await g.change('purchases', id, { deleted: 1 });
          await g.upsert('looks', key, prev ? { value: prev, deleted: 0 } : { value: '', deleted: 1 });
          await get().reload();
        });
    },

    async choose(kind, item, sphereId) {
      await run((g) => g.upsert('looks', lookKey(kind, sphereId), { value: item, deleted: 0 }));
    },

    async shiftTask(id, personalDue) {
      const prev = get().tasks.find((t) => t.id === id)?.personal_due ?? null;
      const ok = await run((g) => g.change('tasks', id, { personal_due: personalDue }));
      if (ok) get().say(ru.tasks.shifted, () => get().grove!.change('tasks', id, { personal_due: prev }).then(get().reload));
    },

    async addAim(sphereId, title) {
      const t = title.trim();
      if (!t) return;
      const pos = Math.max(-1, ...get().aims.filter((a) => a.sphere_id === sphereId).map((a) => a.position)) + 1;
      await run((g) => g.create('aims', { sphere_id: sphereId, title: t, position: pos, created_at: Date.now() }).then(() => undefined));
    },

    async renameAim(id, title) {
      const t = title.trim();
      if (t) await run((g) => g.change('aims', id, { title: t }));
    },

    async deleteAim(id) {
      const items: Item[] = [{ op: 'change', entity: 'aims', id, fields: { deleted: 1 } }];
      const linked = get().tasks.filter((t) => t.aim_id === id);
      for (const t of linked) items.push({ op: 'change', entity: 'tasks', id: t.id, fields: { aim_id: null } });
      const ok = await run((g) => g.apply(items));
      if (ok)
        get().say(ru.aims.deleted, () =>
          get().grove!.apply([{ op: 'change', entity: 'aims', id, fields: { deleted: 0 } }, ...linked.map((t) => ({ op: 'change' as const, entity: 'tasks' as const, id: t.id, fields: { aim_id: id } }))]).then(get().reload),
        );
    },

    async promoteSlice(sliceId) {
      const st = get();
      const s = st.slices.find((x) => x.id === sliceId);
      const t = s && st.tasks.find((x) => x.id === s.task_id);
      if (!s || !t) return null;
      const tid = uuidv7();
      const list = parseChecklist(s.checklist);
      const steps = list.length ? list : [{ t: s.title, done: false }];
      const items: Item[] = [
        {
          op: 'create',
          entity: 'tasks',
          id: tid,
          fields: { sphere_id: t.sphere_id, title: s.title, estimate_min: s.estimate_min, deadline: t.deadline, personal_due: s.due ?? t.personal_due, important: t.important, species: null, repeat_gap: null, aim_id: t.aim_id ?? null, created_at: Date.now() },
        },
        ...steps.map((x, position): Item => ({ op: 'create', entity: 'slices', id: uuidv7(), fields: { task_id: tid, title: x.t, estimate_min: null, position, done_day: x.done ? today() : null, due: null, checklist: '' } })),
        { op: 'change', entity: 'slices', id: s.id, fields: { deleted: 1 } },
      ];
      // Последняя задача цели ушла — цель остаётся пустой: её задача — с её названием (как «без шагов»).
      if (st.slices.filter((x) => x.task_id === t.id).length === 1)
        items.push({ op: 'create', entity: 'slices', id: uuidv7(), fields: { task_id: t.id, title: t.title, estimate_min: null, position: 0, done_day: null, due: null, checklist: '' } });
      const ok = await run((g) => g.apply(items));
      if (!ok) return null;
      get().say(ru.aims.promoted(s.title));
      return tid;
    },

    async deleteTask(id) {
      const ok = await run((g) => g.remove('tasks', id));
      if (ok) get().say(ru.tasks.deleted, () => get().grove!.change('tasks', id, { deleted: 0 }).then(get().reload));
    },

    chooseOption(problemId, optionId) {
      return run(async (g) => {
        await g.create('applications', { option_id: optionId, problem_id: problemId, day: today() });
      });
    },

    async cancelApplication(id) {
      await run((g) => g.remove('applications', id));
    },

    async addProblem(name) {
      const n = name.trim();
      if (!n) return null;
      let id: string | null = null;
      const pos = Math.max(-1, ...get().problems.map((p) => p.position)) + 1;
      await run(async (g) => {
        id = await g.create('problems', { name: n, sphere_id: null, position: pos });
      });
      return id;
    },

    async changeProblem(id, fields) {
      if (fields.name !== undefined && !fields.name.trim()) return;
      await run((g) => g.change('problems', id, fields.name !== undefined ? { ...fields, name: fields.name.trim() } : fields));
    },

    async deleteProblem(id) {
      const name = get().problems.find((p) => p.id === id)?.name ?? '';
      const ok = await run((g) => g.remove('problems', id));
      if (ok) get().say(ru.problems.edit.deleted(name), () => get().grove!.change('problems', id, { deleted: 0 }).then(get().reload));
    },

    async addOption(problemId, title) {
      const t = title.trim();
      if (!t) return;
      const pos = Math.max(-1, ...get().options.filter((o) => o.problem_id === problemId).map((o) => o.position)) + 1;
      // новый вариант: эффективность по умолчанию 0.5 — дальше её уточняют вечерние «помогло?»
      await run((g) => g.create('options', { problem_id: problemId, title: t, duration_min: 15, energy: 'mid', window_to: null, effects: '', cost: 0, base: 0.5, position: pos }).then(() => undefined));
    },

    async changeOption(id, fields) {
      if (fields.title !== undefined && !fields.title.trim()) return;
      await run((g) => g.change('options', id, fields.title !== undefined ? { ...fields, title: fields.title.trim() } : fields));
    },

    async deleteOption(id) {
      const title = get().options.find((o) => o.id === id)?.title ?? '';
      const ok = await run((g) => g.remove('options', id));
      if (ok) get().say(ru.problems.edit.optionDeleted(title), () => get().grove!.change('options', id, { deleted: 0 }).then(get().reload));
    },

    async deferProblem(problemId) {
      const [y, m, d] = today().split('-').map(Number);
      const tomorrow = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
      await run((g) => g.setMeta('problem_later', problemId ? JSON.stringify({ problemId, day: tomorrow }) : ''));
    },

    async markNew(noteId) {
      const next = [...get().markedNew, noteId].slice(-500);
      await run((g) => g.setMeta('marked_new', JSON.stringify(next)));
    },

    async setSyncDir(dir) {
      const g = get().grove;
      if (!g) return;
      const v = dir?.trim() || '';
      await g.setMeta('sync_dir', v);
      // Другая папка — читаем её с начала.
      await g.setMeta('sync_cursors', '{}');
      await g.setMeta('sync_sent', '');
      set({ syncDir: v || null, syncError: null });
    },

    async syncNow() {
      const { grove: g, syncDir: dir } = get();
      if (!g || !dir || syncing) return false;
      if (!isTauri()) {
        set({ syncError: ru.sync.noApp });
        return false;
      }
      syncing = true;
      try {
        const [{ syncOnce }, { tauriSyncFs }] = await Promise.all([import('./db/sync.ts'), import('./db/tauri-syncfs.ts')]);
        const r = await syncOnce(g.db, tauriSyncFs, dir);
        set({ syncLast: Date.now(), syncError: null });
        if (r.received) await get().reload();
        return true;
      } catch (e) {
        set({ syncError: e instanceof Error ? e.message : String(e) });
        return false;
      } finally {
        syncing = false;
      }
    },

    async exportData() {
      const g = get().grove;
      if (!g) return;
      try {
        const { exportGrove } = await import('./db/transfer.ts');
        const text = JSON.stringify(await exportGrove(g), null, 1);
        const name = `grove-${dayKey(new Date())}.json`;
        if (isTauri()) {
          const { invoke } = await import('@tauri-apps/api/core');
          const path = await invoke<string>('save_export', { name, text });
          get().say(ru.data.saved(path));
        } else {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
          a.download = name;
          a.click();
          URL.revokeObjectURL(a.href);
        }
      } catch (e) {
        set({ toast: { id: ++toastSeq, text: ru.data.exportFailed(e instanceof Error ? e.message : String(e)), error: true } });
      }
    },

    async importData(doc) {
      return run(async (g) => {
        const { applyImport } = await import('./db/transfer.ts');
        const r = await applyImport(g, doc);
        get().say(ru.data.imported(r.created, r.changed));
      });
    },

    async setReviewDay(d) {
      await run((g) => g.setMeta('review_day', String(d)));
    },

    async finishReview(day) {
      await run((g) => g.setMeta('review_done', day));
    },

    async setBedtime(t) {
      await run((g) => g.setMeta('bedtime', t));
    },

    async setTodayPlan(p) {
      set({ todayPlan: p });
      await run((g) => g.setMeta('today_plan', JSON.stringify(p)));
    },

    async carryTo(day, ids) {
      const ok = await run((g) => g.setMeta('today_carry', JSON.stringify({ day, ids })));
      if (ok) get().say(ru.today.carried(ids.length), () => get().grove!.setMeta('today_carry', '').then(get().reload));
    },

    async setBudget(b) {
      // Сразу в состоянии: поля «Моего дня» сохраняются по уходу из поля одно за другим — иначе следующее затрёт предыдущее.
      set({ budget: b, cap: b ? budgetCapacity(b, get().bedtime, rhythmDaily(get().rules)) : manualCapacity(get().capacity, rhythmDaily(get().rules)) });
      // Без reload: он прочитал бы базу до следующей записи и вернул старое значение.
      try {
        await get().grove?.setMeta('day_budget', b ? JSON.stringify(b) : '');
      } catch (e) {
        set({ toast: { id: ++toastSeq, text: ru.errors.save(e instanceof Error ? e.message : String(e)), error: true } });
      }
    },

    async setCapacity(c) {
      await run((g) => g.setMeta('capacity', JSON.stringify(c)));
    },

    async setReminders(r) {
      const next = { ...get().reminders, ...r };
      await run((g) => g.setMeta('reminders', JSON.stringify(next)));
    },

    async setMaxExp(n) {
      await run((g) => g.setMeta('max_experiments', String(n)));
    },

    async setHotkey(hk) {
      if (!isTauri()) return ru.settings.hotkeyNoApp;
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('set_hotkey', { hotkey: hk });
      } catch (e) {
        return String(e);
      }
      await run((g) => g.setMeta('hotkey', hk));
      return null;
    },
  };
});

/** Окно записи и главное окно видят одну базу: сообщаем остальным окнам, что данные изменились. */
export function notifyOthers(): void {
  if (!isTauri()) return;
  void import('@tauri-apps/api/event').then(({ emit }) => emit('grove:changed')).catch(() => {});
}
