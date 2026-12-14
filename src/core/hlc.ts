// Гибридные логические часы (SPEC §8). Строка `{wall:015d}.{counter:06d}.{device}`:
// лексикографический порядок строк совпадает с порядком (wall, counter, device).

export interface Hlc {
  wall: number; // мс Unix
  counter: number;
  device: string;
}

const COUNTER_MAX = 999_999;

export function formatHlc(h: Hlc): string {
  return `${String(h.wall).padStart(15, '0')}.${String(h.counter).padStart(6, '0')}.${h.device}`;
}

export function parseHlc(s: string): Hlc {
  const m = /^(\d{15})\.(\d{6})\.(.+)$/.exec(s);
  if (!m) throw new Error(`Неверная строка HLC: ${s}`);
  return { wall: Number(m[1]), counter: Number(m[2]), device: m[3] };
}

export function compareHlc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function bump(wall: number, counter: number, device: string): Hlc {
  // Переполнение счётчика (миллион событий за мс) — сдвигаем wall, порядок сохраняется.
  return counter > COUNTER_MAX ? { wall: wall + 1, counter: 0, device } : { wall, counter, device };
}

/** Локальное событие: строго больше прошлого, даже если системные часы ушли назад. */
export function tick(prev: Hlc, now: number): Hlc {
  const wall = Math.max(prev.wall, now);
  return bump(wall, wall === prev.wall ? prev.counter + 1 : 0, prev.device);
}

/** Получили чужую метку: наш следующий счёт больше и прошлого, и чужого. */
export function receive(prev: Hlc, remote: Hlc, now: number): Hlc {
  const wall = Math.max(prev.wall, remote.wall, now);
  let counter: number;
  if (wall === prev.wall && wall === remote.wall) counter = Math.max(prev.counter, remote.counter) + 1;
  else if (wall === prev.wall) counter = prev.counter + 1;
  else if (wall === remote.wall) counter = remote.counter + 1;
  else counter = 0;
  return bump(wall, counter, prev.device);
}

export function zeroHlc(device: string): Hlc {
  return { wall: 0, counter: 0, device };
}
