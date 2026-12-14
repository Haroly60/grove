import { describe, expect, it } from 'vitest';
import { ImportError, importPlan, makeExport, parseExport } from './transfer.ts';

const NOW = new Date('2026-12-15T12:00:00Z');

describe('экспорт / импорт JSON', () => {
  const tables = {
    spheres: [{ id: 's1', name: 'Сон', position: 0, updated_at: 'x', deleted: 0 }, { id: 's2', name: 'Старое', position: 1, updated_at: 'x', deleted: 1 }],
    notes: [{ id: 'n1', text: 'Засыпаю с телефоном', kind: 'self', created_at: 1, updated_at: 'x', deleted: 0 }],
  };

  it('выгружает живые записи без служебных полей и настройки', () => {
    const doc = makeExport(tables, { reminders: '{"evening":"21:30"}', device: 'abc' } as Record<string, string>, NOW);
    expect(doc.data.spheres).toEqual([{ id: 's1', name: 'Сон', position: 0 }]);
    expect(doc.data.notes![0]).not.toHaveProperty('updated_at');
    expect(doc.settings).toEqual({ reminders: '{"evening":"21:30"}' });
  });

  it('туда и обратно: в пустую базу — создать всё; в ту же — ничего', () => {
    const doc = parseExport(JSON.stringify(makeExport(tables, {}, NOW)));
    expect(importPlan(doc, {})).toMatchObject({ created: 2, changed: 0 });
    expect(importPlan(doc, tables)).toMatchObject({ created: 0, changed: 0, same: 2, items: [] });
  });

  it('ничего не удаляет; меняет отличающиеся поля; возвращает удалённое', () => {
    const doc = parseExport(JSON.stringify(makeExport(tables, {}, NOW)));
    const cur = { spheres: [{ id: 's1', name: 'Сон!', position: 0, deleted: 1 }, { id: 's9', name: 'Своё', position: 2, deleted: 0 }] };
    const p = importPlan(doc, cur);
    expect(p.items.find((i) => i.id === 's1')).toEqual({ op: 'change', entity: 'spheres', id: 's1', fields: { name: 'Сон', deleted: 0 } });
    expect(p.items.some((i) => i.id === 's9')).toBe(false);
  });

  it('понятные ошибки и отброс чужих полей', () => {
    expect(() => parseExport('не json')).toThrow(ImportError);
    expect(() => parseExport('{"format":"other"}')).toThrow(/не файл экспорта/);
    expect(() => parseExport(JSON.stringify({ format: 'grove-export', version: 99, data: {} }))).toThrow(/новой версии/);
    const doc = parseExport(JSON.stringify({ format: 'grove-export', version: 1, data: { spheres: [{ id: 's', name: 'x', position: 0, 'evil; DROP': 1 }], hackers: [{ id: 'h' }] } }));
    expect(doc.data.spheres).toEqual([{ id: 's', name: 'x', position: 0 }]);
    expect(doc.data).not.toHaveProperty('hackers');
  });
});
