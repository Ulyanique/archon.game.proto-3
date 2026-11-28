import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./chunk', () => ({ Chunk: class {
  key: string; phys: object | null = null;
  constructor(public cx: number, public cz: number) { this.key = `${cx},${cz}`; }
  applyProcMarkers = vi.fn();
  enablePhysics = vi.fn(() => { this.phys = {}; });
  disablePhysics = vi.fn(() => { this.phys = null; });
  setLOD = vi.fn();
  dispose = vi.fn();
} }));
vi.mock('../gfx', () => ({ buildLandmark: vi.fn() }));
vi.mock('../terrain', () => ({ CHUNK: 64, LCELL: 512, landmarkAt: () => null, heightAt: () => 0 }));
vi.mock('../ctx', () => ({ ctx: { scene: { add: vi.fn(), remove: vi.fn() } } }));

import { ChunkManager } from './chunk-manager';

describe('chunk streaming lifecycle', () => {
  let manager: ChunkManager;
  beforeEach(() => { manager = new ChunkManager(); });
  it('loads nearest chunks first within budget and initializes markers once', () => {
    manager.update(0, 0, 1);
    expect(manager.count).toBe(1);
    const chunk = manager.chunks.get('0,0')!;
    expect(chunk.applyProcMarkers).toHaveBeenCalledOnce();
    expect(chunk.enablePhysics).toHaveBeenCalledOnce();
    expect(manager.ensure(0, 0)).toBe(chunk);
    expect(chunk.applyProcMarkers).toHaveBeenCalledOnce();
  });
  it('disables distant physics, unloads farther chunks, and refreshes in order', () => {
    const chunk = manager.ensure(0, 0);
    chunk.enablePhysics();
    manager.refreshAt(1, 1);
    expect(chunk.disablePhysics).toHaveBeenCalledOnce();
    expect(chunk.enablePhysics).toHaveBeenCalledTimes(2);
    expect(vi.mocked(chunk.disablePhysics).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(chunk.enablePhysics).mock.invocationCallOrder[1]);
    manager.update(4 * 64, 0, 0);
    expect(chunk.disablePhysics).toHaveBeenCalledTimes(2);
    expect(chunk.dispose).not.toHaveBeenCalled();
    manager.update(6 * 64, 0, 0);
    expect(chunk.dispose).toHaveBeenCalledOnce();
    expect(manager.count).toBe(0);
  });
});
