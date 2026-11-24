// Износ оружия: пороги, множители урона, осечки, цена ремонта.
// Чистая логика — движок и стор только дёргают её. Паттерны — как в radiation.ts.

export type WearBand = 'pristine' | 'worn' | 'damaged' | 'broken';

/** Износ за один выстрел (дробь/пуля), % прочности. Энергетика и ближка берегут металл. */
export const WEAR_GUN = 0.12;
export const WEAR_ENERGY = 0.07;
export const WEAR_MELEE = 0.06;

/** Порог «изношено» и «плачевно» (0..100, меньше = хуже). */
export const WORN_AT = 40;
export const DAMAGED_AT = 20;

export function wearPerShot(w: { kind: string; energy?: boolean }): number {
  if (w.kind === 'thrown') return 0; // гранаты изнашиваются в полёте, а не в руках
  if (w.kind === 'melee') return WEAR_MELEE;
  return w.energy ? WEAR_ENERGY : WEAR_GUN;
}

export function wearBand(d: number): WearBand {
  if (d <= 0) return 'broken';
  if (d <= DAMAGED_AT) return 'damaged';
  if (d <= WORN_AT) return 'worn';
  return 'pristine';
}

/** Множитель урона по прочности: новое 100 %, изношенное −15 %, плачевное −30 %, сломанное — не стреляет. */
export function dmgFactor(d: number): number {
  const b = wearBand(d);
  return b === 'pristine' ? 1 : b === 'worn' ? 0.85 : b === 'damaged' ? 0.7 : 0;
}

/** Шанс осечки за выстрел (только «плачевное»). */
export function jamChance(d: number): number {
  return wearBand(d) === 'damaged' ? 0.15 : 0;
}

/** Цена полного ремонта в металлоломе (зависит от накопленного износа). */
export function repairCost(d: number): number {
  const missing = 100 - Math.max(0, Math.min(100, d));
  if (missing <= 0) return 0;
  if (missing <= 40) return 1;
  if (missing <= 80) return 2;
  return 3;
}

export const wearLabel = (d: number): string => {
  const b = wearBand(d);
  return b === 'pristine' ? 'Отличное' : b === 'worn' ? 'Изношено' : b === 'damaged' ? 'Плачевное' : 'Сломано';
};
