import * as THREE from 'three';
import { mats } from '../render/materials/materials';

export function makeSatDish(): THREE.Group {
  const g = new THREE.Group();
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.metal);
  dish.rotation.x = Math.PI; dish.position.y = 0.9; dish.scale.set(1, 0.45, 1); g.add(dish);
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), mats.metal).translateY(0.45));
  return g;
}
