import { describe, it, expect } from 'vitest';
import { migrate, checksum, SAVE_VERSION } from './save';

describe('save migrate', () => {
  it('current version is 3', () => expect(SAVE_VERSION).toBe(3));
  it('migrates v1 stub to v3 with fresh defaults', () => {
    const p: any = { v: 1, character: { name: 'A' }, hp: 50 };
    const out = migrate({ ...p });
    expect(out.v).toBe(3);
    expect(out.procQuests).toEqual({});
    expect(out.durability).toEqual({});
    expect(out.character.name).toBe('A');
    expect(out.time).toBeDefined();
  });
  it('does not overwrite existing fields', () => {
    const p: any = { v: 2, durability: { pistol_r9: 42 }, procQuests: { x: 1 as any }, hp: 80, character: { special: { STR: 5 } } };
    const out = migrate({ ...p });
    expect(out.durability.pistol_r9).toBe(42);
    expect(out.procQuests.x).toBe(1);
  });
  it('checksum stable', () => {
    expect(checksum('hello')).toBe(checksum('hello'));
    expect(checksum('hello')).not.toBe(checksum('world'));
  });
});
