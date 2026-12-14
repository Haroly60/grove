import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { stemRu } from './stem.ts';

// Эталон — пакет snowball-stemmers (только для тестов, в сборку не входит).
const ref = createRequire(import.meta.url)('snowball-stemmers').newStemmer('russian');

it('русский Snowball совпадает с эталоном на словах из SPEC, DESIGN и словаря интерфейса', () => {
  const text = ['SPEC.md', 'docs/DESIGN.md', 'src/i18n/ru.ts', 'src/core/__fixtures__/notes.json'].map((f) => readFileSync(f, 'utf8')).join(' ');
  const words = [...new Set(text.toLowerCase().replace(/ё/g, 'е').match(/[а-я]+/g) ?? [])];
  expect(words.length).toBeGreaterThan(1500);
  const diff = words.filter((w) => stemRu(w) !== ref.stem(w)).map((w) => `${w}: ${stemRu(w)} ≠ ${ref.stem(w)}`);
  expect(diff).toEqual([]);
});
