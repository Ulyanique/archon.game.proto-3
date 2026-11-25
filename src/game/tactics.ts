// Тактический режим: ОД, стоимость действий, цены прицеливания/овервотча.
// Чистая логика — движок только дёргает. Паттерн тот же, что у skills.ts/durability.ts.

/** Базовый запас ОД. */
export const AP_BASE = 8;
/** +1 ОД за каждые 2 очка Ловкости. */
export const AP_PER_AGI = 0.5;
/** Перк «Быстрая реакция» даёт +2 ОД. */
export const AP_FAST_REFLEX_BONUS = 2;

/** Стоимость прицеливания и овервотча (в ОД). */
export const FOCUS_COST = 1;
export const OVERWATCH_COST = 3;

/** Сколько ОД у игрока в тактическом режиме. */
export function tacticalAp(agi: number, fastReflex: boolean): number {
  return AP_BASE + Math.floor(Math.max(0, agi) * AP_PER_AGI) + (fastReflex ? AP_FAST_REFLEX_BONUS : 0);
}

/** Реальная цена действия с перком «Быстрая реакция» (скидка 0.5 ОД, не ниже 0.5). */
export function apCostFor(cost: number, fastReflex: boolean): number {
  return Math.max(0.5, cost - (fastReflex ? 0.5 : 0));
}

/** Множитель разброса из-за движения. В тактике бег штрафуется жёстче. */
export function movementSpreadFactor(speedNow: number, aim: boolean, tactical: boolean): number {
  const base = 1 + Math.min(2, Math.max(0, speedNow) * 0.18) * (aim ? 0.5 : 1);
  if (tactical && speedNow > 1.2) return base * 1.4;
  return base;
}

/** Множители урона/разброса для «прицельного» выстрела. */
export const FOCUS_SPREAD = 0.5;
export const FOCUS_DMG = 1.5;
/** Овервотч: ответный выстрел во время хода противника — разброс ×1.6, урон ×0.75. */
export const OVERWATCH_SPREAD = 1.6;
export const OVERWATCH_DMG = 0.75;
