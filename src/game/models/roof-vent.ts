import * as THREE from 'three';
import { mats } from '../render/materials/materials';

export function roofVent(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.32, 7), mats.metal));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 7), mats.metal).translateY(0.16));
  g.traverse((o: any) => o.castShadow = false); return g;
}
