// Растение цели в списке: дерево или цветок на текущей стадии (вместо плода из долек).
import type { GoalView } from '../core/greenhouse.ts';
import { bounds, flower, seedOf, speciesById, toSvg, tree } from '../core/plant.ts';

export function PlantIcon({ g, size = 40 }: { g: GoalView; size?: number }) {
  const polys = g.kind === 'tree' ? tree(speciesById(g.species), g.stage, 0, seedOf(g.id)) : flower(g.stage, seedOf(g.id));
  // общий масштаб: взрослое дерево ≈ 280 по высоте — растущее видно меньше; семя и росток — как цветок
  const b = bounds(polys);
  const H = g.kind === 'tree' && g.stage >= 3 ? 280 : 70;
  const W = Math.max(H * 0.8, b.x1 - b.x0);
  return <svg viewBox={`${-W / 2} ${-H} ${W} ${H + 2}`} width={size} height={size} className="shrink-0" aria-hidden dangerouslySetInnerHTML={{ __html: toSvg(polys) }} />;
}
