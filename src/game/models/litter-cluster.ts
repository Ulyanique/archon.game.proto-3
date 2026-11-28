import * as THREE from 'three';

export function makeLitterCluster(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.14 + Math.random() * 0.1, 0.02, 0.18 + Math.random() * 0.12),
      new THREE.MeshStandardMaterial({ color: [0x6b5a45, 0x7a6a5a, 0x4a3d2a, 0x8a7a6a][i % 4], roughness: 1 })
    );
    m.position.set((Math.random() - 0.5) * 0.8, 0.02, (Math.random() - 0.5) * 0.8);
    m.rotation.y = Math.random() * Math.PI;
    m.castShadow = false;
    g.add(m);
  }
  // бутылка лёжа
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 6), new THREE.MeshStandardMaterial({ color: 0x2a5a3a, transparent: true, opacity: 0.65, roughness: 0.3 }));
  bottle.rotation.z = Math.PI / 2;
  bottle.position.set((Math.random() - 0.5) * 0.6, 0.04, (Math.random() - 0.5) * 0.6);
  bottle.castShadow = false;
  g.add(bottle);
  return g;
}
