// Выбранный в магазине вид (M13): горшки и украшения направлений, табличка, фон.
import { useMemo } from 'react';
import { chosen, ownedSet, potLook } from '../core/shop.ts';
import { useApp } from '../store.ts';
import type { Look } from './Greenhouse.tsx';

export function useLook(): Look {
  const spheres = useApp((s) => s.spheres);
  const looks = useApp((s) => s.looks);
  const purchases = useApp((s) => s.purchases);
  return useMemo(() => {
    const owned = ownedSet(purchases);
    return {
      pots: new Map(spheres.map((s, i) => [s.id, potLook(chosen('pot', looks, owned, s.id), i)])),
      decor: new Map(spheres.map((s) => [s.id, chosen('decor', looks, owned, s.id).id])),
      plate: chosen('plate', looks, owned),
      scene: chosen('scene', looks, owned).scene,
    };
  }, [spheres, looks, purchases]);
}
