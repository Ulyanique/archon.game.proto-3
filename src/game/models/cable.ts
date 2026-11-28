import * as THREE from 'three';
import { mats } from '../render/materials/materials';

export function makeCable(a: THREE.Vector3, b: THREE.Vector3, sag = 0.9): THREE.Group {
  const g = new THREE.Group();
  const pts: THREE.Vector3[] = [];
  const n = 12;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = THREE.MathUtils.lerp(a.x, b.x, t);
    const y = THREE.MathUtils.lerp(a.y, b.y, t) - Math.sin(t * Math.PI) * sag;
    const z = THREE.MathUtils.lerp(a.z, b.z, t);
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 12, 0.018, 5, false);
  const mesh = new THREE.Mesh(geo, mats.black);
  mesh.castShadow = false;
  g.add(mesh);
  // изоляторы на концах
  for (const p of [a, b]) {
    const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.18, 6), new THREE.MeshStandardMaterial({ color: 0xd8d0b8, roughness: 0.7 }));
    ins.position.copy(p).add(new THREE.Vector3(0, -0.1, 0));
    ins.castShadow = false;
    g.add(ins);
  }
  return g;
}
