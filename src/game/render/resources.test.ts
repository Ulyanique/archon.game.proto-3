import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { pbrAlbedo, pbrNormal } from './textures/pbr';
import { sandAlbedo } from './textures/sand-albedo';
import { concreteNormal } from './textures/concrete-normal';
import { mats } from './materials/materials';
import { geo } from './geometry';
import { makeVanWreck } from '../models/van-wreck';
import { makeTree } from '../models/tree';

describe('shared render resources', () => {
  it('returns the same texture across the catalog, direct import and material', () => {
    expect(pbrAlbedo('sand')).toBe(sandAlbedo());
    expect(mats.terrain.map).toBe(sandAlbedo());
    expect(pbrNormal('concrete')).toBe(concreteNormal());
    expect(pbrAlbedo('concrete')).not.toBe(pbrAlbedo('sand'));
  });
  it('reuses shared tree resources across scales', () => {
    const a = makeTree('pine', 1), b = makeTree('pine', 2);
    const trunkA = a.children[0] as THREE.Mesh, trunkB = b.children[0] as THREE.Mesh;
    expect(trunkA.geometry).toBe(geo.pineTrunk);
    expect(trunkA.geometry).toBe(trunkB.geometry);
    expect(trunkA.material).toBe(trunkB.material);
    expect(trunkB.scale.x).toBe(2);
  });
  it('reuses wheel geometry and window material across independently placed wrecks', () => {
    const a = makeVanWreck(), b = makeVanWreck();
    const meshes = (g: THREE.Group) => g.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh);
    expect(meshes(a).filter(o => o.geometry === geo.vanWheel)).toHaveLength(4);
    expect(meshes(b).filter(o => o.geometry === geo.vanWheel)).toHaveLength(4);
    expect(meshes(a).filter(o => o.material === mats.vanGlass)).toHaveLength(6);
    expect(meshes(b).filter(o => o.material === mats.vanGlass)).toHaveLength(6);
  });
});
