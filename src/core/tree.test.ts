import { describe, expect, it } from 'vitest';
import { boxesOverlap, layoutTree, type BranchIn, type TreeIn } from './tree.ts';

const NAMES = ['Сон', 'Работа', 'Здоровье', 'Близкие', 'Учёба', 'Проблемы', 'Деньги', 'Дом', 'Творчество', 'Спорт'];

function tree(n: number, rulesPer = 2): TreeIn {
  const branches: BranchIn[] = Array.from({ length: n }, (_, i) => ({
    id: `b${i}`,
    name: NAMES[i % NAMES.length],
    today: i % 4 === 3 ? 'в покое' : '1 из 2',
    growth: ((i * 37) % 100) / 100,
    dormant: i % 4 === 3,
    rules: Array.from({ length: rulesPer }, (_, j) => ({ id: `r${i}${j}`, stage: ((i + j) % 5) as 0, keptToday: j % 2 === 0 })),
    tasks: i % 2 ? [{ id: `t${i}`, slices: 4, done: 1, dueSoon: true }] : [],
  }));
  return { branches, roots: { total: 14, toRules: 6 }, kept: 120 };
}

describe('раскладка дерева', () => {
  it('детерминирована', () => {
    expect(layoutTree(tree(6))).toEqual(layoutTree(tree(6)));
  });

  it('пустое дерево — росток без веток', () => {
    const t = layoutTree(tree(0));
    expect(t.empty).toBe(true);
    expect(t.branches).toEqual([]);
  });

  for (const n of [1, 2, 4, 6, 8, 10, 12]) {
    for (const rules of [1, 8]) {
      it(`${n} направлений по ${rules} правил: подписи не пересекаются и влезают в рамку`, () => {
        const t = layoutTree(tree(n, rules));
        const [x, y, w, h] = t.viewBox;
        const labels = t.branches.map((b) => b.label.box);
        for (let a = 0; a < labels.length; a++) {
          for (let b = a + 1; b < labels.length; b++) expect(boxesOverlap(labels[a], labels[b])).toBe(false);
          const l = labels[a];
          expect(l.x >= x && l.y >= y && l.x + l.w <= x + w && l.y + l.h <= y + h).toBe(true);
          // и не лежит на пучках/плодах других веток
          t.branches.forEach((o, j) => j !== a && o.obstacles.forEach((ob) => expect(boxesOverlap(l, ob)).toBe(false)));
        }
      });
    }
  }

  for (const n of [4, 6, 8, 10, 12])
    it(`${n} направлений: плоды не ложатся на пучки и плоды`, () => {
      const t = layoutTree(tree(n, 2));
      const all = t.branches.flatMap((b, i) => b.obstacles.map((o) => ({ o, i })));
      // плоды — последние obstacles ветки (по числу дел)
      const fruits = t.branches.flatMap((b, i) => b.obstacles.slice(b.obstacles.length - tree(n, 2).branches[i].tasks.length).map((o) => ({ o, i })));
      for (const f of fruits) for (const x of all) if (x.o !== f.o) expect(boxesOverlap(f.o, x.o)).toBe(false);
    });

  it('число листьев растёт со стадией: 3, 5, 7, 9, 11', () => {
    const counts = [0, 1, 2, 3, 4].map((stage) => {
      const t = layoutTree({
        branches: [{ id: 'x', name: 'Сон', today: '', growth: 0.5, dormant: false, rules: [{ id: 'r', stage: stage as 0, keptToday: false }], tasks: [] }],
        roots: { total: 0, toRules: 0 },
        kept: 0,
      });
      return t.branches[0].shapes.filter((s) => s.k === 'path' && (s.fill === 'accent' || s.fill === 'accent-2')).length;
    });
    expect(counts).toEqual([3, 5, 7, 9, 11]);
  });

  it('корней не больше 20, толстые — записи, ставшие правилами', () => {
    const t = layoutTree({ branches: [], roots: { total: 35, toRules: 3 }, kept: 0 });
    expect(t.roots).toHaveLength(20);
    expect(t.roots.filter((s) => s.fill === 'bark')).toHaveLength(3);
  });
});
