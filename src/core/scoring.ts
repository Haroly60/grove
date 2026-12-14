// Проблема → варианты решения с пометкой «Оптимально» (SPEC §5.3). Чистая функция, без ИИ:
// каждое слагаемое счёта можно назвать словами — из них и берутся причины.
import { fmtMin } from './plan.ts';

export type Energy = 'low' | 'mid' | 'high';
export type Effect = 'restores' | 'closes_task' | 'protects_sleep' | 'reduces_load';

export interface OptionLike {
  id: string;
  title: string;
  duration_min: number;
  energy: Energy;
  /** 'HH:MM' — подходит только до этого времени */
  window_to: string | null;
  effects: Effect[];
  /** цена для завтра 0…2 */
  cost: number;
  /** базовая эффективность 0…1 из библиотеки */
  base: number;
}

export interface History {
  /** применений с ответом «помогло?» (да/частично/нет) */
  uses: number;
  yes: number;
  partial: number;
}

export interface Context {
  /** минуты от полуночи сейчас */
  nowMin: number;
  /** минут до отбоя */
  toBedMin: number;
  /** свободно до отбоя: до отбоя минус срочные дела сегодня/завтра */
  freeMin: number;
  energy: Energy;
  /** дела с личным сроком ≤ 24 ч */
  urgent: { title: string; due: 'сегодня' | 'завтра' }[];
}

/** Все веса здесь (SPEC §5.3). Меняешь — прогони фикстуры `__fixtures__/scoring.json`. */
export const WEIGHTS = { eff: 0.45, urgency: 0.25, sleep: 0.2, cost: 0.15, novelty: 0.05 } as const;
/** Сколько «псевдо-наблюдений» весит базовая эффективность из библиотеки. */
export const PRIOR_WEIGHT = 4;
/** Отрыв первого от второго для «Оптимально». */
export const BEST_GAP = 0.05;
/** «до отбоя < 3 ч» — сон становится заботой. */
export const SLEEP_SOON_MIN = 180;

/** Beta-среднее: априор base·4 «успехов» из 4, плюс история (частично = половина). */
export function effectiveness(o: OptionLike, h: History | undefined): number {
  const uses = h?.uses ?? 0, good = (h?.yes ?? 0) + 0.5 * (h?.partial ?? 0);
  return (o.base * PRIOR_WEIGHT + good) / (PRIOR_WEIGHT + uses);
}

export type Mark = 'best' | 'both' | null;

export interface Ranked {
  option: OptionLike;
  score: number;
  fits: boolean;
  /** почему не подходит (для серых) или 1–2 причины счёта человеческим языком */
  reasons: string[];
  mark: Mark;
}

const hm = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};

/** Жёсткие фильтры (§5.3.1): вариант остаётся в списке, но серым и с причиной. */
function unfit(o: OptionLike, ctx: Context): string | null {
  if (o.window_to && ctx.nowMin + o.duration_min > hm(o.window_to)) return `Подходит только до ${o.window_to}`;
  if (o.duration_min > ctx.freeMin) return `Нужно ${fmtMin(o.duration_min)}, свободно ${fmtMin(Math.max(0, ctx.freeMin))}`;
  if (ctx.energy === 'low' && o.energy === 'high') return 'Нужно много сил, а их мало';
  return null;
}

export function rankOptions(options: OptionLike[], ctx: Context, history: Map<string, History>): Ranked[] {
  const fit: Ranked[] = [], gray: Ranked[] = [];
  for (const o of options) {
    const why = unfit(o, ctx);
    if (why) {
      gray.push({ option: o, score: 0, fits: false, reasons: [why], mark: null });
      continue;
    }
    const h = history.get(o.id);
    const eff = effectiveness(o, h);
    const urgent = ctx.urgent.length > 0 && o.effects.includes('closes_task');
    const sleep = ctx.toBedMin < SLEEP_SOON_MIN && o.effects.includes('protects_sleep');
    const novel = !h || h.uses === 0;
    const terms: { v: number; text: string }[] = [
      {
        v: WEIGHTS.eff * eff,
        text: h && h.uses > 0 ? (h.yes ? `помогало ${h.yes} из ${h.uses} раз` : h.partial ? `частично помогало ${h.partial} из ${h.uses} раз` : `не помогало (0 из ${h.uses})`) : 'обычно помогает',
      },
      { v: urgent ? WEIGHTS.urgency : 0, text: urgent ? `закрывает «${ctx.urgent[0].title}» с дедлайном ${ctx.urgent[0].due}` : '' },
      { v: sleep ? WEIGHTS.sleep : 0, text: 'не сдвигает сон' },
      { v: -WEIGHTS.cost * (o.cost / 2), text: '' },
      { v: novel ? WEIGHTS.novelty : 0, text: 'ещё не пробовал' },
    ];
    const score = terms.reduce((a, t) => a + t.v, 0);
    // Причины: самые весомые положительные слагаемые; «обычно помогает» — только если других нет.
    const pos = terms.filter((t) => t.v > 0 && t.text).sort((a, b) => b.v - a.v);
    const strong = pos.filter((t) => t.text !== 'обычно помогает' && t.text !== 'ещё не пробовал');
    const reasons = (strong.length ? strong : pos).slice(0, 2).map((t) => t.text);
    // Время — понятная причина, когда его мало: «влезает в 1 ч 40 мин до отбоя».
    if (reasons.length < 2 && ctx.toBedMin < SLEEP_SOON_MIN) reasons.push(`влезает в ${fmtMin(Math.max(0, ctx.toBedMin))} до отбоя`);
    fit.push({ option: o, score, fits: true, reasons, mark: null });
  }
  fit.sort((a, b) => b.score - a.score || a.option.duration_min - b.option.duration_min || (a.option.id < b.option.id ? -1 : 1));
  if (fit.length === 1) fit[0].mark = 'best';
  else if (fit.length > 1) {
    if (fit[0].score - fit[1].score >= BEST_GAP) fit[0].mark = 'best';
    else fit[0].mark = fit[1].mark = 'both';
  }
  gray.sort((a, b) => a.option.duration_min - b.option.duration_min);
  return [...fit, ...gray];
}

/** §5.3.5: ничего не влезает — сказать, сколько времени и что самое короткое. */
export function nothingFits(ranked: Ranked[], ctx: Context): string | null {
  if (!ranked.length || ranked.some((r) => r.fits)) return null;
  const shortest = [...ranked].sort((a, b) => a.option.duration_min - b.option.duration_min)[0];
  return `За ${fmtMin(Math.max(0, ctx.freeMin))} ничего из списка не успеть. Самое короткое — «${shortest.option.title}» (${fmtMin(shortest.option.duration_min)}).`;
}

/** Минуты от сейчас до отбоя ('HH:MM'); отбой после полуночи — на следующие сутки. День кончается в 4:00. */
export function minutesToBed(nowMin: number, bedtime: string): number {
  let bed = hm(bedtime);
  if (bed < 4 * 60) bed += 24 * 60;
  const now = nowMin < 4 * 60 ? nowMin + 24 * 60 : nowMin;
  return bed - now;
}

/** История «помогло?» по вариантам: ответы на применения (ответ «не успел» — не применение). */
export function historyOf(
  apps: { id: string; option_id: string; day: string }[],
  checks: { target_id: string; day: string; answer: string }[],
): Map<string, History> {
  const out = new Map<string, History>();
  for (const a of apps) {
    const c = checks.find((x) => x.target_id === a.id && x.day === a.day);
    if (!c || c.answer === 'na') continue;
    const h = out.get(a.option_id) ?? { uses: 0, yes: 0, partial: 0 };
    h.uses++;
    if (c.answer === 'yes') h.yes++;
    if (c.answer === 'partial') h.partial++;
    out.set(a.option_id, h);
  }
  return out;
}
