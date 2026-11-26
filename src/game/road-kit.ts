// Грунтовые дороги — две колеи, масло, колея после дождя. Всё из примитивов.
import * as THREE from 'three';
import { box, mats } from './gfx';
import { hash2 } from './noise';

export function makeRuts(len: number, w = 1.6): THREE.Group {
  const g = new THREE.Group();
  g.add(box(new THREE.MeshStandardMaterial({ color: 0x4a3d2f, roughness: 1 }), len, 0.015, w, 0, 0, 0));
  const rutW = 0.22, rutGap = 0.85;
  for (let side of [-1, 1]) {
    const rut = box(new THREE.MeshStandardMaterial({ color: 0x332a1f, roughness: 1 }), len - 0.2, 0.018, rutW, 0, 0.012, side * rutGap / 2);
    rut.castShadow = false; g.add(rut);
    if (hash2(len * 3, rutGap * 7, 91) > 0.4) {
      const water = new THREE.Mesh(new THREE.PlaneGeometry(len * 0.55, rutW * 0.7), new THREE.MeshStandardMaterial({ color: 0x2a3a4a, roughness: 0.25, metalness: 0.15, transparent: true, opacity: 0.5 }));
      water.castShadow = false; water.rotation.x = -Math.PI / 2; water.position.set(0, 0.025, side * rutGap / 2); g.add(water);
    }
  }
  g.traverse((o: any) => { if (o.isMesh) o.castShadow = false; });
  return g;
}
export function makeOilStain(r = 0.6): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 6), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4, transparent: true, opacity: 0.45 }));
  m.castShadow = false; m.rotation.x = -Math.PI / 2; return m;
}
export function makeTirePile(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 5, 10), mats.black);
    t.castShadow = false; t.rotation.x = Math.PI / 2; t.position.set((Math.random() - 0.5) * 0.3, 0.14 + i * 0.18, (Math.random() - 0.5) * 0.25); g.add(t);
  }
  return g;
}
