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
  for (const xv of [-w / 2 + 0.04, w / 2 - 0.04]) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.6, d), mats.metal).translateX(xv));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, 0.04), mats.metal)); g.traverse((o: any) => o.castShadow = false); return g;
}
export function chimney(h = 1.2): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, h, 0.42), mats.rust));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), mats.concrete).translateY(h / 2 - 0.03));
  g.traverse((o: any) => o.castShadow = false); return g;
}
export function roofVent(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.32, 7), mats.metal));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 7), mats.metal).translateY(0.16));
  g.traverse((o: any) => o.castShadow = false); return g;
}
export function crateStack(n = 2): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), mats.wood);
    c.position.set((i % 2) * 0.12, 0.45 + i * 0.92, (Math.floor(i / 2) % 2) * 0.1); c.castShadow = false; g.add(c);
    c.rotation.y = (hash2(i * 13, i * 7, 3) - 0.5) * 0.25;
  }
  return g;
}


export function rustStreak(h: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.18, h), new THREE.MeshBasicMaterial({ color: 0x4a2a14, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
  m.castShadow = false; return m;
}
export function crackDecal(): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x1e1a12, roughness: 1, transparent: true, opacity: 0.92 });
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.95, 0.012), m); a.translateY(0.35); a.castShadow = false; g.add(a);
  const seg2 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.75, 0.012), m); seg2.position.set(0.08, -0.35, 0); seg2.rotation.z = 0.45; seg2.castShadow = false; g.add(seg2);
  const dust = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.9), new THREE.MeshBasicMaterial({ color: 0x2a241c, transparent: true, opacity: 0.14, depthWrite: false })); dust.castShadow = false; g.add(dust);
  return g;
}
export function glassShards(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x88a0b0, roughness: 0.18, metalness: 0.3, transparent: true, opacity: 0.5 });
  for (let i = 0; i < 3; i++) {
    const shard = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.09, 0.04, 0), new THREE.Vector3(0.03, 0.11, 0)]), mat);
    shard.castShadow = false; shard.position.set((Math.random() - 0.5) * 0.5, 0.01, (Math.random() - 0.5) * 0.5); shard.rotation.y = Math.random() * 6.28; g.add(shard);
  }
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
