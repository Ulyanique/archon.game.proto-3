import * as THREE from 'three';
import { RAPIER } from './physics';
import { ctx } from './ctx';
import { CHUNK, SEG, chunkSpec, chunkHeightGrid, heightAt, areasNear, landmarkAt, LCELL, type ChunkSpec, type BuildingSpec, type Side, type ExtraSpec, type Area } from './terrain';
import { mats, geo, box, buildLandmark, glowMaterial } from './gfx';
import { windowPlacements, type WindowSpec } from './facade';
import { Prop, Door, PROP_DEFS, type Interactable } from './entities';
import { makeStreetLamp, makeCeilingLamp, makeTerminal, makeTree, makeDoorFrame, makeTrashPile } from './prefabs';
import { annexesFor, acUnit, drainPipe, canopy, balcony, rustStreak, crackDecal, glassShards, chimney, roofVent, crateStack } from './building-kit';
import { furnishFor } from './interior-kit';
import { ivyPlane, weedCluster, mossPatch } from './vegetation-kit';
import { makeWreck, makeMailbox, makeSatDish } from './vehicle-kit';
import { makeRuts, makeOilStain, makeTirePile } from './road-kit';
import { makeCable, makeLitterCluster } from './cable-kit';
import { makeShopSign, makeGraffiti } from './decal-kit';
import { Actor } from './actor';
import { useGame } from './store';
import { RADIO_LINES } from './content';
import { noise2, fbm, smoothstep, hash2, mulberry32 } from './noise';

export interface Lamp { area: string; pos: THREE.Vector3; bulb: THREE.Object3D; kind: 'post' | 'ceil'; chunk: string; glow?: THREE.Mesh }
interface SBox { x: number; y: number; z: number; sx: number; sy: number; sz: number; mat: THREE.Material }

const winDarkMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.08, metalness: 0.65, transparent: true, opacity: 0.92 });
const winLitMat = new THREE.MeshStandardMaterial({ color: 0xffcc66, emissive: 0xffaa33, emissiveIntensity: 1.4, roughness: 0.2, metalness: 0.1 });
const winFrameMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.7, metalness: 0.2 });
const _cWin = new THREE.Color();
const WALL_MAT: Record<string, THREE.Material> = {
  hall: mats.concrete, shop: mats.rust, workshop: mats.concreteDark, house: mats.panel, clinic: mats.green, storage: mats.metal, bunker: mats.concreteDark, ruin: mats.concrete, vault: mats.concrete,
};

function buildingBoxes(b: BuildingSpec, y: number): SBox[] {
  const t = 0.4, out: SBox[] = [];
  const wm = WALL_MAT[b.kind] ?? mats.concrete;
  const rot = (b as any).rot as number | undefined;
  // модульность: цоколь + карниз
  if (b.kind !== 'ruin') { out.push({ x: b.x, y: y + 0.22, z: b.z, sx: b.w + 0.5, sy: 0.44, sz: b.d + 0.5, mat: mats.concreteDark }); out.push({ x: b.x, y: y + b.h + 0.08, z: b.z, sx: b.w + 0.55, sy: 0.16, sz: b.d + 0.55, mat: mats.concreteDark }); }
  for (const side of ['px', 'nx', 'pz', 'nz'] as Side[]) {
    const alongX = side === 'pz' || side === 'nz';
    const L = alongX ? b.w : b.d;
    const gaps = b.gaps.filter((g) => g.side === side).sort((a, c) => a.off - c.off);
    let cur = -L / 2;
    const push = (a0: number, a1: number, y0: number, y1: number) => {
      if (a1 - a0 < 0.02 || y1 - y0 < 0.02) return;
      const mid = (a0 + a1) / 2, len = a1 - a0, cy = (y0 + y1) / 2;
      if (alongX) out.push({ x: b.x + mid, y: y + cy, z: b.z + (side === 'pz' ? b.d / 2 - t / 2 : -b.d / 2 + t / 2), sx: len, sy: y1 - y0, sz: t, mat: wm });
      else out.push({ x: b.x + (side === 'px' ? b.w / 2 - t / 2 : -b.w / 2 + t / 2), y: y + cy, z: b.z + mid, sx: t, sy: y1 - y0, sz: len, mat: wm });
    };
    for (const g of gaps) { const a0 = g.off - g.w / 2, a1 = g.off + g.w / 2; push(cur, a0, 0, b.h); push(a0, a1, g.h, b.h); cur = a1; }
    push(cur, L / 2, 0, b.h);
  }
  if (b.kind !== 'ruin') out.push({ x: b.x, y: y + b.h + 0.15, z: b.z, sx: b.w + 0.3, sy: 0.3, sz: b.d + 0.3, mat: mats.concreteDark });
  // пристройки — ломают прямоугольность, дают Г-форму
  for (const a of annexesFor(b)) out.push({ x: a.x, y: y + a.h / 2, z: a.z, sx: a.w, sy: a.h, sz: a.d, mat: mats.concreteDark });
  void rot;
  return out;
}

const PALETTE = { dust: new THREE.Color(0xc8b898), dark: new THREE.Color(0x5a5048), moss: new THREE.Color(0x6b7a4a), rust: new THREE.Color(0x8e5a38), plate: new THREE.Color(0xb8b8b2) };
const _c = new THREE.Color();

export class Chunk {
  key: string; spec: ChunkSpec; group = new THREE.Group();
  boxes: SBox[] = []; terrainVerts!: Float32Array; terrainIdx!: Uint32Array;
  phys: { body: RAPIER.RigidBody } | null = null;
  props: Prop[] = []; actors: Actor[] = []; doors: Door[] = []; inter: Interactable[] = []; ents: THREE.Object3D[] = []; lamps: Lamp[] = [];
  areas: Area[]; winDark: WindowSpec[] = []; winLit: WindowSpec[] = []; winFrames: WindowSpec[] = []; winMeshes: THREE.InstancedMesh[] = [];
  foliage: THREE.InstancedMesh[] = []; treeGroups: THREE.Group[] = []; decals: THREE.Object3D[] = []; terrainMesh!: THREE.Mesh; lod = 0;
  constructor(public cx: number, public cz: number) {
    this.key = cx + ',' + cz;
    this.spec = chunkSpec(cx, cz);
    this.areas = areasNear(cx * CHUNK + 32, cz * CHUNK + 32, 1);
    this.group.position.set(cx * CHUNK, 0, cz * CHUNK);
    this.buildTerrain();
    this.buildPaths();
    this.buildCables();
    this.buildDecor();
    this.buildBuildings();
    ctx.scene.add(this.group);
  }

  buildTerrain() {
    const n = SEG + 3, step = CHUNK / SEG, m = SEG + 1;
    const H = chunkHeightGrid(this.cx, this.cz);
    const pos = new Float32Array(m * m * 3), nor = new Float32Array(m * m * 3), col = new Float32Array(m * m * 3);
    const nearAreas = this.areas.filter((a) => Math.hypot(a.x - (this.cx * CHUNK + 32), a.z - (this.cz * CHUNK + 32)) < a.fade + 60);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const gi = (j + 1) * n + (i + 1), vi = j * m + i;
      const h = H[gi];
      pos[vi * 3] = i * step; pos[vi * 3 + 1] = h; pos[vi * 3 + 2] = j * step;
      const nx = (H[gi - 1] - H[gi + 1]) / (2 * step), nz = (H[gi - n] - H[gi + n]) / (2 * step);
      const l = Math.hypot(nx, 1, nz);
      nor[vi * 3] = nx / l; nor[vi * 3 + 1] = 1 / l; nor[vi * 3 + 2] = nz / l;
      const wx = this.cx * CHUNK + i * step, wz = this.cz * CHUNK + j * step;
      const slope = 1 - 1 / l;
      // Fallout-пустыня: крупные песчаные вариации + редкая сухая трава, меньше грязи
      const nv = noise2(wx * 0.012, wz * 0.012) * 0.5 + 0.5;
      const largeNoise = fbm(wx * 0.008 + 10, wz * 0.008, 2) * 0.5 + 0.5;
      _c.copy(PALETTE.dust).lerp(PALETTE.moss, smoothstep(0.42, 0.78, nv) * 0.35 * largeNoise * (1 - smoothstep(6, 32, h)));
      _c.lerp(PALETTE.dark, smoothstep(0.12, 0.38, slope) * 0.85);
      _c.lerp(PALETTE.rust, smoothstep(0.55, 0.82, fbm(wx * 0.009 + 3, wz * 0.009, 2) * 0.5 + 0.5) * 0.28);
      for (const a of nearAreas) {
        const d = Math.hypot(wx - a.x, wz - a.z);
        const w = 1 - smoothstep(a.flat * 0.85, a.flat * 1.15, d);
        if (w > 0) _c.lerp(PALETTE.plate, w * 0.55);
      }
      const v = 0.88 + hash2(Math.round(wx), Math.round(wz), 4) * 0.18;
      const micro = (Math.sin(wx * 0.35) + Math.cos(wz * 0.42)) * 0.03;
      _c.offsetHSL(0, 0, micro);
      col[vi * 3] = _c.r * v; col[vi * 3 + 1] = _c.g * v; col[vi * 3 + 2] = _c.b * v;
    }
    const idx = new Uint32Array(SEG * SEG * 6);
    let k = 0;
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
      const a = j * m + i, b = (j + 1) * m + i, c = j * m + i + 1, d = (j + 1) * m + i + 1;
      idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = c; idx[k++] = b; idx[k++] = d;
    }
    this.terrainVerts = pos; this.terrainIdx = idx;
    {
      // AAA трава: 120 позиций ×3 плоскости-звезда (60°), плотность вне города 0.9, цвето-вариация
      const g2 = new THREE.PlaneGeometry(0.32, 0.58);
      const m2 = new THREE.MeshStandardMaterial({ color: 0x7a7d5e, side: THREE.DoubleSide, alphaTest: 0.45, roughness: 1, metalness: 0 });
      const m2dry = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, side: THREE.DoubleSide, alphaTest: 0.45, roughness: 1, metalness: 0 });
      const N = 120;
      const imA = new THREE.InstancedMesh(g2, m2, N);
      const imB = new THREE.InstancedMesh(g2, m2dry, N);
      const imC = new THREE.InstancedMesh(g2, m2, N);
      const m4 = new THREE.Matrix4(), rng = mulberry32(hash2(this.cx, this.cz, 7) * 1e9);
      let nA = 0, nB = 0, nC = 0;
      for (let i = 0; i < N; i++) {
        const x = this.cx * CHUNK + rng() * CHUNK, z = this.cz * CHUNK + rng() * CHUNK;
        const y = heightAt(x, z);
        let inTown = false; for (const a of this.areas) if (Math.hypot(x - a.x, z - a.z) < a.flat * 0.9) { inTown = true; break; }
        if (inTown && rng() > 0.85) continue;
        if (!inTown && rng() > 0.92) continue; // вне города почти всё оставляем
        const ry = rng() * Math.PI * 2; const s = 0.75 + rng() * 0.55;
        const hS = 0.65 + rng() * 0.45;
        m4.makeRotationY(ry); m4.scale(new THREE.Vector3(s, hS, 1)); m4.setPosition(x - this.cx * CHUNK, y + 0.22 * hS, z - this.cz * CHUNK);
        if (i % 3 === 0) imA.setMatrixAt(nA++, m4);
        else if (i % 3 === 1) { const mB = new THREE.Matrix4().makeRotationY(ry + Math.PI / 3); mB.scale(new THREE.Vector3(s, hS, 1)); mB.setPosition(x - this.cx * CHUNK, y + 0.22 * hS, z - this.cz * CHUNK); imB.setMatrixAt(nB++, mB); }
        else { const mC = new THREE.Matrix4().makeRotationY(ry + Math.PI * 0.66); mC.scale(new THREE.Vector3(s, hS, 1)); mC.setPosition(x - this.cx * CHUNK, y + 0.22 * hS, z - this.cz * CHUNK); imC.setMatrixAt(nC++, mC); }
      }
      imA.count = nA; imB.count = nB; imC.count = nC;
      imA.instanceMatrix.needsUpdate = true; imB.instanceMatrix.needsUpdate = true; imC.instanceMatrix.needsUpdate = true;
      imA.frustumCulled = imB.frustumCulled = imC.frustumCulled = false;
      this.group.add(imA); this.group.add(imB); this.group.add(imC);
      this.foliage.push(imA, imB, imC);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mats.terrain);
    mesh.receiveShadow = true;
    this.group.add(mesh); this.terrainMesh = mesh;
  }

  buildDecor() {
    const by: Record<string, typeof this.spec.decor> = {};
    for (const d of this.spec.decor) (by[d.t] ||= []).push(d);
    const mk = (t: string, geom: THREE.BufferGeometry, mat: THREE.Material, shadow = true) => {
      const arr = by[t]; if (!arr?.length) return;
      const im = new THREE.InstancedMesh(geom, mat, arr.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      arr.forEach((d, i) => {
        e.set(t === 'rock' ? 0.2 * Math.sin(d.x) : 0, d.ry, t === 'rock' ? 0.2 * Math.cos(d.z) : 0);
        q.setFromEuler(e);
        const py = t === 'pylon' ? d.y + d.sy / 2 : t === 'slab' ? d.y + d.sy / 2 - 0.2 : d.y;
        m4.compose(new THREE.Vector3(d.x - this.cx * CHUNK, py, d.z - this.cz * CHUNK), q, new THREE.Vector3(d.sx, d.sy, d.sz));
        im.setMatrixAt(i, m4);
        if (t === 'rock') im.setColorAt(i, _c.setHSL(0.08, 0.06, 0.2 + hash2(Math.round(d.x), Math.round(d.z), 1) * 0.12));
      });
      im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = true;
      this.group.add(im);
    };
    mk('rock', geo.ico, mats.concreteDark); mk('pylon', geo.box, mats.metal); mk('slab', geo.box, mats.concrete); mk('pipe', geo.box, mats.rust); mk('debris', geo.ico, mats.concreteDark, false);
    // деревья/кусты — отдельные группы (не инстансы, чтобы была крона)
    if (by['tree']?.length || by['bush']?.length) {
      for (const d of [...(by['tree'] ?? []), ...(by['bush'] ?? [])]) {
        const kind = d.t === 'tree' ? (hash2(d.x, d.z, 9) < 0.5 ? 'pine' : 'birch') : 'bush';
        const tree = makeTree(kind as any, d.sx);
        tree.position.set(d.x - this.cx * CHUNK, d.y, d.z - this.cz * CHUNK);
        tree.rotation.y = d.ry; this.group.add(tree); this.ents.push(tree); this.treeGroups.push(tree);
      }
    }
    // pod — аномалия: ядро + мягкое свечение без PointLight (не жрёт FPS)
    if (by['pod']?.length) {
      for (const d of by['pod']) {
        const g = new THREE.Group(); g.position.set(d.x - this.cx * CHUNK, d.y, d.z - this.cz * CHUNK);
        const s = d.sx;
        const core = new THREE.Mesh(geo.sph, mats.bio); core.scale.set(s * 0.55, s * 0.75, s * 0.55); core.position.y = s * 0.32; g.add(core);
        const glow = new THREE.Mesh(geo.glowPlane, new THREE.MeshBasicMaterial({ color: 0x3dffa8, transparent: true, opacity: 0.22, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        glow.scale.setScalar(s * 3.0); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.06; g.add(glow);
        g.userData.pod = { glow, s, ph: d.x * 0.7 + d.z * 0.5 };
        this.group.add(g); this.ents.push(g);
      }
    } else { mk('pod', geo.sph, mats.bio, false); }
  }

  areaOf(b: BuildingSpec): Area | undefined { return this.areas.find((a) => a.buildings.includes(b)); }

  buildPaths() {
    if (!this.areas.some(a => a.id === 'tihiy_shlyuz')) return;
    const center = { x: 0, z: -85 };
    for (const b of this.spec.buildings) {
      const y = heightAt(b.x, b.z);
      const y2 = heightAt(center.x, center.z);
      const mx = (b.x + center.x) / 2, mz = (b.z + center.z) / 2;
      const my = (y + y2) / 2;
      const len = Math.hypot(b.x - center.x, b.z - center.z);
      const ruts = makeRuts(len, 1.55);
      ruts.position.set(mx - this.cx * CHUNK, my + 0.03, mz - this.cz * CHUNK);
      ruts.rotation.y = Math.atan2(b.x - center.x, b.z - center.z);
      this.group.add(ruts);
      if (hash2(b.x * 3, b.z * 7, 22) > 0.7) {
        const pud = new THREE.Mesh(new THREE.CircleGeometry(0.7 + Math.random(), 8), new THREE.MeshStandardMaterial({ color: 0x2a3a4a, roughness: 0.2, metalness: 0.1 }));
        pud.rotation.x = -Math.PI / 2; pud.position.set(mx - this.cx * CHUNK, my + 0.06, mz - this.cz * CHUNK); this.group.add(pud);
      }
      if (b.kind === 'workshop' && hash2(b.x, b.z, 99) > 0.2) {
        const oil = makeOilStain(0.9); oil.position.set(b.x + 2 - this.cx * CHUNK, y + 0.04, b.z - 2 - this.cz * CHUNK); this.group.add(oil);
        const tires = makeTirePile(); tires.position.set(b.x - 3 - this.cx * CHUNK, y + 0.02, b.z + 1 - this.cz * CHUNK); this.group.add(tires);
      }
      // мелкий мусор вдоль троп — разброс бутылок/тряпок
      if (hash2(b.x * 11, b.z * 13, 77) > 0.55) {
        const litter = makeLitterCluster(); litter.position.set(mx + (Math.random() - 0.5) * 1.2 - this.cx * CHUNK, my + 0.03, mz + (Math.random() - 0.5) * 1.0 - this.cz * CHUNK); this.group.add(litter); this.decals.push(litter as any);
      }
    }
  }

  buildCables() {
    if (!this.areas.some(a => a.id === 'tihiy_shlyuz')) return;
    // Провода от генератора к Мастерской и Лапке — провис 0.8м, без физики
    const pts: [number, number, number][] = [[0, -92, 3.2], [1, -62, 3.4], [22, -102, 3.2], [-21, -99, 3.2]];
    for (let i = 1; i < pts.length; i++) {
      const [x1, z1, h1] = pts[i - 1], [x2, z2, h2] = pts[i];
      const y1 = heightAt(x1, z1) + h1, y2 = heightAt(x2, z2) + h2;
      const cab = makeCable(new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x2, y2, z2), 0.9);
      cab.position.set(-this.cx * CHUNK, 0, -this.cz * CHUNK);
      this.group.add(cab); this.decals.push(cab as any);
    }
  }

  buildBuildings() {
    for (const b of this.spec.buildings) {
      const y = heightAt(b.x, b.z);
      const boxes = buildingBoxes(b, y);
      for (const s of boxes) {
        const m = box(s.mat, s.sx, s.sy, s.sz, s.x - this.cx * CHUNK, s.y, s.z - this.cz * CHUNK);
        // фотореал: фаска по рёбрам — микскос нормалей уже в шейдере, здесь — лёгкий AO на стыках
        (m.material as any).needsUpdate = true;
        this.group.add(m);
      }
      this.boxes.push(...boxes);
      // цокольная отмостка — тёмная полоса 25см вокруг здания (контактная тень, как в Tarkov)
      const apron = box(new THREE.MeshStandardMaterial({ color: 0x3a3530, roughness: 0.98 }), b.w + 0.8, 0.02, b.d + 0.8, b.x - this.cx * CHUNK, y + 0.01, b.z - this.cz * CHUNK);
      apron.receiveShadow = true; this.group.add(apron);
      const floor = box(mats.concreteDark, b.w - 0.2, 0.04, b.d - 0.2, b.x - this.cx * CHUNK, y + 0.03, b.z - this.cz * CHUNK);
      floor.castShadow = false; this.group.add(floor);
      const bArea = this.areaOf(b);
      for (const w of windowPlacements(b, y, bArea?.powered ?? true)) {
        (w.lit ? this.winLit : this.winDark).push(w); this.winFrames.push(w);
        if (w.broken) {
          const br = new THREE.Group();
          br.position.set(w.x - this.cx * CHUNK, w.y, w.z - this.cz * CHUNK); br.rotation.y = w.ry;
          br.add(box(mats.wood, 0.88, 0.08, 0.02, 0, 0.18, 0.04));
          br.add(box(mats.wood, 0.88, 0.08, 0.02, 0, -0.18, 0.04));
          const d1 = box(mats.wood, 0.07, 1.08, 0.02, 0, 0, 0.04); d1.rotation.z = 0.35; br.add(d1);
          const d2 = box(mats.wood, 0.07, 1.08, 0.02, 0, 0, 0.04); d2.rotation.z = -0.35; br.add(d2);
          this.group.add(br); this.decals.push(br);
          const shards = glassShards();
          const sx = w.x + (w.ry === 0 ? 0 : w.ry === Math.PI ? 0 : w.ry === Math.PI / 2 ? 0.7 : -0.7);
          const sz = w.z + (w.ry === 0 ? 0.7 : w.ry === Math.PI ? -0.7 : 0);
          shards.position.set(sx - this.cx * CHUNK, y + 0.02, sz - this.cz * CHUNK); this.group.add(shards); this.decals.push(shards);
        }
      }
      // домовая табличка ГОСТ возле входа + вывеска по типу здания
      for (const g of b.gaps) if (g.w >= 2.4) {
        let gx = b.x, gz = b.z; if (g.side === 'px') { gx = b.x + b.w / 2 + 0.06; gz = b.z + g.off; } else if (g.side === 'nx') { gx = b.x - b.w / 2 - 0.06; gz = b.z + g.off; } else if (g.side === 'pz') { gz = b.z + b.d / 2 + 0.06; gx = b.x + g.off; } else { gz = b.z - b.d / 2 - 0.06; gx = b.x + g.off; }
        const plate = box(mats.amber, 0.42, 0.28, 0.02, gx - this.cx * CHUNK, y + 1.35, gz - this.cz * CHUNK); plate.rotation.y = g.side === 'px' ? Math.PI / 2 : g.side === 'nx' ? -Math.PI / 2 : g.side === 'pz' ? 0 : Math.PI; this.group.add(plate); this.decals.push(plate);
        const sign = makeShopSign(b.kind); sign.position.set(gx - this.cx * CHUNK, y + b.h - 0.35, gz - this.cz * CHUNK); sign.rotation.y = plate.rotation.y; this.group.add(sign); this.decals.push(sign as any);
      }
      // граффити — 40% зданий, на боковой стене
      if (hash2(b.x * 7, b.z * 11, 77) > 0.6 && b.kind !== 'ruin' && b.kind !== 'bunker') {
        const graff = makeGraffiti(1.4 + hash2(b.x, b.z, 91) * 0.8, 0.85, hash2(b.x * 3, b.z * 5, 13) * 100);
        graff.position.set(b.x - b.w / 2 - 0.22 - this.cx * CHUNK, y + 1.2, b.z - this.cz * CHUNK); graff.rotation.y = -Math.PI / 2; this.group.add(graff); this.decals.push(graff);
      }
      // потолочная лампа — теперь из примитивов
      if (b.kind !== 'ruin') {
        const area = bArea;
        const lamp = makeCeilingLamp();
        lamp.position.set(b.x - this.cx * CHUNK, y + b.h - 0.14, b.z - this.cz * CHUNK);
        this.group.add(lamp);
        const glow = new THREE.Mesh(geo.glowPlane, glowMaterial('emerg'));
        glow.rotation.x = -Math.PI / 2; glow.scale.setScalar(3.1);
        glow.position.set(b.x - this.cx * CHUNK, y + 0.09, b.z - this.cz * CHUNK);
        this.group.add(glow);
        this.lamps.push({ area: area?.id ?? '', pos: new THREE.Vector3(b.x, y + b.h - 0.6, b.z), bulb: lamp, kind: 'ceil', chunk: this.key, glow });
      }
      // дверная коробка + козырёк + детали фасада
      for (const g of b.gaps) {
        let gx = b.x, gz = b.z; if (g.side === 'px') { gx = b.x + b.w / 2; gz = b.z + g.off; } else if (g.side === 'nx') { gx = b.x - b.w / 2; gz = b.z + g.off; }
        else if (g.side === 'pz') { gz = b.z + b.d / 2; gx = b.x + g.off; } else { gz = b.z - b.d / 2; gx = b.x + g.off; }
        const frame = makeDoorFrame(g.w + 0.2, g.h + 0.08);
        frame.position.set(gx - this.cx * CHUNK, y, gz - this.cz * CHUNK);
        const ry = g.side === 'px' ? Math.PI / 2 : g.side === 'nx' ? -Math.PI / 2 : g.side === 'pz' ? 0 : Math.PI;
        frame.rotation.y = ry; this.group.add(frame);
        // козырёк только над главным входом
        if (g.w >= 2.4 && b.kind !== 'ruin') {
          const can = canopy(g.w); can.position.set(gx - this.cx * CHUNK, y + g.h + 0.22, gz - this.cz * CHUNK);
          can.rotation.y = ry; this.group.add(can);
        }
      }
      const hb = (b as any).h as number;
      if (hash2(b.x * 3, b.z * 7, 11) > 0.42) {
        const ac = acUnit(); ac.position.set(b.x + b.w / 2 + 0.2 - this.cx * CHUNK, y + hb * 0.62, b.z + (hash2(b.x, b.z, 19) - 0.5) * b.d * 0.6 - this.cz * CHUNK); ac.rotation.y = Math.PI / 2; this.group.add(ac); this.decals.push(ac);
        const streak = rustStreak(1.1); streak.position.set(b.x + b.w / 2 + 0.21 - this.cx * CHUNK, y + hb * 0.28, b.z - this.cz * CHUNK); streak.rotation.y = Math.PI / 2; this.group.add(streak); this.decals.push(streak);
      }
      if (hash2(b.x * 5, b.z * 9, 13) > 0.38) {
        const dp = drainPipe(hb); dp.position.set(b.x - b.w / 2 + 0.22 - this.cx * CHUNK, y + hb / 2, b.z + b.d / 2 + 0.18 - this.cz * CHUNK); this.group.add(dp);
        const streak = rustStreak(hb * 0.7); streak.position.set(b.x - b.w / 2 + 0.26 - this.cx * CHUNK, y + hb * 0.32, b.z + b.d / 2 + 0.22 - this.cz * CHUNK); this.group.add(streak); this.decals.push(streak);
        // вторая труба на длинных стенах
        if (b.w > 11) { const dp2 = drainPipe(hb * 0.92); dp2.position.set(b.x + b.w / 2 - 0.22 - this.cx * CHUNK, y + hb * 0.48, b.z - b.d / 2 - 0.18 - this.cz * CHUNK); this.group.add(dp2); }
      }
      if (hash2(b.x, b.z, 17) > 0.52) {
        const side = hash2(b.x * 3, b.z * 7, 31) > 0.5 ? -1 : 1;
        const bal = balcony(1.8 + hash2(b.x, b.z, 23) * 0.9, 0.85); bal.position.set(b.x + side * (b.w * 0.15) - this.cx * CHUNK, y + hb * 0.48, b.z - b.d / 2 - 0.5 - this.cz * CHUNK); this.group.add(bal); this.decals.push(bal as any);
      }
      if (hash2(b.x * 7, b.z * 11, 91) > 0.72 && b.kind !== 'ruin') {
        const cr = crackDecal(); cr.position.set(b.x + b.w / 2 + 0.21 - this.cx * CHUNK, y + hb * 0.55, b.z - this.cz * CHUNK); cr.rotation.y = Math.PI / 2; this.group.add(cr); this.decals.push(cr);
      }
      // крыша: труба и вентиляция
      if (hash2(b.x * 11, b.z * 7, 21) > 0.58 && b.kind !== 'ruin' && b.kind !== 'vault') {
        const ch = chimney(0.9 + hash2(b.x, b.z, 31) * 0.5); ch.position.set(b.x - b.w * 0.35 - this.cx * CHUNK, y + hb + 0.45, b.z - this.cz * CHUNK); this.group.add(ch); this.decals.push(ch);
      }
      if (hash2(b.x * 3, b.z * 11, 65) > 0.62) {
        const vent = roofVent(); vent.position.set(b.x + b.w * 0.3 - this.cx * CHUNK, y + hb + 0.16, b.z - this.cz * CHUNK); this.group.add(vent); this.decals.push(vent);
      }
      // штабеля ящиков у склада/мастерской
      if ((b.kind === 'storage' || b.kind === 'workshop') && hash2(b.x * 5, b.z * 7, 81) > 0.45) {
        const st = crateStack(2 + Math.floor(hash2(b.x, b.z, 99) * 2)); st.position.set(b.x + b.w / 2 + 0.9 - this.cx * CHUNK, y + 0.02, b.z - this.cz * CHUNK); this.group.add(st); this.decals.push(st);
      }
      if (hash2(b.x * 11, b.z * 7, 33) > 0.72 && b.kind !== 'bunker') {
        const ivy = ivyPlane(b.w * 0.6, b.h * 0.55); ivy.position.set(b.x - this.cx * CHUNK, y + b.h * 0.35, b.z - b.d / 2 - 0.16 - this.cz * CHUNK); this.group.add(ivy); this.decals.push(ivy);
      }
      for (let k = 0; k < 2; k++) if (hash2(b.x + k * 9, b.z - k * 7, 44 + k) > 0.55) {
        const wc = weedCluster(0.8 + Math.random() * 0.4);
        wc.position.set(b.x + (Math.random() - 0.5) * (b.w - 0.6) - this.cx * CHUNK, y + 0.02, b.z + b.d / 2 + 0.2 - this.cz * CHUNK); this.group.add(wc); this.decals.push(wc);
      }
      if (hash2(b.x * 13, b.z * 17, 55) > 0.78) { const mp = mossPatch(); mp.position.set(b.x - this.cx * CHUNK + (Math.random() - 0.5) * 2, y + 0.06, b.z - this.cz * CHUNK + (Math.random() - 0.5) * 2); this.group.add(mp); this.decals.push(mp); }
      // интерьер — мебель внутри (только для стартовой локации пока, чтобы не спамить весь мир)
      if (b.kind !== 'ruin' && this.areas.some(a => a.id === 'tihiy_shlyuz' && a.buildings.includes(b))) {
        for (const f of furnishFor(b)) {
          const g = new THREE.Group(); g.position.set(f.x - this.cx * CHUNK, y + 0.03, f.z - this.cz * CHUNK); g.rotation.y = f.ry;
          if (f.kind === 'table') g.add(box(mats.wood, f.sx ?? 1.5, f.sy ?? 0.9, f.sz ?? 0.9, 0, (f.sy ?? 0.9) / 2, 0));
          else if (f.kind === 'bench') { g.add(box(mats.wood, 1.6, 0.08, 0.35, 0, 0.35, 0)); for (let lx of [-0.65, 0.65]) g.add(box(mats.metal, 0.05, 0.35, 0.35, lx, 0.18, 0)); }
          else if (f.kind === 'shelf') { for (let ly = 0; ly < 3; ly++) g.add(box(mats.wood, 0.9, 0.04, 0.38, 0, 0.3 + ly * 0.45, 0)); g.add(box(mats.metal, 0.04, 1.35, 0.38, -0.42, 0.7, 0)); g.add(box(mats.metal, 0.04, 1.35, 0.38, 0.42, 0.7, 0)); }
          else if (f.kind === 'crate') g.add(box(mats.wood, 0.8, 0.8, 0.8, 0, 0.4, 0));
          else if (f.kind === 'bed') { g.add(box(mats.metal, 1.9, 0.35, 0.9, 0, 0.22, 0)); g.add(box(mats.plastic, 1.85, 0.12, 0.85, 0, 0.5, 0)); }
          else if (f.kind === 'workbench') { g.add(box(mats.wood, 2, 0.9, 0.9, 0, 0.45, 0)); g.add(box(mats.metal, 0.4, 0.2, 0.3, 0.5, 0.9, 0)); }
          else if (f.kind === 'counter') g.add(box(mats.amber, f.sx ?? 2, f.sy ?? 1, f.sz ?? 0.7, 0, (f.sy ?? 1) / 2, 0));
          else if (f.kind === 'medstation') { g.add(box(mats.panel, 0.85, 1.6, 0.45, 0, 0.8, 0)); g.add(box(mats.red, 0.22, 0.22, 0.02, 0, 1.1, 0.24)); }
          else if (f.kind === 'trash') { const tp = makeTrashPile(0.9); tp.position.y = 0.1; g.add(tp); }
          this.group.add(g);
          // физика для крупной мебели
          if (['table', 'counter', 'shelf', 'workbench'].includes(f.kind)) this.boxes.push({ x: f.x, y: y + 0.45, z: f.z, sx: f.sx ?? 1, sy: 0.9, sz: f.sz ?? 0.8, mat: mats.wood });
        }
      }
    }
    for (const l of this.spec.lamps) {
      const y = heightAt(l.x, l.z);
      const g = makeStreetLamp();
      g.position.set(l.x - this.cx * CHUNK, y, l.z - this.cz * CHUNK);
      this.group.add(g);
      const a = this.areas.find((ar) => ar.lamps.includes(l));
      const glow = new THREE.Mesh(geo.glowPlane, glowMaterial('emerg'));
      glow.rotation.x = -Math.PI / 2; glow.scale.setScalar(6.4);
      glow.position.set(l.x + 0.8 - this.cx * CHUNK, y + 0.07, l.z - this.cz * CHUNK);
      this.group.add(glow);
      this.lamps.push({ area: a?.id ?? '', pos: new THREE.Vector3(l.x + 0.8, y + 4.2, l.z), bulb: g, kind: 'post', chunk: this.key, glow });
    }
    ctx.lamps.push(...this.lamps);
    this.finalizeWindows();
  }

  finalizeWindows() {
    const one = new THREE.Vector3(1, 1, 1);
    const mk = (list: WindowSpec[], mat: THREE.Material, color: (w: WindowSpec) => THREE.Color) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo.winPlane, mat, list.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      list.forEach((w, i) => {
        e.set(0, w.ry, 0); q.setFromEuler(e);
        m4.compose(new THREE.Vector3(w.x - this.cx * CHUNK, w.y, w.z - this.cz * CHUNK), q, one);
        im.setMatrixAt(i, m4);
        im.setColorAt(i, color(w));
      });
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false;
      this.group.add(im);
      this.winMeshes.push(im);
    };
    // глубина: тёмная ниша за стеклом (утоплено на 8см)
    const mkBack = (list: WindowSpec[], mat: THREE.Material) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo.winPlane, mat, list.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      list.forEach((w, i) => {
        e.set(0, w.ry, 0); q.setFromEuler(e);
        const ax = Math.sin(w.ry) * 0.08, az = Math.cos(w.ry) * 0.08;
        m4.compose(new THREE.Vector3(w.x - ax - this.cx * CHUNK, w.y, w.z - az - this.cz * CHUNK), q, one);
        im.setMatrixAt(i, m4);
      });
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false;
      this.group.add(im); this.winMeshes.push(im);
    };
    const winBackDark = new THREE.MeshBasicMaterial({ color: 0x0a0e14, side: THREE.DoubleSide });
    const winBackLit = new THREE.MeshStandardMaterial({ color: 0x6a4418, emissive: 0xffb640, emissiveIntensity: 1.15 });
    mkBack(this.winDark, winBackDark); mkBack(this.winLit, winBackLit);
    mk(this.winDark, winDarkMat, (w) => _cWin.setHSL(0.6, 0.08, 0.05 + w.shade * 0.015));
    mk(this.winLit, winLitMat, (w) => _cWin.setHSL(0.09, 0.98, 0.58 + w.shade * 0.08));
    // Fallout-жёлтый свет из окон — добавляем мягкое свечение на стену (light spill)
    if (this.winFrames.length) {
      const frameGeo = new THREE.PlaneGeometry(1.08, 1.28);
      const fm = new THREE.InstancedMesh(frameGeo, winFrameMat, this.winFrames.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), oneV = new THREE.Vector3(1, 1, 1);
      this.winFrames.forEach((w, i) => {
        e.set(0, w.ry, 0); q.setFromEuler(e);
        const off = w.ry === 0 ? -0.02 : w.ry === Math.PI ? 0.02 : w.ry === Math.PI / 2 ? -0.02 : 0.02;
        const wx = w.x + (w.ry === Math.PI / 2 ? off : w.ry === -Math.PI / 2 ? -off : 0);
        const wz = w.z + (w.ry === 0 ? off : w.ry === Math.PI ? -off : 0);
        m4.compose(new THREE.Vector3(wx - this.cx * CHUNK, w.y, wz - this.cz * CHUNK), q, oneV);
        fm.setMatrixAt(i, m4);
      });
      fm.castShadow = false; fm.receiveShadow = false; fm.frustumCulled = false; this.group.add(fm); this.winMeshes.push(fm);
      // подоконники — маленький выступ под каждым окном, ловит тень и читается как HL2
      const sillGeo = new THREE.BoxGeometry(1.12, 0.06, 0.14);
      const sillMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a0, roughness: 0.85 });
      const sillIm = new THREE.InstancedMesh(sillGeo, sillMat, this.winFrames.length);
      this.winFrames.forEach((w, i) => {
        e.set(0, w.ry, 0); q.setFromEuler(e);
        const ax = Math.sin(w.ry) * 0.06, az = Math.cos(w.ry) * 0.06;
        m4.compose(new THREE.Vector3(w.x + ax - this.cx * CHUNK, w.y - 0.58, w.z + az - this.cz * CHUNK), q, oneV);
        sillIm.setMatrixAt(i, m4);
      });
      sillIm.castShadow = true; sillIm.receiveShadow = true; sillIm.frustumCulled = false;
      this.group.add(sillIm); this.winMeshes.push(sillIm as any);
      // световые пятна под горящими окнами — fake light spill на фасад
      if (this.winLit.length) {
        const spillGeo = new THREE.PlaneGeometry(1.8, 1.6);
        const spillMat = new THREE.MeshBasicMaterial({ color: 0xffb640, transparent: true, opacity: 0.10, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
        const spillIm = new THREE.InstancedMesh(spillGeo, spillMat, this.winLit.length);
        this.winLit.forEach((w, i) => {
          e.set(0, w.ry, 0); q.setFromEuler(e);
          const ax = Math.sin(w.ry) * 0.04, az = Math.cos(w.ry) * 0.04;
          m4.compose(new THREE.Vector3(w.x + ax - this.cx * CHUNK, w.y - 0.55, w.z + az - this.cz * CHUNK), q, oneV);
          spillIm.setMatrixAt(i, m4);
          // лёгкая вариация яркости по shade
          spillIm.setColorAt(i, _cWin.setHSL(0.09, 0.9, 0.5 + w.shade * 0.05));
        });
        if (spillIm.instanceColor) spillIm.instanceColor.needsUpdate = true;
        spillIm.frustumCulled = false; this.group.add(spillIm); this.winMeshes.push(spillIm);
      }
    }
  }
  setLOD(level: number) {
    if (this.lod === level) return; this.lod = level;
    const far = level >= 2, mid = level === 1;
    // foliage/окна — только вблизи; на среднем LOD уже прячем траву и деколи
    for (const im of this.foliage) im.visible = !far && !mid;
    for (const im of this.winMeshes) im.visible = !far;
    for (const d of this.decals) d.visible = !far && !mid;
    for (const t of this.treeGroups) t.visible = !far; // деревья видны на mid, но без теней
    // тени — только в радиусе 1 чанка; остальное — дешёвые приёмы
    this.group.traverse((o: any) => { if (o.isMesh && o !== this.terrainMesh) { const sh = !far && !mid; if (o.castShadow !== sh) o.castShadow = sh; } });
  }

  // ---------- ФИЗИЧЕСКАЯ СТАДИЯ ----------
  enablePhysics() {
    if (this.phys) return;
    const P = ctx.physics, W = P.world, ox = this.cx * CHUNK, oz = this.cz * CHUNK;
    const body = W.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(ox, 0, oz));
    this.phys = { body };
    P.reg(W.createCollider(RAPIER.ColliderDesc.trimesh(this.terrainVerts, this.terrainIdx).setFriction(0.9), body), { type: 'terrain' });
    const st = { type: 'static' } as const;
    for (const s of this.boxes) P.reg(W.createCollider(RAPIER.ColliderDesc.cuboid(s.sx / 2, s.sy / 2, s.sz / 2).setTranslation(s.x - ox, s.y, s.z - oz).setFriction(0.8), body), st);
    for (const d of this.spec.decor) {
      if (!d.solid) continue;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.ry);
      let cd: RAPIER.ColliderDesc;
      if (d.t === 'rock') cd = RAPIER.ColliderDesc.ball(Math.min(d.sx, d.sz) * 0.85).setTranslation(d.x - ox, d.y + d.sy * 0.2, d.z - oz);
      else if (d.t === 'pylon') cd = RAPIER.ColliderDesc.cuboid(d.sx / 2, d.sy / 2, d.sz / 2).setTranslation(d.x - ox, d.y + d.sy / 2, d.z - oz).setRotation(q);
      else if (d.t === 'slab') cd = RAPIER.ColliderDesc.cuboid(d.sx / 2, d.sy / 2, d.sz / 2).setTranslation(d.x - ox, d.y + d.sy / 2 - 0.2, d.z - oz).setRotation(q);
      else cd = RAPIER.ColliderDesc.cuboid(d.sx / 2, d.sy / 2, d.sz / 2).setTranslation(d.x - ox, d.y, d.z - oz).setRotation(q);
      P.reg(W.createCollider(cd.setFriction(0.8), body), st);
    }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const l = landmarkAt(Math.floor(ox / LCELL) + di, Math.floor(oz / LCELL) + dj);
      if (l && l.x >= ox && l.x < ox + CHUNK && l.z >= oz && l.z < oz + CHUNK) P.reg(W.createCollider(RAPIER.ColliderDesc.cylinder(30, l.r * 1.7).setTranslation(l.x - ox, heightAt(l.x, l.z) + 28, l.z - oz), body), st);
    }
    this.spawnEntities(body);
  }

  addInter(i: Omit<Interactable, 'chunk'>) { const it = { ...i, chunk: this.key } as Interactable; this.inter.push(it); ctx.interactables.add(it); return it; }
  addEnt(o: THREE.Object3D) { ctx.scene.add(o); this.ents.push(o); }
  staticBox(body: RAPIER.RigidBody, x: number, y: number, z: number, hx: number, hy: number, hz: number, ry = 0) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    ctx.physics.reg(ctx.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x - this.cx * CHUNK, y, z - this.cz * CHUNK).setRotation(q).setFriction(0.8), body), { type: 'static' });
  }

  spawnEntities(body: RAPIER.RigidBody) {
    const sp = this.spec, G = useGame.getState;
    // двери
    for (const b of sp.buildings) {
      const y = heightAt(b.x, b.z);
      for (const gap of b.gaps) {
        if (gap.kind === 'open') continue;
        const d = new Door(gap, b, y, this.key);
        this.doors.push(d); ctx.doors.set(d.id, d);
        if (gap.kind === 'door') this.addInter({
          id: d.id, kind: 'door', pos: () => d.mesh.position.clone().setY(d.base.y), radius: 2.2,
          label: () => (d.broken ? '' : d.locked ? 'Шлюз (закрыт) — осмотреть замок' : d.isOpen() ? 'Закрыть шлюз' : 'Открыть шлюз'),
          hidden: () => d.broken, use: () => ctx.engine.useDoor(d),
        });
        if (gap.kind === 'hidden') this.addInter({
          id: d.id, kind: 'hidden', pos: () => d.base.clone(), radius: 1.6,
          label: () => 'Нажать на подозрительную панель', hidden: () => d.broken || !(G().special('PER') >= 7 || G().hasPerk('observer') || G().flag('foundSecret')),
          use: () => { d.toggle(true); G().setFlag('foundSecret', true); if (!G().quests.echo) G().startQuest('echo', 'Вы нашли скрытую дверь в бетонной стене. Внутри — архив.'); G().giveXp(60, 'найден секрет'); },
        });
      }
    }
    // пропы
    for (const p of sp.props) {
      const st = ctx.ws.props[p.id];
      if (st?.removed) continue;
      const def = PROP_DEFS[p.kind];
      const hh = def.shape === 'cyl' ? def.size[1] / 2 : def.size[1] / 2;
      const x = st?.x ?? p.x, z = st?.z ?? p.z;
      const ground = heightAt(x, z);
      const y = st ? Math.max(st.y, ground + hh + 0.05) : ground + (p.y ?? 0) + hh + 0.03;
      const pr = new Prop(p.id, p.kind, x, y, z, p.ry, this.key);
      this.props.push(pr); ctx.props.set(p.id, pr);
    }
    // NPC и враги
    for (const n of sp.npcs) {
      if (n.id === 'npc_mira' && useGame.getState().companion.recruited) continue;
      const a = new Actor({ id: n.id, type: 'npc', x: n.x, z: n.z, spec: n });
      this.addActor(a);
      this.addInter({
        id: n.id, kind: 'npc', pos: () => a.chestPos(), radius: 1.4, hidden: () => a.dead,
        label: () => `Поговорить: ${a.name}${a.role ? ' (' + a.role + ')' : ''}${(ctx.hour >= 22 || ctx.hour < 6) && a.role !== 'Охрана' && !a.spec?.look.robot ? ' — сонный' : ''}`,
        use: () => ctx.engine.talkTo(a),
      });
    }
    for (const e of sp.enemies) {
      const a = new Actor({ id: e.id, type: e.type, x: e.x, z: e.z, patrol: e.patrol });
      if (e.type === 'turret' && ctx.ws.misc.turretsOff) a.disabled = true;
      if (a.st.machine && ctx.machinesDisabled) a.disabled = true;
      this.addActor(a);
    }
    // терминалы — теперь из примитивов
    for (const t of sp.terminals) {
      const y = heightAt(t.x, t.z);
      const g = makeTerminal();
      g.position.set(t.x, y, t.z); g.rotation.y = t.ry;
      this.addEnt(g);
      this.staticBox(body, t.x, y + 0.55, t.z, 0.35, 0.55, 0.25, t.ry);
      this.addInter({ id: t.id, kind: 'terminal', pos: () => new THREE.Vector3(t.x, y + 1.1, t.z), radius: 1.1, label: () => 'Терминал', use: () => ctx.engine.openTerminal(t.id, t.content) });
    }
    // контейнеры
    for (const c of sp.containers) {
      const y = heightAt(c.x, c.z);
      if (!ctx.ws.containers[c.id]) ctx.ws.containers[c.id] = { items: c.loot.map((x) => ({ ...x })), unlocked: c.lock === 0 };
      const st = ctx.ws.containers[c.id];
      const g = new THREE.Group(); g.position.set(c.x, y, c.z); g.rotation.y = c.ry;
      let h = 0.5;
      if (c.corpse) { g.add(box(mats.concreteDark, 1.7, 0.22, 0.5, 0, 0.12, 0)); g.add(box(mats.skin, 0.24, 0.22, 0.24, 0.95, 0.14, 0)); h = 0.3; this.staticBox(body, c.x, y + 0.15, c.z, 0.85, 0.15, 0.25, c.ry); }
      else if (/Шкаф|Сейф|Контейнер|Служебн/.test(c.name)) { g.add(box(mats.metal, 0.9, 1.9, 0.55, 0, 0.95, 0)); g.add(box(mats.amber, 0.6, 0.06, 0.02, 0, 1.4, 0.28)); h = 1.0; this.staticBox(body, c.x, y + 0.95, c.z, 0.45, 0.95, 0.28, c.ry); }
      else { g.add(box(mats.wood, 1.1, 0.7, 0.75, 0, 0.35, 0)); g.add(box(mats.metal, 1.14, 0.1, 0.8, 0, 0.7, 0)); h = 0.5; this.staticBox(body, c.x, y + 0.35, c.z, 0.55, 0.35, 0.38, c.ry); }
      this.addEnt(g);
      this.addInter({
        id: c.id, kind: 'container', pos: () => new THREE.Vector3(c.x, y + h, c.z), radius: 1.2,
        label: () => (st.items.length === 0 ? `${c.name} (пусто)` : !st.unlocked ? `${c.name} — заперто [Взлом замков ${c.lock}]` : `Обыскать: ${c.name}`),
        use: () => ctx.engine.openContainer(c.id, c.name, c.lock),
      });
    }
    // прочее
    for (const e of sp.extras) this.spawnExtra(e, body);
  }

  addActor(a: Actor) {
    a.chunk = this.key;
    this.actors.push(a); ctx.actors.add(a);
    if (ctx.ws.dead[a.id]) { a.die(undefined, 'load'); }
  }

  spawnExtra(e: ExtraSpec, body: RAPIER.RigidBody) {
    const y = heightAt(e.x, e.z), G = useGame.getState;
    const g = new THREE.Group(); g.position.set(e.x, y, e.z); g.rotation.y = e.ry;
    const pos = (h: number) => new THREE.Vector3(e.x, y + h, e.z);
    const add = () => this.addEnt(g);
    switch (e.kind) {
      case 'generator': {
        g.add(box(mats.metal, 3, 1.8, 1.8, 0, 0.9, 0)); g.add(box(mats.amber, 3.05, 0.2, 1.85, 0, 1.4, 0));
        const cy = new THREE.Mesh(geo.cyl, mats.rust); cy.scale.set(0.5, 1.2, 0.5); cy.position.set(-0.8, 2.3, 0); cy.castShadow = true; g.add(cy);
        g.add(box(mats.screen, 0.5, 0.25, 0.04, 0.8, 1.2, 0.92)); add();
        this.staticBox(body, e.x, y + 0.9, e.z, 1.5, 0.9, 0.9, e.ry);
        this.addInter({ id: e.id, kind: 'generator', pos: () => pos(1), radius: 2.4, label: () => 'Осмотреть генератор', use: () => ctx.engine.inspectGenerator(e.id) });
        break;
      }
      case 'bed': {
        g.add(box(mats.metal, 2, 0.4, 0.9, 0, 0.3, 0)); g.add(box(mats.plastic, 1.9, 0.14, 0.82, 0, 0.55, 0)); g.add(box(mats.panel, 0.4, 0.12, 0.6, -0.7, 0.7, 0)); add();
        this.staticBox(body, e.x, y + 0.35, e.z, 1, 0.35, 0.45, e.ry);
        this.addInter({ id: e.id, kind: 'bed', pos: () => pos(0.6), radius: 1.5, label: () => 'Лечь спать (8 часов)', use: () => ctx.engine.sleep() });
        break;
      }
      case 'medstation': {
        g.add(box(mats.panel, 0.9, 1.7, 0.5, 0, 0.85, 0)); g.add(box(mats.red, 0.3, 0.3, 0.04, 0, 1.3, 0.26)); g.add(box(mats.screen, 0.4, 0.2, 0.04, 0, 0.9, 0.26)); add();
        this.staticBox(body, e.x, y + 0.85, e.z, 0.45, 0.85, 0.25, e.ry);
        this.addInter({ id: e.id, kind: 'med', pos: () => pos(1.1), radius: 1.5, label: () => 'Медицинская станция (15 кр.)', use: () => {
          const s = G(); if (s.hp >= s.maxHp()) { s.notify('Вы здоровы. Станция разочарована.'); return; }
          if (!s.removeItem('credits', 15)) { s.notify('Недостаточно кредитов', 'bad'); return; }
          s.setHp(s.maxHp()); s.notify('Станция залатала вас: «Ваша боль нам небезразлична. Ваш кошелёк — тоже.»', 'good'); ctx.audio?.ui('good');
        } });
        break;
      }
      case 'vending': {
        g.add(box(mats.explosive, 1, 1.9, 0.8, 0, 0.95, 0)); g.add(box(mats.screen, 0.7, 1.0, 0.04, 0, 1.15, 0.41)); add();
        this.staticBox(body, e.x, y + 0.95, e.z, 0.5, 0.95, 0.4, e.ry);
        this.addInter({ id: e.id, kind: 'vending', pos: () => pos(1.1), radius: 1.5, label: () => 'Торговый автомат: паёк (12 кр.)', use: () => {
          const s = G(); if (!s.removeItem('credits', 12)) { s.notify('Автомат: «Ваша платёжеспособность не подтверждена.»', 'bad'); return; }
          s.addItem('ration', 1); s.notify('Автомат: «Вы — наш 4 000 000-й клиент! Приз не предусмотрен.»');
        } });
        break;
      }
      case 'workbench': {
        g.add(box(mats.wood, 2.2, 0.9, 0.9, 0, 0.45, 0)); g.add(box(mats.metal, 0.5, 0.3, 0.4, 0.6, 1.05, 0)); add();
        this.staticBox(body, e.x, y + 0.45, e.z, 1.1, 0.45, 0.45, e.ry);
        this.addInter({ id: e.id, kind: 'workbench', pos: () => pos(1), radius: 1.8, label: () => 'Верстак: ремонт и крафт', use: () => G().setUi({ craft: true }) });
        break;
      }
      case 'radio': {
        g.add(box(mats.plastic, 0.5, 0.3, 0.25, 0, 0.15, 0)); g.add(box(mats.screen, 0.2, 0.1, 0.02, 0, 0.17, 0.13)); add();
        this.staticBox(body, e.x, y + 0.15, e.z, 0.25, 0.15, 0.13, e.ry);
        let i = 0;
        this.addInter({ id: e.id, kind: 'radio', pos: () => pos(0.2), radius: 1.3, label: () => 'Включить радио', use: () => { G().notify(RADIO_LINES[(i++ + Math.floor(Math.random() * 3)) % RADIO_LINES.length]); ctx.audio?.radio(pos(0.2)); G().addCodex('bureau'); } });
        break;
      }
      case 'sign': {
        g.add(box(mats.metal, 0.1, 1.6, 0.1, 0, 0.8, 0)); g.add(box(mats.amber, 1.2, 0.7, 0.06, 0, 1.6, 0)); add();
        this.addInter({ id: e.id, kind: 'sign', pos: () => pos(1.5), radius: 2, label: () => 'Прочитать табличку', use: () => {
          G().notify(e.text ?? '…', 'info');
          if (e.id === 'sign_vault') { G().setFlag('foundSecret', true); if (!G().quests.echo) G().startQuest('echo', 'Надпись на бетоне: «Проверь стену — ту, что слишком ровная». Осмотрите стены рядом.'); }
        } });
        break;
      }
      case 'breaker': {
        g.add(box(mats.metal, 0.5, 0.9, 0.2, 0, 1.1, 0)); g.add(box(mats.red, 0.1, 0.3, 0.1, 0, 1.2, 0.12)); add();
        this.staticBox(body, e.x, y + 1.1, e.z, 0.25, 0.45, 0.1, e.ry);
        this.addInter({ id: e.id, kind: 'breaker', pos: () => pos(1.1), radius: 1.5, label: () => (ctx.turretsOff ? 'Рубильник: включить турели' : 'Рубильник: обесточить турели'), use: () => ctx.engine.toggleTurrets() });
        break;
      }
      case 'table': case 'counter': case 'crateStatic': {
        const sx = e.sx ?? 1, sy = e.sy ?? 1, sz = e.sz ?? 1;
        if (e.kind === 'table') { // стол с ножками
          g.add(box(mats.wood, sx, 0.06, sz, 0, sy - 0.03, 0));
          const legW = 0.06; for (let lx of [-1, 1]) for (let lz of [-1, 1]) g.add(box(mats.wood, legW, sy - 0.06, legW, lx * (sx / 2 - 0.08), (sy - 0.06) / 2, lz * (sz / 2 - 0.08)));
        } else { g.add(box(e.kind === 'counter' ? mats.amber : mats.wood, sx, sy, sz, 0, sy / 2, 0)); }
        add(); this.staticBox(body, e.x, y + sy / 2, e.z, sx / 2, sy / 2, sz / 2, e.ry); break;
      }
      case 'bench': {
        g.add(box(mats.wood, 1.6, 0.08, 0.4, 0, 0.35, 0));
        for (let lx of [-0.65, 0.65]) { g.add(box(mats.metal, 0.06, 0.35, 0.4, lx, 0.18, 0)); g.add(box(mats.metal, 0.5, 0.06, 0.06, lx, 0.45, -0.12)); }
        add(); this.staticBox(body, e.x, y + 0.22, e.z, 0.8, 0.22, 0.22, e.ry); break;
      }
      case 'shelf': {
        for (let ly = 0; ly < 3; ly++) g.add(box(mats.wood, 0.9, 0.04, 0.4, 0, 0.3 + ly * 0.5, 0));
        g.add(box(mats.metal, 0.04, 1.5, 0.4, -0.4, 0.75, 0)); g.add(box(mats.metal, 0.04, 1.5, 0.4, 0.4, 0.75, 0));
        // банки/коробки на полках
        for (let ly = 0; ly < 3; ly++) for (let k = 0; k < 2; k++) g.add(box(mats.amber, 0.18, 0.14, 0.18, -0.2 + k * 0.4, 0.42 + ly * 0.5, 0));
        add(); this.staticBox(body, e.x, y + 0.75, e.z, 0.45, 0.75, 0.22, e.ry); break;
      }
      case 'trash': {
        const tp = makeTrashPile(1.1); tp.position.set(0, 0.12, 0); g.add(tp); add(); break;
      }
      case 'fence': {
        const len = e.sx ?? 6; const h = 1.4;
        for (let seg = 0; seg < 3; seg++) {
          const px = -len / 2 + seg * (len / 3) + len / 6;
          g.add(box(mats.metal, 0.08, h, 0.08, px, h / 2, 0));
          g.add(box(mats.wood, len / 3 - 0.06, h * 0.9, 0.04, px, h / 2, 0));
        }
        add(); this.staticBox(body, e.x, y + h / 2, e.z, len / 2, h / 2, 0.05, e.ry); break;
      }
      case 'antenna': {
        g.add(box(mats.metal, 0.12, 6, 0.12, 0, 3, 0)); g.add(box(mats.metal, 0.04, 3.2, 0.04, 1.2, 2.2, 0)); g.add(box(mats.metal, 0.04, 3.2, 0.04, -1.2, 2.2, 0)); g.add(box(mats.red, 0.2, 0.2, 0.2, 0, 6.1, 0));
        this.staticBox(body, e.x, y + 3, e.z, 0.15, 3, 0.15, e.ry); add(); break;
      }
      case 'laundry': {
        g.add(box(mats.wood, 0.08, 1.7, 0.08, -1.4, 0.85, 0)); g.add(box(mats.wood, 0.08, 1.7, 0.08, 1.4, 0.85, 0));
        const cloths = [0xe8dcc4, 0x6ab0ff, 0xd8452f, 0xe3a23c];
        for (let i = 0; i < 4; i++) g.add(box(new THREE.MeshStandardMaterial({ color: cloths[i], roughness: 0.95 }), 0.45, 0.32, 0.02, -0.9 + i * 0.6, 1.15, 0));
        add(); break;
      }
      case 'wreck': {
        const kind = (e as any).wreck ?? 'car';
        const w = makeWreck(kind); w.position.set(0, 0.25, 0); g.add(w); add();
        this.staticBox(body, e.x, y + 0.7, e.z, 2.0, 0.7, 1.0, e.ry);
        // лут в багажнике
        this.addInter({ id: e.id, kind: 'container', pos: () => pos(0.8), radius: 1.6, label: () => 'Обыскать остов', use: () => { if (!ctx.ws.containers[e.id]) ctx.ws.containers[e.id] = { items: [{ id: 'scrap_metal', qty: 3 + Math.floor(Math.random() * 5) }, { id: 'wire', qty: 2 }], unlocked: true }; ctx.engine.openContainer(e.id, 'Остов', 0); } });
        break;
      }
      case 'mailbox': { const m = makeMailbox(); g.add(m); add(); this.staticBox(body, e.x, y + 0.55, e.z, 0.16, 0.55, 0.09, e.ry); break; }
      case 'satdish': { const s = makeSatDish(); g.add(s); s.position.y = 1.2; add(); break; }
      case 'cable': {
        g.add(box(mats.black, (e.sx ?? 4), 0.06, 0.06, 0, 3.2, 0)); add(); break;
      }
      default: break;
    }
  }

  applyProcMarkers() {
    const G = useGame.getState();
    for (const [id, q] of Object.entries(G.quests)) {
      if (!id.startsWith('proc_') || q.status !== 'active') continue;
      const def = (G as any).procQuests?.[id]; if (!def) continue;
      const already = [...this.spec.props, ...this.spec.decor].some((x: any) => x.id === `pm_${id}`);
      if (already) continue; const tx = def.target.x, tz = def.target.z;
      if (Math.abs(tx - (this.cx * CHUNK + 32)) > 48 || Math.abs(tz - (this.cz * CHUNK + 32)) > 48) continue;
      const y = heightAt(tx, tz) + 0.1;
      const kind: string = def.template;
      if (kind === 'fetch') this.spec.containers.push({ id: `pm_${id}`, name: 'Ящик с припасами', x: tx, z: tz, ry: 0, lock: 0, loot: def.reward.map((r: any) => ({ ...r })) });
      if (kind === 'clear') {
        for (let k = 0; k < 2; k++) this.spec.props.push({ id: `pm_${id}_${k}`, kind: 'barrelExp', x: tx + (k ? 1.2 : -1.2), z: tz, y, ry: 0 });
        const rng = mulberry32(hash2(tx, tz, 9) * 1e9);
        this.spec.enemies.push({ id: `pm_${id}_e`, type: rng() < 0.5 ? 'raider' : 'drone', x: tx + 1, z: tz + 1, patrol: 6 });
      }
      if (kind === 'hack') this.spec.terminals.push({ id: `pm_${id}`, x: tx, z: tz, ry: 0, content: `proc:${hash2(tx, tz, 11) % 1000}` });
    }
  }
  disablePhysics() {
    if (!this.phys) return;
    for (const p of this.props) {
      if (p.disposed) continue;
      const t = p.body.translation();
      ctx.ws.props[p.id] = { ...ctx.ws.props[p.id], x: t.x, y: t.y, z: t.z };
      ctx.props.delete(p.id);
      if (ctx.heldProp === p) ctx.engine.dropHeld();
      p.dispose();
    }
    for (const a of this.actors) { a.dispose(); ctx.actors.delete(a); if (ctx.companion === a) ctx.companion = null; }
    for (const d of this.doors) { ctx.doors.delete(d.id); d.dispose(); }
    for (const i of this.inter) ctx.interactables.delete(i);
    for (const o of this.ents) ctx.scene.remove(o);
    ctx.physics.removeBody(this.phys.body);
    this.props = []; this.actors = []; this.doors = []; this.inter = []; this.ents = []; this.phys = null;
  }

  dispose() {
    this.disablePhysics();
    ctx.scene.remove(this.group);
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry && m.geometry !== geo.box && !Object.values(geo).includes(m.geometry as any)) m.geometry.dispose(); });
    for (const m of this.winMeshes) m.dispose();
    this.winMeshes = [];
    for (const l of this.lamps) { const i = ctx.lamps.indexOf(l); if (i >= 0) ctx.lamps.splice(i, 1); }
  }
}

export class ChunkManager {
  chunks = new Map<string, Chunk>();
  landmarks = new Map<string, THREE.Group>();
  R = 4; RP = 2;
  get count() { return this.chunks.size; }

  ensure(cx: number, cz: number) {
    const k = cx + ',' + cz;
    let c = this.chunks.get(k);
    if (!c) { c = new Chunk(cx, cz); c.applyProcMarkers(); this.chunks.set(k, c); }
    return c;
  }
  update(px: number, pz: number, maxLoads = 1) {
    const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK);
    let loads = 0;
    // физика: ближайшие в первую очередь
    const order: [number, number, number][] = [];
    for (let dx = -this.R; dx <= this.R; dx++) for (let dz = -this.R; dz <= this.R; dz++) order.push([dx, dz, dx * dx + dz * dz]);
    order.sort((a, b) => a[2] - b[2]);
    for (const [dx, dz] of order) {
      if (loads >= maxLoads) break;
      const cx = pcx + dx, cz = pcz + dz, k = cx + ',' + cz;
      const ex = this.chunks.get(k);
      const near = Math.max(Math.abs(dx), Math.abs(dz)) <= this.RP;
      if (!ex) { this.ensure(cx, cz); loads++; if (near) this.chunks.get(k)!.enablePhysics(); }
      else if (near && !ex.phys) { ex.enablePhysics(); loads++; }
    }
    for (const [k, c] of this.chunks) {
      const d = Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz));
      if (d > this.R + 1) { c.dispose(); this.chunks.delete(k); }
      else if (d > this.RP + 1 && c.phys) c.disablePhysics();
      else { const lvl = d <= 1 ? 0 : d <= 2 ? 1 : 2; c.setLOD(lvl); }
    }
    this.updateLandmarks(px, pz);
  }
  updateLandmarks(px: number, pz: number) {
    const li = Math.floor(px / LCELL), lj = Math.floor(pz / LCELL);
    for (let di = -3; di <= 3; di++) for (let dj = -3; dj <= 3; dj++) {
      const i = li + di, j = lj + dj, k = i + ',' + j;
      if (this.landmarks.has(k)) continue;
      const l = landmarkAt(i, j);
      if (!l) continue;
      const g = buildLandmark(l);
      g.position.set(l.x, heightAt(l.x, l.z), l.z);
      ctx.scene.add(g); this.landmarks.set(k, g);
    }
    for (const [k, g] of this.landmarks) {
      const [i, j] = k.split(',').map(Number);
      if (Math.abs(i - li) > 4 || Math.abs(j - lj) > 4) { ctx.scene.remove(g); this.landmarks.delete(k); }
    }
  }
  refreshAt(x: number, z: number) {
    const c = this.chunks.get(Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK));
    if (c?.phys) { c.disablePhysics(); c.enablePhysics(); }
  }
  clear() {
    for (const c of this.chunks.values()) c.dispose();
    this.chunks.clear();
    for (const g of this.landmarks.values()) ctx.scene.remove(g);
    this.landmarks.clear();
  }
}
