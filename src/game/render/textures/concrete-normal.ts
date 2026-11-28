import * as THREE from 'three';
import { makeNormalTexture } from './normal-generator';

let cached: THREE.DataTexture | undefined;
export function concreteNormal(): THREE.DataTexture {
  return cached ??= makeNormalTexture(1024);
}
