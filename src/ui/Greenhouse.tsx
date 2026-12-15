// Теплица (SPEC §15.4, раскладка А): полка на направление — горшки целей, ящик кустов-правил.
// Раскладка в пикселях контейнера: текст табличек не масштабируется вместе с деревьями.
import { useLayoutEffect, useRef, useState } from 'react';
import type { GoalView, Shelf } from '../core/greenhouse.ts';
import { bounds, bush, flower, pot, POT_H, POT_W, seedOf, SMALL_POT_W, speciesById, toSvg, tree } from '../core/plant.ts';
import { ru } from '../i18n/ru.ts';

export type Fit = 'all' | 'big'; // все полки на экране / крупно с прокруткой

const PLANK = 24; // передняя доска полки с подписью направления
const BUSH_W = 76;

const PLATE_H = 38;
const plantOf = (g: GoalView) => (g.kind === 'tree' ? tree(speciesById(g.species), g.stage, 0, seedOf(g.id)) : flower(g.stage, seedOf(g.id)));

/** Один масштаб на всю теплицу — по самому высокому растению (пока деревья молодые, они крупнее). */
function scaleFor(shelves: Shelf[], rowH: number, fit: Fit): number {
  const tallest = Math.max(120, ...shelves.flatMap((sh) => sh.goals.map((g) => (g.kind === 'tree' ? -bounds(plantOf(g)).y0 : 60))));
  return Math.min(fit === 'big' ? 0.62 : 0.55, (rowH - 6 - PLANK - PLATE_H - 14) / (tallest + POT_H));
}

const charW = (px: number) => px * 0.56;
const cut = (s: string, max: number) => (s.length <= max ? s : s.slice(0, Math.max(1, max - 1)).trimEnd() + '…');

function Plate({ g, x, y, w, two }: { g: GoalView; x: number; y: number; w: number; two: boolean }) {
  const prog = g.finished ? ru.greenhouse.done : ru.greenhouse.progress(g.done, g.total);
  const h = two ? 38 : 22;
  const titleMax = Math.floor((w - 16) / charW(13)) - (two ? 0 : prog.length + 3);
  return (
    <g>
      <rect x={x - w / 2} y={y} width={w} height={h} rx={6} fill="var(--surface)" stroke="var(--line)" />
      {two ? (
        <>
          <text x={x} y={y + 16} textAnchor="middle" fontSize={13} fontWeight={500} fill="var(--fg)">
            {cut(g.title, titleMax)}
          </text>
          <text x={x} y={y + 31} textAnchor="middle" fontSize={11.5} fill={g.finished ? 'var(--accent)' : 'var(--muted)'}>
            {prog}
          </text>
        </>
      ) : (
        <text x={x} y={y + 15} textAnchor="middle" fontSize={12.5} fill="var(--fg)">
          {cut(g.title, titleMax)} <tspan fill={g.finished ? 'var(--accent)' : 'var(--faint)'}>· {prog}</tspan>
        </text>
      )}
    </g>
  );
}

function Row({ shelf, top, w, h, s, onGoal, onShelf, onPlant }: { shelf: Shelf; top: number; w: number; h: number; s: number; onGoal: (id: string) => void; onShelf: (id: string) => void; onPlant: (sphereId: string) => void }) {
  const two = true;
  const plateH = PLATE_H;
  const shelfY = top + h - PLANK;
  // ящик с кустами справа
  const sb = Math.min(0.85, s * 1.9);
  const nb = shelf.bushes.length;
  const boxW = nb ? Math.min(nb, 4) * BUSH_W * sb + 24 : 0;
  const boxH = 26 * sb + 8;
  const slot = Math.max(146, 230 * s);
  const fitN = Math.max(1, Math.floor((w - boxW - 16) / slot));
  const goals = shelf.goals.slice(0, fitN);
  const more = shelf.goals.length - goals.length;
  return (
    <g opacity={shelf.dormant ? 0.45 : 1}>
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
            <rect x={x - slot / 2 + 4} y={top} width={slot - 8} height={h - PLANK} fill="transparent" />
            <g transform={`translate(${x} ${groundY}) scale(${ps})`} dangerouslySetInnerHTML={{ __html: toSvg(plant) + toSvg(pot(shelf.pot, pw)) }} />
            <Plate g={g} x={x} y={Math.max(top + 2, plantTop - plateH - 8)} w={slot - 14} two={two} />
          </g>
        );
      })}
      {!shelf.goals.length && (
        <text x={8} y={shelfY - 14} fontSize={13} fill="var(--faint)">
          {ru.greenhouse.empty}{' '}
          <tspan fill="var(--accent)" className="cursor-pointer" onClick={() => onPlant(shelf.id)}>
            {ru.greenhouse.plant}
          </tspan>
        </text>
      )}
      {more > 0 && (
        <text x={slot * fitN + 6} y={shelfY - 14} fontSize={12.5} fill="var(--muted)" className="cursor-pointer" onClick={() => onShelf(shelf.id)}>
          {ru.greenhouse.more(more)}
        </text>
      )}
      {nb > 0 && (
        <g>
          <polygon points={`${w - boxW},${shelfY - boxH} ${w},${shelfY - boxH} ${w - 6},${shelfY} ${w - boxW + 6},${shelfY}`} fill="#4a3f35" />
          <polygon points={`${w - boxW},${shelfY - boxH} ${w},${shelfY - boxH} ${w},${shelfY - boxH + 4} ${w - boxW},${shelfY - boxH + 4}`} fill="#5a4d41" />
          {shelf.bushes.slice(0, 4).map((b, i) => (
            <g key={b.id} transform={`translate(${w - boxW + 12 + BUSH_W * sb * (i + 0.5)} ${shelfY - boxH + 3}) scale(${sb})`} dangerouslySetInnerHTML={{ __html: toSvg(bush(b.stage, 0, seedOf(b.id))) }} />
          ))}
          {nb > 4 && (
            <text x={w - 4} y={shelfY - boxH - 40 * sb} textAnchor="end" fontSize={11.5} fill="var(--faint)">
              +{nb - 4}
            </text>
          )}
        </g>
      )}
      {/* полка: верх и передняя доска с подписью направления */}
      <polygon points={`0,${shelfY} ${w},${shelfY} ${w},${shelfY + 4} 0,${shelfY + 4}`} fill="#9a8f80" />
      <polygon points={`0,${shelfY + 4} ${w},${shelfY + 4} ${w},${shelfY + PLANK - 2} 0,${shelfY + PLANK - 2}`} fill="#5e554a" />
      <text x={10} y={shelfY + 17} fontSize={12.5} className="cursor-pointer" onClick={() => onShelf(shelf.id)}>
        <tspan fill="#ece6dc" fontWeight={500}>{shelf.name}</tspan>
        <tspan fill="#c4b9a8"> · {shelf.today}</tspan>
      </text>
    </g>
  );
}

export function Greenhouse({ shelves, fit, onGoal, onShelf, onPlant }: { shelves: Shelf[]; fit: Fit; onGoal: (id: string) => void; onShelf: (id: string) => void; onPlant: (sphereId: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const n = Math.max(1, shelves.length);
  const rowH = fit === 'all' ? Math.max(150, Math.floor(size.h / n)) : 300;
  const total = rowH * n;
  const s = scaleFor(shelves, rowH, fit);
  return (
    <div ref={ref} className={`absolute inset-0 ${fit === 'big' || total > size.h ? 'overflow-y-auto' : 'overflow-hidden'}`}>
      {size.w > 0 && (
        <svg width={size.w} height={total} className="block font-sans">
          {shelves.map((sh, i) => (
            <Row key={sh.id} shelf={sh} top={i * rowH} w={size.w} h={rowH - 6} s={s} onGoal={onGoal} onShelf={onShelf} onPlant={onPlant} />
          ))}
        </svg>
      )}
    </div>
  );
}
