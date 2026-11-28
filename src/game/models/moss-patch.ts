import * as THREE from 'three';

export function mossPatch(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CircleGeometry(0.5 + Math.random() * 0.35, 5), new THREE.MeshStandardMaterial({ color: 0x354a2a, roughness: 1, transparent: true, opacity: 0.85 }));
  m.rotation.x = -Math.PI / 2; m.castShadow = false; return m;
}
