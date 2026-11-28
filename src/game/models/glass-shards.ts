import * as THREE from 'three';

export function glassShards(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x88a0b0, roughness: 0.18, metalness: 0.3, transparent: true, opacity: 0.5 });
  for (let i = 0; i < 3; i++) {
    const shard = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.09, 0.04, 0), new THREE.Vector3(0.03, 0.11, 0)]), mat);
    shard.castShadow = false; shard.position.set((Math.random() - 0.5) * 0.5, 0.01, (Math.random() - 0.5) * 0.5); shard.rotation.y = Math.random() * 6.28; g.add(shard);
  }
  return g;
}
