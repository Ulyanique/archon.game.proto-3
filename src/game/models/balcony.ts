import * as THREE from 'three';
import { mats } from '../render/materials/materials';

export function balcony(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), mats.concrete));
  for (const xv of [-w / 2 + 0.04, w / 2 - 0.04]) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.6, d), mats.metal).translateX(xv));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, 0.04), mats.metal)); g.traverse((o: any) => o.castShadow = false); return g;
}
