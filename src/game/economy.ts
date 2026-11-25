// «Стоки» экономики: куда девать кредиты, когда инвентарь полон.
// Чистая логика — цены зависят от Торговли/Харизмы/репутации, как в store.price,
// но базовые ставки заданы здесь и покрыты тестами (как durability/radiation/tactics).
// Паттерн тот же — store только дёргает эти функции.

import type { SkillKey } from './data';

export const SLEEP_BASE = 35; // ночёвка 8 ч у торговца (комната, охрана)
export const RAD_SCRUB_BASE = 75; // полная дезактивация у медика
export const TRAIN_BASE = 160; // платное обучение: +1 ранг навыка за кредиты
export const REPAIR_CREDIT_UNIT = 40; // ремонт у торговца: ×1/×2/×3 от базы по степени износа

// Множитель «дороговизны» для покупки услуг — тот же, что у store.price(buying=true),
// без привязки к ITEMS. Параметры — из стора, чтобы не тянуть zustand в чистый модуль.
export function buyMultiplier(opts: {
  barter: number;
  cha: number;
  hasNegotiator: boolean;
  repObshchina: number;
  repEidos: number;
  power: string; // flag power: dark/restored/shared/stolen/complexCut отдельно
  complexCut: boolean;
}): number {
  let m = 1.45 - opts.barter / 260 - (opts.hasNegotiator ? 0.1 : 0) - opts.cha * 0.01;
  if (opts.power === 'dark' || opts.power === 'stolen') m *= 1.2;
  if (opts.power === 'restored' || opts.power === 'shared') m *= 0.92;
  if (opts.repObshchina >= 25) m *= 0.92;
  if (opts.repObshchina <= -25) m *= 1.25;
  if (opts.complexCut) m *= 1.1; // электроника/компоненты в дефиците — услуги чуть дороже
  // Эйдос на услуги не влияет напрямую (только на электронику в магазине)
  return Math.max(0.6, m);
}

export function sleepCost(mult: number): number {
  return Math.max(1, Math.round(SLEEP_BASE * mult));
}
export function radScrubCost(mult: number): number {
  return Math.max(1, Math.round(RAD_SCRUB_BASE * mult));
}
// Обучение дорожает с рангом: база + 15 за каждые 8 рангов (ступенями, как цена в очках)
export function trainCost(invested: number, mult: number): number {
  const tier = Math.floor(Math.max(0, invested) / 8); // 0..6+
  return Math.max(1, Math.round((TRAIN_BASE + tier * 20) * mult));
}
// Ремонт за кредиты: 1/2/3 единицы износа → 1×/2×/3× базы (как repairCost по scrap: 1/2/3)
export function repairCreditCost(durability: number, mult: number): number {
  const missing = 100 - Math.max(0, Math.min(100, durability));
  if (missing <= 0) return 0;
  let units = 1;
  if (missing > 40 && missing <= 80) units = 2;
  else if (missing > 80) units = 3;
  return Math.max(1, Math.round(units * REPAIR_CREDIT_UNIT * mult));
}

// Удобный хелпер для UI — показывает «базу» и «с учётом торга»,
// чтобы игрок видел, что Харизма/Торговля работают и здесь.
export function serviceLabel(base: number, final: number): string {
  return base === final ? `${final} кр.` : `${final} кр. (база ${base})`;
}
