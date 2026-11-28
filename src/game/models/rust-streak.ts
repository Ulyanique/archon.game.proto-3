import * as THREE from 'three';

export function rustStreak(h: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.18, h), new THREE.MeshBasicMaterial({ color: 0x4a2a14, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
  m.castShadow = false; return m;
}
