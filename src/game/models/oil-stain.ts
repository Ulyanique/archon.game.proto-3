import * as THREE from 'three';

export function makeOilStain(r = 0.6): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 6), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4, transparent: true, opacity: 0.45 }));
  m.castShadow = false; m.rotation.x = -Math.PI / 2; return m;
}
