import * as THREE from 'three';
import { makeNormalTexture } from './normal-generator';

let cached: THREE.DataTexture | undefined;
export function sandNormal(): THREE.DataTexture {
  return cached ??= makeNormalTexture(512);
}
