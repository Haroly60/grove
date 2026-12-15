// Состояние направлений: подпись «сегодня» (полка теплицы, меню) и стадии кустов-правил.
import { branchState, dueRules, stageOf, type CheckLike } from './checks.ts';
import { versionChain, type RuleLike } from './rules.ts';

export interface SphereState {
  id: string;
  name: string;
  /** «2 из 3», «в покое», «нет правил»… */
  today: string;
  dormant: boolean;
  rules: { id: string; stage: 0 | 1 | 2 | 3 | 4; keptToday: boolean }[];
}

export function sphereStates(spheres: { id: string; name: string }[], rules: RuleLike[], checks: CheckLike[], today: string): SphereState[] {
  return spheres.map((s) => {
    const mine = rules.filter((r) => r.sphere_id === s.id);
    const live = mine.filter((r) => r.status === 'experiment' || r.status === 'habit');
    const st = branchState(mine, checks, today);
    const due = new Set(dueRules(live, checks, today).map((r) => r.id));
    const waiting = mine.filter((r) => r.status === 'queue' || r.status === 'idea').length;
    return {
      id: s.id,
      name: s.name,
      today: st.dormant ? 'в покое' : due.size ? `${st.keptToday} из ${due.size}` : live.length ? (live.every((r) => r.status === 'habit') ? (live.length > 1 ? 'привычки' : 'привычка') : 'не сегодня') : waiting ? `${waiting} ждут` : 'нет правил',
      dormant: st.dormant,
      rules: live.map((r) => ({
        id: r.id,
        // Новая версия наследует соблюдения прошлых: правило то же, формулировка точнее.
        stage: stageOf(r, checks, versionChain(rules, r.id).map((v) => v.id)),
        keptToday: checks.some((c) => c.target_id === r.id && c.day === today && c.answer === 'yes'),
      })),
    };
  });
}
