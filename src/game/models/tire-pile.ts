import * as THREE from 'three';
import { mats } from '../render/materials/materials';

export function makeTirePile(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 5, 10), mats.black);
    t.castShadow = false; t.rotation.x = Math.PI / 2; t.position.set((Math.random() - 0.5) * 0.3, 0.14 + i * 0.18, (Math.random() - 0.5) * 0.25); g.add(t);
  }
  return g;
}
