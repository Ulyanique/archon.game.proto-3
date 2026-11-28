import * as THREE from 'three';

export function ivyPlane(w: number, h: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h);
  const mat = new THREE.MeshStandardMaterial({ color: 0x3a5a2a, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 1 });
  const m = new THREE.Mesh(geo, mat); m.castShadow = false;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + (Math.random() - 0.5) * 0.08);
  pos.needsUpdate = true; return m;
}
