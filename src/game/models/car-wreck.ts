import * as THREE from 'three';
import { box, geo } from '../render/geometry';
import { mats } from '../render/materials/materials';

export function makeCarWreck(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(mats.rust, 3.9, 0.75, 1.58, 0, 0.62, 0));
  g.add(box(mats.concrete, 1.9, 0.55, 1.35, -0.2, 1.28, 0)); // салон
  g.add(box(mats.black, 0.04, 0.42, 1.25, 0.72, 1.22, 0)); // лобовое наклонное
  g.add(box(mats.black, 0.04, 0.42, 1.25, -1.05, 1.22, 0)); // заднее
  for (let z of [0.78, -0.78]) {
    g.add(box(mats.carGlass, 0.85, 0.38, 0.04, -0.2, 1.22, z));
  }
  for (let x of [1.35, -1.35]) for (let z of [0.7, -0.7]) {
    const w = new THREE.Mesh(geo.carWheel, mats.black);
    w.rotation.x = Math.PI / 2; w.position.set(x, 0.32, z); g.add(w);
    const d = new THREE.Mesh(geo.carRim, mats.metal);
    d.rotation.x = Math.PI / 2; d.position.copy(w.position); g.add(d);
  }
  // капот приоткрыт у брошенных
  const hood = box(mats.rust, 0.9, 0.06, 1.4, 1.55, 0.92, 0);
  hood.rotation.z = 0.35; g.add(hood);
  return g;
}
