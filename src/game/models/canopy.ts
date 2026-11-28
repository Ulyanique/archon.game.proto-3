import * as THREE from 'three';
import { mats } from '../render/materials/materials';

export function canopy(w: number): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.06, 0.9), mats.concrete));
  // подкосы
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.6, 0.04), mats.metal));
  return g;
}
