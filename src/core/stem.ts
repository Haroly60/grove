// Стемминг Snowball для русского (snowballstem.org/algorithms/russian) — своя реализация, сверена в тестах
// с эталонным пакетом snowball-stemmers. Английский — короткое отсечение окончаний (английских слов в записях мало).

const VOWELS = 'аеиоуыэюя';
const isV = (c: string) => VOWELS.includes(c);

const PERFECTIVE_1 = ['вшись', 'вши', 'в'];
const PERFECTIVE_2 = ['ившись', 'ывшись', 'ивши', 'ывши', 'ив', 'ыв'];
const REFLEXIVE = ['ся', 'сь'];
const ADJECTIVE = ['ими', 'ыми', 'его', 'ого', 'ему', 'ому', 'ее', 'ие', 'ые', 'ое', 'ей', 'ий', 'ый', 'ой', 'ем', 'им', 'ым', 'ом', 'их', 'ых', 'ую', 'юю', 'ая', 'яя', 'ою', 'ею'];
const PARTICIPLE_1 = ['ем', 'нн', 'вш', 'ющ', 'щ'];
const PARTICIPLE_2 = ['ивш', 'ывш', 'ующ'];
const VERB_1 = ['ете', 'йте', 'ешь', 'нно', 'ла', 'на', 'ли', 'ем', 'ло', 'но', 'ет', 'ют', 'ны', 'ть', 'й', 'л', 'н'];
const VERB_2 = ['ейте', 'уйте', 'ила', 'ыла', 'ена', 'ите', 'или', 'ыли', 'ило', 'ыло', 'ено', 'ует', 'уют', 'ены', 'ить', 'ыть', 'ишь', 'ей', 'уй', 'ил', 'ыл', 'им', 'ым', 'ен', 'ят', 'ит', 'ыт', 'ую', 'ю'];
const NOUN = ['иями', 'ями', 'ами', 'ией', 'иям', 'ием', 'иях', 'ев', 'ов', 'ие', 'ье', 'еи', 'ии', 'ей', 'ой', 'ий', 'ям', 'ем', 'ам', 'ом', 'ах', 'ях', 'ию', 'ью', 'ия', 'ья', 'а', 'е', 'и', 'й', 'о', 'у', 'ы', 'ь', 'ю', 'я'];
const SUPERLATIVE = ['ейше', 'ейш'];
const DERIVATIONAL = ['ость', 'ост'];

const byLen = (xs: string[]) => [...xs].sort((a, b) => b.length - a.length);
const S = {
  p1: byLen(PERFECTIVE_1), p2: byLen(PERFECTIVE_2), refl: byLen(REFLEXIVE), adj: byLen(ADJECTIVE),
  part1: byLen(PARTICIPLE_1), part2: byLen(PARTICIPLE_2), v1: byLen(VERB_1), v2: byLen(VERB_2), noun: byLen(NOUN),
};

/** Самый длинный суффикс из группы 1 (после «а»/«я») или группы 2, целиком в rv. Возвращает длину к удалению. */
function match(rv: string, g1: string[] | null, g2: string[]): number {
  let best = 0;
  if (g1)
    for (const s of g1)
      if (s.length > best && rv.endsWith(s)) {
        const before = rv[rv.length - s.length - 1];
        if (before === 'а' || before === 'я') best = s.length;
      }
  for (const s of g2) if (s.length > best && rv.endsWith(s)) best = s.length;
  return best;
}

function regions(w: string): { rv: number; r2: number } {
  let rv = w.length;
  for (let i = 0; i < w.length; i++) if (isV(w[i])) { rv = i + 1; break; }
  const r = (from: number) => {
    for (let i = from + 1; i < w.length; i++) if (!isV(w[i]) && isV(w[i - 1])) return i + 1;
    return w.length;
  };
  const r1 = r(0);
  return { rv, r2: r(r1) };
}

export function stemRu(word: string): string {
  const w = word.toLowerCase().replace(/ё/g, 'е');
  const { rv: rvPos, r2 } = regions(w);
  let rv = w.slice(rvPos);
  const cut = (n: number) => (rv = rv.slice(0, rv.length - n));

  // Шаг 1
  const pg = match(rv, S.p1, S.p2);
  if (pg) cut(pg);
  else {
    const rf = match(rv, null, S.refl);
    if (rf) cut(rf);
    const adj = match(rv, null, S.adj);
    if (adj) {
      cut(adj);
      const part = match(rv, S.part1, S.part2);
      if (part) cut(part);
    } else {
      const v = match(rv, S.v1, S.v2);
      if (v) cut(v);
      else {
        const n = match(rv, null, S.noun);
        if (n) cut(n);
      }
    }
  }
  // Шаг 2
  if (rv.endsWith('и')) cut(1);
  // Шаг 3: словообразовательный суффикс в R2
  for (const s of DERIVATIONAL)
    if (rv.endsWith(s) && rvPos + rv.length - s.length >= r2) {
      cut(s.length);
      break;
    }
  // Шаг 4
  if (rv.endsWith('нн')) cut(1);
  else {
    const sup = match(rv, null, SUPERLATIVE);
    if (sup) {
      cut(sup);
      if (rv.endsWith('нн')) cut(1);
    } else if (rv.endsWith('ь')) cut(1);
  }
  return w.slice(0, rvPos) + rv;
}

/** Английский: лёгкое отсечение (s, es, ing, ed, ly) — для редких латинских слов в записях. */
export function stemEn(word: string): string {
  const w = word.toLowerCase();
  for (const s of ['ing', 'edly', 'ed', 'ly', 'es', 's'])
    if (w.endsWith(s) && w.length - s.length >= 3) return w.slice(0, w.length - s.length);
  return w;
}

export function stem(word: string): string {
  return /[а-яё]/i.test(word) ? stemRu(word) : stemEn(word);
}
