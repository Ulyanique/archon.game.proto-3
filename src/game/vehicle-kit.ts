// Остова машин из примитивов — реальные прототипы в масштабе 1:1.
// УАЗ-452 «Буханка», ЗИЛ-130 бортовой, ВАЗ-2106 — собраны из box/cylinder, без моделей.
import * as THREE from 'three';
import { box, mats } from './gfx';



// УАЗ-452: 4.44×2.05м, высота 2.1м, характерный «кирпич» с круглыми фарами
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
  for (let i = -1; i <= 1; i++) g.add(box(new THREE.MeshStandardMaterial({ color: 0x1a2a2e, roughness: 0.2, metalness: 0.1 }), 0.06, 0.5, 0.62, i * 0.9, 1.12, 0.97));
  for (let i = -1; i <= 1; i++) g.add(box(new THREE.MeshStandardMaterial({ color: 0x1a2a2e, roughness: 0.2, metalness: 0.1 }), 0.06, 0.5, 0.62, i * 0.9, 1.12, -0.97));
  // колёса — одно спущено
  const wheelPos: [number, number][] = [[1.2, 0.85], [1.2, -0.85], [-1.2, 0.85], [-1.2, -0.85]];
  wheelPos.forEach(([x, z], idx) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 10), mats.black);
    w.rotation.z = Math.PI / 2; w.position.set(x, 0.32 - (idx === 2 ? 0.12 : 0), z); g.add(w);
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.23, 8), mats.metal);
    d.rotation.z = Math.PI / 2; d.position.copy(w.position); g.add(d);
  });
  // фары — ржавые глазницы
  g.add(box(mats.metal, 0.08, 0.18, 0.18, 2.16, 0.75, 0.45));
  g.add(box(mats.metal, 0.08, 0.18, 0.18, 2.16, 0.75, -0.45));
  // номер ГОСТ-табличка
  g.add(box(mats.amber, 0.22, 0.12, 0.02, -2.04, 0.55, 0));
  // потёки ржавчины — полоски
  g.add(box(new THREE.MeshStandardMaterial({ color: 0x5a3020, roughness: 1, transparent: true, opacity: 0.45 }), 1.2, 0.9, 2.0, 0, 1.0, 0));
  return g;
}

// ЗИЛ-130 бортовой: кабина + кузов, самый узнаваемый советский грузовик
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
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 10), mats.black);
    w.rotation.z = Math.PI / 2; w.position.set(x, 0.38, z * 0.95); g.add(w);
  }
  // ржавчина
  g.add(box(new THREE.MeshStandardMaterial({ color: 0x4a2a1a, roughness: 1, transparent: true, opacity: 0.35 }), 5.0, 0.9, 2.05, -0.1, 1.0, 0));
  return g;
}

// ВАЗ-2106 седан — низкая, длинный капот
export function makeCarWreck(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(mats.rust, 3.9, 0.75, 1.58, 0, 0.62, 0));
  g.add(box(mats.concrete, 1.9, 0.55, 1.35, -0.2, 1.28, 0)); // салон
  g.add(box(mats.black, 0.04, 0.42, 1.25, 0.72, 1.22, 0)); // лобовое наклонное
  g.add(box(mats.black, 0.04, 0.42, 1.25, -1.05, 1.22, 0)); // заднее
  for (let z of [0.78, -0.78]) {
    g.add(box(new THREE.MeshStandardMaterial({ color: 0x1a2a30, roughness: 0.3 }), 0.04, 0.38, 0.85, -0.2, 1.22, z));
  }
  for (let x of [1.35, -1.35]) for (let z of [0.7, -0.7]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10), mats.black);
    w.rotation.z = Math.PI / 2; w.position.set(x, 0.32, z); g.add(w);
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.21, 8), mats.metal);
    d.rotation.z = Math.PI / 2; d.position.copy(w.position); g.add(d);
  }
  // капот приоткрыт у брошенных
  const hood = box(mats.rust, 0.9, 0.06, 1.4, 1.55, 0.92, 0);
  hood.rotation.z = 0.35; g.add(hood);
  return g;
}

export type WreckKind = 'van' | 'truck' | 'car';
export function makeWreck(kind: WreckKind): THREE.Group {
  if (kind === 'van') return makeVanWreck();
  if (kind === 'truck') return makeTruckWreck();
  return makeCarWreck();
}

// Мелочь для обжитости: почтовый ящик, огнетушитель, спутниковый таз
export function makeMailbox(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(mats.metal, 0.32, 0.42, 0.18, 0, 0.95, 0));
  g.add(box(mats.amber, 0.2, 0.06, 0.02, 0, 0.95, 0.1));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 6), mats.metal).translateY(0.5));
  return g;
}
export function makeSatDish(): THREE.Group {
  const g = new THREE.Group();
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.metal);
  dish.rotation.x = Math.PI; dish.position.y = 0.9; dish.scale.set(1, 0.45, 1); g.add(dish);
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), mats.metal).translateY(0.45));
  return g;
}
