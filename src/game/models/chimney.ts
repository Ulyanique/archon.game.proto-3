import * as THREE from 'three';
import { mats } from '../render/materials/materials';

export function chimney(h = 1.2): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, h, 0.42), mats.rust));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), mats.concrete).translateY(h / 2 - 0.03));
  g.traverse((o: any) => o.castShadow = false); return g;
}
