import * as THREE from 'three';
import { RAPIER } from './physics';
import { ctx } from './ctx';
import { geo, mats, box, anchorDetailToObject } from './gfx';
import type { GapSpec, BuildingSpec } from './terrain';

export interface Interactable {
  id: string; kind: string; pos: () => THREE.Vector3; radius: number; chunk: string;
  label: () => string; hidden?: () => boolean; locked?: () => boolean; use: () => void; prop?: Prop;
}

// ---------------- ПРОПЫ (динамические физические объекты) ----------------
export type PropKind = 'crate' | 'crateHeavy' | 'barrel' | 'barrelExp' | 'beam' | 'pickup' | 'grenade' | 'debris';
interface PropDef { shape: 'box' | 'cyl' | 'ball'; size: number[]; mass: number; hp: number; explosive?: boolean }
export const PROP_DEFS: Record<PropKind, PropDef> = {
  crate: { shape: 'box', size: [0.8, 0.8, 0.8], mass: 22, hp: 50 },
  crateHeavy: { shape: 'box', size: [1.1, 1.1, 1.1], mass: 320, hp: 200 },
  barrel: { shape: 'cyl', size: [0.3, 0.9], mass: 48, hp: 45 },
  barrelExp: { shape: 'cyl', size: [0.3, 0.9], mass: 60, hp: 20, explosive: true },
  beam: { shape: 'box', size: [2.8, 0.18, 0.18], mass: 30, hp: 80 },
  pickup: { shape: 'box', size: [0.3, 0.18, 0.22], mass: 0.6, hp: 99999 },
  grenade: { shape: 'ball', size: [0.06], mass: 0.5, hp: 99999 },
  debris: { shape: 'box', size: [0.22, 0.12, 0.2], mass: 2, hp: 99999 },
};

export class Prop {
  body: RAPIER.RigidBody; collider: RAPIER.Collider; mesh: THREE.Object3D;
  hp: number; mass: number; held = false; fuse = -1; life = -1; itemId?: string; qty = 1; exploded = false; thrownBy = '';
  prevP = new THREE.Vector3(); curP = new THREE.Vector3(); prevQ = new THREE.Quaternion(); curQ = new THREE.Quaternion();
  def: PropDef;
  constructor(public id: string, public kind: PropKind, x: number, y: number, z: number, ry = 0, public home = '') {
    const d = (this.def = PROP_DEFS[kind]);
    this.hp = d.hp; this.mass = d.mass;
    const rb = ctx.physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry))
        .setLinearDamping(0.04).setAngularDamping(0.2).setCcdEnabled(kind === 'grenade' || kind === 'debris' || kind === 'pickup'),
    );
    let cd: RAPIER.ColliderDesc;
    if (d.shape === 'box') cd = RAPIER.ColliderDesc.cuboid(d.size[0] / 2, d.size[1] / 2, d.size[2] / 2);
    else if (d.shape === 'cyl') cd = RAPIER.ColliderDesc.cylinder(d.size[1] / 2, d.size[0]);
    else cd = RAPIER.ColliderDesc.ball(d.size[0]);
    cd.setMass(d.mass).setFriction(kind === 'grenade' ? 0.5 : 0.7).setRestitution(kind === 'grenade' ? 0.35 : 0.12);
    this.collider = ctx.physics.world.createCollider(cd, rb);
    this.body = rb;
    ctx.physics.reg(this.collider, { type: 'prop', obj: this });
    this.mesh = this.buildMesh();
    anchorDetailToObject(this.mesh);
    ctx.scene.add(this.mesh);
    this.curP.set(x, y, z); this.prevP.copy(this.curP);
    this.curQ.copy(rb.rotation() as any); this.prevQ.copy(this.curQ);
    this.render(1);
  }
  buildMesh(): THREE.Object3D {
    const d = this.def, g = new THREE.Group();
    const k = this.kind;
    if (k === 'crate') { const m = box(this.id.length % 2 ? mats.wood : mats.plastic, d.size[0], d.size[1], d.size[2]); g.add(m); g.add(box(mats.metal, 0.84, 0.08, 0.84, 0, 0.3, 0)); g.add(box(mats.metal, 0.84, 0.08, 0.84, 0, -0.3, 0)); }
    else if (k === 'crateHeavy') { g.add(box(mats.metal, 1.1, 1.1, 1.1)); g.add(box(mats.amber, 1.12, 0.18, 1.12, 0, 0.2, 0)); g.add(box(mats.black, 0.5, 0.3, 1.14, 0, -0.2, 0)); }
    else if (k === 'barrel' || k === 'barrelExp') {
      const m = new THREE.Mesh(geo.cyl, k === 'barrel' ? mats.rust : mats.explosive); m.scale.set(0.3, 0.9, 0.3); m.castShadow = true; m.receiveShadow = true; g.add(m);
      for (const y of [-0.25, 0.25]) { const r = new THREE.Mesh(geo.cyl, mats.black); r.scale.set(0.31, 0.06, 0.31); r.position.y = y; g.add(r); }
      if (k === 'barrelExp') { const b = new THREE.Mesh(geo.cyl, mats.amber); b.scale.set(0.312, 0.14, 0.312); g.add(b); }
    }
    else if (k === 'beam') g.add(box(mats.wood, d.size[0], d.size[1], d.size[2]));
    else if (k === 'pickup') { g.add(box(mats.plastic, 0.3, 0.18, 0.22)); g.add(box(mats.glow, 0.1, 0.02, 0.1, 0, 0.1, 0)); }
    else if (k === 'grenade') { const m = new THREE.Mesh(geo.sph, mats.green); m.scale.setScalar(0.06); g.add(m); }
    else g.add(box(mats.rust, d.size[0], d.size[1], d.size[2]));
    return g;
  }
  snap() { this.prevP.copy(this.curP); this.prevQ.copy(this.curQ); }
  read() {
    if (this.body.isSleeping()) return;
    const t = this.body.translation(), r = this.body.rotation();
    this.curP.set(t.x, t.y, t.z); this.curQ.set(r.x, r.y, r.z, r.w);
  }
  render(a: number) {
    this.mesh.position.lerpVectors(this.prevP, this.curP, a);
    this.mesh.quaternion.slerpQuaternions(this.prevQ, this.curQ, a);
  }
  pos() { return this.curP; }
  damage(n: number, src = 'player') {
    if (this.exploded) return;
    this.hp -= n;
    if (this.hp <= 0) {
      if (this.def.explosive) { this.exploded = true; ctx.scheduleExplosion(this, src); }
      else if (this.kind === 'crate' || this.kind === 'beam') {
        ctx.fx.emit(this.curP, 0xaa8a55, 14, 4, 0.7);
        ctx.audio?.thud(this.curP, 1);
        ctx.removeProp(this, true);
        for (let i = 0; i < 3; i++) ctx.spawnDebris(this.curP);
      }
    }
  }
  disposed = false;
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    ctx.physics.removeBody(this.body);
    ctx.scene.remove(this.mesh);
  }
}

// ---------------- ДВЕРИ И ПАНЕЛИ ----------------
export class Door {
  body: RAPIER.RigidBody; collider: RAPIER.Collider; mesh: THREE.Mesh;
  kind: GapSpec['kind']; hp: number; maxHp: number; openAmt = 0; target = 0; locked: boolean; broken = false; h: number;
  base = new THREE.Vector3(); id: string;
  constructor(gap: GapSpec, b: BuildingSpec, by: number, public chunk: string) {
    this.id = gap.id || b.id + gap.side;
    this.kind = gap.kind; this.h = gap.h; this.hp = this.maxHp = gap.hp ?? 150;
    const t = 0.3;
    let x = b.x, z = b.z, sx = t, sz = t;
    if (gap.side === 'px') { x = b.x + b.w / 2 - 0.2; z = b.z + gap.off; sz = gap.w; }
    else if (gap.side === 'nx') { x = b.x - b.w / 2 + 0.2; z = b.z + gap.off; sz = gap.w; }
    else if (gap.side === 'pz') { z = b.z + b.d / 2 - 0.2; x = b.x + gap.off; sx = gap.w; }
    else { z = b.z - b.d / 2 + 0.2; x = b.x + gap.off; sx = gap.w; }
    this.base.set(x, by + gap.h / 2, z);
    const mat = gap.kind === 'weak' ? mats.rust : gap.kind === 'hidden' ? mats.concrete : mats.door;
    this.mesh = box(mat, sx, gap.h, sz);
    this.mesh.position.copy(this.base);
    if (gap.kind === 'door') {
      const stripe = box(mats.amber, sx * 1.02, 0.25, sz * 1.02, 0, gap.h * 0.3, 0); this.mesh.add(stripe);
      stripe.scale.set(1.02, 0.25 / gap.h, 1.02); stripe.position.set(0, 0.3, 0);
      const lamp = box(mats.red, 0.3, 0.08, 0.3, 0, 0.45, 0); this.mesh.add(lamp); lamp.scale.set(sx > sz ? 0.2 : 1.4, 0.05, sz > sx ? 0.2 : 1.4); lamp.position.set(0, 0.5, 0); lamp.castShadow = false;
    }
    anchorDetailToObject(this.mesh);
    ctx.scene.add(this.mesh);
    this.body = ctx.physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, this.base.y, z));
    this.collider = ctx.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(sx / 2, gap.h / 2, sz / 2).setFriction(0.8), this.body);
    ctx.physics.reg(this.collider, { type: 'door', obj: this });
    const st = ctx.ws.doors[this.id];
    this.locked = this.kind === 'door' && !st?.unlocked;
    if (st?.broken) { this.break(true); }
    else if (st?.open) { this.openAmt = this.target = 1; this.apply(); }
  }
  apply() {
    const y = this.base.y + this.openAmt * (this.h + 0.15);
    this.body.setNextKinematicTranslation({ x: this.base.x, y, z: this.base.z });
    this.mesh.position.y = y;
  }
  step(dt: number) {
    if (this.broken || this.openAmt === this.target) return;
    const s = 1.0 * dt;
    this.openAmt = this.target > this.openAmt ? Math.min(this.target, this.openAmt + s) : Math.max(this.target, this.openAmt - s);
    this.apply();
  }
  isOpen() { return this.target === 1; }
  unlock() { this.locked = false; ctx.ws.doors[this.id] = { ...ctx.ws.doors[this.id], unlocked: true }; }
  toggle(open?: boolean) {
    if (this.broken) return;
    this.target = open === undefined ? (this.target ? 0 : 1) : open ? 1 : 0;
    ctx.ws.doors[this.id] = { ...ctx.ws.doors[this.id], open: this.target === 1 };
    ctx.audio?.door(this.base);
  }
  damage(n: number) {
    if (this.broken) return;
    this.hp -= n;
    if (this.hp <= 0) this.break(false);
  }
  break(silent: boolean) {
    this.broken = true;
    ctx.ws.doors[this.id] = { ...ctx.ws.doors[this.id], broken: true };
    if (!silent) {
      ctx.fx.emit(this.base, 0x998877, 40, 7, 1.2);
      ctx.audio?.thud(this.base, 2);
      for (let i = 0; i < 5; i++) ctx.spawnDebris(this.base);
      ctx.notify?.('Преграда разрушена', 'good');
    }
    ctx.physics.removeBody(this.body);
    ctx.scene.remove(this.mesh);
  }
  dispose() {
    if (!this.broken) { ctx.physics.removeBody(this.body); ctx.scene.remove(this.mesh); }
  }
}
