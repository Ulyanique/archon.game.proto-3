import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Материалы разделяются между экземплярами: при смене оружия удаляется только геометрия.
const slide = new THREE.MeshStandardMaterial({ color: 0x4b5050, metalness: 0.72, roughness: 0.48 });
const frame = new THREE.MeshStandardMaterial({ color: 0x262b29, metalness: 0.35, roughness: 0.7 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x1b201c, metalness: 0.02, roughness: 0.93 });
const steel = new THREE.MeshStandardMaterial({ color: 0x747974, metalness: 0.8, roughness: 0.4 });
const glove = new THREE.MeshStandardMaterial({ color: 0x4a4b3e, metalness: 0, roughness: 0.94 });
const sight = new THREE.MeshStandardMaterial({ color: 0xb8b9a4, roughness: 0.6 });

/** Компактный Р-9: отдельные затвор, рамка, рукоятка, прицел и перчатка. */
export function makeR9(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'pistol-r9';
  const part = (name: string, mat: THREE.Material, size: [number, number, number], pos: [number, number, number], radius = 0.004) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(...size, 2, radius), mat);
    mesh.name = name; mesh.position.set(...pos); root.add(mesh); return mesh;
  };
  part('slide', slide, [0.065, 0.052, 0.23], [0, 0.025, -0.15]);
  part('frame', frame, [0.058, 0.045, 0.17], [0, -0.02, -0.115]);
  const grip = part('grip', rubber, [0.053, 0.13, 0.065], [0, -0.085, -0.045], 0.007);
  grip.rotation.x = -0.2;
  part('magazine-base', frame, [0.057, 0.012, 0.068], [0, -0.154, -0.031]);
  part('trigger-guard-bottom', frame, [0.014, 0.009, 0.063], [0, -0.068, -0.112]);
  part('trigger-guard-front', frame, [0.014, 0.044, 0.009], [0, -0.047, -0.142]);
  part('trigger', steel, [0.008, 0.026, 0.008], [0, -0.047, -0.095], 0.002);
  part('rear-sight', frame, [0.045, 0.012, 0.014], [0, 0.056, -0.058], 0.002);
  part('front-sight', sight, [0.008, 0.009, 0.009], [0, 0.055, -0.251], 0.002);
  // Небольшие насечки и рычаг затвора вместо яркой оранжевой пластины.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) part('slide-serration', frame, [0.0015, 0.025, 0.003], [side * 0.033, 0.025, -0.068 - i * 0.009], 0.0005);
    part('slide-stop', steel, [0.003, 0.006, 0.035], [side * 0.03, -0.008, -0.075], 0.001);
  }
  const hand = part('gloved-hand', glove, [0.07, 0.09, 0.07], [0.012, -0.11, 0.002], 0.018);
  hand.rotation.x = -0.2;
  const wrist = part('sleeve', frame, [0.085, 0.075, 0.14], [0.025, -0.17, 0.085], 0.012);
  wrist.rotation.x = -0.5;
  return root;
}
