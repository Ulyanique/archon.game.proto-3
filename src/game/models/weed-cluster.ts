import * as THREE from 'three';

export function weedCluster(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a6a2a, side: THREE.DoubleSide, alphaTest: 0.4, roughness: 1 });
  for (let k = 0; k < 2; k++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.35 * scale, 0.55 * scale), mat);
    p.castShadow = false; p.position.set((Math.random() - 0.5) * 0.3, 0.28 * scale, (Math.random() - 0.5) * 0.2);
    p.rotation.y = Math.random() * Math.PI; p.rotation.x = 0.1; g.add(p);
    const p2 = p.clone(); p2.rotation.y += Math.PI / 2; g.add(p2);
  }
  return g;
}
