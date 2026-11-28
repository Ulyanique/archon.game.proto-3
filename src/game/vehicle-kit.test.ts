import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { makeCarWreck, makeTruckWreck, makeVanWreck } from './vehicle-kit';

describe('wreck geometry', () => {
  for (const [name, make] of [['van', makeVanWreck], ['truck', makeTruckWreck], ['car', makeCarWreck]] as const) {
    it(`${name}: wheel axles point across the vehicle`, () => {
      const wheels = make().children.filter((part): part is THREE.Mesh =>
        part instanceof THREE.Mesh && part.geometry instanceof THREE.CylinderGeometry);
      expect(wheels.length).toBeGreaterThanOrEqual(4);
      for (const wheel of wheels) {
        const axis = new THREE.Vector3(0, 1, 0).applyEuler(wheel.rotation);
        expect(Math.abs(axis.z)).toBeCloseTo(1);
      }
    });
  }
  it('van side windows are wide along the body, not thin slits', () => {
    const windows = makeVanWreck().children.filter(part => Math.abs(part.position.z) === 0.97);
    expect(windows).toHaveLength(6);
    for (const window of windows) expect(window.scale.x).toBeGreaterThan(window.scale.z * 5);
  });
});
