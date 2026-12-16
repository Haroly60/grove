// Магазин (SPEC §15.4, M13): горшки и украшения направлений, таблички, фон теплицы — только внешний вид.
import { useState } from 'react';
import { Check } from 'lucide-react';
import type { GoalView } from '../core/greenhouse.ts';
import { pot, POT_W, SCENE, speciesById, toSvg, tree } from '../core/plant.ts';
import { CATALOG, chosen, decor, ownedSet, potLook, scene, type AnyItem, type Kind } from '../core/shop.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Plate } from '../ui/Greenhouse.tsx';
import { Chip } from '../ui/kit.tsx';
import { useEco } from '../ui/useEco.ts';

const SAMPLE: GoalView = { id: 'sample', title: 'Пробежки', done: 3, total: 8, kind: 'tree', stage: 4, species: 'apple', due: null, finished: false, lush: 0 };
const PW = 220;
const PH = 128;

function Preview({ item, sphereIndex }: { item: AnyItem; sphereIndex: number }) {
  let body = '';
  let extra = null;
  if (item.kind === 'pot') {
    const { color, style } = potLook(item, sphereIndex);
    const t = tree(speciesById('apple'), 3, 0, 5);
    const k = 0.62;
    const gy = PH - 8 - POT_W * 0.62 * k;
    body = `<g transform="translate(${PW / 2} ${gy}) scale(${k})">${toSvg(t)}${toSvg(pot(color, POT_W, style))}</g>`;
  }
  if (item.kind === 'decor') {
    const polys = decor(item.id);
    const k = 1.5;
    body = polys.length ? `<g transform="translate(${PW / 2} ${PH - 14}) scale(${k})">${toSvg(polys)}</g>` : '';
  }
  if (item.kind === 'scene') {
    body = toSvg(scene(item.scene, PW, PH));
  }
  if (item.kind === 'plate') extra = <Plate g={SAMPLE} x={PW / 2} y={PH / 2 - 19} w={150} look={item} />;
  const shelf = item.kind !== 'plate';
  return (
    <svg viewBox={`0 0 ${PW} ${PH}`} className="block h-32 w-full" aria-hidden>
      <g dangerouslySetInnerHTML={{ __html: body }} />
      {extra}
      {shelf && item.kind !== 'scene' && <rect x={0} y={PH - 14} width={PW} height={14} fill={SCENE.shelfFront} />}
      {item.kind === 'scene' && <rect x={0} y={PH - 10} width={PW} height={10} fill={SCENE.shelfFront} />}
    </svg>
  );
}

function Card({ item, sphereIndex, owned, on, coins, onPick }: { item: AnyItem; sphereIndex: number; owned: boolean; on: boolean; coins: number; onPick: () => void }) {
  const short = !owned && coins < item.price;
  const status = on ? ru.shop.on : owned ? (item.price ? ru.shop.owned : ru.shop.free) : short ? ru.shop.short(item.price - coins) : ru.shop.price(item.price);
  return (
    <button
      type="button"
      disabled={short || on}
      onClick={onPick}
      title={owned || on ? undefined : ru.shop.buyHint(item.name, item.price)}
      className={`overflow-hidden rounded-xl border text-left transition-colors ${on ? 'border-accent' : 'border-line hover:border-faint disabled:hover:border-line'} ${short ? 'opacity-55' : ''}`}
    >
      <div className="bg-panel">
        <Preview item={item} sphereIndex={sphereIndex} />
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <span className="font-medium">{item.name}</span>
        <span className={`flex items-center gap-1 text-sm whitespace-nowrap ${on ? 'text-accent' : owned ? 'text-muted' : 'text-fg tabular-nums'}`}>
          {on && <Check size={14} strokeWidth={2} />}
          {status}
        </span>
      </div>
    </button>
  );
}

export function ShopPage() {
  const { spheres, looks, purchases, buy, choose } = useApp();
  const focus = useApp((s) => s.focus);
  const eco = useEco();
  const [sid, setSid] = useState<string | null>(focus ?? spheres[0]?.id ?? null);
  const sphere = spheres.find((s) => s.id === sid) ?? spheres[0];
  const si = Math.max(0, spheres.indexOf(sphere));
  const owned = ownedSet(purchases);
  const section = (kind: Kind, title: string, perSphere: boolean) => {
    const cur = chosen(kind, looks, owned, perSphere ? sphere?.id : undefined);
    return (
      <section className="mt-9">
        <h2 className="mb-3 flex items-baseline justify-between gap-3 text-sm font-semibold text-muted">
          {title}
          {perSphere && sphere && <span className="font-normal text-faint">{ru.shop.forSphere(sphere.name)}</span>}
        </h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3">
          {CATALOG.filter((i) => i.kind === kind).map((i) => (
            <Card
              key={i.id}
              item={i}
              sphereIndex={si}
              owned={owned.has(i.id)}
              on={cur.id === i.id}
              coins={eco.coins}
              onPick={() => void (owned.has(i.id) ? choose(kind, i.id, perSphere ? sphere?.id : undefined) : buy(i.id, perSphere ? sphere?.id : undefined))}
            />
          ))}
        </div>
      </section>
    );
  };
  return (
    <main className="min-w-0 overflow-y-auto px-8 pt-7 pb-10">
      <div className="mx-auto max-w-[980px]">
        <div className="text-sm text-faint">{ru.shop.sub}</div>
        <div className="mt-1 flex items-baseline justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-[-0.01em]">{ru.shop.title}</h1>
          <span className="text-sm text-muted" title={ru.eco.coinsWhy}>
            {ru.eco.coins} <span className="font-medium text-fg tabular-nums">{eco.coins}</span>
          </span>
        </div>
        {eco.debt > 0 && <p className="mt-3 rounded-lg bg-surface px-4 py-3 text-sm text-muted">{ru.shop.debt(eco.debt)}</p>}
        {spheres.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-sm text-muted">{ru.shop.sphere}</span>
            {spheres.map((s) => (
              <Chip key={s.id} on={s.id === sphere?.id} onClick={() => setSid(s.id)}>
                {s.name}
              </Chip>
            ))}
          </div>
        )}
        {spheres.length > 0 && section('pot', ru.shop.pots, true)}
        {spheres.length > 0 && section('decor', ru.shop.decor, true)}
        {section('plate', ru.shop.plates, false)}
        {section('scene', ru.shop.scenes, false)}
      </div>
    </main>
  );
}
