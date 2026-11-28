import * as THREE from 'three';
import { mulberry32 } from '../../noise';

export function makePBRTexture(N: number, fn: (x: number, y: number, rnd: () => number) => [number, number, number, number?]): THREE.DataTexture {
  const rnd = mulberry32(N * 17 + 7);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const [r, g, b, a = 255] = fn(x, y, rnd);
    const i = (y * N + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
