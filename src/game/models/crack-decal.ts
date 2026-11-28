import * as THREE from 'three';

export function crackDecal(): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x1e1a12, roughness: 1, transparent: true, opacity: 0.92 });
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.95, 0.012), m); a.translateY(0.35); a.castShadow = false; g.add(a);
  const seg2 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.75, 0.012), m); seg2.position.set(0.08, -0.35, 0); seg2.rotation.z = 0.45; seg2.castShadow = false; g.add(seg2);
  const dust = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.9), new THREE.MeshBasicMaterial({ color: 0x2a241c, transparent: true, opacity: 0.14, depthWrite: false })); dust.castShadow = false; g.add(dust);
  return g;
}
