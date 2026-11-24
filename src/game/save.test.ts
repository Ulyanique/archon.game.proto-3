import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, checksum, migrate } from '@/game/save';

describe('контрольная сумма сохранений', () => {
  it('стабильна и чувствительна к содержимому', () => {
    const a = '{"hp":100}';
    expect(checksum(a)).toBe(checksum(a));
    expect(checksum(a)).not.toBe(checksum('{"hp":101}'));
    expect(checksum('')).toBeTypeOf('number');
    expect(checksum('x')).toBeGreaterThanOrEqual(0);
  });

  it('не путает перестановки символов', () => {
    expect(checksum('ab')).not.toBe(checksum('ba'));
  });
});

describe('миграции', () => {
  it('дозаполняет misc у старых сохранений', () => {
    const old = { v: 1, game: { hp: 10 } };
    const out = migrate(old);
    expect(out.v).toBe(SAVE_VERSION);
    expect(out.misc).toEqual({});
    expect(out.game.hp).toBe(10);
  });

  it('не портит актуальные сохранения', () => {
    const modern = { v: SAVE_VERSION, misc: { playTime: 42 }, game: { hp: 5 } };
    const out = migrate({ ...modern });
    expect(out.misc).toEqual({ playTime: 42 });
    expect(out.game.hp).toBe(5);
  });
});
