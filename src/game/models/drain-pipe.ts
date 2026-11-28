import * as THREE from 'three';
import { mats } from '../render/materials/materials';

export function drainPipe(h: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, h, 8), mats.metal);
}
