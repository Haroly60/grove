import { expect, it } from 'vitest';
import { CATALOG, chosen, DEFAULTS, decor, itemById, lookKey, ownedSet, potLook, scene, spentOf } from './shop.ts';

it('бесплатное — своё сразу, выбор без покупки не действует', () => {
  const owned = ownedSet([{ item: 'pot.blue', price: 60 }]);
  expect(owned.has('pot.default') && owned.has('pot.blue') && !owned.has('pot.tub')).toBe(true);
  const looks = [
    { id: lookKey('pot', 's1'), value: 'pot.blue' },
    { id: lookKey('pot', 's2'), value: 'pot.tub' }, // покупку отменили — обычный
    { id: 'scene', value: 'pot.blue' }, // чужой вид — по умолчанию
  ];
  expect(chosen('pot', looks, owned, 's1').id).toBe('pot.blue');
  expect(chosen('pot', looks, owned, 's2').id).toBe(DEFAULTS.pot);
  expect(chosen('scene', looks, owned).id).toBe(DEFAULTS.scene);
  expect(spentOf([{ item: 'a', price: 60 }, { item: 'b', price: 30 }])).toBe(90);
});

it('обычный горшок — цвет направления по порядку, покупной — свой', () => {
  expect(potLook(itemById('pot.default') as never, 1).color).not.toBe(potLook(itemById('pot.default') as never, 0).color);
  expect(potLook(itemById('pot.blue') as never, 1)).toEqual({ color: '#3f6fa8', style: 'glaze' });
});

it('каталог: id уникальны, у каждого вида одна бесплатная вещь, всё рисуется', () => {
  expect(new Set(CATALOG.map((i) => i.id)).size).toBe(CATALOG.length);
  for (const k of ['pot', 'plate', 'scene', 'decor'] as const) expect(CATALOG.filter((i) => i.kind === k && !i.price).map((i) => i.id)).toEqual([DEFAULTS[k]]);
  for (const i of CATALOG) {
    if (i.kind === 'decor' && i.price) expect(decor(i.id).length).toBeGreaterThan(0);
    if (i.kind === 'scene' && i.price) expect(scene(i.scene, 800, 600).length).toBeGreaterThan(0);
  }
});
