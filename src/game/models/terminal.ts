import * as THREE from 'three';
import { box, mats } from '../gfx';

export function makeTerminal(): THREE.Group {
  const g = new THREE.Group();
  // тумба
  g.add(box(mats.black, 0.78, 0.95, 0.52, 0, 0.52, 0));
  g.add(box(mats.metal, 0.82, 0.04, 0.56, 0, 0.06, 0)); // цоколь
  // монитор
  const mon = new THREE.Group(); mon.position.set(0, 1.08, 0.12); mon.rotation.x = -0.42;
  mon.add(box(mats.plastic, 0.64, 0.48, 0.28, 0, 0, 0));
  const scr = box(mats.screen, 0.52, 0.34, 0.02, 0, 0.04, 0.15); scr.castShadow = false; mon.add(scr);
  // блик
  mon.add(box(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06 }), 0.5, 0.08, 0.01, 0, 0.14, 0.16));
  g.add(mon);
  // клавиатура
  g.add(box(mats.black, 0.58, 0.06, 0.22, 0, 0.98, 0.22));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) {
    const k = box(mats.plastic, 0.045, 0.018, 0.045, -0.21 + c * 0.06, 1.02, 0.16 + r * 0.05); g.add(k);
  }
  // индикатор
  g.add(box(mats.red, 0.04, 0.04, 0.04, 0.28, 1.12, 0.18));
  return g;
}

