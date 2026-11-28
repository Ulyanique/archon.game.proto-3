// Вывески и граффити — примитивы, без внешних текстур.
// Всё собирается из box/plane, цвета кодируют назначение.
import * as THREE from 'three';
import { box, mats } from './gfx';

const signMat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0.05 });

export function makeShopSign(kind: string): THREE.Group {
  const g = new THREE.Group();
  const bg = kind === 'clinic' ? 0xe8e0d0 : kind === 'shop' ? 0xb04030 : kind === 'workshop' ? 0x4a5a6a : 0x7a6a4a;
  // щит
  g.add(box(signMat(bg), 1.1, 0.45, 0.04, 0, 0, 0));
  g.add(box(mats.metal, 1.18, 0.06, 0.05, 0, 0.24, 0.01));
  g.add(box(mats.metal, 1.18, 0.06, 0.05, 0, -0.24, 0.01));
  // иконка из примитивов
  if (kind === 'clinic') {
    g.add(box(signMat(0xcc2222), 0.42, 0.12, 0.02, 0, 0.02, 0.03));
    g.add(box(signMat(0xcc2222), 0.12, 0.36, 0.02, 0, 0.02, 0.03));
  } else if (kind === 'shop') {
    // условная «корзина» — 3 полоски
    for (let i = -1; i <= 1; i++) g.add(box(signMat(0xf0d080), 0.14, 0.26, 0.02, i * 0.22, -0.02, 0.03));
    g.add(box(signMat(0xf0d080), 0.7, 0.06, 0.02, 0, 0.12, 0.03));
  } else if (kind === 'workshop') {
    g.add(box(signMat(0xd8d0a0), 0.5, 0.08, 0.02, 0, 0.06, 0.03));
    g.add(box(signMat(0xd8d0a0), 0.08, 0.28, 0.02, 0, -0.06, 0.03));
  } else if (kind === 'hall') {
    // звезда условно — крест
    g.add(box(signMat(0xf0d060), 0.42, 0.1, 0.02, 0, 0, 0.03));
    g.add(box(signMat(0xf0d060), 0.1, 0.36, 0.02, 0, 0, 0.03));
  }
  g.traverse((o: any) => { if (o.isMesh) o.castShadow = false; });
  return g;
}

export function makeGraffiti(w = 1.6, h = 0.9, seed = 0): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h);
  const hue = (seed * 0.37) % 1;
  const col = new THREE.Color().setHSL(hue, 0.75, 0.48);
  col.offsetHSL(0, 0, (Math.sin(seed * 13) * 0.08));
  const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  // случайный сдвиг вершин — рваный край
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + (Math.random() - 0.5) * 0.06);
  pos.needsUpdate = true;
  return m;
}
