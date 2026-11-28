import * as THREE from 'three';
import { box, mats } from '../gfx';

export function makeCrateDetailed(kind: 'wood' | 'metal' = 'wood'): THREE.Group {
  const g = new THREE.Group();
  const base = box(kind === 'wood' ? mats.wood : mats.metal, 0.9, 0.9, 0.9, 0, 0.45, 0); g.add(base);
  for (let y of [0.18, 0.72]) g.add(box(mats.metal, 0.94, 0.06, 0.94, 0, y, 0));
  // штамп
  g.add(box(new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.18 }), 0.3, 0.18, 0.01, 0, 0.5, 0.46));
  // поддон
  g.add(box(mats.wood, 1.0, 0.07, 1.0, 0, 0.04, 0));
  g.add(box(mats.wood, 0.08, 0.08, 1.0, -0.35, 0.09, 0));
  g.add(box(mats.wood, 0.08, 0.08, 1.0, 0.35, 0.09, 0));
  return g;
}

