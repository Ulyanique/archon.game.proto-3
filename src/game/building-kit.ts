// Набор типовых блоков для зданий — примитивы с реальными пропорциями.
// Каждый блок — Box-материал + логика размещения. Используется в buildingBoxes
// и при спавне мебели/декора внутри.
import * as THREE from 'three';
import type { BuildingSpec } from './terrain';
import { hash2 } from './noise';
import { mats } from './gfx';

// Кондиционер / внешний блок
export function acUnit(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.22), mats.metal));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 12), mats.black));
  // крепёж
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.18), mats.metal));
  return g;
}
// Труба водосточная
export function drainPipe(h: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, h, 8), mats.metal);
}
// Козырёк над входом
export function canopy(w: number): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.06, 0.9), mats.concrete));
  // подкосы
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.6, 0.04), mats.metal));
  return g;
}
// Балкон (панель + перила)
export function balcony(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), mats.concrete));
  // перила
  for (const xv of [-w / 2 + 0.04, w / 2 - 0.04]) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.6, d), mats.metal).translateX(xv));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, 0.04), mats.metal));
  return g;
}


// Пристройка — маленький объём у стены
export interface Annex { x: number; z: number; w: number; d: number; h: number; mat?: THREE.Material }
export function annexesFor(b: BuildingSpec): Annex[] {
  const h = hash2(b.x * 7, b.z * 11, 31);
  if (h < 0.35) return []; // 35% зданий без пристроек
  if (h < 0.65) return [{ x: b.x + b.w / 2 + 1.2, z: b.z, w: 2.2, d: 2.0, h: Math.min(2.4, b.h * 0.6) }];
  if (h < 0.85) return [{ x: b.x, z: b.z + b.d / 2 + 1.0, w: 3.0, d: 1.8, h: 2.2 }];
  // Г-образная из двух
  return [
    { x: b.x + b.w / 2 + 1.0, z: b.z - b.d * 0.2, w: 2.0, d: 2.4, h: 2.2 },
    { x: b.x - b.w * 0.2, z: b.z - b.d / 2 - 0.9, w: 2.6, d: 1.8, h: 2.0 },
  ];
}
