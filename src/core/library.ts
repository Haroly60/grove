// Библиотека проблем и вариантов по умолчанию (SPEC §5.4). Фиксированные id: два устройства,
// засеявшие библиотеку независимо, получают одни и те же записи, а не дубли.
import type { Effect, Energy } from './scoring.ts';

export interface LibOption {
  title: string;
  duration_min: number;
  energy: Energy;
  window_to: string | null;
  effects: Effect[];
  cost: number;
  base: number;
}
export interface LibProblem {
  name: string;
  /** имя направления по умолчанию, если есть */
  sphere: string | null;
  options: LibOption[];
}

const o = (title: string, duration_min: number, energy: Energy, effects: Effect[], base: number, extra: Partial<LibOption> = {}): LibOption => ({
  title,
  duration_min,
  energy,
  window_to: null,
  effects,
  cost: 0,
  base,
  ...extra,
});

export const LIBRARY: LibProblem[] = [
  {
    name: 'Не выспался',
    sphere: 'Сон',
    options: [
      o('Поспать 20 минут', 25, 'low', ['restores'], 0.6, { window_to: '16:00' }),
      o('Поспать 90 минут', 95, 'low', ['restores'], 0.65, { window_to: '15:00', cost: 1 }),
      o('Сделать срочное и лечь на час раньше', 60, 'mid', ['closes_task', 'protects_sleep'], 0.55),
      o('Перенести несрочное на завтра и делать лёгкое', 10, 'low', ['reduces_load'], 0.5),
      o('15 минут на улице при свете', 15, 'low', ['restores'], 0.55),
    ],
  },
  {
    name: 'Не могу начать задачу',
    sphere: 'Работа',
    options: [
      o('Таймер 5 минут «только начать»', 5, 'low', ['closes_task'], 0.6),
      o('Записать самый первый физический шаг', 5, 'low', ['closes_task'], 0.55),
      o('Убрать телефон в другую комнату на 25 минут', 25, 'mid', ['closes_task'], 0.55),
      o('Сменить место', 15, 'mid', [], 0.45),
    ],
  },
  {
    name: 'Перегружен',
    sphere: 'Работа',
    options: [
      o('Выписать всё из головы во Входящие', 10, 'low', ['reduces_load'], 0.6),
      o('Выбрать одно главное, остальное перенести', 10, 'low', ['reduces_load', 'closes_task'], 0.6),
      o('Отменить или делегировать одно дело', 15, 'mid', ['reduces_load'], 0.5),
    ],
  },
  {
    name: 'Срываю правило несколько дней подряд',
    sphere: null,
    options: [
      o('Уменьшить правило вдвое', 5, 'low', [], 0.6),
      o('Привязать к существующему действию («после чистки зубов…»)', 5, 'low', [], 0.55),
      o('Поставить напоминание на момент «если»', 5, 'low', [], 0.5),
    ],
  },
  {
    name: 'Тревожно / мысли по кругу',
    sphere: 'Здоровье',
    options: [
      o('Выписать мысли на 10 минут', 10, 'low', ['restores'], 0.55),
      o('Разделить на «могу повлиять / не могу»', 10, 'low', [], 0.5),
      o('Прогулка 20 минут', 20, 'mid', ['restores'], 0.55),
    ],
  },
];

const hex = (n: number, w: number) => n.toString(16).padStart(w, '0');
/** id проблемы i: 00000000-0000-7000-9000-0000000000ii; варианта: …-9000-0000000ii0jj */
export const libProblemId = (i: number) => `00000000-0000-7000-9000-${hex(i + 1, 12)}`;
export const libOptionId = (i: number, j: number) => `00000000-0000-7000-9001-${hex((i + 1) * 256 + j + 1, 12)}`;
