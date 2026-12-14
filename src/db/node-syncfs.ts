// SyncFs на node:fs — для тестов и скриптов.
import { appendFile, mkdir, open, readdir, stat, access, constants } from 'node:fs/promises';
import { dirname, sep } from 'node:path';
import type { SyncFs } from './sync.ts';

export const nodeSyncFs: SyncFs = {
  sep,
  async list(dir) {
    try {
      return await readdir(dir);
    } catch {
      return [];
    }
  },
  async readFrom(path, offset) {
    const size = (await stat(path)).size;
    if (size <= offset) return new Uint8Array();
    const f = await open(path, 'r');
    try {
      const buf = new Uint8Array(size - offset);
      await f.read(buf, 0, buf.length, offset);
      return buf;
    } finally {
      await f.close();
    }
  },
  async append(path, text) {
    await mkdir(dirname(path), { recursive: true });
    await appendFile(path, text, 'utf8');
  },
  async check(dir) {
    await access(dir, constants.W_OK);
  },
};
