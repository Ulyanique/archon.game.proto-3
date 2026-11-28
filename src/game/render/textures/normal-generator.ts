import * as THREE from 'three';
import { makePBRTexture } from './make-data-texture';

export function makeNormalTexture(size: number): THREE.DataTexture {
  const tex = makePBRTexture(size, (x, y, rnd) => {
    // резкий нормал: крупная рябь бетона + микро-щебень, без размытого sin 0.14
    const h1 = Math.sin(x * 0.22) * Math.cos(y * 0.22);
    const h2 = (rnd() - 0.5) * 0.9;
    const joint = (x % 96 < 2) || (y % 96 < 2) ? 22 : 0; // шов выпирает
    const nx = 128 + h1 * 26 + h2 * 16 + joint;
    const ny = 128 + Math.cos(x * 0.19) * 20 + h2 * 14;
    return [nx, ny, 196, 255] as any;
  });
  (tex as any).isNormalMap = true;
  tex.anisotropy = 16;
  return tex;
}
