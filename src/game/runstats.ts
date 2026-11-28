// Статистика текущего забега для Зала славы. Хранится в сохранении (misc.run).
export interface Run { kills: number; headshots: number; shots: number; hits: number; damageTaken: number }

export const run: Run = { kills: 0, headshots: 0, shots: 0, hits: 0, damageTaken: 0 };

export function resetRun(from?: Partial<Run> | null) {
  run.kills = from?.kills ?? 0;
  run.headshots = from?.headshots ?? 0;
  run.shots = from?.shots ?? 0;
  run.hits = from?.hits ?? 0;
  run.damageTaken = from?.damageTaken ?? 0;
}

export function onHit(kind: 'hit' | 'head' | 'kill' | 'armor' | undefined) {
  run.hits++;
  if (kind === 'head') run.headshots++;
  if (kind === 'kill') run.kills++;
}
