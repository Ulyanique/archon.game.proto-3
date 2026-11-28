import * as THREE from 'three';
import { box, geo } from '../render/geometry';
import { mats } from '../render/materials/materials';

export function makeVanWreck(): THREE.Group {
  const g = new THREE.Group();
  const body = box(mats.rust, 4.1, 1.55, 1.92, 0, 0.95, 0);
  g.add(body);
  // крыша светлее — выгорела
  g.add(box(mats.concrete, 3.8, 0.08, 1.7, 0, 1.78, 0));
  // морда скошеная
  g.add(box(mats.rust, 0.35, 1.3, 1.82, 1.95, 0.95, 0));
  // лобовое — тёмное, разбитое у половины машин заменяем на дыру позже hash-ом
  g.add(box(mats.black, 0.04, 0.7, 1.5, 1.78, 1.25, 0));
  // боковые окна — 3 по борту
  for (let i = -1; i <= 1; i++) g.add(box(mats.vanGlass, 0.62, 0.5, 0.06, i * 0.9, 1.12, 0.97));
  for (let i = -1; i <= 1; i++) g.add(box(mats.vanGlass, 0.62, 0.5, 0.06, i * 0.9, 1.12, -0.97));
  // колёса — одно спущено
  const wheelPos: [number, number][] = [[1.2, 0.85], [1.2, -0.85], [-1.2, 0.85], [-1.2, -0.85]];
  wheelPos.forEach(([x, z], idx) => {
    const w = new THREE.Mesh(geo.vanWheel, mats.black);
    w.rotation.x = Math.PI / 2; w.position.set(x, 0.32 - (idx === 2 ? 0.12 : 0), z); g.add(w);
    const d = new THREE.Mesh(geo.vanRim, mats.metal);
    d.rotation.x = Math.PI / 2; d.position.copy(w.position); g.add(d);
  });
  // фары — ржавые глазницы
  g.add(box(mats.metal, 0.08, 0.18, 0.18, 2.16, 0.75, 0.45));
  g.add(box(mats.metal, 0.08, 0.18, 0.18, 2.16, 0.75, -0.45));
  // номер ГОСТ-табличка
  g.add(box(mats.amber, 0.22, 0.12, 0.02, -2.04, 0.55, 0));
  // потёки ржавчины — полоски
  g.add(box(mats.vanRustStain, 1.2, 0.9, 2.0, 0, 1.0, 0));
  return g;
}
