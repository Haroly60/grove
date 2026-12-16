// Растения сада в стиле low-poly, вариант A — мелкие грани (SPEC §15.5, выбор владельца 2026-12-15).
// Чистые функции: вид × стадия × пышность × seed → плоские многоугольники. Детерминированно.
// Координаты: x = 0 — середина, y = 0 — земля (верх горшка), вверх — минус. Взрослое дерево ≈ 250 высотой.

export type Pt = [number, number];
export type Poly = { pts: Pt[]; fill: string };

export type Shape = 'round' | 'oval' | 'wide' | 'cone' | 'pine' | 'weeping' | 'upright' | 'cluster';
export type Species = {
  id: string;
  name: string;
  month: number; // 1…12 — дерево месяца (§15.3)
  shape: Shape;
  crown: string;
  bark: string;
  bloom: string; // пышность 2 — цветы
  fruit: string; // пышность 3 — плоды
  birch?: boolean; // белый ствол с чёрточками
  spread?: number; // ширина кроны к высоте (1 — как у вида формы по умолчанию)
  trunkK?: number; // высота ствола (1 — обычная)
};

export const SPECIES: Species[] = [
  { id: 'pine', name: 'Сосна', month: 1, shape: 'pine', crown: '#3d6e4c', bark: '#8a5a3c', bloom: '#dfe7dc', fruit: '#8a6242' },
  { id: 'birch', name: 'Берёза', month: 2, shape: 'oval', crown: '#8fb865', bark: '#e6e2d6', bloom: '#d8d27a', fruit: '#a89a5a', birch: true },
  { id: 'willow', name: 'Верба', month: 3, shape: 'upright', crown: '#8fa58a', bark: '#7a5c4c', bloom: '#eeeadf', fruit: '#d9cf8a' },
  { id: 'sakura', name: 'Сакура', month: 4, shape: 'round', spread: 1.2, trunkK: 0.85, crown: '#e8a3b6', bark: '#6e5a52', bloom: '#fbe3ea', fruit: '#b8324a' },
  { id: 'apple', name: 'Яблоня', month: 5, shape: 'round', spread: 1.12, trunkK: 0.65, crown: '#7aa653', bark: '#6e5e50', bloom: '#f6eef0', fruit: '#d2463c' },
  { id: 'linden', name: 'Липа', month: 6, shape: 'oval', spread: 1.3, crown: '#4c8240', bark: '#5e5248', bloom: '#e6d77a', fruit: '#b9a865' },
  { id: 'oak', name: 'Дуб', month: 7, shape: 'wide', crown: '#5a8a42', bark: '#6a5848', bloom: '#c9c07a', fruit: '#9a6a3a' },
  { id: 'weeping', name: 'Ива', month: 8, shape: 'weeping', crown: '#8fae58', bark: '#6a5a48', bloom: '#e4e6a8', fruit: '#c9b860' },
  { id: 'rowan', name: 'Рябина', month: 9, shape: 'cluster', crown: '#79a04a', bark: '#5e4e44', bloom: '#efe9d8', fruit: '#e0522f' },
  { id: 'maple', name: 'Клён', month: 10, shape: 'round', crown: '#d9773f', bark: '#6a5446', bloom: '#f2c14e', fruit: '#a8432a' },
  { id: 'larch', name: 'Лиственница', month: 11, shape: 'cone', crown: '#cfa046', bark: '#6e5040', bloom: '#ead08a', fruit: '#8a5a3a' },
  { id: 'fir', name: 'Ель', month: 12, shape: 'cone', crown: '#3f7a52', bark: '#5c4a3c', bloom: '#f1e6b8', fruit: '#d9534a' },
];

export const STAGES = 6;
export const MAX_LUSH = 3;

export function speciesById(id: string): Species {
  return SPECIES.find((s) => s.id === id) ?? SPECIES[3];
}

/** Дерево месяца (1…12) — сажается по умолчанию. */
export function speciesOfMonth(month: number): Species {
  return SPECIES.find((s) => s.month === month) ?? SPECIES[0];
}

/**
 * Стадия 1…6 по задачам (§15.2): посажено — 1, первая задача — уже рост,
 * всё сделано — 6. Между ними — доля k из N на стадии 2…5.
 */
export function stageOf(done: number, total: number): number {
  if (total <= 0 || done <= 0) return 1;
  if (done >= total) return STAGES;
  return Math.min(5, 2 + Math.floor((done / total) * 4));
}

// --- геометрия --------------------------------------------------------------

/** Числа из строки-id: одна и та же картинка между запусками. */
export function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c: number[]) => '#' + c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
/** k > 0 — светлее к белому, k < 0 — темнее. */
export const shade = (h: string, k: number) => toHex(hex(h).map((x) => (k >= 0 ? x + (255 - x) * k : x * (1 + k))));

const LIGHT: Pt = [-0.6, -0.8]; // свет сверху-слева

function faceColor(base: string, nx: number, ny: number, r: () => number, spread: number) {
  const len = Math.hypot(nx, ny) || 1;
  const d = (nx / len) * LIGHT[0] + (ny / len) * LIGHT[1];
  return shade(base, d * 0.28 * Math.min(1, len) + (r() - 0.5) * spread);
}

/** Крона-шар: кольца точек → треугольники; тон грани по псевдонормали. */
function blob(cx: number, cy: number, rx: number, ry: number, base: string, seed: number): Poly[] {
  const r = rng(seed);
  const rings: Pt[][] = [[[cx + (r() - 0.5) * rx * 0.25, cy - ry * 0.15 + (r() - 0.5) * ry * 0.2]]];
  for (const [i, t] of [0.5, 1].entries()) {
    const n = 7 * (i + 1);
    const off = r() * Math.PI;
    rings.push(
      Array.from({ length: n }, (_, k) => {
        const a = off + (k / n) * Math.PI * 2;
        const rr = t * (1 + (r() - 0.5) * 0.16);
        return [cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr] as Pt;
      }),
    );
  }
  const out: Poly[] = [];
  const face = (pts: Pt[]) => {
    const mx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
    const my = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
    out.push({ pts, fill: faceColor(base, (mx - cx) / rx, (my - cy) / ry, r, 0.1) });
  };
  for (let i = 1; i < rings.length; i++) {
    const inner = rings[i - 1], outer = rings[i];
    const ni = inner.length, no = outer.length;
    for (let k = 0; k < no; k++) {
      const a = outer[k], b = outer[(k + 1) % no];
      const ii = Math.floor((k / no) * ni) % ni, ij = Math.floor(((k + 1) / no) * ni) % ni;
      face([a, b, inner[ii]]);
      if (ni > 1 && ii !== ij) face([b, inner[ij], inner[ii]]);
    }
  }
  return out;
}

/** Ярусы-конусы (ель, лиственница), каждый на три грани. */
function cone(bottom: number, w: number, h: number, base: string, tiers: number, seed: number): Poly[] {
  const r = rng(seed);
  const out: Poly[] = [];
  for (let t = 0; t < tiers; t++) {
    const tw = w * (1 - t * (0.66 / tiers)), y0 = bottom - t * h * (0.78 / tiers), top = y0 - h * 0.46;
    const mid: Pt = [(r() - 0.5) * tw * 0.12, y0 - h * 0.06];
    out.push({ pts: [[-tw / 2, y0], mid, [0, top]], fill: shade(base, 0.12 + (r() - 0.5) * 0.05) });
    out.push({ pts: [[tw / 2, y0], mid, [0, top]], fill: shade(base, -0.2 + (r() - 0.5) * 0.05) });
    out.push({ pts: [[-tw / 2, y0], [tw / 2, y0], mid], fill: shade(base, -0.38) });
  }
  return out;
}

function trunk(bottom: number, top: number, w: number, col: string, lean = 0): Poly[] {
  return [
    { pts: [[-w / 2, bottom], [0, bottom], [lean, top], [lean - w * 0.3, top]], fill: shade(col, 0.1) },
    { pts: [[0, bottom], [w / 2, bottom], [lean + w * 0.3, top], [lean, top]], fill: shade(col, -0.25) },
  ];
}

function birchMarks(bottom: number, top: number, w: number, seed: number): Poly[] {
  const r = rng(seed);
  const out: Poly[] = [];
  const n = Math.max(2, Math.round((bottom - top) / 22));
  for (let i = 0; i < n; i++) {
    const y = bottom - (bottom - top) * ((i + 0.5) / n) + (r() - 0.5) * 6;
    const side = r() > 0.5 ? 1 : -1;
    const x0 = side * w * 0.05, x1 = side * w * (0.3 + r() * 0.15);
    out.push({ pts: [[x0, y], [x1, y - 1.6], [x1, y + 1.6]], fill: '#3a3632' });
  }
  return out;
}

/** Мелкие ромбы/треугольники по кроне: цветы и плоды. */
function dots(cx: number, cy: number, rx: number, ry: number, n: number, col: string, size: number, seed: number, diamond: boolean): Poly[] {
  const r = rng(seed);
  const out: Poly[] = [];
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.82;
    const x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d, s = size * (0.8 + r() * 0.5);
    const fill = r() > 0.5 ? col : shade(col, -0.15);
    out.push({ pts: diamond ? [[x, y - s], [x + s, y], [x, y + s], [x - s, y]] : [[x, y - s], [x + s * 0.9, y + s * 0.5], [x - s * 0.9, y + s * 0.5]], fill });
  }
  return out;
}

/** Цветы (пышность ≥ 2) и плоды (3) поверх кроны-эллипса. */
function adorn(sp: Species, lush: number, cx: number, cy: number, rx: number, ry: number, seed: number): Poly[] {
  const out: Poly[] = [];
  // пышность 1: плотная светлая шапка поверх кроны-шара — крона «гуще»
  if (lush >= 1 && (sp.shape === 'round' || sp.shape === 'oval' || sp.shape === 'wide' || sp.shape === 'weeping'))
    out.push(...blob(cx - rx * 0.18, cy - ry * 0.28, rx * 0.58, ry * 0.5, shade(sp.crown, 0.1), seed + 31));
  if (lush >= 2) out.push(...dots(cx, cy, rx, ry, 16, sp.bloom, 3.8, seed + 11, false));
  if (lush >= 3) out.push(...dots(cx, cy, rx * 0.9, ry * 0.85, 9, sp.fruit, 5.6, seed + 23, true));
  return out;
}

const GROWTH = [0, 0, 0, 0.42, 0.62, 0.82, 1]; // доля взрослого размера по стадиям

/**
 * Дерево: вид, стадия 1…6, пышность 0…3 (§15.2: 1 — крона гуще, 2 — цветы, 3 — плоды).
 */
export function tree(sp: Species, stage: number, lush: number, seed: number): Poly[] {
  stage = Math.max(1, Math.min(STAGES, Math.round(stage)));
  lush = Math.max(0, Math.min(MAX_LUSH, Math.round(lush)));
  if (stage === 1) {
    // семя в земле, проклюнулся листок
    return [
      { pts: [[-9, 0], [0, -8], [9, 0]], fill: '#7a6a55' },
      { pts: [[-2, -6], [3, -11], [2, -5]], fill: '#7db874' },
    ];
  }
  if (stage === 2) {
    return [
      { pts: [[-1.6, 0], [1.6, 0], [1, -28], [-1, -28]], fill: '#6e8a52' },
      { pts: [[0, -23], [-15, -32], [-6, -19]], fill: shade('#7db874', 0.1) },
      { pts: [[0, -25], [14, -36], [6, -21]], fill: shade('#7db874', -0.15) },
    ];
  }
  const g = GROWTH[stage];
  const H = 230 * g, W = 170 * g;
  const k = 1 + (lush >= 1 ? 0.08 : 0); // пышность 1 — крона гуще и крупнее
  const out: Poly[] = [];
  const tw = 14 * g;
  switch (sp.shape) {
    case 'cone': {
      out.push(...trunk(0, -H * 0.2, tw * 0.9, sp.bark));
      out.push(...cone(-H * 0.14, W * k, H * k, sp.crown, stage >= 5 ? 4 : 3, seed));
      out.push(...adorn(sp, lush, 0, -H * 0.5, W * 0.28, H * 0.26, seed));
      return out;
    }
    case 'pine': {
      const top = -H * 0.95;
      out.push(...trunk(0, top * 0.9, tw, sp.bark, 4 * g));
      const tufts = stage >= 5 ? 3 : 2;
      for (let i = 0; i < tufts; i++) {
        const y = top + i * H * 0.17, w = W * k * (0.32 + i * 0.1);
        out.push(...blob((i % 2 ? -1 : 1) * W * 0.08 + 4 * g, y, w, H * 0.1 * k, sp.crown, seed + i * 7));
      }
      out.push(...adorn(sp, lush, 4 * g, top + H * 0.12, W * 0.35, H * 0.14, seed));
      return out;
    }
    case 'weeping': {
      out.push(...trunk(0, -H * 0.6, tw, sp.bark));
      const cy = -H * 0.66, rx = W * 0.52 * k, ry = H * 0.28 * k;
      const r = rng(seed + 5);
      // свисающие пряди: начинаются внутри кроны (верх прячется под ней), выходят снизу,
      // не шире кроны — иначе крайние торчат вбок
      const strands = 9;
      for (let i = 0; i < strands; i++) {
        const u = -0.8 + (i / (strands - 1)) * 1.6; // доля полуширины кроны
        const x = u * rx;
        const top = cy + ry * 0.75 * Math.sqrt(1 - u * u);
        const len = H * (0.2 + r() * 0.1) * (1 - Math.abs(u) * 0.45);
        const tip = x - u * 3 * g; // кончик чуть к середине
        out.push({ pts: [[x - 5 * g, top], [x + 5 * g, top], [tip, top + ry * 0.25 + len]], fill: shade(sp.crown, -0.12 + (r() - 0.5) * 0.12) });
      }
      out.push(...blob(0, cy, rx, ry, sp.crown, seed));
      out.push(...adorn(sp, lush, 0, cy, rx, ry, seed));
      return out;
    }
    case 'wide': {
      out.push(...trunk(0, -H * 0.5, tw * 1.25, sp.bark));
      const cy = -H * 0.64, rx = W * 0.4 * k, ry = H * 0.3 * k;
      out.push(...blob(-rx * 0.6, cy + ry * 0.25, rx * 0.75, ry * 0.75, shade(sp.crown, -0.06), seed + 3));
      out.push(...blob(rx * 0.6, cy + ry * 0.2, rx * 0.75, ry * 0.75, shade(sp.crown, -0.03), seed + 4));
      out.push(...blob(0, cy - ry * 0.1, rx, ry, sp.crown, seed));
      out.push(...adorn(sp, lush, 0, cy, rx * 1.4, ry, seed));
      return out;
    }
    case 'oval': {
      const top = -H * 0.5;
      out.push(...trunk(0, top, tw * (sp.birch ? 0.85 : 1), sp.bark));
      if (sp.birch) out.push(...birchMarks(0, top, tw, seed));
      const cy = -H * 0.68, rx = W * 0.36 * k * (sp.spread ?? 1), ry = H * 0.4 * k;
      if (stage >= 5) out.push(...blob(rx * 0.62, cy + ry * 0.42, rx * 0.5, ry * 0.42, shade(sp.crown, -0.1), seed + 3));
      out.push(...blob(0, cy, rx, ry, sp.crown, seed));
      out.push(...adorn(sp, lush, 0, cy, rx, ry, seed));
      return out;
    }
    case 'upright': {
      // верба: веер узких прямых побегов
      out.push(...trunk(0, -H * 0.3, tw, sp.bark));
      const n = stage >= 5 ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1) - 0.5; // -0.5…0.5
        const x = t * W * 0.55, cy = -H * (0.62 - Math.abs(t) * 0.18);
        out.push(...trunk(-H * 0.28, cy + H * 0.2, tw * 0.45, sp.bark, x));
        out.push(...blob(x, cy, W * 0.12 * k, H * 0.3 * k * (1 - Math.abs(t) * 0.4), shade(sp.crown, -Math.abs(t) * 0.12), seed + i * 5));
      }
      out.push(...adorn(sp, lush, 0, -H * 0.6, W * 0.32, H * 0.28, seed));
      return out;
    }
    case 'cluster': {
      // рябина: лёгкая крона из мелких шапок
      out.push(...trunk(0, -H * 0.5, tw * 0.9, sp.bark));
      const r = rng(seed + 9);
      const n = stage >= 5 ? 7 : stage >= 4 ? 5 : 4;
      const cy = -H * 0.64;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r();
        const d = i === 0 ? 0 : 0.85;
        out.push(...blob(Math.cos(a) * W * 0.32 * d, cy + Math.sin(a) * H * 0.2 * d, W * 0.22 * k, H * 0.15 * k, shade(sp.crown, (r() - 0.5) * 0.2), seed + i * 3));
      }
      out.push(...adorn(sp, lush, 0, cy, W * 0.42, H * 0.26, seed));
      return out;
    }
    default: {
      out.push(...trunk(0, -H * 0.55 * (sp.trunkK ?? 1), tw * (sp.trunkK ? 1.2 : 1), sp.bark));
      const cy = -H * (0.62 - (1 - (sp.trunkK ?? 1)) * 0.3), rx = W * 0.5 * k * (sp.spread ?? 1), ry = H * 0.36 * k / (sp.spread ?? 1) ** 0.5;
      out.push(...blob(0, cy, rx, ry, sp.crown, seed));
      out.push(...adorn(sp, lush, 0, cy, rx, ry, seed));
      return out;
    }
  }
}

/** Цвета сцены теплицы: дерево полок и ящиков (вне палитры интерфейса — DESIGN, примечание M9). */
export const SCENE = {
  shelfTop: '#9a8f80',
  shelfFront: '#5e554a',
  shelfText: '#ece6dc',
  shelfTextMuted: '#c4b9a8',
  box: '#4a3f35',
  boxRim: '#5a4d41',
};

/** Цвета горшков по направлениям (по порядку); в M13 — покупные. */
export const POT_COLORS = ['#5a6f8f', '#b4693f', '#6d8a5a', '#8a6aa0', '#a8884a', '#4f8a8a', '#a05a5a', '#7a7a70'];

export const POT_W = 96;
export const POT_H = POT_W * 0.62;

/** Горшок: y = 0 — верх земли, вниз до POT_H. */
/** Форма горшка (M13, магазин): clay — обычный, glaze — с поясом и бликом, stripes — полосы, tub — кадка, cube — бетонный куб. */
export type PotStyle = 'clay' | 'glaze' | 'stripes' | 'tub' | 'cube';

export function pot(color: string, w = POT_W, style: PotStyle = 'clay'): Poly[] {
  const h = w * 0.62;
  if (style === 'cube') {
    const x = w * 0.44;
    return [
      { pts: [[-x, 0], [0, 0], [0, h], [-x, h]], fill: shade(color, 0.06) },
      { pts: [[0, 0], [x, 0], [x, h], [0, h]], fill: shade(color, -0.2) },
      { pts: [[-x - 3, -5], [x + 3, -5], [x + 3, 3], [-x - 3, 3]], fill: shade(color, 0.16) },
      { pts: [[-x, -5], [x, -5], [x - 4, -9], [-x + 4, -9]], fill: '#3a2f27' },
    ];
  }
  if (style === 'tub') {
    const top = w * 0.5;
    const bot = w * 0.42;
    const out: Poly[] = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = -1 + (2 * i) / n;
      const b = -1 + (2 * (i + 1)) / n;
      out.push({ pts: [[a * top, 0], [b * top, 0], [b * bot, h], [a * bot, h]], fill: shade(color, 0.1 - i * 0.06 + (i % 2) * 0.04) });
    }
    for (const k of [0.18, 0.78]) {
      const y = h * k, hw = top - (top - bot) * k;
      out.push({ pts: [[-hw - 1, y], [hw + 1, y], [hw + 1, y + 5], [-hw - 1, y + 5]], fill: '#3c3a36' });
    }
    out.push({ pts: [[-top, 0], [top, 0], [top - 3, -6], [-top + 3, -6]], fill: '#3a2f27' });
    return out;
  }
  const base: Poly[] = [
    { pts: [[-w * 0.5, 0], [-w * 0.06, 0], [-w * 0.04, h], [-w * 0.38, h]], fill: shade(color, 0.04) },
    { pts: [[-w * 0.06, 0], [w * 0.5, 0], [w * 0.38, h], [-w * 0.04, h]], fill: shade(color, -0.22) },
    { pts: [[-w * 0.56, -4], [w * 0.56, -4], [w * 0.56, 12], [-w * 0.56, 12]], fill: shade(color, 0.12) },
    { pts: [[-w * 0.56, -4], [w * 0.56, -4], [w * 0.5, -9], [-w * 0.5, -9]], fill: '#3a2f27' },
  ];
  // пояс на высоте y0…y1 по форме горшка (стенки сходятся книзу)
  const band = (y0: number, y1: number, fill: string): Poly => {
    const at = (y: number) => w * 0.5 - (w * 0.12 * y) / h;
    return { pts: [[-at(y0), y0], [at(y0), y0], [at(y1), y1], [-at(y1), y1]], fill };
  };
  if (style === 'glaze') {
    base.push(band(h * 0.5, h * 0.62, shade(color, 0.3)));
    base.push({ pts: [[-w * 0.36, h * 0.2], [-w * 0.3, h * 0.2], [-w * 0.26, h * 0.42], [-w * 0.32, h * 0.42]], fill: shade(color, 0.45) });
  }
  if (style === 'stripes') {
    base.push(band(h * 0.3, h * 0.42, '#ece4d4'));
    base.push(band(h * 0.62, h * 0.74, '#ece4d4'));
  }
  return base;
}

const BUSH_GREENS = ['#4e8048', '#5b8f4f', '#3f7a52', '#6f9e4f'];
export const HARVEST_COLOR = '#e99d68';

/**
 * Куст-правило (§15.1): stage 0…4 (семя, росток, стебель, бутон, привычка),
 * harvest — плоды урожая на кусте (видно до 6).
 */
export function bush(stage: number, harvest: number, seed: number): Poly[] {
  const base = BUSH_GREENS[seed % BUSH_GREENS.length];
  if (stage <= 0) return [{ pts: [[-8, 0], [0, -7], [8, 0]], fill: '#7a6a55' }, { pts: [[-2, -5], [3, -10], [2, -4]], fill: '#7db874' }];
  const s = [0, 0.45, 0.65, 0.85, 1][Math.min(4, stage)];
  const out = blob(0, -22 * s, 34 * s, 22 * s, base, seed);
  if (stage >= 4) out.push(...dots(0, -26 * s, 24 * s, 12 * s, 5, '#f1e6b8', 3, seed + 9, false)); // привычка — цветёт
  const r = rng(seed + 1);
  for (let i = 0; i < Math.min(6, harvest); i++) {
    const x = (r() - 0.5) * 44 * s, y = -22 * s + (r() - 0.5) * 24 * s, rr = 4;
    out.push({ pts: [[x, y - rr], [x + rr, y], [x, y + rr], [x - rr, y]], fill: i % 2 ? HARVEST_COLOR : shade(HARVEST_COLOR, -0.18) });
  }
  return out;
}

/** Рамка фигур: для раскладки и проверки, что дерево влезает над горшком. */
export function bounds(polys: Poly[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polys) for (const [x, y] of p.pts) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

/** Фигуры → SVG-разметка (галерея scripts/plants.mjs, снимки). */
export function toSvg(polys: Poly[], dx = 0, dy = 0): string {
  return polys
    .map((p) => {
      const pts = p.pts.map(([x, y]) => `${(x + dx).toFixed(1)},${(y + dy).toFixed(1)}`).join(' ');
      return `<polygon points="${pts}" fill="${p.fill}" stroke="${p.fill}" stroke-width="0.6" stroke-linejoin="round"/>`;
    })
    .join('');
}

const FLOWER_COLORS = ['#e8a3b6', '#f2c14e', '#e0522f', '#b6a3e8', '#f1e6b8', '#e99d68'];
export const SMALL_POT_W = 62;

/**
 * Цветок — маленькое дело (1–2 задачи, §15.1): stage 0 — росток, 1 — бутон, 2 — цветёт (сделано).
 * Ростом до дерева не дотягивает: дерево — только у цели от 3 задач.
 */
export function flower(stage: number, seed: number): Poly[] {
  const r = rng(seed);
  const col = FLOWER_COLORS[seed % FLOWER_COLORS.length];
  const h = [26, 40, 52][Math.max(0, Math.min(2, stage))];
  const out: Poly[] = [
    { pts: [[-1.4, 0], [1.4, 0], [1, -h], [-1, -h]], fill: '#6e8a52' },
    { pts: [[0, -h * 0.35], [-13, -h * 0.55], [-5, -h * 0.25]], fill: shade('#7db874', 0.08) },
    { pts: [[0, -h * 0.45], [12, -h * 0.68], [5, -h * 0.35]], fill: shade('#7db874', -0.15) },
  ];
  if (stage === 1) {
    out.push({ pts: [[0, -h - 10], [5, -h - 2], [0, -h + 2], [-5, -h - 2]], fill: shade(col, -0.1) });
  } else if (stage >= 2) {
    const n = 6, R = 11, off = r() * Math.PI;
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2, b = off + ((i + 1) / n) * Math.PI * 2;
      out.push({ pts: [[0, -h], [Math.cos(a) * R, -h + Math.sin(a) * R * 0.8], [Math.cos(b) * R, -h + Math.sin(b) * R * 0.8]], fill: shade(col, i % 2 ? -0.12 : 0.06) });
    }
    out.push({ pts: [[0, -h - 3.5], [3.5, -h], [0, -h + 3.5], [-3.5, -h]], fill: '#f2c14e' });
  }
  return out;
}

/** Стадия цветка по задачам: ничего — росток, начато — бутон, всё — цветёт. */
export function flowerStageOf(done: number, total: number): number {
  return done <= 0 ? 0 : done >= total ? 2 : 1;
}

/** Цель от 3 задач — дерево, меньше — цветок (§15.1, владелец 2026-12-15). */
export const TREE_MIN_TASKS = 3;
