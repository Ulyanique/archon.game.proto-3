import * as THREE from 'three';
import { box, mats } from '../gfx';

export function makeTrashPile(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const cols = [0x7a6a5a, 0x5a3a22, 0x3a4a3a, 0x8a7a5a, 0x4a4a4a];
  for (let i = 0; i < 7; i++) {
    const sx = (0.22 + Math.random() * 0.18) * scale, sy = (0.06 + Math.random() * 0.08) * scale, sz = (0.28 + Math.random() * 0.22) * scale;
    const m = box(new THREE.MeshStandardMaterial({ color: cols[i % 5], roughness: 1 }), sx, sy, sz, (Math.random() - 0.5) * 0.55 * scale, sy / 2 + 0.01 + Math.random() * 0.08 * scale, (Math.random() - 0.5) * 0.55 * scale);
    m.rotation.set((Math.random() - 0.5) * 0.6, Math.random() * Math.PI, (Math.random() - 0.5) * 0.6);
    m.castShadow = true; m.receiveShadow = true; g.add(m);
  }
  // доска поверх
  const plank = box(mats.wood, 0.65 * scale, 0.03 * scale, 0.12 * scale, (Math.random() - 0.5) * 0.3, 0.14 * scale, (Math.random() - 0.5) * 0.3);
  plank.rotation.y = Math.random() * Math.PI; plank.castShadow = true; g.add(plank);
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 6), new THREE.MeshStandardMaterial({ color: 0x2a6a3a, roughness: 0.35, transparent: true, opacity: 0.75 }));
  bottle.position.set((Math.random() - 0.5) * 0.4 * scale, 0.12 * scale, (Math.random() - 0.5) * 0.4 * scale); bottle.rotation.z = Math.PI / 2 + (Math.random() - 0.5) * 0.5; bottle.castShadow = true; g.add(bottle);
  // тёмное пятно под кучей — контактная тень
  const ao = new THREE.Mesh(new THREE.CircleGeometry(0.55 * scale, 12), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 }));
  ao.rotation.x = -Math.PI / 2; ao.position.y = 0.015; g.add(ao);
  return g;
}
