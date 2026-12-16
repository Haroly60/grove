// Сад-коллекция (SPEC §15.4, M12): что выросло — по месяцам и дням, и какие виды уже открыты.
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { collection, firstMonth, monthGrid, speciesBook, type Grown } from '../core/collection.ts';
import { dayKey } from '../core/day.ts';
import { bounds, MAX_LUSH, speciesById, STAGES, toSvg, tree } from '../core/plant.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Chip, Quiet } from '../ui/kit.tsx';
import { PlantIcon } from '../ui/PlantIcon.tsx';
import { useEco } from '../ui/useEco.ts';

const WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const PER_DAY = 3;
const dm = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}`;
const shift = (ym: string, k: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + k, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** Взрослое дерево вида; закрытый вид — силуэт цвета «в покое». */
function SpeciesIcon({ id, open }: { id: string; open: boolean }) {
  const polys = tree(speciesById(id), STAGES, 0, 7).map((p) => (open ? p : { ...p, fill: 'var(--dormant)' }));
  const b = bounds(polys);
  return <svg viewBox={`${b.x0 - 4} ${b.y0 - 4} ${b.x1 - b.x0 + 8} ${b.y1 - b.y0 + 8}`} className="h-14 w-12" aria-hidden dangerouslySetInnerHTML={{ __html: toSvg(polys) }} />;
}

export function GardenPage() {
  const { tasks, slices, spheres, open } = useApp();
  const eco = useEco();
  const all = useMemo(() => collection(tasks, slices, eco.fedByTask), [tasks, slices, eco.fedByTask]);
  const today = dayKey(new Date());
  const now = today.slice(0, 7);
  const [ym, setYm] = useState(now);
  const [sphere, setSphere] = useState<string | null>(null);
  const first = firstMonth(all) ?? now;
  const grown = sphere ? all.filter((g) => g.sphereId === sphere) : all;
  const byDay = new Map<string, Grown[]>();
  for (const g of grown) byDay.set(g.grown, [...(byDay.get(g.grown) ?? []), g]);
  const [y, m] = ym.split('-').map(Number);
  const weeks = monthGrid(y, m);
  const inMonth = grown.filter((g) => g.grown.startsWith(ym));
  const book = speciesBook(all);
  const opened = book.filter((s) => s.open).length;
  const withGrown = spheres.filter((s) => all.some((g) => g.sphereId === s.id));
  const monthName = new Date(y, m - 1, 1).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(' г.', '');
  const tip = (g: Grown) =>
    [
      g.view.title,
      g.view.kind === 'tree' ? speciesById(g.view.species).name : ru.garden.flower,
      ru.garden.dates(dm(g.planted), dm(g.grown)),
      g.view.kind === 'tree' ? ru.eco.lush(g.view.lush, MAX_LUSH) : '',
      spheres.find((s) => s.id === g.sphereId)?.name ?? '',
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <main className="min-w-0 overflow-y-auto px-8 pt-7 pb-10">
      <div className="mx-auto max-w-[980px]">
        <div className="text-sm text-faint">{ru.garden.sub(all.length, opened, book.length)}</div>
        <div className="mt-1 flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-[-0.01em]">{ru.garden.title}</h1>
          <div className="flex items-center gap-1">
            <Quiet className="px-2" aria-label={ru.garden.prev} title={ru.garden.prev} disabled={ym <= first} onClick={() => setYm(shift(ym, -1))}>
              <ChevronLeft size={18} strokeWidth={1.5} />
            </Quiet>
            <span className="w-36 text-center font-medium first-letter:uppercase">{monthName}</span>
            <Quiet className="px-2" aria-label={ru.garden.next} title={ru.garden.next} disabled={ym >= now} onClick={() => setYm(shift(ym, 1))}>
              <ChevronRight size={18} strokeWidth={1.5} />
            </Quiet>
          </div>
        </div>

        {withGrown.length > 1 && (
          <div className="mt-5 flex flex-wrap gap-2">
            <Chip on={!sphere} onClick={() => setSphere(null)}>
              {ru.garden.all}
            </Chip>
            {withGrown.map((s) => (
              <Chip key={s.id} on={sphere === s.id} onClick={() => setSphere(s.id)}>
                {s.name}
              </Chip>
            ))}
          </div>
        )}

        <div className="mt-5 grid grid-cols-7 border-t border-l border-line">
          {WEEK.map((w, i) => (
            <div key={w} className={`border-r border-b border-line px-2 py-1.5 text-xs ${i > 4 ? 'text-faint' : 'text-muted'}`}>
              {w}
            </div>
          ))}
          {weeks.flat().map((day, i) => {
            const items = day ? (byDay.get(day) ?? []) : [];
            return (
              <div key={day ?? `x${i}`} className={`flex min-h-24 flex-col border-r border-b border-line p-1.5 ${day ? '' : 'bg-panel'}`}>
                {day && <span className={`text-xs tabular-nums ${day === today ? 'font-semibold text-fg' : 'text-faint'}`}>{Number(day.slice(8))}</span>}
                <div className="flex flex-1 flex-wrap items-end justify-center gap-0.5">
                  {items.slice(0, PER_DAY).map((g) => (
                    <button key={g.view.id} type="button" className="rounded-lg hover:bg-surface-2" title={tip(g)} aria-label={tip(g)} onClick={() => open({ kind: 'task', id: g.view.id })}>
                      <PlantIcon g={g.view} size={items.length > 1 ? 34 : 56} />
                    </button>
                  ))}
                  {items.length > PER_DAY && <span className="text-xs text-faint">+{items.length - PER_DAY}</span>}
                </div>
              </div>
            );
          })}
        </div>
        {!inMonth.length && <p className="mt-3 text-muted">{all.length ? ru.garden.emptyMonth : ru.garden.empty}</p>}

        <section className="mt-10">
          <h2 className="mb-1 flex items-baseline justify-between text-sm font-semibold text-muted">
            {ru.garden.species}
            <span className="font-normal text-faint">{ru.garden.speciesHint}</span>
          </h2>
          <div className="grid grid-cols-6 gap-y-4 pt-3 max-[1100px]:grid-cols-4">
            {book.map((s) => (
              <div key={s.id} className="flex flex-col items-center gap-1" title={s.open ? ru.garden.grownN(s.count) : ru.garden.locked(s.month)}>
                <SpeciesIcon id={s.id} open={s.open} />
                <span className={`text-sm ${s.open ? 'text-fg' : 'text-faint'}`}>{s.open ? speciesById(s.id).name : '?'}</span>
                <span className="text-xs text-faint">{s.open ? ru.garden.grownN(s.count) : ru.garden.months[s.month - 1]}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
