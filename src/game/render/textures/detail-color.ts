import * as THREE from 'three';
import { mulberry32 } from '../../noise';

let detailColorTex: THREE.DataTexture | null = null;
export function detailColor(): THREE.DataTexture {
  if (detailColorTex) return detailColorTex;
  const N = 256, rnd = mulberry32(1337);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    // медленный цветовой шум — тёплые/холодные пятна для бетону/металлу
    const v = rnd();
    const r = 128 + (v - 0.5) * 28 + Math.sin(x * 0.09) * 6;
    const g = 128 + (rnd() - 0.5) * 22 + Math.cos(y * 0.08) * 5;
    const b = 128 + (rnd() - 0.5) * 18;
    const i = (y * N + x) * 4;
    data[i] = Math.max(0, Math.min(255, r)); data[i + 1] = Math.max(0, Math.min(255, g)); data[i + 2] = Math.max(0, Math.min(255, b)); data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  detailColorTex = t;
  return t;
}

