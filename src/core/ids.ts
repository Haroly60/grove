// UUIDv7 (RFC 9562): 48 бит времени в мс + случайные биты. Сортируется по времени создания.

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function uuidv7(now: number = Date.now()): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  let t = now;
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256;
    t = Math.floor(t / 256);
  }
  b[6] = (b[6] & 0x0f) | 0x70; // версия 7
  b[8] = (b[8] & 0x3f) | 0x80; // вариант RFC
  const h = hex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Короткий id устройства для HLC: 12 hex, без точек. */
export function deviceId(): string {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return hex(b);
}
