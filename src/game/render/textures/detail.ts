import * as THREE from 'three';
import { mulberry32 } from '../../noise';

let detailTex: THREE.DataTexture | null = null;
export function detail(): THREE.DataTexture {
  if (detailTex) return detailTex;
  const N = 512, rnd = mulberry32(42);
  const data = new Uint8Array(N * N * 4);
  const waves = Array.from({ length: 20 }, (_, i) => ({
    fx: (1 + Math.floor(rnd() * 18)) * (rnd() < 0.5 ? -1 : 1), fy: 1 + Math.floor(rnd() * 18), ph: rnd() * 6.28, a: 1 / (1 + i * 0.32),
  }));
  const norm = waves.reduce((a, w) => a + w.a, 0);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin(6.2832 * (w.fx * x / N + w.fy * y / N) + w.ph);
    v = (v / norm) * 1.6 * 0.5 + 0.5;
    // высокочастотный grain + низкочастотные пятна
    v += (rnd() - 0.5) * 0.18;
    v += Math.sin(x * 0.07) * Math.cos(y * 0.05) * 0.04;
    const c = Math.max(0, Math.min(255, v * 255));
    const i = (y * N + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = c; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  detailTex = t;
  return t;
}
