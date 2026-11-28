import * as THREE from 'three';
import { mats } from '../render/materials/materials';

export function acUnit(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.22), mats.metal));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 12), mats.black));
  // крепёж
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.18), mats.metal));
  return g;
}
