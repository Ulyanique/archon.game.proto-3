// Воздушные кабели: провис между столбами/зданиями — примитив из 12 сегментов tube.
// Всё из kit-of-parts: провод — cylinder цепочка, изоляторы — torus.
import * as THREE from 'three';
import { mats } from './gfx';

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

// Мелкий разброс — бутылки, тряпки, обрывки — инстансируемый позже как InstancedMesh
// Пока примитив для ручного размещения у помоек/дорог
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
