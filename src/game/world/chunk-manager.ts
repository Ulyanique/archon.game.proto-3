import * as THREE from 'three';
import { ctx } from '../ctx';
import { buildLandmark } from '../gfx';
import { CHUNK,LCELL,heightAt,landmarkAt } from '../terrain';
import { Chunk } from './chunk';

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
