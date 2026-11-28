import * as THREE from 'three';
import { box, mats } from '../gfx';

export function makeDoorFrame(w: number, h: number): THREE.Group {
  const g = new THREE.Group();
  const th = 0.08;
  // косяки
  g.add(box(mats.wood, th, h, th, -w / 2 + th / 2, h / 2, 0));
  g.add(box(mats.wood, th, h, th, w / 2 - th / 2, h / 2, 0));
  g.add(box(mats.wood, w, th, th, 0, h - th / 2, 0));
  // наличник
  g.add(box(mats.wood, w + 0.12, 0.06, 0.04, 0, h + 0.03, 0.05));
  // порог
  g.add(box(mats.metal, w, 0.04, 0.14, 0, 0.02, 0));
  return g;
}

