import * as THREE from 'three';
import { box, geo } from '../render/geometry';
import { mats } from '../render/materials/materials';

export function makeTree(kind: 'pine' | 'birch' | 'bush', scale = 1): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'pine') {
    const trunk = new THREE.Mesh(geo.pineTrunk, mats.wood);
    trunk.scale.setScalar(scale); trunk.position.y = 1.5 * scale; g.add(trunk);
    // 2 конуса — цвет как у HL2: пыльный оливковый, не ярко-зелёный
    for (let i = 0; i < 2; i++) {
      const cone = new THREE.Mesh(i === 0 ? geo.pineCrownLower : geo.pineCrownUpper, mats.pineFoliage);
      cone.scale.setScalar(scale); cone.position.y = (1.7 + i * 0.7) * scale; g.add(cone);
    }
  } else if (kind === 'birch') {
    const trunk = new THREE.Mesh(geo.birchTrunk, mats.birchBark);
    trunk.scale.setScalar(scale); trunk.position.y = 1.4 * scale; g.add(trunk);
    for (let i = 0; i < 2; i++) g.add(box(mats.black, 0.015, 0.1, 0.06, 0, 0.8 + i * 0.7, 0.04));
    const crown = new THREE.Mesh(geo.birchCrown, mats.birchFoliage);
    crown.scale.setScalar(scale); crown.position.y = 2.9 * scale; g.add(crown);
  } else {
    const s = 0.7 * scale;
    for (let i = 0; i < 2; i++) {
      const b = new THREE.Mesh(geo.bushCrown, mats.bushFoliage);
      b.position.set((Math.random() - 0.5) * 0.45 * s, 0.35 * s + i * 0.3 * s, (Math.random() - 0.5) * 0.45 * s); b.scale.set(s * (1 + Math.random() * 0.3), s * 0.7, s); g.add(b);
    }
  }
  // не отбрасывают тень — экономит десятки теневых карт
  g.traverse((o: any) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  return g;
}

