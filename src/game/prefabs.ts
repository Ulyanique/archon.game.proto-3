// Примитивные киты: всё собирается из простых геометрий, но с реальными пропорциями.
// Идея — любой объект (здание, лампа, терминал) компонуется из этих деталей,
// можно переиспользовать и добиваться разнообразия без новых моделей.
import * as THREE from 'three';
import { box, mats } from './gfx';

// ---------- базовые детали ----------


// Уличный фонарь ЖКУ-подобный: труба, консоль, плафон
export function makeStreetLamp(): THREE.Group {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 4.6, 8), mats.metal);
  post.position.y = 2.3; post.castShadow = true; g.add(post);
  const arm = box(mats.metal, 0.04, 0.04, 0.75, 0.38, 4.55, 0); g.add(arm);
  // консоль
  const head = new THREE.Group(); head.position.set(0.82, 4.42, 0);
  const hood = box(mats.metal, 0.5, 0.07, 0.28, 0, 0.08, 0); head.add(hood);
  const glass = box(mats.lampOn, 0.42, 0.06, 0.2, 0, -0.02, 0); glass.material = mats.lampOn; head.add(glass);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mats.lampOn as any); bulb.position.y = -0.04; head.add(bulb);
  g.add(head);
  // основание — фланцевая плита с болтами
  g.add(box(mats.concreteDark, 0.38, 0.06, 0.38, 0, 0.03, 0));
  for (let k = 0; k < 4; k++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 6), mats.metal);
    b.position.set((k % 2 ? 0.12 : -0.12), 0.08, (k < 2 ? 0.12 : -0.12)); g.add(b);
  }
  return g;
}

// Потолочный светильник ЛПО / Армстронг: корпус + рассеиватель
export function makeCeilingLamp(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(mats.metal, 1.22, 0.08, 0.42, 0, 0, 0));
  const diff = box(new THREE.MeshStandardMaterial({ color: 0xf5e6c8, roughness: 0.5, emissive: 0xffe9a0, emissiveIntensity: 0.12 }), 1.16, 0.02, 0.36, 0, -0.05, 0);
  g.add(diff);
  // подвесы
  g.add(box(mats.metal, 0.012, 0.18, 0.012, -0.45, 0.1, 0));
  g.add(box(mats.metal, 0.012, 0.18, 0.012, 0.45, 0.1, 0));
  return g;
}

// Терминал: корпус, скошенный экран, клавиатура (по мотивам советских УТ-101 / западных VT220)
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

// Деревья примитивами: сосна, берёза, куст
export function makeTree(kind: 'pine' | 'birch' | 'bush', scale = 1): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'pine') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * scale, 0.12 * scale, 3.2 * scale, 7), mats.wood);
    trunk.position.y = 1.6 * scale; trunk.castShadow = true; g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry((0.9 - i * 0.18) * scale, 1.1 * scale, 8), new THREE.MeshStandardMaterial({ color: 0x2f4a2e, roughness: 0.95 }));
      cone.position.y = (1.8 + i * 0.65) * scale; g.add(cone);
    }
  } else if (kind === 'birch') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * scale, 0.09 * scale, 3.0 * scale, 7), new THREE.MeshStandardMaterial({ color: 0xe8e6d8, roughness: 0.9 }));
    trunk.position.y = 1.5 * scale; g.add(trunk);
    // пятна коры
    for (let i = 0; i < 4; i++) g.add(box(mats.black, 0.015, 0.12, 0.07, 0, 0.7 + i * 0.55, 0.04));
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.85 * scale, 8, 6), new THREE.MeshStandardMaterial({ color: 0x5a7a3a, roughness: 1 }));
    crown.position.y = 3.1 * scale; g.add(crown);
    const crown2 = new THREE.Mesh(new THREE.SphereGeometry(0.55 * scale, 7, 5), new THREE.MeshStandardMaterial({ color: 0x6b8a4a, roughness: 1 }));
    crown2.position.set(0.35 * scale, 2.8 * scale, 0.2 * scale); g.add(crown2);
  } else {
    const s = 0.7 * scale;
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.5 * s, 6, 5), new THREE.MeshStandardMaterial({ color: 0x4a6a3a, roughness: 1 }));
      b.position.set((Math.random() - 0.5) * 0.5 * s, 0.4 * s + i * 0.25 * s, (Math.random() - 0.5) * 0.5 * s); b.scale.set(1 + Math.random() * 0.4, 0.7, 1); g.add(b);
    }
  }
  return g;
}

// Дверная коробка с наличниками, порогом, ручкой — реальный прототип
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

// Ящик/поддон с детализацией: доски, гвозди, маркировка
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

// Мусорная куча примитивами: пакеты, бутылки, доски
export function makeTrashPile(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const cols = [0x6a6a6a, 0x4a3a2a, 0x2a4a3a, 0x8a7a6a];
  for (let i = 0; i < 6; i++) {
    const m = box(new THREE.MeshStandardMaterial({ color: cols[i % 4], roughness: 1 }), 0.3 * scale, 0.12 * scale, 0.4 * scale, (Math.random() - 0.5) * 0.6, 0.08 + i * 0.06, (Math.random() - 0.5) * 0.6);
    m.rotation.set(Math.random(), Math.random(), Math.random()); g.add(m);
  }
  // бутылка
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 6), new THREE.MeshStandardMaterial({ color: 0x2a5a3a, roughness: 0.4, transparent: true, opacity: 0.7 })));
  return g;
}
