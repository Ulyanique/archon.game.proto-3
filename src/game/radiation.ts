// Радиация: зоны, доза, защита, лучевая болезнь. Чистая логика — без three.js и стора.
// Зоны привязаны к рукописным локациям; если области в terrain.ts переедут, зоны тоже.
// Координаты задокументированы в aaa-roadmap (веха 4) и под imp.проверку e2e-скриптом.
import { smoothstep } from './noise';

export interface RadZone {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Радиус действия, м. */
  r: number;
  /** Рентген/с в эпицентре (до защиты). */
  peak: number;
}

// Две рукописные зоны: подстанция Ω-3 (квест на генератор) и хранилище «Эхо» (секрет).
// Подстанция — «терпимо»: можно сделать задачу и выбраться. «Эхо» — «тяжело»:
// без антирадов или костюма надолго не задержаться.
export const RAD_ZONES: RadZone[] = [
  { id: 'omega3', name: 'Подстанция Ω-3', x: 150, z: -170, r: 30, peak: 0.55 },
  { id: 'echo', name: 'Хранилище «Эхо»', x: -130, z: 80, r: 15, peak: 1.1 },
];

/** Порог лучевой болезни (тремор, урон) и критического состояния. */
export const RAD_SICK_AT = 55;
export const RAD_CRITICAL_AT = 85;

/** Суммарный фон в точке, рентген/с (без учёта защиты). */
export function radRateAt(x: number, z: number): number {
  let sum = 0;
  for (const zn of RAD_ZONES) {
    const d = Math.hypot(x - zn.x, z - zn.z);
    if (d < zn.r) {
      const t = 1 - d / zn.r; // 1 в эпицентре → 0 у границы
      sum += zn.peak * smoothstep(0, 1, t);
    }
  }
  return sum;
}

/** Ближайшая зона, влияющая на точку, если есть. */
export function nearestZone(x: number, z: number): RadZone | null {
  let best: RadZone | null = null, bd = Infinity;
  for (const zn of RAD_ZONES) {
    const d = Math.hypot(x - zn.x, z - zn.z);
    if (d < zn.r && d < bd) { bd = d; best = zn; }
  }
  return best;
}

export type RadBand = 'clean' | 'warm' | 'hot' | 'critical';

export function radBand(rad: number): RadBand {
  if (rad < 20) return 'clean';
  if (rad < RAD_SICK_AT) return 'warm';
  if (rad < RAD_CRITICAL_AT) return 'hot';
  return 'critical';
}

export function survivalFactor(skill: number): number {
  // Навык Выживание 0..100: до −45 % входящего излучения. Никогда не ниже 0.55.
  return 1 - Math.min(0.45, Math.max(0, skill) * 0.0045);
}

export function techsuitFactor(worn: boolean): number {
  return worn ? 0.15 : 1; // композит «Эйдос» держит 85 % фона
}

export interface ExposureOpts {
  /** Технокостюм НАДЕТ (а не просто лежит в инвентаре). */
  hasTechsuit?: boolean;
  /** Значение навыка Выживание. */
  survival?: number;
}

/** Фактический прирост заражения в точке с учётом защиты, рентген/с. */
export function exposurePerSecond(x: number, z: number, opts: ExposureOpts = {}): number {
  return radRateAt(x, z) * techsuitFactor(!!opts.hasTechsuit) * survivalFactor(opts.survival ?? 0);
}

/** Урон лучевой болезнью за тик (вне зависимости от местоположения). */
export function sicknessDamage(rad: number): number {
  if (rad >= RAD_CRITICAL_AT) return 2.2;
  if (rad >= RAD_SICK_AT) return 1.1;
  return 0;
}
