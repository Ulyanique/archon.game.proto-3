import * as THREE from 'three';
import { ctx } from '../ctx';
import { RAPIER } from '../physics';
import { CHUNK,LCELL,heightAt,landmarkAt } from '../terrain';
import type { Chunk } from './chunk';

export function enableChunkPhysics(chunk: Chunk) {
    if (chunk.phys) return;
    const P = ctx.physics, W = P.world, ox = chunk.cx * CHUNK, oz = chunk.cz * CHUNK;
    const body = W.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(ox, 0, oz));
    chunk.phys = { body };
    P.reg(W.createCollider(RAPIER.ColliderDesc.trimesh(chunk.terrainVerts, chunk.terrainIdx).setFriction(0.9), body), { type: 'terrain' });
    const st = { type: 'static' } as const;
    for (const s of chunk.boxes) P.reg(W.createCollider(RAPIER.ColliderDesc.cuboid(s.sx / 2, s.sy / 2, s.sz / 2).setTranslation(s.x - ox, s.y, s.z - oz).setFriction(0.8), body), st);
    for (const d of chunk.spec.decor) {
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
    chunk.spawnEntities(body);
  }
export function disableChunkPhysics(chunk: Chunk) {
    if (!chunk.phys) return;
    for (const p of chunk.props) {
      if (p.disposed) continue;
      const t = p.body.translation();
      ctx.ws.props[p.id] = { ...ctx.ws.props[p.id], x: t.x, y: t.y, z: t.z };
      ctx.props.delete(p.id);
      if (ctx.heldProp === p) ctx.engine.dropHeld();
      p.dispose();
    }
    for (const a of chunk.actors) { a.dispose(); ctx.actors.delete(a); if (ctx.companion === a) ctx.companion = null; }
    for (const d of chunk.doors) { ctx.doors.delete(d.id); d.dispose(); }
    for (const i of chunk.inter) ctx.interactables.delete(i);
    for (const o of chunk.ents) ctx.scene.remove(o);
    ctx.physics.removeBody(chunk.phys.body);
    chunk.props = []; chunk.actors = []; chunk.doors = []; chunk.inter = []; chunk.ents = []; chunk.phys = null;
  }
