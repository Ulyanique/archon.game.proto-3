import * as THREE from 'three';
export const geo = {
  box: new THREE.BoxGeometry(1, 1, 1),
  winPlane: new THREE.PlaneGeometry(0.92, 1.12),
  glowPlane: new THREE.PlaneGeometry(1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  sph: new THREE.SphereGeometry(1, 14, 10),
  ico: new THREE.IcosahedronGeometry(1, 1),
  cone: new THREE.ConeGeometry(1, 1, 8),
  pineTrunk: new THREE.CylinderGeometry(0.08, 0.11, 3.0, 6),
  pineCrownLower: new THREE.ConeGeometry(0.85, 1.05, 6),
  pineCrownUpper: new THREE.ConeGeometry(0.67, 1.05, 6),
  birchTrunk: new THREE.CylinderGeometry(0.07, 0.09, 2.8, 6),
  birchCrown: new THREE.IcosahedronGeometry(0.82, 0),
  bushCrown: new THREE.IcosahedronGeometry(0.5, 0),
  vanWheel: new THREE.CylinderGeometry(0.38, 0.38, 0.22, 10),
  vanRim: new THREE.CylinderGeometry(0.18, 0.18, 0.23, 8),
  truckWheel: new THREE.CylinderGeometry(0.42, 0.42, 0.26, 10),
  carWheel: new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10),
  carRim: new THREE.CylinderGeometry(0.16, 0.16, 0.21, 8),
};

export function box(mat: THREE.Material, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo.box, mat);
  m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

