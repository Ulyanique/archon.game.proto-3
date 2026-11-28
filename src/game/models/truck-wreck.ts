import * as THREE from 'three';
import { box, geo } from '../render/geometry';
import { mats } from '../render/materials/materials';

export function makeTruckWreck(): THREE.Group {
  const g = new THREE.Group();
  // кузов бортовой
  g.add(box(mats.wood, 3.4, 0.9, 2.0, -1.4, 1.0, 0));
  g.add(box(mats.metal, 3.4, 0.08, 2.0, -1.4, 0.6, 0)); // днище
  // борта — доски
  for (let z of [-0.95, 0.95]) g.add(box(mats.wood, 3.4, 0.65, 0.06, -1.4, 1.25, z));
  for (let x of [-3.0, 0.2]) g.add(box(mats.wood, 0.06, 0.65, 2.0, x, 1.25, 0));
  // кабина — округлая морда
  g.add(box(mats.rust, 1.6, 1.35, 1.9, 1.35, 1.05, 0));
  g.add(box(mats.concrete, 1.4, 0.6, 1.7, 1.35, 1.85, 0)); // крыша
  g.add(box(mats.black, 0.05, 0.62, 1.55, 1.95, 1.15, 0)); // лобовое
  // крылья
  g.add(box(mats.metal, 0.5, 0.12, 0.55, 1.1, 0.62, 0.9));
  g.add(box(mats.metal, 0.5, 0.12, 0.55, 1.1, 0.62, -0.9));
  // колёса 6 — задняя спарка
  const wz = [0.95, -0.95];
  for (let x of [0.8, -1.0, -2.2]) for (let z of wz) {
    const w = new THREE.Mesh(geo.truckWheel, mats.black);
    w.rotation.x = Math.PI / 2; w.position.set(x, 0.38, z * 0.95); g.add(w);
  }
  // ржавчина
  g.add(box(mats.truckRustStain, 5.0, 0.9, 2.05, -0.1, 1.0, 0));
  return g;
}
