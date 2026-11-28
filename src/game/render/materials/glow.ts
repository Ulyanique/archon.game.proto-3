import * as THREE from 'three';
// ---------- Световые пятна под лампами ----------
// Лениво: canvas недоступен при импорте в Node-тестах.
let glowTex: THREE.CanvasTexture | null = null;
function radialGlowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const g2d = c.getContext('2d')!;
  const grad = g2d.createRadialGradient(N / 2, N / 2, 2, N / 2, N / 2, N / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.32)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g2d.fillStyle = grad; g2d.fillRect(0, 0, N, N);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}
const glowMats: Partial<Record<'on' | 'emerg', THREE.MeshBasicMaterial>> = {};
export function glowMaterial(kind: 'on' | 'emerg'): THREE.MeshBasicMaterial {
  let m = glowMats[kind];
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      map: radialGlowTexture(),
      color: kind === 'on' ? 0xffc878 : 0xff3524,
      transparent: true,
      opacity: kind === 'on' ? 0.42 : 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    glowMats[kind] = m;
  }
  return m;
}

