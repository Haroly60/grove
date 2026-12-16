// Теплица (SPEC §15.4): на главном все полки сразу (полка = направление: горшки целей + ящик
// кустов-правил); нажатие на полку — она крупно, все её цели рядами и грядка правил.
// Раскладка в пикселях контейнера: текст табличек не масштабируется вместе с растениями.
import { useLayoutEffect, useRef, useState } from 'react';
import type { GoalView, Shelf } from '../core/greenhouse.ts';
import { bounds, bush, flower, pot, POT_H, POT_W, SCENE, seedOf, SMALL_POT_W, speciesById, toSvg, tree, type PotStyle } from '../core/plant.ts';
import { decor, DECOR_W, scene, type PlateItem, type SceneId } from '../core/shop.ts';
import { ru } from '../i18n/ru.ts';

const PLANK = 24; // передняя доска полки с подписью направления
const PLATE_H = 38;
const LINE_H = 15;
/** Название на табличке — в одну-две строки по словам; не влезло и в две — многоточие. */
export function plateLines(title: string, w: number): string[] {
  const max = Math.max(4, Math.floor((w - 16) / 7.3));
  if (title.length <= max) return [title];
  const words = title.split(/\s+/);
  let a = '';
  while (words.length && (a ? a + ' ' + words[0] : words[0]).length <= max) a = a ? a + ' ' + words.shift() : words.shift()!;
  if (!a) a = words.shift()!.slice(0, max); // одно длинное слово
  return [a, cut(words.join(' '), max)].filter(Boolean);
}
const plateH = (lines: number) => PLATE_H + (lines - 1) * LINE_H;
const BUSH_W = 76;
const SLOT_MIN = 146; // ширина места под горшок — по табличке

const plantOf = (g: GoalView) => (g.kind === 'tree' ? tree(speciesById(g.species), g.stage, g.lush, seedOf(g.id)) : flower(g.stage, seedOf(g.id)));
const heightOf = (g: GoalView) => (g.kind === 'tree' ? -bounds(plantOf(g)).y0 : 60);
/** Подпись на доске: «2 из 3 · удобрение 5». */
const subOf = (sh: Shelf) => [sh.today, sh.fertilizer ? ru.eco.fert(sh.fertilizer) : ''].filter(Boolean).join(' · ');
const cut = (s: string, max: number) => (s.length <= max ? s : s.slice(0, Math.max(1, max - 1)).trimEnd() + '…');

/** Масштаб растений, чтобы самое высокое с табличкой влезло в ряд высотой rowH. */
function scaleFor(goals: GoalView[], rowH: number, max: number): number {
  const tallest = Math.max(120, ...goals.map(heightOf));
  return Math.min(max, (rowH - PLANK - plateH(2) - 14) / (tallest + POT_H));
}

/** Внешний вид из магазина (M13): горшок и украшение по направлениям, табличка и фон — общие. */
export interface Look {
  pots: Map<string, { color: string; style: PotStyle }>;
  decor: Map<string, string>;
  plate: PlateItem;
  scene: SceneId;
}

export function Plate({ g, x, y, w, look }: { g: GoalView; x: number; y: number; w: number; look: PlateItem }) {
  const custom = look.id !== 'plate.default';
  const lines = plateLines(g.title, w);
  const dy = (lines.length - 1) * LINE_H;
  return (
    <g>
      <title>{g.title}</title>
      <rect x={x - w / 2} y={y} width={w} height={plateH(lines.length)} rx={look.hole ? 3 : 6} fill={look.bg} stroke={look.line} strokeWidth={look.id === 'plate.chalk' ? 3 : 1} />
      {look.hole && <circle cx={x - w / 2 + 9} cy={y + plateH(lines.length) / 2} r={2.5} fill="var(--bg)" />}
      <text x={x} y={y + 16} textAnchor="middle" fontSize={13} fontWeight={500} fill={look.fg}>
        {lines.map((l, i) => (
          <tspan key={i} x={x} dy={i ? LINE_H : 0}>
            {l}
          </tspan>
        ))}
      </text>
      <text x={x} y={y + 31 + dy} textAnchor="middle" fontSize={11.5} fill={g.finished && !custom ? 'var(--accent)' : look.muted}>
        {g.finished ? ru.greenhouse.done : ru.greenhouse.progress(g.done, g.total)}
      </text>
    </g>
  );
}

function Plank({ y, w, label, sub, onClick }: { y: number; w: number; label?: string; sub?: string; onClick?: () => void }) {
  return (
    <g className={onClick ? 'cursor-pointer' : undefined} onClick={onClick}>
      <rect x={0} y={y} width={w} height={4} fill={SCENE.shelfTop} />
      <rect x={0} y={y + 4} width={w} height={PLANK - 6} fill={SCENE.shelfFront} />
      {label && (
        <text x={10} y={y + 17} fontSize={12.5}>
          <tspan fill={SCENE.shelfText} fontWeight={500}>
            {label}
          </tspan>
          {sub && <tspan fill={SCENE.shelfTextMuted}> · {sub}</tspan>}
        </text>
      )}
    </g>
  );
}

/** Ящик с кустами-правилами, правый край — x1, дно — на полке y. */
function BushBox({ bushes, x1, y, sb, max }: { bushes: Shelf['bushes']; x1: number; y: number; sb: number; max: number }) {
  const shown = bushes.slice(0, max);
  const w = shown.length * BUSH_W * sb + 24;
  const h = 26 * sb + 8;
  const x0 = x1 - w;
  return (
    <g>
      <title>{ru.greenhouse.bushes}</title>
      <polygon points={`${x0},${y - h} ${x1},${y - h} ${x1 - 6},${y} ${x0 + 6},${y}`} fill={SCENE.box} />
      <rect x={x0} y={y - h} width={w} height={4} fill={SCENE.boxRim} />
      {shown.map((b, i) => (
        <g key={b.id} transform={`translate(${x0 + 12 + BUSH_W * sb * (i + 0.5)} ${y - h + 3}) scale(${sb})`} dangerouslySetInnerHTML={{ __html: toSvg(bush(b.stage, b.harvest, seedOf(b.id))) }} />
      ))}
      {bushes.length > max && (
        <text x={x1 - 4} y={y - h - 40 * sb} textAnchor="end" fontSize={11.5} fill="var(--faint)">
          +{bushes.length - max}
        </text>
      )}
    </g>
  );
}

/** Горшки целей в ряд слева; табличка над растением. */
function Pots({ goals, shelfY, top, slot, s, pot: pl, plate, onGoal }: { goals: GoalView[]; shelfY: number; top: number; slot: number; s: number; pot: { color: string; style: PotStyle }; plate: PlateItem; onGoal: (id: string) => void }) {
  return (
    <>
      {goals.map((g, i) => {
        const x = slot * (i + 0.5);
        const isTree = g.kind === 'tree';
        const plant = plantOf(g);
        const ps = isTree ? s : Math.min(1, s * 1.8);
        const pw = isTree ? POT_W : SMALL_POT_W;
        const groundY = shelfY - pw * 0.62 * ps;
        const plantTop = groundY + bounds(plant).y0 * ps;
        return (
          <g key={g.id} className="cursor-pointer" onClick={() => onGoal(g.id)}>
            <title>{g.title}</title>
            <rect x={x - slot / 2 + 4} y={top} width={slot - 8} height={shelfY - top} fill="transparent" />
            <g transform={`translate(${x} ${groundY}) scale(${ps})`} dangerouslySetInnerHTML={{ __html: toSvg(plant) + toSvg(pot(pl.color, pw, pl.style)) }} />
            <Plate g={g} x={x} y={Math.max(top + 2, plantTop - plateH(plateLines(g.title, slot - 14).length) - 8)} w={slot - 14} look={plate} />
          </g>
        );
      })}
    </>
  );
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Украшение на полке: низ — на полке y, середина — x. */
function Decor({ id, x, y, k }: { id: string; x: number; y: number; k: number }) {
  if (id === 'decor.none') return null;
  return <g transform={`translate(${x} ${y}) scale(${k})`} pointerEvents="none" dangerouslySetInnerHTML={{ __html: toSvg(decor(id)) }} />;
}

export function SceneBg({ id, w, h }: { id: SceneId; w: number; h: number }) {
  if (id === 'none' || !w) return null;
  return <svg width={w} height={h} className="pointer-events-none absolute inset-0" aria-hidden dangerouslySetInnerHTML={{ __html: toSvg(scene(id, w, h)) }} />;
}

interface Props {
  look: Look;
  shelves: Shelf[];
  onSell: (sphereId: string) => void;
  focus: string | null;
  onGoal: (id: string) => void;
  onShelf: (id: string) => void;
  onPlant: (sphereId: string) => void;
}

export function Greenhouse(p: Props) {
  const [ref, size] = useSize();
  const shelf = p.focus ? p.shelves.find((s) => s.id === p.focus) : undefined;
  return (
    <div ref={ref} className="absolute inset-0 overflow-x-hidden overflow-y-auto">
      <SceneBg id={p.look.scene} w={size.w} h={size.h} />
      {size.w > 0 && (shelf ? <One {...p} shelf={shelf} w={size.w} h={size.h} /> : <All {...p} w={size.w} h={size.h} />)}
    </div>
  );
}

/** Все полки сразу: одна полка = одно направление, один масштаб на всех. */
function All({ shelves, onGoal, onShelf, onPlant, look, w, h }: Props & { w: number; h: number }) {
  const n = Math.max(1, shelves.length);
  const rowH = Math.max(150, Math.floor(h / n));
  const s = scaleFor(
    shelves.flatMap((x) => x.goals),
    rowH - 6,
    0.55,
  );
  const sb = Math.min(0.85, s * 1.9);
  return (
    <svg width={w} height={rowH * n} className="relative block">
      {shelves.map((sh, i) => {
        const top = i * rowH;
        const shelfY = top + rowH - 6 - PLANK;
        const nb = Math.min(sh.bushes.length, 4);
        const dec = look.decor.get(sh.id) ?? 'decor.none';
        const dk = Math.min(1, sb * 1.15);
        const boxW = (nb ? nb * BUSH_W * sb + 24 : 0) + (dec !== 'decor.none' ? DECOR_W * dk + 8 : 0);
        const slot = Math.max(SLOT_MIN, 230 * s);
        let fit = Math.max(1, Math.floor((w - boxW - 16) / slot));
        // «ещё N» должно влезть до ящика с кустами
        if (sh.goals.length > fit && slot * fit + 64 > w - boxW) fit = Math.max(1, fit - 1);
        const goals = sh.goals.slice(0, fit);
        const more = sh.goals.length - goals.length;
        return (
          <g key={sh.id} opacity={sh.dormant ? 0.45 : 1}>
            <Pots goals={goals} shelfY={shelfY} top={top} slot={slot} s={s} pot={look.pots.get(sh.id) ?? { color: sh.pot, style: 'clay' }} plate={look.plate} onGoal={onGoal} />
            <Decor id={dec} x={w - (nb ? nb * BUSH_W * sb + 24 : 0) - (DECOR_W * dk) / 2 - 8} y={shelfY} k={dk} />
            {!sh.goals.length && (
              <text x={8} y={shelfY - 14} fontSize={13} fill="var(--faint)">
                {ru.greenhouse.empty}{' '}
                <tspan fill="var(--accent)" className="cursor-pointer" onClick={() => onPlant(sh.id)}>
                  {ru.greenhouse.plant}
                </tspan>
              </text>
            )}
            {more > 0 && (
              <text x={slot * fit + 6} y={shelfY - 14} fontSize={12.5} fill="var(--muted)" className="cursor-pointer" onClick={() => onShelf(sh.id)}>
                {ru.greenhouse.more(more)}
              </text>
            )}
            {nb > 0 && <BushBox bushes={sh.bushes} x1={w} y={shelfY} sb={sb} max={4} />}
            {/* нажатие на полку — она крупно */}
            <Plank y={shelfY} w={w} label={sh.name} sub={subOf(sh)} onClick={() => onShelf(sh.id)} />
          </g>
        );
      })}
    </svg>
  );
}

/** Одна полка крупно: цели рядами, внизу — грядка правил целиком. */
function One({ shelf, onGoal, onPlant, onSell, look, w, h }: Props & { shelf: Shelf; w: number; h: number }) {
  const sMax = 0.85;
  const decW = (look.decor.get(shelf.id) ?? 'decor.none') !== 'decor.none' ? DECOR_W + 8 : 0;
  const per = Math.max(1, Math.floor((w - decW) / Math.max(SLOT_MIN, 230 * sMax)));
  const rows: GoalView[][] = [];
  for (let i = 0; i < shelf.goals.length; i += per) rows.push(shelf.goals.slice(i, i + per));
  const bedH = shelf.bushes.length ? 120 : 0;
  const rowH = Math.max(240, Math.min(340, Math.floor((h - bedH) / Math.max(1, rows.length))));
  const s = scaleFor(shelf.goals, rowH, sMax);
  const total = Math.max(1, rows.length) * rowH + bedH;
  const bushPer = Math.max(1, Math.floor((w - 24) / BUSH_W));
  const nb = Math.min(shelf.bushes.length, bushPer);
  return (
    <svg width={w} height={total} className="relative block">
      {rows.map((goals, i) => {
        const top = i * rowH;
        const shelfY = top + rowH - PLANK - 4;
        return (
          <g key={i}>
            <Pots goals={goals} shelfY={shelfY} top={top} slot={(w - decW) / per} s={s} pot={look.pots.get(shelf.id) ?? { color: shelf.pot, style: 'clay' }} plate={look.plate} onGoal={onGoal} />
            {i === rows.length - 1 && <Decor id={look.decor.get(shelf.id) ?? 'decor.none'} x={w - DECOR_W / 2 - 8} y={shelfY} k={1} />}
            <Plank y={shelfY} w={w} label={i === 0 ? shelf.name : undefined} sub={i === 0 ? subOf(shelf) : undefined} />
          </g>
        );
      })}
      {!rows.length && (
        <g>
          <text x={8} y={rowH - PLANK - 18} fontSize={13} fill="var(--faint)">
            {ru.greenhouse.empty}{' '}
            <tspan fill="var(--accent)" className="cursor-pointer" onClick={() => onPlant(shelf.id)}>
              {ru.greenhouse.plant}
            </tspan>
          </text>
          <Plank y={rowH - PLANK - 4} w={w} label={shelf.name} sub={subOf(shelf)} />
        </g>
      )}
      {bedH > 0 && (
        <g>
          <text x={0} y={total - bedH + 22} fontSize={12.5} fill="var(--faint)">
            {ru.greenhouse.bed(shelf.bushes.length)}
            {shelf.unsold > 0 && (
              <>
                {' · '}
                {ru.eco.harvest(shelf.unsold)}{' '}
                <tspan fill="var(--accent)" fontWeight={500} className="cursor-pointer" onClick={() => onSell(shelf.id)}>
                  {ru.eco.sell}
                </tspan>
              </>
            )}
          </text>
          <BushBox bushes={shelf.bushes} x1={24 + nb * BUSH_W} y={total - 12} sb={1} max={bushPer} />
        </g>
      )}
    </svg>
  );
}
