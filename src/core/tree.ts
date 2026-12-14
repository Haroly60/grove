// Раскладка дерева (DESIGN.md §8): данные → примитивы SVG. Чистая и детерминированная:
// положение и изгибы — шум от id, поэтому дерево не «прыгает» между запусками.

export type Token =
  | 'bark' | 'root' | 'accent' | 'accent-2' | 'accent-soft' | 'fruit' | 'dormant'
  | 'surface' | 'bg' | 'line' | 'faint' | 'fg';

export type Shape =
  | { k: 'path'; d: string; fill?: Token; stroke?: Token; sw?: number; opacity?: number }
  | { k: 'circle'; cx: number; cy: number; r: number; fill?: Token; stroke?: Token; sw?: number; opacity?: number };

export interface RuleIn {
  id: string;
  /** 0 семя, 1 росток, 2 стебель, 3 бутон, 4 привычка */
  stage: 0 | 1 | 2 | 3 | 4;
  keptToday: boolean;
}
export interface TaskIn {
  id: string;
  slices: number;
  done: number;
  /** личный дедлайн сегодня/завтра */
  dueSoon: boolean;
}
export interface BranchIn {
  id: string;
  name: string;
  /** «2 из 3» или «в покое» */
  today: string;
  /** соблюдение за 4 недели, 0…1 */
  growth: number;
  dormant: boolean;
  rules: RuleIn[];
  tasks: TaskIn[];
}
export interface TreeIn {
  branches: BranchIn[];
  roots: { total: number; toRules: number };
  /** соблюдений за всё время — толщина ствола */
  kept: number;
}

export interface Box { x: number; y: number; w: number; h: number }
export interface Label { name: string; today: string; x: number; y: number; anchor: 'start' | 'end'; box: Box; dormant: boolean }
export interface BranchOut { id: string; shapes: Shape[]; halos: Shape[]; label: Label; hit: string; /** рамка ветки с подписью — для зума */ box: Box; /** пучки листьев и плоды — подписи других веток их обходят */ obstacles: Box[] }
export interface TreeOut {
  viewBox: [number, number, number, number];
  ground: Shape;
  roots: Shape[];
  trunk: Shape[];
  branches: BranchOut[];
  empty: boolean;
}

type P = [number, number];

export const LABEL = { name: 22, today: 16, gap: 20 } as const;
const LEAVES = [3, 5, 7, 9, 11];
const GY = 620;
const TX = 500;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: string): () => number {
  let s = hash(seed);
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const f = (v: number) => (Math.round(v * 10) / 10).toString();
const q = (p0: P, c: P, p1: P, t: number): P => [
  (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0],
  (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1],
];

class Bounds {
  x0 = Infinity; y0 = Infinity; x1 = -Infinity; y1 = -Infinity;
  add(x: number, y: number, r = 0) {
    this.x0 = Math.min(this.x0, x - r); this.y0 = Math.min(this.y0, y - r);
    this.x1 = Math.max(this.x1, x + r); this.y1 = Math.max(this.y1, y + r);
  }
  box(b: Box) { this.add(b.x, b.y); this.add(b.x + b.w, b.y + b.h); }
  toBox(): Box { return { x: this.x0, y: this.y0, w: this.x1 - this.x0, h: this.y1 - this.y0 }; }
}

/** Пишет и в общую рамку дерева, и в рамку ветки. */
class Tee extends Bounds {
  constructor(private outer: Bounds) { super(); }
  add(x: number, y: number, r = 0) { super.add(x, y, r); this.outer.add(x, y, r); }
}

/** Сужающаяся кривая Безье с переменной толщиной — ветки, ствол, корни. */
function taper(p0: P, c: P, p1: P, w0: number, w1: number, fill: Token, bb: Bounds): Shape {
  const N = 20, L: P[] = [], R: P[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = q(p0, c, p1, Math.max(0, t - 0.01)), b = q(p0, c, p1, Math.min(1, t + 0.01)), p = q(p0, c, p1, t);
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const w = (w0 + (w1 - w0) * t) / 2;
    L.push([p[0] - dy * w, p[1] + dx * w]);
    R.push([p[0] + dy * w, p[1] - dx * w]);
    bb.add(p[0], p[1], w);
  }
  const pts = [...L, ...R.reverse()];
  return { k: 'path', d: 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + 'Z', fill };
}

function leaf(x: number, y: number, angDeg: number, len: number, fill: Token, bb: Bounds): Shape {
  const a = (angDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const pt = (u: number, v: number): string => `${f(x + u * c - v * s)} ${f(y + u * s + v * c)}`;
  bb.add(x + len * c, y + len * s, len * 0.4);
  return {
    k: 'path',
    d: `M${pt(0, 0)}C${pt(len * 0.3, -len * 0.42)} ${pt(len * 0.72, -len * 0.36)} ${pt(len, 0)}C${pt(len * 0.72, len * 0.36)} ${pt(len * 0.3, len * 0.42)} ${pt(0, 0)}Z`,
    fill,
  };
}

/** Плод из долек: сделанные — контур. */
export function fruitShapes(cx: number, cy: number, R: number, total: number, done: number, ring: boolean): Shape[] {
  const out: Shape[] = [];
  if (ring) out.push({ k: 'circle', cx, cy, r: R + 4, stroke: 'fruit', sw: 1.2 });
  if (total <= 1) {
    out.push(done ? { k: 'circle', cx, cy, r: R, stroke: 'faint', sw: 1 } : { k: 'circle', cx, cy, r: R, fill: 'fruit' });
    return out;
  }
  for (let i = 0; i < total; i++) {
    const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / total, a1 = a0 + (2 * Math.PI) / total;
    const d = `M${f(cx)} ${f(cy)}L${f(cx + R * Math.cos(a0))} ${f(cy + R * Math.sin(a0))}A${f(R)} ${f(R)} 0 0 1 ${f(cx + R * Math.cos(a1))} ${f(cy + R * Math.sin(a1))}Z`;
    out.push(i < done ? { k: 'path', d, stroke: 'faint', sw: 1 } : { k: 'path', d, fill: 'fruit', stroke: 'bg', sw: 1.6 });
  }
  return out;
}

/** Ширина подписи на глаз: средняя ширина знака Onest ≈ 0.56 кегля. */
export function textWidth(s: string, size: number): number {
  return s.length * size * 0.56;
}

function overlaps(a: Box, b: Box, pad = 0): boolean {
  return a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
}

function labelBox(l: Omit<Label, 'box'>): Box {
  const w = Math.max(textWidth(l.name, LABEL.name), textWidth(l.today, LABEL.today));
  const top = l.y - LABEL.name * 0.8, bottom = l.y + LABEL.gap + LABEL.today * 0.3;
  return { x: l.anchor === 'start' ? l.x : l.x - w, y: top, w, h: bottom - top };
}

export function layoutTree(input: TreeIn): TreeOut {
  const bb = new Bounds();
  const n = input.branches.length;
  const ground: Shape = { k: 'path', d: `M${TX - 200} ${GY}L${TX + 200} ${GY}`, stroke: 'line', sw: 1.5 };
  bb.add(TX - 200, GY); bb.add(TX + 200, GY);

  // Корни: записи о себе, до 20 видимых. Толстые — ставшие правилами.
  const roots: Shape[] = [];
  const total = Math.min(20, input.roots.total), thick = Math.min(total, input.roots.toRules);
  const rr = rng('roots');
  for (let i = 0; i < total; i++) {
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2), fr = (k + 1) / 10;
    const p1: P = [TX + side * (40 + fr * 190 + rr() * 15), GY + 18 + Math.sin(fr * Math.PI) * 55 + rr() * 12];
    const c: P = [TX + side * (18 + fr * 50), GY + 10 + fr * 14];
    roots.push(taper([TX + side * 8, GY - 2], c, p1, i < thick ? 7 : 4, 1, i < thick ? 'bark' : 'root', bb));
  }

  if (n === 0) {
    // Росток: ствол и два листа.
    const trunk = [
      taper([TX, GY], [TX - 3, GY - 40], [TX + 2, GY - 80], 7, 3, 'bark', bb),
      leaf(TX + 2, GY - 80, -150, 30, 'accent', bb),
      leaf(TX + 2, GY - 80, -30, 34, 'accent-2', bb),
    ];
    return { viewBox: fit(bb, 760, 640), ground, roots, trunk, branches: [], empty: true };
  }

  // После 6 направлений ствол растёт дальше: веткам одной стороны нужно ~70 px под пучок с цветком.
  const height = 230 + 210 * Math.min(1, n / 6) + 46 * Math.max(0, n - 6);
  const T0: P = [TX, GY], TC: P = [TX - 14, GY - height * 0.42], T1: P = [TX + 6, GY - height];
  const baseW = 30 + Math.min(30, 6 * Math.log2(1 + input.kept));
  const trunk: Shape[] = [
    taper(T0, TC, T1, baseW, 8, 'bark', bb),
    taper([TX - 16, GY + 2], [TX - 28, GY + 6], [TX - 42, GY + 12], 12, 2, 'bark', bb),
    taper([TX + 16, GY + 2], [TX + 28, GY + 6], [TX + 44, GY + 10], 12, 2, 'bark', bb),
  ];

  const treeBb = bb;
  /** Пучки и плоды уже разложенных (нижних) веток — плоды верхних их обходят. */
  const taken: Box[] = [];
  const branches: BranchOut[] = input.branches.map((b, i) => {
    const bb = new Tee(treeBb);
    const r = rng(b.id);
    const frac = n === 1 ? 0 : i / (n - 1);
    const side = i % 2 ? 1 : -1;
    const t = n === 1 ? 0.75 : 0.34 + 0.6 * frac;
    const b0 = q(T0, TC, T1, t);
    const ang = (-(10 + 45 * frac + (r() - 0.5) * 6) * Math.PI) / 180;
    const growth = Math.max(0, Math.min(1, b.growth));
    const L = (150 + 180 * growth) * (n > 8 ? 1 - 0.4 * frac : 1 - 0.15 * frac);
    const tip: P = [b0[0] + side * Math.cos(ang) * L, b0[1] + Math.sin(ang) * L];
    const ctrl: P = [(b0[0] + tip[0]) / 2 - side * 8, (b0[1] + tip[1]) / 2 + 22 + r() * 8];
    const shapes: Shape[] = [], halos: Shape[] = [], obstacles: Box[] = [];
    const circ = (x: number, y: number, rad: number): Box => ({ x: x - rad, y: y - rad, w: rad * 2, h: rad * 2 });
    shapes.push(taper(b0, ctrl, tip, 5 + 9 * growth, 2.5, 'bark', bb));

    const dorm = b.dormant;
    const k = Math.min(1, (L * 0.62) / Math.max(1, b.rules.length * 40));

    b.rules.forEach((ru, j) => {
      const u = b.rules.length === 1 ? 0.7 : 0.28 + 0.66 * (j / (b.rules.length - 1));
      const p = q(b0, ctrl, tip, u);
      const tl = (24 + ru.stage * 6) * k, ta = ((-60 - r() * 25) * Math.PI) / 180;
      const end: P = [p[0] + side * Math.cos(ta) * tl * 0.6, p[1] + Math.sin(ta) * tl];
      const hr = (16 + ru.stage * 5) * k;
      halos.push(dorm
        ? { k: 'circle', cx: end[0], cy: end[1] - 6 * k, r: hr, fill: 'dormant', opacity: 0.45 }
        : { k: 'circle', cx: end[0], cy: end[1] - 6 * k, r: hr, fill: 'accent-soft' });
      bb.add(end[0], end[1] - 6 * k, hr);
      obstacles.push(circ(end[0], end[1] - 6 * k, hr));
      shapes.push(taper(p, [p[0] + side * 3, p[1] - tl * 0.5], end, 3.2, 1.3, 'bark', bb));
      const cnt = LEAVES[ru.stage];
      for (let m = 0; m < cnt; m++) {
        const a = -90 + (m - (cnt - 1) / 2) * (200 / cnt) + (r() - 0.5) * 14;
        const len = (16 + ru.stage * 2.5 + r() * 7) * k;
        const fill: Token = dorm ? 'dormant' : m % 2 ? 'accent-2' : 'accent';
        shapes.push(leaf(end[0] + (r() - 0.5) * 6 * k, end[1] + (r() - 0.5) * 5 * k, a, len, fill, bb));
      }
      if (ru.stage === 4) {
        // Привычка — цветок над пучком.
        const fx = end[0], fy = end[1] - 30 * k;
        for (let m = 0; m < 5; m++) {
          const a = (m * 72 * Math.PI) / 180, px = fx + Math.sin(a) * 6 * k, py = fy - Math.cos(a) * 6 * k;
          shapes.push({ k: 'circle', cx: px, cy: py, r: 4.2 * k, fill: dorm ? 'dormant' : 'fg' });
        }
        shapes.push({ k: 'circle', cx: fx, cy: fy, r: 2.4 * k, fill: dorm ? 'dormant' : 'accent' });
        bb.add(fx, fy, 12 * k);
        obstacles.push(circ(fx, fy, 12 * k));
      }
      if (ru.keptToday) shapes.push({ k: 'circle', cx: p[0], cy: p[1] + 7, r: 2.5, fill: 'accent' });
    });

    b.tasks.forEach((tk, j) => {
      const R = Math.min(16, 8 + tk.slices * 1.2) * Math.max(0.75, k);
      const at = (u: number) => {
        const p = q(b0, ctrl, tip, u), end: P = [p[0] + side * (6 + j * 4), p[1] + 26];
        return { p, end, cy: end[1] + R - 1 };
      };
      // Плод висит под веткой; если ложится на пучок или плод нижней ветки — сдвигаем вдоль ветки.
      const u0 = Math.min(0.9, 0.42 + j * (0.45 / Math.max(1, b.tasks.length)));
      // Кандидаты — от исходного места наружу; ни один не свободен — меньшее перекрытие.
      const area = (c: ReturnType<typeof at>) => {
        const f = circ(c.end[0], c.cy, R + 4);
        return taken.concat(obstacles).reduce((sum, o) => {
          const w = Math.min(f.x + f.w, o.x + o.w) - Math.max(f.x, o.x), h = Math.min(f.y + f.h, o.y + o.h) - Math.max(f.y, o.y);
          return sum + (w > 0 && h > 0 ? w * h : 0);
        }, 0);
      };
      let pos = at(u0), best = area(pos);
      for (let d = 0.05; best > 0 && d <= 0.75; d += 0.05)
        for (const u of [u0 + d, u0 - d]) {
          if (u < 0.15 || u > 0.97) continue;
          const c = at(u), v = area(c);
          if (v < best) [pos, best] = [c, v];
        }
      const { p, end, cy } = pos;
      shapes.push(taper(p, [p[0] + side * 2, p[1] + 12], end, 2.6, 1.2, 'bark', bb));
      bb.add(end[0], cy, R + 5);
      obstacles.push(circ(end[0], cy, R + 4));
      shapes.push(...fruitShapes(end[0], cy, R, Math.max(1, tk.slices), Math.min(tk.done, tk.slices), tk.dueSoon));
    });

    taken.push(...obstacles);
    const anchor = side > 0 ? 'start' : 'end';
    const lbl = { name: b.name, today: b.today, x: tip[0] + side * 12, y: tip[1] - 4, anchor, dormant: dorm } as const;
    return {
      id: b.id,
      shapes,
      halos,
      label: { ...lbl, box: labelBox(lbl) },
      box: bb.toBox(),
      obstacles,
      hit: `M${f(b0[0])} ${f(b0[1])}Q${f(ctrl[0])} ${f(ctrl[1])} ${f(tip[0])} ${f(tip[1])}`,
    };
  });

  separateLabels(branches.map((b) => b.label), branches.map((b) => b.obstacles));
  for (const b of branches) {
    bb.box(b.label.box);
    const x0 = Math.min(b.box.x, b.label.box.x), y0 = Math.min(b.box.y, b.label.box.y);
    const x1 = Math.max(b.box.x + b.box.w, b.label.box.x + b.label.box.w), y1 = Math.max(b.box.y + b.box.h, b.label.box.y + b.label.box.h);
    b.box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  return { viewBox: fit(bb, 760, 640), ground, roots, trunk, branches, empty: false };
}

/** Подписи не пересекаются друг с другом и с пучками/плодами чужих веток: верхнюю из пары сдвигаем вверх
 * (ветки идут снизу вверх); подпись, лёгшую на чужой пучок, поднимаем над ним. */
function separateLabels(labels: Label[], obstacles: Box[][]): void {
  const lift = (l: Label, dy: number) => {
    l.y -= dy;
    l.box = { ...l.box, y: l.box.y - dy };
  };
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    labels.forEach((l, i) =>
      obstacles.forEach((obs, j) => {
        if (i === j) return;
        for (const o of obs)
          if (overlaps(l.box, o, 4)) {
            lift(l, l.box.y + l.box.h + 4 - o.y + 1);
            moved = true;
          }
      }),
    );
    for (let a = 0; a < labels.length; a++) {
      for (let b = a + 1; b < labels.length; b++) {
        const A = labels[a], B = labels[b];
        if (!overlaps(A.box, B.box, 6)) continue;
        const upper = A.y <= B.y ? A : B, lower = upper === A ? B : A;
        const dy = upper.box.y + upper.box.h + 6 - lower.box.y + 1;
        upper.y -= dy;
        upper.box = { ...upper.box, y: upper.box.y - dy };
        moved = true;
      }
    }
    if (!moved) return;
  }
}

/** Рамка для зума к ветке: ветка с полями, с пропорциями сцены. */
export function zoomBox(b: Box, aspect: number): [number, number, number, number] {
  const pad = 60;
  let w = Math.max(b.w + pad * 2, 420), h = b.h + pad * 2;
  if (w / h < aspect) w = h * aspect;
  else h = w / aspect;
  return [b.x + b.w / 2 - w / 2, b.y + b.h / 2 - h / 2, w, h];
}

/** Рамка по содержимому с полями; не меньше minW×minH, чтобы маленькое дерево не раздувалось. */
function fit(bb: Bounds, minW: number, minH: number): [number, number, number, number] {
  const pad = 28;
  let x = bb.x0 - pad, y = bb.y0 - pad, w = bb.x1 - bb.x0 + pad * 2, h = bb.y1 - bb.y0 + pad * 2;
  if (w < minW) { x -= (minW - w) / 2; w = minW; }
  if (h < minH) { y -= (minH - h) / 2; h = minH; }
  return [Math.round(x), Math.round(y), Math.round(w), Math.round(h)];
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return overlaps(a, b);
}
