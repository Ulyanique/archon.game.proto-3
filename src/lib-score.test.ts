import { describe, expect, it } from 'vitest';
import { computeScore } from './lib-score';

describe('computeScore', () => {
  const base = { level: 1, kills: 0, headshots: 0, quests: 0, codex: 0, playMin: 0 };
  it('растёт с каждым показателем', () => {
    const s0 = computeScore(base);
    for (const k of ['level', 'kills', 'headshots', 'quests', 'codex', 'playMin'] as const) {
      expect(computeScore({ ...base, [k]: base[k] + 5 })).toBeGreaterThan(s0);
    }
  });
  it('время игры ограничено, чтобы счёт нельзя было «накрутить» простоем', () => {
    expect(computeScore({ ...base, playMin: 600 })).toBe(computeScore({ ...base, playMin: 6000 }));
  });
});
