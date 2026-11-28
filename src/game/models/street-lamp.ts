import * as THREE from 'three';
import { box, mats } from '../gfx';

export function makeStreetLamp(): THREE.Group {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 4.6, 8), mats.metal);
  post.position.y = 2.3; post.castShadow = true; g.add(post);
  const arm = box(mats.metal, 0.04, 0.04, 0.75, 0.38, 4.55, 0); g.add(arm);
  // консоль
  const head = new THREE.Group(); head.position.set(0.82, 4.42, 0);
  const hood = box(mats.metal, 0.5, 0.07, 0.28, 0, 0.08, 0); head.add(hood);
  const glass = box(mats.lampOn, 0.42, 0.06, 0.2, 0, -0.02, 0); glass.material = mats.lampOn; head.add(glass);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mats.lampOn as any); bulb.position.y = -0.04; head.add(bulb);
  g.add(head);
  // основание — фланцевая плита с болтами
  g.add(box(mats.concreteDark, 0.38, 0.06, 0.38, 0, 0.03, 0));
  for (let k = 0; k < 4; k++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 6), mats.metal);
    b.position.set((k % 2 ? 0.12 : -0.12), 0.08, (k < 2 ? 0.12 : -0.12)); g.add(b);
  }
  return g;
}

