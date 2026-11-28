import * as THREE from 'three';
import { box } from '../render/geometry';
import { mats } from '../render/materials/materials';

export function makeMailbox(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(mats.metal, 0.32, 0.42, 0.18, 0, 0.95, 0));
  g.add(box(mats.amber, 0.2, 0.06, 0.02, 0, 0.95, 0.1));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 6), mats.metal).translateY(0.5));
  return g;
}
