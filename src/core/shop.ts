// Магазин (SPEC §15.4, M13): только внешний вид за монеты. Рост и удобрение не продаются.
// Покупка — неизменяемая запись `buy:<вещь>` (одна и та же вещь на двух устройствах = одна запись),
// цена хранится в записи. Выбор (горшок/украшение направления, табличка, фон) — записи looks, LWW.
import { POT_COLORS, shade, type Poly, type PotStyle } from './plant.ts';

export type Kind = 'pot' | 'plate' | 'scene' | 'decor';

export interface Item {
  id: string;
  kind: Kind;
  name: string;
  price: number;
}
export interface PotItem extends Item {
  kind: 'pot';
  color: string | null; // null — цвет направления по порядку (обычный)
  style: PotStyle;
}
export interface PlateItem extends Item {
  kind: 'plate';
  bg: string;
  line: string;
  fg: string;
  muted: string;
  /** дырочка для верёвки — бумажная бирка */
  hole?: boolean;
}
export type SceneId = 'none' | 'window' | 'glass' | 'lawn' | 'night' | 'snow';
export interface SceneItem extends Item {
  kind: 'scene';
  scene: SceneId;
}
export interface DecorItem extends Item {
  kind: 'decor';
}
export type AnyItem = PotItem | PlateItem | SceneItem | DecorItem;

/**
 * Цены — в монетах; обычная неделя ≈ 60–80 монет (economy.ts): горшок ≈ неделя, фон — полторы-две.
 * Первая вещь в каждом виде бесплатная и выбрана по умолчанию.
 */
export const CATALOG: AnyItem[] = [
  { id: 'pot.default', kind: 'pot', name: 'Обычный', price: 0, color: null, style: 'clay' },
  { id: 'pot.terracotta', kind: 'pot', name: 'Терракота', price: 40, color: '#c9774a', style: 'clay' },
  { id: 'pot.blue', kind: 'pot', name: 'Синяя глазурь', price: 60, color: '#3f6fa8', style: 'glaze' },
  { id: 'pot.white', kind: 'pot', name: 'Белая глазурь', price: 60, color: '#d9d4c8', style: 'glaze' },
  { id: 'pot.stripes', kind: 'pot', name: 'В полоску', price: 70, color: '#2f5d7a', style: 'stripes' },
  { id: 'pot.concrete', kind: 'pot', name: 'Бетон', price: 70, color: '#8d8d88', style: 'cube' },
  { id: 'pot.tub', kind: 'pot', name: 'Кадка', price: 80, color: '#9a6a48', style: 'tub' },
  { id: 'pot.copper', kind: 'pot', name: 'Медь', price: 90, color: '#b87333', style: 'glaze' },

  { id: 'plate.default', kind: 'plate', name: 'Обычная', price: 0, bg: 'var(--surface)', line: 'var(--line)', fg: 'var(--fg)', muted: 'var(--muted)' },
  { id: 'plate.wood', kind: 'plate', name: 'Деревянная', price: 30, bg: '#7a5a40', line: '#5e432f', fg: '#f4ead8', muted: '#dccbb0' },
  { id: 'plate.paper', kind: 'plate', name: 'Бирка', price: 30, bg: '#ebe2cd', line: '#c8b896', fg: '#3a3128', muted: '#6e6250', hole: true },
  { id: 'plate.chalk', kind: 'plate', name: 'Грифельная', price: 40, bg: '#27332d', line: '#8a6446', fg: '#f0f0e8', muted: '#b4c0b8' },
  { id: 'plate.brass', kind: 'plate', name: 'Латунь', price: 50, bg: '#b08d3c', line: '#86692a', fg: '#241c0c', muted: '#47391a' },

  { id: 'scene.none', kind: 'scene', name: 'Без фона', price: 0, scene: 'none' },
  { id: 'scene.window', kind: 'scene', name: 'Подоконник', price: 100, scene: 'window' },
  { id: 'scene.lawn', kind: 'scene', name: 'Лужайка', price: 100, scene: 'lawn' },
  { id: 'scene.glass', kind: 'scene', name: 'Оранжерея', price: 120, scene: 'glass' },
  { id: 'scene.night', kind: 'scene', name: 'Ночь', price: 120, scene: 'night' },
  { id: 'scene.snow', kind: 'scene', name: 'Снег', price: 150, scene: 'snow' },

  { id: 'decor.none', kind: 'decor', name: 'Без украшения', price: 0 },
  { id: 'decor.stones', kind: 'decor', name: 'Камешки', price: 25 },
  { id: 'decor.books', kind: 'decor', name: 'Книги', price: 30 },
  { id: 'decor.can', kind: 'decor', name: 'Лейка', price: 35 },
  { id: 'decor.lantern', kind: 'decor', name: 'Фонарик', price: 45 },
  { id: 'decor.bird', kind: 'decor', name: 'Птичка', price: 50 },
  { id: 'decor.cat', kind: 'decor', name: 'Кот', price: 80 },
];

export const itemById = (id: string): AnyItem | undefined => CATALOG.find((i) => i.id === id);
export const DEFAULTS: Record<Kind, string> = { pot: 'pot.default', plate: 'plate.default', scene: 'scene.none', decor: 'decor.none' };

export interface PurchaseLike {
  item: string;
  price: number;
}
export interface LookLike {
  id: string;
  value: string;
}

export const purchaseId = (item: string) => `buy:${item}`;
/** Ключи выбора: `pot:<направление>`, `decor:<направление>`, `plate`, `scene`. */
export const lookKey = (kind: Kind, sphereId?: string) => (kind === 'pot' || kind === 'decor' ? `${kind}:${sphereId}` : kind);

export function spentOf(purchases: PurchaseLike[]): number {
  return purchases.reduce((a, p) => a + p.price, 0);
}

export function ownedSet(purchases: PurchaseLike[]): Set<string> {
  const s = new Set(purchases.map((p) => p.item));
  for (const i of CATALOG) if (!i.price) s.add(i.id);
  return s;
}

/** Выбранная вещь: если записи нет, вещь не куплена (покупку отменили) или неизвестна — бесплатная. */
export function chosen<K extends Kind>(kind: K, looks: LookLike[], owned: Set<string>, sphereId?: string): Extract<AnyItem, { kind: K }> {
  const v = looks.find((l) => l.id === lookKey(kind, sphereId))?.value;
  const it = v && owned.has(v) ? itemById(v) : undefined;
  return (it?.kind === kind ? it : itemById(DEFAULTS[kind])) as Extract<AnyItem, { kind: K }>;
}

/** Цвет и форма горшка направления: обычный — цвет по порядку направления. */
export function potLook(item: PotItem, sphereIndex: number): { color: string; style: PotStyle } {
  return { color: item.color ?? POT_COLORS[sphereIndex % POT_COLORS.length], style: item.style };
}

// ——— Украшения: low-poly, x = 0 — середина, y = 0 — полка, вверх — минус; ≈ 50 высотой ———
const P = (fill: string, ...pts: [number, number][]): Poly => ({ pts, fill });

export function decor(id: string): Poly[] {
  switch (id) {
    case 'decor.stones':
      return [P('#7c7a74', [-26, 0], [-22, -10], [-12, -13], [-4, -6], [-6, 0]), P('#5e5c57', [-6, 0], [-4, -6], [2, -4], [4, 0]), P('#9a968e', [0, 0], [4, -12], [16, -16], [26, -8], [24, 0]), P('#7a766e', [16, -16], [26, -8], [24, 0], [18, 0])];
    case 'decor.books':
      return [
        P('#4f6f8f', [-26, 0], [26, 0], [26, -10], [-26, -10]),
        P('#e8e0d0', [22, -1], [26, -1], [26, -9], [22, -9]),
        P('#a05a5a', [-22, -10], [22, -10], [22, -19], [-22, -19]),
        P('#e8e0d0', [18, -11], [22, -11], [22, -18], [18, -18]),
        P('#6d8a5a', [-24, -19], [18, -19], [18, -28], [-24, -28]),
        P('#e8e0d0', [14, -20], [18, -20], [18, -27], [14, -27]),
      ];
    case 'decor.can':
      return [
        P('#6f8fa8', [-16, 0], [14, 0], [12, -30], [-14, -30]),
        P('#56738b', [0, 0], [14, 0], [12, -30], [0, -30]),
        P('#56738b', [12, -24], [34, -40], [36, -36], [12, -16]),
        P('#8aa8bf', [32, -42], [40, -44], [40, -34], [34, -34]),
        P('#3f566a', [-14, -30], [-24, -26], [-24, -12], [-16, -10], [-16, -14], [-20, -16], [-20, -24], [-14, -26]),
      ];
    case 'decor.lantern':
      return [
        P('#2e2a26', [-14, 0], [14, 0], [12, -4], [-12, -4]),
        P('#e8b34a', [-10, -4], [0, -4], [0, -30], [-10, -30]),
        P('#d29a34', [0, -4], [10, -4], [10, -30], [0, -30]),
        P('#f6d27a', [-4, -10], [2, -10], [2, -22], [-4, -22]),
        P('#2e2a26', [-14, -30], [14, -30], [0, -42]),
        P('#2e2a26', [-2, -42], [2, -42], [2, -50], [-2, -50]),
      ];
    case 'decor.bird':
      return [
        P('#6e5a48', [-18, 0], [18, 0], [18, -4], [-18, -4]),
        P('#c9774a', [-12, -4], [10, -4], [14, -18], [-4, -26], [-14, -16]),
        P('#a85f38', [-12, -4], [2, -4], [-14, -16]),
        P('#e8d6b8', [2, -6], [10, -4], [12, -14], [4, -14]),
        P('#8a4a2c', [-4, -26], [-26, -22], [-14, -16]),
        P('#c9774a', [6, -22], [14, -18], [20, -26], [12, -34], [4, -30]),
        P('#e0a03a', [20, -28], [28, -26], [20, -24]),
        P('#1c1a18', [14, -29], [16, -29], [16, -27], [14, -27]),
      ];
    case 'decor.cat':
      return [
        P('#6c6a66', [-24, 0], [10, 0], [12, -20], [0, -30], [-18, -26], [-26, -12]),
        P('#56544f', [-6, 0], [10, 0], [12, -20], [2, -16]),
        P('#56544f', [-24, 0], [-40, -2], [-42, -8], [-26, -6]),
        P('#7c7a75', [0, -30], [22, -30], [24, -48], [16, -42], [6, -42], [0, -48]),
        P('#66645f', [12, -30], [22, -30], [24, -48], [16, -42]),
        P('#c8d86a', [5, -38], [9, -38], [9, -36], [5, -36]),
        P('#c8d86a', [14, -38], [18, -38], [18, -36], [14, -36]),
        P('#d89a8a', [10, -34], [13, -34], [11.5, -32]),
      ];
    default:
      return [];
  }
}

export const DECOR_W = 64;

// ——— Фон теплицы: плоские многоугольники в прямоугольнике w × h ———
export function scene(id: SceneId, w: number, h: number): Poly[] {
  const out: Poly[] = [];
  const rect = (x: number, y: number, rw: number, rh: number, fill: string) => out.push(P(fill, [x, y], [x + rw, y], [x + rw, y + rh], [x, y + rh]));
  // окно: рама и стёкла 2 × 2
  const win = (sky: string, frame: string) => {
    const ww = Math.min(w * 0.4, 420);
    const wh = Math.min(h * 0.5, 340);
    const x = w - ww - w * 0.08;
    const y = h * 0.06;
    rect(x, y, ww, wh, frame);
    const g = 10;
    const pw = (ww - g * 3) / 2;
    const ph = (wh - g * 3) / 2;
    for (const i of [0, 1]) for (const j of [0, 1]) rect(x + g + i * (pw + g), y + g + j * (ph + g), pw, ph, sky);
    return { x, y, ww, wh, pw, ph, g };
  };
  if (id === 'window') {
    const r = win('#19212a', '#24211e');
    // отблеск
    out.push(P('#1d2630', [r.x + r.g, r.y + r.g + r.ph * 0.7], [r.x + r.g + r.pw * 0.5, r.y + r.g], [r.x + r.g + r.pw * 0.7, r.y + r.g], [r.x + r.g, r.y + r.g + r.ph]));
    rect(r.x - 20, r.y + r.wh, r.ww + 40, 12, '#2a2622');
  }
  if (id === 'snow') {
    const r = win('#1a222b', '#24211e');
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const i of [0, 1])
      for (const j of [0, 1]) {
        const px = r.x + r.g + i * (r.pw + r.g);
        const py = r.y + r.g + j * (r.ph + r.g);
        for (let k = 0; k < 9; k++) {
          const sx = px + 8 + rnd() * (r.pw - 16);
          const sy = py + 8 + rnd() * (r.ph - 22);
          const s = 1.6 + rnd() * 1.6;
          out.push(P('#9aa5b0', [sx, sy - s], [sx + s, sy], [sx, sy + s], [sx - s, sy]));
        }
        // сугроб в нижнем углу стекла
        out.push(P('#8e98a2', [px, py + r.ph], [px, py + r.ph - 10], [px + r.pw * 0.3, py + r.ph - 6], [px + r.pw * 0.55, py + r.ph]));
      }
    rect(r.x - 20, r.y + r.wh, r.ww + 40, 12, '#9aa3ab');
  }
  if (id === 'glass') {
    // оранжерея: арочные рамы во весь фон
    const n = Math.max(3, Math.round(w / 220));
    const cw = w / n;
    for (let i = 0; i < n; i++) {
      const x = i * cw;
      out.push(P(i % 2 ? '#18201b' : '#1a231d', [x + 6, h], [x + 6, h * 0.22], [x + cw / 2, h * 0.04], [x + cw - 6, h * 0.22], [x + cw - 6, h]));
      rect(x + cw / 2 - 1.5, h * 0.06, 3, h, '#232c26');
      rect(x + 6, h * 0.48, cw - 12, 3, '#232c26');
    }
  }
  if (id === 'lawn') {
    const hill = (y0: number, fill: string, seed: number) => {
      const pts: [number, number][] = [[0, h]];
      const n = 7;
      for (let i = 0; i <= n; i++) pts.push([(w * i) / n, y0 + Math.sin(i * 1.7 + seed) * h * 0.04]);
      pts.push([w, h]);
      out.push(P(fill, ...pts));
    };
    hill(h * 0.42, '#1b2419', 1);
    hill(h * 0.58, '#1f2a1d', 4);
    hill(h * 0.74, '#233020', 2);
  }
  if (id === 'night') {
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    rect(0, 0, w, h, '#121725');
    for (let k = 0; k < Math.round((w * h) / 9000); k++) {
      const sx = rnd() * w;
      const sy = rnd() * h * 0.8;
      const s = 0.8 + rnd() * 1.4;
      out.push(P(shade('#aab2c4', -rnd() * 0.45), [sx, sy - s], [sx + s, sy], [sx, sy + s], [sx - s, sy]));
    }
    const mx = w * 0.82;
    const my = h * 0.16;
    const r = Math.min(26, h * 0.06);
    const moon: [number, number][] = [];
    for (let i = 0; i < 8; i++) moon.push([mx + r * Math.cos((i * Math.PI) / 4), my + r * Math.sin((i * Math.PI) / 4)]);
    out.push(P('#b9b39c', ...moon));
    out.push(P('#a39d87', moon[0], moon[1], moon[2], moon[3], [mx, my]));
  }
  return out;
}
