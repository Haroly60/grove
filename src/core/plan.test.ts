import { describe, expect, it } from 'vitest';
import { daysBetween } from './day.ts';
import {
  defaultPersonalDue,
  fmtMin,
  overloaded,
  overloadText,
  plan,
  sliceMinutes,
  suggestShift,
  todayTasks,
  type Capacity,
  type SliceLike,
  type TaskLike,
} from './plan.ts';

// 2026-12-14 — понедельник.
const MON = '2026-12-14';
const CAP: Capacity = [240, 120, 120, 120, 120, 120, 240];

let n = 0;
function task(p: Partial<TaskLike> & { id: string }): TaskLike {
  return { title: p.id, sphere_id: 's', estimate_min: null, deadline: null, personal_due: null, important: 0, created_at: n++, ...p };
}
function slices(taskId: string, mins: number[], done: (string | null)[] = []): SliceLike[] {
  return mins.map((m, i) => ({ id: `${taskId}-${i}`, task_id: taskId, title: `${i}`, estimate_min: m, position: i, done_day: done[i] ?? null }));
}

describe('личный дедлайн', () => {
  it('дедлайн − max(1 день, 20%)', () => {
    expect(defaultPersonalDue(MON, '2026-12-16')).toBe('2026-12-15'); // 2 дня → 1 день
    expect(defaultPersonalDue(MON, '2026-12-24')).toBe('2026-12-22'); // 10 дней → 2 дня
    expect(defaultPersonalDue(MON, MON)).toBe(MON);
    expect(defaultPersonalDue(MON, '2026-12-15')).toBe(MON);
  });
});

describe('минуты долек', () => {
  it('своя оценка, остаток поровну, иначе 30', () => {
    const t = task({ id: 'a', estimate_min: 100 });
    const s = [...slices('a', [40]), { id: 'x', task_id: 'a', title: '', estimate_min: null, position: 1, done_day: null }, { id: 'y', task_id: 'a', title: '', estimate_min: null, position: 2, done_day: null }];
    expect([...sliceMinutes(t, s).values()]).toEqual([40, 30, 30]);
    expect([...sliceMinutes(task({ id: 'b' }), [{ ...s[1] }]).values()]).toEqual([30]);
  });
});

describe('планировщик', () => {
  it('раскладывает назад от личного дедлайна, по порядку долек', () => {
    const t = task({ id: 'r', personal_due: '2026-12-17' }); // чт
    const p = plan([t], slices('r', [90, 90, 90]), CAP, MON);
    expect(p.at.get('r-2')).toBe('2026-12-17');
    expect(p.at.get('r-1')).toBe('2026-12-16');
    expect(p.at.get('r-0')).toBe('2026-12-15');
    expect(overloaded(p)).toEqual([]);
  });

  it('сделанные дольки не планируются', () => {
    const t = task({ id: 'r', personal_due: '2026-12-17' });
    const p = plan([t], slices('r', [60, 60], ['2026-12-13', null]), CAP, MON);
    expect(p.at.has('r-0')).toBe(false);
    expect(p.at.get('r-1')).toBe('2026-12-17');
  });

  it('просроченное — на сегодня', () => {
    const p = plan([task({ id: 'o', personal_due: '2026-12-10' })], slices('o', [30]), CAP, MON);
    expect(p.at.get('o-0')).toBe(MON);
  });

  it('важное и ближайшее занимает место раньше', () => {
    const a = task({ id: 'a', personal_due: '2026-12-15', important: 0 });
    const b = task({ id: 'b', personal_due: '2026-12-15', important: 1 });
    const p = plan([a, b], [...slices('a', [120]), ...slices('b', [120])], CAP, MON);
    expect(p.at.get('b-0')).toBe('2026-12-15');
    expect(p.at.get('a-0')).toBe(MON);
  });

  it('дела без дедлайна заполняют свободное место вперёд', () => {
    const a = task({ id: 'a', personal_due: MON });
    const f = task({ id: 'f' });
    const p = plan([a, f], [...slices('a', [100]), ...slices('f', [30, 30])], CAP, MON);
    expect(p.at.get('f-0')).toBe('2026-12-15');
    expect(p.at.get('f-1')).toBe('2026-12-15');
    expect(todayTasks(p, MON)).toEqual(['a']);
  });

  it('не влезло — перегруз на крайнем дне', () => {
    const t = task({ id: 'big', personal_due: MON });
    const p = plan([t], slices('big', [150]), CAP, MON);
    expect(overloaded(p).map((d) => d.day)).toEqual([MON]);
  });
});

describe('перегрузка: конкретное предложение', () => {
  it('«В среду 4 ч при ёмкости 2 ч. Сдвинуть «Почта» на пятницу?»', () => {
    // Важные занимают Пн, Вт, Ср (письмо уступает четвергу отчёт), обычной «Почте» до среды места нет.
    // Внешний дедлайн почты — суббота, так что её можно сдвинуть на пятницу.
    const report = task({ id: 'rep', title: 'Отчёт', personal_due: '2026-12-17', deadline: '2026-12-17', important: 1 });
    const letter = task({ id: 'let', title: 'Письмо', personal_due: '2026-12-17', important: 1 });
    const mail = task({ id: 'mail', title: 'Почта', personal_due: '2026-12-16', deadline: '2026-12-19' });
    const tue = task({ id: 'tue', title: 'Вторник', personal_due: '2026-12-15', important: 1 });
    const mon = task({ id: 'mon', title: 'Понедельник', personal_due: MON, important: 1 });
    const all = [report, letter, mail, tue, mon];
    const s = [...slices('rep', [80]), ...slices('let', [120]), ...slices('mail', [120]), ...slices('tue', [120]), ...slices('mon', [120])];
    const over = overloaded(plan(all, s, CAP, MON));
    expect(over.map((d) => d.day)).toEqual(['2026-12-16']);
    const shift = suggestShift(all, s, CAP, MON, '2026-12-16');
    expect(shift).toEqual({ taskId: 'mail', title: 'Почта', to: '2026-12-18' });
    expect(overloadText(over[0], MON, shift)).toBe('В среду 4 ч при ёмкости 2 ч. Сдвинуть «Почта» на пятницу?');
    // и это действительно снимает перегруз
    expect(overloaded(plan(all.map((t) => (t.id === 'mail' ? { ...t, personal_due: shift!.to } : t)), s, CAP, MON))).toEqual([]);
  });

  it('не сдвигает позже внешнего дедлайна; нет выхода — null', () => {
    const a = task({ id: 'a', title: 'A', personal_due: MON, deadline: MON });
    const s = slices('a', [200]);
    expect(suggestShift([a], s, CAP, MON, MON)).toBeNull();
    expect(overloadText(plan([a], s, CAP, MON).days[0], MON, null)).toBe('Сегодня 3 ч 20 мин при ёмкости 2 ч.');
  });

  it('позже — если внешний дедлайн позволяет', () => {
    const a = task({ id: 'a', title: 'A', personal_due: MON, deadline: '2026-12-20' });
    const b = task({ id: 'b', title: 'B', personal_due: MON, important: 1 });
    const s = [...slices('a', [90]), ...slices('b', [90])];
    expect(suggestShift([a, b], s, CAP, MON, MON)).toEqual({ taskId: 'a', title: 'A', to: '2026-12-15' });
  });
});

it('сдвиг другого дела объясняет, что встанет на место', () => {
  // Пн: врач 15 мин занимает место, и полке (120) не хватает понедельника; Вт занят важными слайдами.
  const slides = task({ id: 'sl', title: 'Слайды', personal_due: '2026-12-15', deadline: '2026-12-15', important: 1 });
  const doc = task({ id: 'doc', title: 'Врач', personal_due: '2026-12-15', deadline: '2026-12-20' });
  const shelf = task({ id: 'sh', title: 'Полка', personal_due: '2026-12-15', deadline: '2026-12-15' });
  const all = [slides, doc, shelf];
  const s = [...slices('sl', [120]), ...slices('doc', [15]), ...slices('sh', [120])];
  const p = plan(all, s, CAP, MON);
  expect(overloaded(p).map((d) => d.day)).toEqual(['2026-12-15']);
  const shift = suggestShift(all, s, CAP, MON, '2026-12-15');
  expect(shift?.title).toBe('Врач');
  expect(overloadText(overloaded(p)[0], MON, shift)).toBe(
    `Завтра 4 ч при ёмкости 2 ч. Сдвинуть «Врач» ${shift!.to === '2026-12-16' ? 'на среду' : 'на ' + shift!.to}? Тогда «Полка» встанет сегодня.`,
  );
});

it('fmtMin', () => {
  expect(fmtMin(40)).toBe('40 мин');
  expect(fmtMin(120)).toBe('2 ч');
  expect(fmtMin(200)).toBe('3 ч 20 мин');
});

describe('повторы (§15.1)', () => {
  const daysOf = (p: ReturnType<typeof plan>, ids: string[]) => ids.map((id) => p.at.get(id)!).sort();
  it('тренировки не встают по две в день, даже если место есть', () => {
    const t = task({ id: 'fit', personal_due: '2026-12-24', repeat_gap: 1 });
    const sl = slices('fit', [60, 60, 60, 60]);
    const d = daysOf(plan([t], sl, CAP, MON), sl.map((s) => s.id));
    expect(new Set(d).size).toBe(4);
    // без повтора — вплотную к дедлайну, по две в день
    const d0 = daysOf(plan([{ ...t, repeat_gap: null }], sl, CAP, MON), sl.map((s) => s.id));
    expect(new Set(d0).size).toBe(2);
  });
  it('через день: промежуток ≥ 2 дней', () => {
    const t = task({ id: 'fit', personal_due: '2026-12-26', repeat_gap: 2 });
    const sl = slices('fit', [45, 45, 45]);
    const d = daysOf(plan([t], sl, CAP, MON), sl.map((s) => s.id));
    for (let i = 1; i < d.length; i++) expect(daysBetween(d[i - 1], d[i])).toBeGreaterThanOrEqual(2);
  });
  it('без срока — вперёд с шагом, сделанная сегодня сдвигает следующую на завтра', () => {
    const t = task({ id: 'fit', repeat_gap: 1 });
    const sl = slices('fit', [30, 30, 30], [MON]);
    const d = daysOf(plan([t], sl, CAP, MON), sl.slice(1).map((s) => s.id));
    expect(d).toEqual(['2026-12-15', '2026-12-16']);
  });
  it('дней не хватает — лишние встают на ближайший день, видно перегруз', () => {
    const t = task({ id: 'fit', personal_due: '2026-12-15', repeat_gap: 1 });
    const sl = slices('fit', [60, 60, 60]);
    const p = plan([t], sl, CAP, MON);
    expect(p.at.get(sl[0].id)).toBe(MON);
  });
});

it('потолок направления: учёба не больше часа в день — остальное раньше', () => {
  const cap: Capacity = Object.assign([480, 480, 480, 480, 480, 480, 480], { sphereMax: { study: 60 } });
  const t = task({ id: 'study', sphere_id: 'study', personal_due: '2026-12-17' });
  const p = plan([t], slices('study', [60, 60, 60]), cap, MON);
  const days = p.days.filter((d) => d.load > 0).map((d) => [d.day, d.load]);
  expect(days).toEqual([['2026-12-15', 60], ['2026-12-16', 60], ['2026-12-17', 60]]);
  // другое направление тем же днём не ограничено
  const o = task({ id: 'home', sphere_id: 'home', personal_due: '2026-12-17' });
  const q = plan([t, o], [...slices('study', [60, 60, 60]), ...slices('home', [120])], cap, MON);
  expect(q.days.find((d) => d.day === '2026-12-17')!.load).toBe(180);
});

it('свой срок задачи: эссе к 15.12 встаёт раньше, хотя цель к 18.12', () => {
  const t = task({ id: 'sess', personal_due: '2026-12-18' });
  const ss = slices('sess', [60, 60]);
  ss[0].due = '2026-12-15';
  const p = plan([t], ss, CAP, MON);
  expect(p.at.get('sess-0')! <= '2026-12-15').toBe(true);
  expect(p.at.get('sess-1')).toBe('2026-12-18');
  // цель без личного дедлайна — по своим срокам задач
  const u = task({ id: 'u' });
  const us = slices('u', [60]);
  us[0].due = '2026-12-16';
  expect(plan([u], us, CAP, MON).at.get('u-0')).toBe('2026-12-16');
});

describe('что прошло', () => {
  it('личный срок ≠ дедлайн', async () => {
    const { overdueText } = await import('./plan.ts');
    const t = (deadline: string | null, personal_due: string | null) => ({ id: 't', title: 't', sphere_id: 's', estimate_min: null, deadline, personal_due, important: 0, created_at: 0 });
    expect(overdueText(t('2026-12-31', '2026-12-15'), '2026-12-15', '2026-12-17')).toBe('личный срок прошёл, дедлайн 31.12');
    expect(overdueText(t('2026-12-16', '2026-12-14'), '2026-12-14', '2026-12-17')).toBe('дедлайн прошёл');
    expect(overdueText(t(null, '2026-12-15'), '2026-12-15', '2026-12-17')).toBe('срок прошёл');
    expect(overdueText(t('2026-12-31', '2026-12-28'), '2026-12-10', '2026-12-17')).toBe('срок задачи прошёл, дедлайн 31.12');
  });
});
