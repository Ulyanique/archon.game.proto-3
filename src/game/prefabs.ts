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

// Деревья — Fallout/HL2 стиль: приглушённая палитра, низкополи ico, плоская тень
export function makeTree(kind: 'pine' | 'birch' | 'bush', scale = 1): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'pine') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * scale, 0.11 * scale, 3.0 * scale, 6), mats.wood);
    trunk.position.y = 1.5 * scale; g.add(trunk);
    // 2 конуса — цвет как у HL2: пыльный оливковый, не ярко-зелёный
    for (let i = 0; i < 2; i++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry((0.85 - i * 0.18) * scale, 1.05 * scale, 6), new THREE.MeshStandardMaterial({ color: 0x3d4f2e, roughness: 0.96 }));
      cone.position.y = (1.7 + i * 0.7) * scale; g.add(cone);
    }
  } else if (kind === 'birch') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * scale, 0.09 * scale, 2.8 * scale, 6), new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.9 }));
    trunk.position.y = 1.4 * scale; g.add(trunk);
    for (let i = 0; i < 2; i++) g.add(box(mats.black, 0.015, 0.1, 0.06, 0, 0.8 + i * 0.7, 0.04));
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.82 * scale, 0), new THREE.MeshStandardMaterial({ color: 0x4a5e2e, roughness: 1, flatShading: true }));
    crown.position.y = 2.9 * scale; g.add(crown);
  } else {
    const s = 0.7 * scale;
    for (let i = 0; i < 2; i++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 * s, 0), new THREE.MeshStandardMaterial({ color: 0x4d5a3a, roughness: 1, flatShading: true }));
      b.position.set((Math.random() - 0.5) * 0.45 * s, 0.35 * s + i * 0.3 * s, (Math.random() - 0.5) * 0.45 * s); b.scale.set(1 + Math.random() * 0.3, 0.7, 1); g.add(b);
    }
  }
  // не отбрасывают тень — экономит десятки теневых карт
  g.traverse((o: any) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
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

// Мусорная куча — прижата к земле, тени вкл, доски/пакеты с рандом-разбросом
export function makeTrashPile(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const cols = [0x7a6a5a, 0x5a3a22, 0x3a4a3a, 0x8a7a5a, 0x4a4a4a];
  for (let i = 0; i < 7; i++) {
    const sx = (0.22 + Math.random() * 0.18) * scale, sy = (0.06 + Math.random() * 0.08) * scale, sz = (0.28 + Math.random() * 0.22) * scale;
    const m = box(new THREE.MeshStandardMaterial({ color: cols[i % 5], roughness: 1 }), sx, sy, sz, (Math.random() - 0.5) * 0.55 * scale, sy / 2 + 0.01 + Math.random() * 0.08 * scale, (Math.random() - 0.5) * 0.55 * scale);
    m.rotation.set((Math.random() - 0.5) * 0.6, Math.random() * Math.PI, (Math.random() - 0.5) * 0.6);
    m.castShadow = true; m.receiveShadow = true; g.add(m);
  }
  // доска поверх
  const plank = box(mats.wood, 0.65 * scale, 0.03 * scale, 0.12 * scale, (Math.random() - 0.5) * 0.3, 0.14 * scale, (Math.random() - 0.5) * 0.3);
  plank.rotation.y = Math.random() * Math.PI; plank.castShadow = true; g.add(plank);
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 6), new THREE.MeshStandardMaterial({ color: 0x2a6a3a, roughness: 0.35, transparent: true, opacity: 0.75 }));
  bottle.position.set((Math.random() - 0.5) * 0.4 * scale, 0.12 * scale, (Math.random() - 0.5) * 0.4 * scale); bottle.rotation.z = Math.PI / 2 + (Math.random() - 0.5) * 0.5; bottle.castShadow = true; g.add(bottle);
  // тёмное пятно под кучей — контактная тень
  const ao = new THREE.Mesh(new THREE.CircleGeometry(0.55 * scale, 12), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 }));
  ao.rotation.x = -Math.PI / 2; ao.position.y = 0.015; g.add(ao);
  return g;
}
