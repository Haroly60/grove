import { describe, expect, it } from 'vitest';
import fx from './__fixtures__/notes.json';
import { buildIndex, clusters, similarTo, THRESHOLD } from './similarity.ts';

type N = { id: string; text: string; day: string; group: string | null };
const notes = fx.notes as N[];
const DAY = 86_400_000;

/** Оценка на фикстуре: для каждой записи — самая похожая старше недели. */
function evaluate(threshold = THRESHOLD) {
  const ix = buildIndex(notes);
  let expected = 0, found = 0;
  const falses: string[] = [];
  for (const n of notes) {
    const older = notes.filter((o) => o.group && o.group === n.group && Date.parse(n.day) - Date.parse(o.day) >= 7 * DAY);
    if (older.length) expected++;
    const m = similarTo(ix, n.id, threshold);
    if (!m) continue;
    const other = notes.find((o) => o.id === m.id)!;
    if (n.group && other.group === n.group) found++;
    else falses.push(`«${n.text}» ~ «${other.text}» (${m.score.toFixed(2)})`);
  }
  return { expected, found, falses };
}

describe('повторы (критерий M6)', () => {
  it('на 50 записях: ложных «похоже» ≤ 1, найдено ≥ 80% размеченных повторов', () => {
    const r = evaluate();
    expect(notes).toHaveLength(50);
    expect(r.falses.length, r.falses.join('\n')).toBeLessThanOrEqual(1);
    expect(r.found / r.expected).toBeGreaterThanOrEqual(0.8);
  });

  it('сравнивает только со старшим недели', () => {
    const ix = buildIndex([
      { id: 'a', text: 'Откладываю звонки', day: '2026-12-01' },
      { id: 'b', text: 'Опять откладываю звонки', day: '2026-12-05' },
    ]);
    expect(similarTo(ix, 'b')).toBeNull();
  });

  it('кластеры для недельного обзора: тема словами и даты', () => {
    const cs = clusters(buildIndex(notes));
    const calls = cs.find((c) => c.ids.includes('n01'))!;
    expect(calls.ids.length).toBeGreaterThanOrEqual(3);
    expect(calls.theme).toMatch(/звон|отклад/);
    expect(calls.first).toBe('2026-09-03');
  });
});

it('отчёт по фикстуре (для сравнения при смене порога)', () => {
  const r = evaluate();
  console.log(`найдено ${r.found} из ${r.expected}, ложных ${r.falses.length}\n${r.falses.join('\n')}`);
});
