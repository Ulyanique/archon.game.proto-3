import * as THREE from 'three';
import { mats } from '../render/materials/materials';
import { hash2 } from '../noise';

export function crateStack(n = 2): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), mats.wood);
    c.position.set((i % 2) * 0.12, 0.45 + i * 0.92, (Math.floor(i / 2) % 2) * 0.1); c.castShadow = false; g.add(c);
    c.rotation.y = (hash2(i * 13, i * 7, 3) - 0.5) * 0.25;
  }
  return g;
}
