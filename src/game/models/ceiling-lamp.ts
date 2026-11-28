import * as THREE from 'three';
import { box, mats } from '../gfx';

export function makeCeilingLamp(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(mats.metal, 1.22, 0.08, 0.42, 0, 0, 0));
  const diff = box(new THREE.MeshStandardMaterial({ color: 0xf5e6c8, roughness: 0.5, emissive: 0xffe9a0, emissiveIntensity: 0.12 }), 1.16, 0.02, 0.36, 0, -0.05, 0);
  g.add(diff);
  // подвесы
  g.add(box(mats.metal, 0.012, 0.18, 0.012, -0.45, 0.1, 0));
  g.add(box(mats.metal, 0.012, 0.18, 0.012, 0.45, 0.1, 0));
  return g;
}

