// Повторы мыслей (SPEC §9), без ИИ: нормализация → стемминг Snowball → TF-IDF → косинус.
// Ложное «похоже» хуже пропуска: порог и стоп-слова подобраны на фикстуре __fixtures__/notes.json.
import { stem } from './stem.ts';

/** Близость, с которой запись считается похожей. */
export const THRESHOLD = 0.35;
/** Общих основ не меньше: в коротких записях одно общее слово даёт высокий косинус, а смысл разный. */
export const MIN_SHARED = 2;
/**
 * Основа Snowball обрезается до 4 букв: русский Snowball не сводит «звонок/звонки», «уснул/уснуть»,
 * «устал/устаю» (беглые гласные, основы глаголов). На фикстуре: без обрезки найдено 67%, с ней 89%, ложных 0.
 */
export const PREFIX = 4;
/** Сравниваем только с тем, что старше недели: свежее ещё в голове. */
export const MIN_AGE_DAYS = 7;

/** Служебные слова и «слова-связки» повторов («опять», «снова») — без них повторы ловятся по смыслу. */
export const STOP = new Set(
  (
    'и в во не что он на я с со как а то все всё она так его но да ты к у же вы за бы по только ее её мне было вот от меня еще ещё нет о из ему ' +
    'теперь когда даже ну вдруг ли если уже или ни быть был него до вас нибудь опять уж вам ведь там потом себя ничего ей может они тут где ' +
    'есть надо ней для мы тебя их чем была сам чтоб без будто чего раз тоже себе под будет ж тогда кто этот того потому этого какой совсем ним ' +
    'здесь этом один почти мой тем чтобы нее сейчас были куда зачем всех никогда можно при наконец два об другой хоть после над больше тот ' +
    'через эти нас про всего них какая много разве три эту моя впрочем хорошо свою этой перед иногда лучше чуть том нельзя такой им более ' +
    'всегда конечно всю между снова весь целый каждый очень просто это так-то хотя пока поэтому из-за the a an and or of to in on is it'
  ).split(/\s+/),
);

export function tokens(text: string): string[] {
  return (text.toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я]+(?:-[a-zа-я]+)?/g) ?? [])
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => stem(w).slice(0, PREFIX))
    .filter((s) => s.length > 1);
}

export interface Doc {
  id: string;
  text: string;
  /** ключ дня 'YYYY-MM-DD' */
  day: string;
}

export interface Index {
  docs: Doc[];
  vec: Map<string, Map<string, number>>;
}

/** TF-IDF с нормировкой: idf = ln((N + 1) / (df + 1)) + 1. */
export function buildIndex(docs: Doc[]): Index {
  const toks = new Map(docs.map((d) => [d.id, tokens(d.text)]));
  const df = new Map<string, number>();
  for (const t of toks.values()) for (const s of new Set(t)) df.set(s, (df.get(s) ?? 0) + 1);
  const N = docs.length;
  const vec = new Map<string, Map<string, number>>();
  for (const d of docs) {
    const tf = new Map<string, number>();
    for (const s of toks.get(d.id)!) tf.set(s, (tf.get(s) ?? 0) + 1);
    const v = new Map<string, number>();
    let norm = 0;
    for (const [s, n] of tf) {
      const w = n * (Math.log((N + 1) / ((df.get(s) ?? 0) + 1)) + 1);
      v.set(s, w);
      norm += w * w;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [s, w] of v) v.set(s, w / norm);
    vec.set(d.id, v);
  }
  return { docs, vec };
}

export function cosine(a: Map<string, number>, b: Map<string, number>): number {
  const [x, y] = a.size < b.size ? [a, b] : [b, a];
  let sum = 0;
  for (const [s, w] of x) sum += w * (y.get(s) ?? 0);
  return sum;
}

/** Близость с учётом правила общих основ: меньше MIN_SHARED — 0. */
export function closeness(a: Map<string, number>, b: Map<string, number>): number {
  let shared = 0;
  for (const s of a.keys()) if (b.has(s)) shared++;
  return shared < MIN_SHARED ? 0 : cosine(a, b);
}

const dayMs = (d: string) => Date.parse(d + 'T00:00:00Z');

/** Самая похожая запись старше недели относительно `id` (или null). */
export function similarTo(ix: Index, id: string, threshold = THRESHOLD): { id: string; score: number } | null {
  const me = ix.docs.find((d) => d.id === id);
  const v = ix.vec.get(id);
  if (!me || !v || !v.size) return null;
  let best: { id: string; score: number } | null = null;
  for (const d of ix.docs) {
    if (d.id === id || dayMs(me.day) - dayMs(d.day) < MIN_AGE_DAYS * 86_400_000) continue;
    const s = closeness(v, ix.vec.get(d.id)!);
    if (s >= threshold && (!best || s > best.score)) best = { id: d.id, score: s };
  }
  return best;
}

export interface Cluster {
  ids: string[];
  /** 1–2 слова темы в той форме, в какой их писали чаще */
  theme: string;
  first: string;
  last: string;
}

/** Кластеры повторов для недельного обзора: связные группы (близость ≥ порога), от 3 записей. */
export function clusters(ix: Index, min = 3, threshold = THRESHOLD): Cluster[] {
  const ids = ix.docs.map((d) => d.id);
  const parent = new Map(ids.map((i) => [i, i]));
  const find = (x: string): string => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x)!)), parent.get(x)!));
  for (let a = 0; a < ids.length; a++)
    for (let b = a + 1; b < ids.length; b++)
      if (closeness(ix.vec.get(ids[a])!, ix.vec.get(ids[b])!) >= threshold) parent.set(find(ids[a]), find(ids[b]));
  const groups = new Map<string, string[]>();
  for (const i of ids) groups.set(find(i), [...(groups.get(find(i)) ?? []), i]);
  const out: Cluster[] = [];
  for (const g of groups.values()) {
    if (g.length < min) continue;
    const docs = ix.docs.filter((d) => g.includes(d.id)).sort((a, b) => (a.day < b.day ? -1 : 1));
    // Тема: стеммы, общие для большинства записей кластера, в самой частой написанной форме.
    const count = new Map<string, number>(), forms = new Map<string, Map<string, number>>();
    for (const d of docs) {
      const words = (d.text.toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я]+/g) ?? []).filter((w) => w.length > 1 && !STOP.has(w));
      const seen = new Set<string>();
      for (const w of words) {
        const s = stem(w).slice(0, PREFIX);
        const f = forms.get(s) ?? new Map<string, number>();
        f.set(w, (f.get(w) ?? 0) + 1);
        forms.set(s, f);
        if (!seen.has(s)) {
          count.set(s, (count.get(s) ?? 0) + 1);
          seen.add(s);
        }
      }
    }
    const top = [...count.entries()].filter(([, n]) => n >= Math.ceil(docs.length / 2)).sort((a, b) => b[1] - a[1]).slice(0, 2);
    const theme = top.map(([s]) => [...forms.get(s)!.entries()].sort((a, b) => b[1] - a[1])[0][0]).join(' ');
    out.push({ ids: docs.map((d) => d.id), theme, first: docs[0].day, last: docs.at(-1)!.day });
  }
  return out.sort((a, b) => b.ids.length - a.ids.length);
}
