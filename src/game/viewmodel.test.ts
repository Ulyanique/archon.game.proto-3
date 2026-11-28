import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { makeR9 } from './viewmodel';

describe('R-9 view model', () => {
  it('has recognizable parts and independent disposable geometry', () => {
    const pistol = makeR9(), second = makeR9();
    for (const name of ['slide', 'frame', 'grip', 'trigger', 'rear-sight', 'front-sight', 'gloved-hand']) {
      expect(pistol.getObjectByName(name)).toBeInstanceOf(THREE.Mesh);
    }
    const a = pistol.getObjectByName('slide') as THREE.Mesh;
    const b = second.getObjectByName('slide') as THREE.Mesh;
    expect(a.geometry).not.toBe(b.geometry);
    expect(a.material).toBe(b.material);
    pistol.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    second.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  });
});
