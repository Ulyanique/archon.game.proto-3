/** Формула счёта Зала славы. Используется и клиентом (превью), и сервером (источник истины). */
export interface RunStats {
  level: number;
  kills: number;
  headshots: number;
  quests: number;
  codex: number;
  playMin: number;
}

export function computeScore(r: RunStats): number {
  return Math.round(
    r.level * 120 + r.kills * 25 + r.headshots * 15 + r.quests * 200 + r.codex * 40 + Math.min(r.playMin, 600) * 3,
  );
}
