// Галерея растений M9: все 12 видов × 6 стадий, пышность 0…3, кусты и горшки.
// npm run plants <папка> — снимки для чек-листа DESIGN §11 (тёмная тема).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { bush, MAX_LUSH, pot, POT_COLORS, SPECIES, STAGES, toSvg, tree } from '../src/core/plant.ts';

const out = process.argv[2] ?? 'shots/plants';
mkdirSync(out, { recursive: true });

const BG = '#111312', FAINT = '#636a62', LINE = '#2a2e2b';
const label = (x, y, t, anchor = 'start') => `<text x="${x}" y="${y}" font-size="13" fill="${FAINT}" text-anchor="${anchor}" font-family="Onest, sans-serif">${t}</text>`;
const page = (w, h, body) => `<!doctype html><meta charset="utf-8"><body style="margin:0;background:${BG}"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

// 1. Виды по стадиям: 12 строк по 6 стадий (две страницы по 6 видов)
const stagePages = [SPECIES.slice(0, 6), SPECIES.slice(6)].map((list) => {
  const colW = 190, rowH = 300, x0 = 150;
  let b = '';
  list.forEach((sp, r) => {
    const ground = 40 + rowH * (r + 1) - 30;
    b += label(24, ground - 120, `${sp.name}`) + label(24, ground - 102, `месяц ${sp.month}`);
    for (let st = 1; st <= STAGES; st++) {
      const x = x0 + (st - 0.5) * colW;
      b += `<rect x="${x - 80}" y="${ground}" width="160" height="2" fill="${LINE}"/>`;
      b += toSvg(tree(sp, st, st === STAGES ? 0 : 0, 7 + r), x, ground);
    }
  });
  for (let st = 1; st <= STAGES; st++) b += label(x0 + (st - 0.5) * colW, 28, `стадия ${st}`, 'middle');
  return page(x0 + colW * STAGES + 20, 40 + rowH * list.length, b);
});

// 2. Пышность 0…3 у взрослых деревьев всех видов, в горшках
const lushPage = (() => {
  const colW = 230, rowH = 400;
  let b = '';
  SPECIES.forEach((sp, i) => {
    const col = i % 6, row = Math.floor(i / 6);
    const x = 130 + col * colW, ground = 300 + row * rowH * 2;
    for (let l = 0; l <= MAX_LUSH; l += 3) {
      const g = ground + (l === 0 ? 0 : rowH);
      b += toSvg(tree(sp, STAGES, l, 11 + i), x, g) + toSvg(pot(POT_COLORS[i % POT_COLORS.length]), x, g);
      b += label(x, g + 82, `${sp.name} · пышность ${l}`, 'middle');
    }
  });
  return page(130 + colW * 6 - 60, 300 + rowH * 3 + 110, b);
})();

// 3. Пышность по уровням на одном виде + кусты по стадиям с урожаем
const detailPage = (() => {
  let b = label(40, 30, 'Сакура и яблоня: пышность 0 · 1 · 2 · 3');
  ['sakura', 'apple'].forEach((id, r) => {
    const sp = SPECIES.find((s) => s.id === id);
    for (let l = 0; l <= MAX_LUSH; l++) {
      const x = 140 + l * 260, g = 330 + r * 330;
      b += toSvg(tree(sp, STAGES, l, 5), x, g) + toSvg(pot(POT_COLORS[r]), x, g);
    }
  });
  b += label(1120, 30, 'Кусты-правила: стадии 0…4, урожай 0 · 2 · 6');
  for (let st = 0; st <= 4; st++)
    [0, 2, 6].forEach((h, j) => {
      const x = 1160 + st * 90, g = 120 + j * 110;
      b += `<rect x="${x - 40}" y="${g}" width="80" height="2" fill="${LINE}"/>` + toSvg(bush(st, h, 3 + st), x, g);
    });
  return page(1640, 700, b);
})();

const browser = await chromium.launch();
const shots = [['plants-stages-1.png', stagePages[0]], ['plants-stages-2.png', stagePages[1]], ['plants-lush.png', lushPage], ['plants-detail.png', detailPage]];
for (const [name, html] of shots) {
  const p = await browser.newPage({ viewport: { width: 1640, height: 900 } });
  await p.setContent(html);
  await p.screenshot({ path: join(out, name), fullPage: true });
  await p.close();
}
await browser.close();
console.log(`Снимки: ${out}`);
