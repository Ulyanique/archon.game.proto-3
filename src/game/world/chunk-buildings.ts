import * as THREE from 'three';
import { acUnit,annexesFor,balcony,canopy,chimney,crackDecal,crateStack,drainPipe,glassShards,roofVent,rustStreak } from '../building-kit';
import { ctx } from '../ctx';
import { makeGraffiti,makeShopSign } from '../decal-kit';
import { windowPlacements,type WindowSpec } from '../facade';
import { box,geo,glowMaterial,mats } from '../gfx';
import { furnishFor } from '../interior-kit';
import { hash2 } from '../noise';
import { makeCeilingLamp,makeDoorFrame,makeStreetLamp,makeTrashPile } from '../prefabs';
import { CHUNK,heightAt,type BuildingSpec,type Side } from '../terrain';
import { ivyPlane,mossPatch,weedCluster } from '../vegetation-kit';

import type { Chunk } from './chunk';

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


export function buildChunkBuildings(chunk: Chunk) {
    for (const b of chunk.spec.buildings) {
      const y = heightAt(b.x, b.z);
      const boxes = buildingBoxes(b, y);
      for (const s of boxes) {
        const m = box(s.mat, s.sx, s.sy, s.sz, s.x - chunk.cx * CHUNK, s.y, s.z - chunk.cz * CHUNK);
        // фотореал: фаска по рёбрам — микскос нормалей уже в шейдере, здесь — лёгкий AO на стыках
        (m.material as any).needsUpdate = true;
        chunk.group.add(m);
      }
      chunk.boxes.push(...boxes);
      // цокольная отмостка — тёмная полоса 25см вокруг здания (контактная тень, как в Tarkov)
      const apron = box(new THREE.MeshStandardMaterial({ color: 0x3a3530, roughness: 0.98 }), b.w + 0.8, 0.02, b.d + 0.8, b.x - chunk.cx * CHUNK, y + 0.01, b.z - chunk.cz * CHUNK);
      apron.receiveShadow = true; chunk.group.add(apron);
      const floor = box(mats.concreteDark, b.w - 0.2, 0.04, b.d - 0.2, b.x - chunk.cx * CHUNK, y + 0.03, b.z - chunk.cz * CHUNK);
      floor.castShadow = false; chunk.group.add(floor);
      const bArea = chunk.areaOf(b);
      for (const w of windowPlacements(b, y, bArea?.powered ?? true)) {
        (w.lit ? chunk.winLit : chunk.winDark).push(w); chunk.winFrames.push(w);
        if (w.broken) {
          const br = new THREE.Group();
          br.position.set(w.x - chunk.cx * CHUNK, w.y, w.z - chunk.cz * CHUNK); br.rotation.y = w.ry;
          br.add(box(mats.wood, 0.88, 0.08, 0.02, 0, 0.18, 0.04));
          br.add(box(mats.wood, 0.88, 0.08, 0.02, 0, -0.18, 0.04));
          const d1 = box(mats.wood, 0.07, 1.08, 0.02, 0, 0, 0.04); d1.rotation.z = 0.35; br.add(d1);
          const d2 = box(mats.wood, 0.07, 1.08, 0.02, 0, 0, 0.04); d2.rotation.z = -0.35; br.add(d2);
          chunk.group.add(br); chunk.decals.push(br);
          const shards = glassShards();
          const sx = w.x + (w.ry === 0 ? 0 : w.ry === Math.PI ? 0 : w.ry === Math.PI / 2 ? 0.7 : -0.7);
          const sz = w.z + (w.ry === 0 ? 0.7 : w.ry === Math.PI ? -0.7 : 0);
          shards.position.set(sx - chunk.cx * CHUNK, y + 0.02, sz - chunk.cz * CHUNK); chunk.group.add(shards); chunk.decals.push(shards);
        }
      }
      // домовая табличка ГОСТ возле входа + вывеска по типу здания
      for (const g of b.gaps) if (g.w >= 2.4) {
        let gx = b.x, gz = b.z; if (g.side === 'px') { gx = b.x + b.w / 2 + 0.06; gz = b.z + g.off; } else if (g.side === 'nx') { gx = b.x - b.w / 2 - 0.06; gz = b.z + g.off; } else if (g.side === 'pz') { gz = b.z + b.d / 2 + 0.06; gx = b.x + g.off; } else { gz = b.z - b.d / 2 - 0.06; gx = b.x + g.off; }
        const plate = box(mats.amber, 0.42, 0.28, 0.02, gx - chunk.cx * CHUNK, y + 1.35, gz - chunk.cz * CHUNK); plate.rotation.y = g.side === 'px' ? Math.PI / 2 : g.side === 'nx' ? -Math.PI / 2 : g.side === 'pz' ? 0 : Math.PI; chunk.group.add(plate); chunk.decals.push(plate);
        const sign = makeShopSign(b.kind); sign.position.set(gx - chunk.cx * CHUNK, y + b.h - 0.35, gz - chunk.cz * CHUNK); sign.rotation.y = plate.rotation.y; chunk.group.add(sign); chunk.decals.push(sign as any);
      }
      // граффити — 40% зданий, на боковой стене
      if (hash2(b.x * 7, b.z * 11, 77) > 0.6 && b.kind !== 'ruin' && b.kind !== 'bunker') {
        const graff = makeGraffiti(1.4 + hash2(b.x, b.z, 91) * 0.8, 0.85, hash2(b.x * 3, b.z * 5, 13) * 100);
        graff.position.set(b.x - b.w / 2 - 0.22 - chunk.cx * CHUNK, y + 1.2, b.z - chunk.cz * CHUNK); graff.rotation.y = -Math.PI / 2; chunk.group.add(graff); chunk.decals.push(graff);
      }
      // потолочная лампа — теперь из примитивов
      if (b.kind !== 'ruin') {
        const area = bArea;
        const lamp = makeCeilingLamp();
        lamp.position.set(b.x - chunk.cx * CHUNK, y + b.h - 0.14, b.z - chunk.cz * CHUNK);
        chunk.group.add(lamp);
        const glow = new THREE.Mesh(geo.glowPlane, glowMaterial('emerg'));
        glow.rotation.x = -Math.PI / 2; glow.scale.setScalar(3.1);
        glow.position.set(b.x - chunk.cx * CHUNK, y + 0.09, b.z - chunk.cz * CHUNK);
        chunk.group.add(glow);
        chunk.lamps.push({ area: area?.id ?? '', pos: new THREE.Vector3(b.x, y + b.h - 0.6, b.z), bulb: lamp, kind: 'ceil', chunk: chunk.key, glow });
      }
      // дверная коробка + козырёк + детали фасада
      for (const g of b.gaps) {
        let gx = b.x, gz = b.z; if (g.side === 'px') { gx = b.x + b.w / 2; gz = b.z + g.off; } else if (g.side === 'nx') { gx = b.x - b.w / 2; gz = b.z + g.off; }
        else if (g.side === 'pz') { gz = b.z + b.d / 2; gx = b.x + g.off; } else { gz = b.z - b.d / 2; gx = b.x + g.off; }
        const frame = makeDoorFrame(g.w + 0.2, g.h + 0.08);
        frame.position.set(gx - chunk.cx * CHUNK, y, gz - chunk.cz * CHUNK);
        const ry = g.side === 'px' ? Math.PI / 2 : g.side === 'nx' ? -Math.PI / 2 : g.side === 'pz' ? 0 : Math.PI;
        frame.rotation.y = ry; chunk.group.add(frame);
        // козырёк только над главным входом
        if (g.w >= 2.4 && b.kind !== 'ruin') {
          const can = canopy(g.w); can.position.set(gx - chunk.cx * CHUNK, y + g.h + 0.22, gz - chunk.cz * CHUNK);
          can.rotation.y = ry; chunk.group.add(can);
        }
      }
      const hb = (b as any).h as number;
      if (hash2(b.x * 3, b.z * 7, 11) > 0.42) {
        const ac = acUnit(); ac.position.set(b.x + b.w / 2 + 0.2 - chunk.cx * CHUNK, y + hb * 0.62, b.z + (hash2(b.x, b.z, 19) - 0.5) * b.d * 0.6 - chunk.cz * CHUNK); ac.rotation.y = Math.PI / 2; chunk.group.add(ac); chunk.decals.push(ac);
        const streak = rustStreak(1.1); streak.position.set(b.x + b.w / 2 + 0.21 - chunk.cx * CHUNK, y + hb * 0.28, b.z - chunk.cz * CHUNK); streak.rotation.y = Math.PI / 2; chunk.group.add(streak); chunk.decals.push(streak);
      }
      if (hash2(b.x * 5, b.z * 9, 13) > 0.38) {
        const dp = drainPipe(hb); dp.position.set(b.x - b.w / 2 + 0.22 - chunk.cx * CHUNK, y + hb / 2, b.z + b.d / 2 + 0.18 - chunk.cz * CHUNK); chunk.group.add(dp);
        const streak = rustStreak(hb * 0.7); streak.position.set(b.x - b.w / 2 + 0.26 - chunk.cx * CHUNK, y + hb * 0.32, b.z + b.d / 2 + 0.22 - chunk.cz * CHUNK); chunk.group.add(streak); chunk.decals.push(streak);
        // вторая труба на длинных стенах
        if (b.w > 11) { const dp2 = drainPipe(hb * 0.92); dp2.position.set(b.x + b.w / 2 - 0.22 - chunk.cx * CHUNK, y + hb * 0.48, b.z - b.d / 2 - 0.18 - chunk.cz * CHUNK); chunk.group.add(dp2); }
      }
      if (hash2(b.x, b.z, 17) > 0.52) {
        const side = hash2(b.x * 3, b.z * 7, 31) > 0.5 ? -1 : 1;
        const bal = balcony(1.8 + hash2(b.x, b.z, 23) * 0.9, 0.85); bal.position.set(b.x + side * (b.w * 0.15) - chunk.cx * CHUNK, y + hb * 0.48, b.z - b.d / 2 - 0.5 - chunk.cz * CHUNK); chunk.group.add(bal); chunk.decals.push(bal as any);
      }
      if (hash2(b.x * 7, b.z * 11, 91) > 0.72 && b.kind !== 'ruin') {
        const cr = crackDecal(); cr.position.set(b.x + b.w / 2 + 0.21 - chunk.cx * CHUNK, y + hb * 0.55, b.z - chunk.cz * CHUNK); cr.rotation.y = Math.PI / 2; chunk.group.add(cr); chunk.decals.push(cr);
      }
      // крыша: труба и вентиляция
      if (hash2(b.x * 11, b.z * 7, 21) > 0.58 && b.kind !== 'ruin' && b.kind !== 'vault') {
        const ch = chimney(0.9 + hash2(b.x, b.z, 31) * 0.5); ch.position.set(b.x - b.w * 0.35 - chunk.cx * CHUNK, y + hb + 0.45, b.z - chunk.cz * CHUNK); chunk.group.add(ch); chunk.decals.push(ch);
      }
      if (hash2(b.x * 3, b.z * 11, 65) > 0.62) {
        const vent = roofVent(); vent.position.set(b.x + b.w * 0.3 - chunk.cx * CHUNK, y + hb + 0.16, b.z - chunk.cz * CHUNK); chunk.group.add(vent); chunk.decals.push(vent);
      }
      // штабеля ящиков у склада/мастерской
      if ((b.kind === 'storage' || b.kind === 'workshop') && hash2(b.x * 5, b.z * 7, 81) > 0.45) {
        const st = crateStack(2 + Math.floor(hash2(b.x, b.z, 99) * 2)); st.position.set(b.x + b.w / 2 + 0.9 - chunk.cx * CHUNK, y + 0.02, b.z - chunk.cz * CHUNK); chunk.group.add(st); chunk.decals.push(st);
      }
      if (hash2(b.x * 11, b.z * 7, 33) > 0.72 && b.kind !== 'bunker') {
        const ivy = ivyPlane(b.w * 0.6, b.h * 0.55); ivy.position.set(b.x - chunk.cx * CHUNK, y + b.h * 0.35, b.z - b.d / 2 - 0.16 - chunk.cz * CHUNK); chunk.group.add(ivy); chunk.decals.push(ivy);
      }
      for (let k = 0; k < 2; k++) if (hash2(b.x + k * 9, b.z - k * 7, 44 + k) > 0.55) {
        const wc = weedCluster(0.8 + Math.random() * 0.4);
        wc.position.set(b.x + (Math.random() - 0.5) * (b.w - 0.6) - chunk.cx * CHUNK, y + 0.02, b.z + b.d / 2 + 0.2 - chunk.cz * CHUNK); chunk.group.add(wc); chunk.decals.push(wc);
      }
      if (hash2(b.x * 13, b.z * 17, 55) > 0.78) { const mp = mossPatch(); mp.position.set(b.x - chunk.cx * CHUNK + (Math.random() - 0.5) * 2, y + 0.06, b.z - chunk.cz * CHUNK + (Math.random() - 0.5) * 2); chunk.group.add(mp); chunk.decals.push(mp); }
      // интерьер — мебель внутри (только для стартовой локации пока, чтобы не спамить весь мир)
      if (b.kind !== 'ruin' && chunk.areas.some(a => a.id === 'tihiy_shlyuz' && a.buildings.includes(b))) {
        for (const f of furnishFor(b)) {
          const g = new THREE.Group(); g.position.set(f.x - chunk.cx * CHUNK, y + 0.03, f.z - chunk.cz * CHUNK); g.rotation.y = f.ry;
          if (f.kind === 'table') g.add(box(mats.wood, f.sx ?? 1.5, f.sy ?? 0.9, f.sz ?? 0.9, 0, (f.sy ?? 0.9) / 2, 0));
          else if (f.kind === 'bench') { g.add(box(mats.wood, 1.6, 0.08, 0.35, 0, 0.35, 0)); for (let lx of [-0.65, 0.65]) g.add(box(mats.metal, 0.05, 0.35, 0.35, lx, 0.18, 0)); }
          else if (f.kind === 'shelf') { for (let ly = 0; ly < 3; ly++) g.add(box(mats.wood, 0.9, 0.04, 0.38, 0, 0.3 + ly * 0.45, 0)); g.add(box(mats.metal, 0.04, 1.35, 0.38, -0.42, 0.7, 0)); g.add(box(mats.metal, 0.04, 1.35, 0.38, 0.42, 0.7, 0)); }
          else if (f.kind === 'crate') g.add(box(mats.wood, 0.8, 0.8, 0.8, 0, 0.4, 0));
          else if (f.kind === 'bed') { g.add(box(mats.metal, 1.9, 0.35, 0.9, 0, 0.22, 0)); g.add(box(mats.plastic, 1.85, 0.12, 0.85, 0, 0.5, 0)); }
          else if (f.kind === 'workbench') { g.add(box(mats.wood, 2, 0.9, 0.9, 0, 0.45, 0)); g.add(box(mats.metal, 0.4, 0.2, 0.3, 0.5, 0.9, 0)); }
          else if (f.kind === 'counter') g.add(box(mats.amber, f.sx ?? 2, f.sy ?? 1, f.sz ?? 0.7, 0, (f.sy ?? 1) / 2, 0));
          else if (f.kind === 'medstation') { g.add(box(mats.panel, 0.85, 1.6, 0.45, 0, 0.8, 0)); g.add(box(mats.red, 0.22, 0.22, 0.02, 0, 1.1, 0.24)); }
          else if (f.kind === 'trash') { const tp = makeTrashPile(0.9); tp.position.y = 0.1; g.add(tp); }
          chunk.group.add(g);
          // физика для крупной мебели
          if (['table', 'counter', 'shelf', 'workbench'].includes(f.kind)) chunk.boxes.push({ x: f.x, y: y + 0.45, z: f.z, sx: f.sx ?? 1, sy: 0.9, sz: f.sz ?? 0.8, mat: mats.wood });
        }
      }
    }
    for (const l of chunk.spec.lamps) {
      const y = heightAt(l.x, l.z);
      const g = makeStreetLamp();
      g.position.set(l.x - chunk.cx * CHUNK, y, l.z - chunk.cz * CHUNK);
      chunk.group.add(g);
      const a = chunk.areas.find((ar) => ar.lamps.includes(l));
      const glow = new THREE.Mesh(geo.glowPlane, glowMaterial('emerg'));
      glow.rotation.x = -Math.PI / 2; glow.scale.setScalar(6.4);
      glow.position.set(l.x + 0.8 - chunk.cx * CHUNK, y + 0.07, l.z - chunk.cz * CHUNK);
      chunk.group.add(glow);
      chunk.lamps.push({ area: a?.id ?? '', pos: new THREE.Vector3(l.x + 0.8, y + 4.2, l.z), bulb: g, kind: 'post', chunk: chunk.key, glow });
    }
    ctx.lamps.push(...chunk.lamps);
    chunk.finalizeWindows();
  }
export function finalizeChunkWindows(chunk: Chunk) {
    const one = new THREE.Vector3(1, 1, 1);
    const mk = (list: WindowSpec[], mat: THREE.Material, color: (w: WindowSpec) => THREE.Color) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo.winPlane, mat, list.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      list.forEach((w, i) => {
        e.set(0, w.ry, 0); q.setFromEuler(e);
        m4.compose(new THREE.Vector3(w.x - chunk.cx * CHUNK, w.y, w.z - chunk.cz * CHUNK), q, one);
        im.setMatrixAt(i, m4);
        im.setColorAt(i, color(w));
      });
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false;
      chunk.group.add(im);
      chunk.winMeshes.push(im);
    };
    // глубина: тёмная ниша за стеклом (утоплено на 8см)
    const mkBack = (list: WindowSpec[], mat: THREE.Material) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo.winPlane, mat, list.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      list.forEach((w, i) => {
        e.set(0, w.ry, 0); q.setFromEuler(e);
        const ax = Math.sin(w.ry) * 0.08, az = Math.cos(w.ry) * 0.08;
        m4.compose(new THREE.Vector3(w.x - ax - chunk.cx * CHUNK, w.y, w.z - az - chunk.cz * CHUNK), q, one);
        im.setMatrixAt(i, m4);
      });
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false;
      chunk.group.add(im); chunk.winMeshes.push(im);
    };
    const winBackDark = new THREE.MeshBasicMaterial({ color: 0x0a0e14, side: THREE.DoubleSide });
    const winBackLit = new THREE.MeshStandardMaterial({ color: 0x6a4418, emissive: 0xffb640, emissiveIntensity: 1.15 });
    mkBack(chunk.winDark, winBackDark); mkBack(chunk.winLit, winBackLit);
    mk(chunk.winDark, winDarkMat, (w) => _cWin.setHSL(0.6, 0.08, 0.05 + w.shade * 0.015));
    mk(chunk.winLit, winLitMat, (w) => _cWin.setHSL(0.09, 0.98, 0.58 + w.shade * 0.08));
    // Fallout-жёлтый свет из окон — добавляем мягкое свечение на стену (light spill)
    if (chunk.winFrames.length) {
      const frameGeo = new THREE.PlaneGeometry(1.08, 1.28);
      const fm = new THREE.InstancedMesh(frameGeo, winFrameMat, chunk.winFrames.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), oneV = new THREE.Vector3(1, 1, 1);
      chunk.winFrames.forEach((w, i) => {
        e.set(0, w.ry, 0); q.setFromEuler(e);
        const off = w.ry === 0 ? -0.02 : w.ry === Math.PI ? 0.02 : w.ry === Math.PI / 2 ? -0.02 : 0.02;
        const wx = w.x + (w.ry === Math.PI / 2 ? off : w.ry === -Math.PI / 2 ? -off : 0);
        const wz = w.z + (w.ry === 0 ? off : w.ry === Math.PI ? -off : 0);
        m4.compose(new THREE.Vector3(wx - chunk.cx * CHUNK, w.y, wz - chunk.cz * CHUNK), q, oneV);
        fm.setMatrixAt(i, m4);
      });
      fm.castShadow = false; fm.receiveShadow = false; fm.frustumCulled = false; chunk.group.add(fm); chunk.winMeshes.push(fm);
      // подоконники — маленький выступ под каждым окном, ловит тень и читается как HL2
      const sillGeo = new THREE.BoxGeometry(1.12, 0.06, 0.14);
      const sillMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a0, roughness: 0.85 });
      const sillIm = new THREE.InstancedMesh(sillGeo, sillMat, chunk.winFrames.length);
      chunk.winFrames.forEach((w, i) => {
        e.set(0, w.ry, 0); q.setFromEuler(e);
        const ax = Math.sin(w.ry) * 0.06, az = Math.cos(w.ry) * 0.06;
        m4.compose(new THREE.Vector3(w.x + ax - chunk.cx * CHUNK, w.y - 0.58, w.z + az - chunk.cz * CHUNK), q, oneV);
        sillIm.setMatrixAt(i, m4);
      });
      sillIm.castShadow = true; sillIm.receiveShadow = true; sillIm.frustumCulled = false;
      chunk.group.add(sillIm); chunk.winMeshes.push(sillIm as any);
      // световые пятна под горящими окнами — fake light spill на фасад
      if (chunk.winLit.length) {
        const spillGeo = new THREE.PlaneGeometry(1.8, 1.6);
        const spillMat = new THREE.MeshBasicMaterial({ color: 0xffb640, transparent: true, opacity: 0.10, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
        const spillIm = new THREE.InstancedMesh(spillGeo, spillMat, chunk.winLit.length);
        chunk.winLit.forEach((w, i) => {
          e.set(0, w.ry, 0); q.setFromEuler(e);
          const ax = Math.sin(w.ry) * 0.04, az = Math.cos(w.ry) * 0.04;
          m4.compose(new THREE.Vector3(w.x + ax - chunk.cx * CHUNK, w.y - 0.55, w.z + az - chunk.cz * CHUNK), q, oneV);
          spillIm.setMatrixAt(i, m4);
          // лёгкая вариация яркости по shade
          spillIm.setColorAt(i, _cWin.setHSL(0.09, 0.9, 0.5 + w.shade * 0.05));
        });
        if (spillIm.instanceColor) spillIm.instanceColor.needsUpdate = true;
        spillIm.frustumCulled = false; chunk.group.add(spillIm); chunk.winMeshes.push(spillIm);
      }
    }
  }
