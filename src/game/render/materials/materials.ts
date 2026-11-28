import * as THREE from 'three';
import { pbrAlbedo, pbrNormal } from '../textures/pbr';
import { applyDetail } from './detail-shader';

const std = (color: number, rough = 0.85, metal = 0.1, scale = 0.25, str = 0.9, panel = 0, streak = 0, pbr?: 'concrete' | 'sand' | 'metal' | 'rust') => {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  if (pbr) {
    mat.map = pbrAlbedo(pbr);
    if (pbr === 'concrete' || pbr === 'sand') (mat as any).normalMap = pbrNormal(pbr as any);
    if ((mat as any).normalMap) (mat as any).normalScale = new THREE.Vector2(0.55, 0.55);
  }
  const m = applyDetail(mat, scale, str, panel, streak);
  // фотореал: металл отражает окружение, бетон — почти нет
  m.envMapIntensity = metal > 0.5 ? 1.35 : metal > 0.2 ? 0.72 : 0.30;
  return m;
};
export function makeFoliageSpec(count: number, seeded: () => number) {
  const pos: number[] = [], scl: number[] = [], col: number[] = [];
  for (let i = 0; i < count; i++) { pos.push((seeded() - 0.5) * 38, 0, (seeded() - 0.5) * 38); scl.push(0.6 + seeded() * 0.6, 0.9 + seeded() * 0.5, 1); const c = seeded() < 0.5 ? 0x5a6a4a : 0x6a5a3a; col.push((c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255); }
  return { pos, scl, col };
}

export const mats = {
  terrain: (() => {
    // Песок не должен выглядеть как клетчатая плитка: прежняя normal map
    // содержала повторяющиеся швы бетона и давала рябь/муар при движении.
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, metalness: 0, map: pbrAlbedo('sand') });
    m.envMapIntensity = 0.20; return m;
  })(),
  concrete: std(0xdeded6, 0.92, 0.04, 0.48, 0.85, 0.38, 'concrete' as any),
  concreteDark: std(0x6a6e6a, 0.90, 0.06, 0.48, 0.80, 0.40, 'concrete' as any),
  metal: std(0x9aa0a8, 0.32, 0.68, 0.55, 0.50, 0.55, 'metal' as any),
  rust: std(0x7a4a2e, 0.78, 0.38, 0.42, 0.85, 0.30, 0.65, 'rust' as any),
  amber: std(0xc47a18, 0.62, 0.28, 0.28, 0.40, 0, 0),
  green: std(0x4a6b4e, 0.80, 0.16, 0.26, 0.45, 0.36),
  wood: std(0x8a6e52, 0.82, 0.06, 0.42, 0.60, 0.62),
  plastic: std(0x6a7582, 0.48, 0.10, 0.50, 0.60, 0, 0),
  pineFoliage: new THREE.MeshStandardMaterial({ color: 0x3d4f2e, roughness: 0.96 }),
  birchBark: new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.9 }),
  birchFoliage: new THREE.MeshStandardMaterial({ color: 0x4a5e2e, roughness: 1, flatShading: true }),
  bushFoliage: new THREE.MeshStandardMaterial({ color: 0x4d5a3a, roughness: 1, flatShading: true }),
  vanGlass: new THREE.MeshStandardMaterial({ color: 0x1a2a2e, roughness: 0.2, metalness: 0.1 }),
  carGlass: new THREE.MeshStandardMaterial({ color: 0x1a2a30, roughness: 0.3 }),
  vanRustStain: new THREE.MeshStandardMaterial({ color: 0x5a3020, roughness: 1, transparent: true, opacity: 0.45 }),
  truckRustStain: new THREE.MeshStandardMaterial({ color: 0x4a2a1a, roughness: 1, transparent: true, opacity: 0.35 }),
  black: new THREE.MeshStandardMaterial({ color: 0x0c0d0e, roughness: 0.32, metalness: 0.92, envMapIntensity: 1.1 }),
  irid: new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.22, metalness: 1, envMapIntensity: 1.35 }),
  bio: new THREE.MeshStandardMaterial({ color: 0x1e4a2c, roughness: 0.38, metalness: 0.12, emissive: 0x22ff88, emissiveIntensity: 0.65 }),
  screen: new THREE.MeshBasicMaterial({ color: 0x3dffa8 }),
  screenOff: new THREE.MeshStandardMaterial({ color: 0x0a1410, roughness: 0.2 }),
  lampOn: new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
  lampOff: new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.6 }),
  lampEmerg: new THREE.MeshStandardMaterial({ color: 0x300808, emissive: 0xff2010, emissiveIntensity: 0.95 }),
  skin: new THREE.MeshStandardMaterial({ color: 0xc9a58a, roughness: 0.78 }),
  glow: new THREE.MeshBasicMaterial({ color: 0xff8a2a }),
  red: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
  explosive: std(0x9a2a1c, 0.58, 0.42, 0.48, 0.55, 0.52, 0.45),
  door: std(0x555a50, 0.58, 0.62, 0.32, 0.45, 0.65),
  panel: std(0x7f8280, 0.92, 0.04, 0.22, 0.85, 0.48),
};

