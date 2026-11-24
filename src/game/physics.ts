import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
export { RAPIER };

export type Ref =
  | { type: 'terrain' | 'static' | 'player' }
  | { type: 'prop' | 'actor' | 'door'; obj: any };

export interface RayHit { toi: number; point: THREE.Vector3; normal: THREE.Vector3; collider: RAPIER.Collider; ref: Ref | undefined }

/** Обёртка над Rapier3D: фиксированный шаг, реестр коллайдеров, лучи. */
export class Physics {
  world: RAPIER.World;
  refs = new Map<number, Ref>();
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  static async create() {
    await RAPIER.init();
    return new Physics();
  }
  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    this.world.integrationParameters.numSolverIterations = 6;
  }
  step() { this.world.step(); }
  reg(c: RAPIER.Collider, ref: Ref) { this.refs.set(c.handle, ref); return c; }
  unreg(c: RAPIER.Collider) { this.refs.delete(c.handle); }
  removeBody(b: RAPIER.RigidBody) {
    for (let i = 0; i < b.numColliders(); i++) this.refs.delete(b.collider(i).handle);
    this.world.removeRigidBody(b);
  }
  cast(o: THREE.Vector3, d: THREE.Vector3, max: number, exclCol?: RAPIER.Collider, exclBody?: RAPIER.RigidBody): RayHit | null {
    this.ray.origin.x = o.x; this.ray.origin.y = o.y; this.ray.origin.z = o.z;
    this.ray.dir.x = d.x; this.ray.dir.y = d.y; this.ray.dir.z = d.z;
    const h = this.world.castRayAndGetNormal(this.ray, max, true, undefined, undefined, exclCol, exclBody);
    if (!h) return null;
    return {
      toi: h.timeOfImpact,
      point: new THREE.Vector3(o.x + d.x * h.timeOfImpact, o.y + d.y * h.timeOfImpact, o.z + d.z * h.timeOfImpact),
      normal: new THREE.Vector3(h.normal.x, h.normal.y, h.normal.z),
      collider: h.collider, ref: this.refs.get(h.collider.handle),
    };
  }
}
