// «Как это работает»: правила сада простыми словами. Числа — из RATES/plant.ts, чтобы справка не врала после правок баланса.
import type { ReactNode } from 'react';
import { feedCost, RATES, taskCoins } from '../core/economy.ts';
import { MAX_LUSH, bush, flower, pot, seedOf, speciesById, toSvg, tree, TREE_MIN_TASKS, type Poly } from '../core/plant.ts';
import { ru } from '../i18n/ru.ts';
import { useApp } from '../store.ts';
import { Act } from '../ui/kit.tsx';

const h = ru.help;

function Pic({ polys, w = 72 }: { polys: Poly[]; w?: number }) {
  const xs = polys.flatMap((p) => p.pts.map((q) => q[0]));
  const ys = polys.flatMap((p) => p.pts.map((q) => q[1]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = 4;
  return (
    <svg
      width={w}
      height={w}
      viewBox={`${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`}
      preserveAspectRatio="xMidYMax meet"
      aria-hidden
      className="shrink-0"
      dangerouslySetInnerHTML={{ __html: toSvg(polys) }}
    />
  );
}

function Part({ title, pic, children }: { title: string; pic?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex gap-6 border-t border-line pt-6">
      <div className="min-w-0 flex-1">
        <h2 className="mb-2 text-lg font-semibold">{title}</h2>
        <div className="flex flex-col gap-2 leading-relaxed text-muted [&_b]:font-medium [&_b]:text-fg">{children}</div>
      </div>
      {pic && <div className="flex w-[160px] shrink-0 items-end justify-center gap-2">{pic}</div>}
    </section>
  );
}

const apple = speciesById('apple');
const S = 11;

export function HelpPage() {
  const go = useApp((s) => s.go);
  return (
    <main className="min-w-0 overflow-y-auto px-8 pt-7 pb-10">
      <div className="mx-auto flex max-w-[720px] flex-col gap-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.01em]">{h.title}</h1>
          <p className="mt-2 text-muted">{h.lead}</p>
        </div>

        <Part title={h.shelves} pic={<Pic polys={pot('#8a6fb0')} w={64} />}>
          <p>{h.shelvesText}</p>
        </Part>

        <Part
          title={h.goals}
          pic={
            <>
              <Pic polys={flower(2, S)} w={44} />
              <Pic polys={tree(apple, 2, 0, S)} w={56} />
              <Pic polys={tree(apple, 6, 0, S)} w={80} />
            </>
          }
        >
          <p>{h.goalsText(TREE_MIN_TASKS)}</p>
          <p>{h.goalsGrow}</p>
          <p>{h.species}</p>
        </Part>

        <Part
          title={h.rules}
          pic={
            <>
              <Pic polys={bush(1, 0, S)} w={48} />
              <Pic polys={bush(4, 5, S)} w={72} />
            </>
          }
        >
          <p>{h.rulesText}</p>
          <p>{h.harvest(RATES.fruit, RATES.fruitHabit)}</p>
        </Part>

        <Part title={h.market}>
          <p>{h.marketText(RATES.fertPerFruit, RATES.coinsPerFruit)}</p>
          <p>{h.marketWhere}</p>
        </Part>

        <Part
          title={h.lush}
          pic={
            <>
              <Pic polys={tree(apple, 6, 0, seedOf('x'))} w={52} />
              <Pic polys={tree(apple, 6, 2, seedOf('x'))} w={52} />
              <Pic polys={tree(apple, 6, MAX_LUSH, seedOf('x'))} w={52} />
            </>
          }
        >
          <p>{h.lushText(MAX_LUSH)}</p>
          <p>{h.lushCost(feedCost(TREE_MIN_TASKS), feedCost(12))}</p>
          <p>{h.lushOwn}</p>
        </Part>

        <Part title={h.coins}>
          <p>{h.coinsTasks(RATES.minPerCoin, RATES.coinsMaxPerTask, taskCoins(60))}</p>
          <p>{h.coinsBonus(Math.round(RATES.bonusShare * 100))}</p>
          <p>{h.coinsSpend}</p>
        </Part>

        <Part title={h.day}>
          <p>{h.dayText}</p>
          <p>{h.noPunish}</p>
        </Part>

        <p className="border-t border-line pt-6 text-sm text-muted">
          {h.more} <Act onClick={() => go('settings')}>{ru.nav.settings}</Act>
        </p>
      </div>
    </main>
  );
}
