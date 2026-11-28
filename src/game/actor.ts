import * as THREE from 'three';
import { RAPIER } from './physics';
import { ctx } from './ctx';
import { geo, mats, box, anchorDetailToObject } from './gfx';
import { heightAt, lootFor } from './terrain';
import { ITEMS, type WeaponStats } from './data';
import { mulberry32 } from './noise';
import { run as runStats } from './runstats';
import type { NpcSpec } from './terrain';

export type AType = 'npc' | 'raider' | 'drone' | 'heavy' | 'turret' | 'companion';
interface TStat { hp: number; speed: number; height: number; scale: number; range: number; pref: number; xp: number; machine: boolean; resist: number; name: string }
export const STATS: Record<AType, TStat> = {
  npc: { hp: 60, speed: 1.4, height: 1.75, scale: 1, range: 30, pref: 12, xp: 0, machine: false, resist: 0, name: 'Житель' },
  companion: { hp: 130, speed: 5.0, height: 1.75, scale: 1, range: 36, pref: 12, xp: 0, machine: false, resist: 0.15, name: 'Компаньон' },
  raider: { hp: 70, speed: 3.6, height: 1.75, scale: 1, range: 36, pref: 15, xp: 45, machine: false, resist: 0.08, name: 'Мародёр' },
  drone: { hp: 55, speed: 4.1, height: 1.7, scale: 1, range: 40, pref: 12, xp: 40, machine: true, resist: 0.15, name: 'Дрон-сторож' },
  heavy: { hp: 240, speed: 2.3, height: 2.4, scale: 1.35, range: 44, pref: 10, xp: 130, machine: true, resist: 0.45, name: 'Шагоход-погрузчик' },
  turret: { hp: 110, speed: 0, height: 1.2, scale: 1, range: 36, pref: 0, xp: 60, machine: true, resist: 0.3, name: 'Сторожевая турель' },
};

const W = (id: string, o: Partial<WeaponStats>): WeaponStats => ({ ...ITEMS[id].weapon!, ...o });
const EW = {
  raiderPistol: W('pistol_r9', { dmg: 10, rpm: 150, spread: 1.8 }),
  raiderCarbine: W('carbine_bee', { dmg: 7, rpm: 260, auto: false, spread: 2.4 }),
  drone: W('plasma_em', { dmg: 9, vel: 85, rpm: 70, spread: 1.6, color: 0x66ffaa }),
  heavy: W('lmg_katok', { dmg: 6, rpm: 480, spread: 3.2, color: 0xff6a2a }),
  turret: W('carbine_bee', { dmg: 5, rpm: 360, spread: 1.4, vel: 650 }),
  companion: W('carbine_bee', { dmg: 15, rpm: 420, spread: 1.5 }),
  npc: W('pistol_r9', { dmg: 10, rpm: 140, spread: 2.5 }),
};

const strHash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const angDiff = (a: number, b: number) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

export interface ActorOpts { id: string; name?: string; type: AType; x: number; z: number; y?: number; spec?: NpcSpec; patrol?: number }
export type Part = 'head' | 'torso' | 'arm' | 'legs';

export class Actor {
  id: string; name: string; type: AType; st: TStat; role = ''; spec?: NpcSpec;
  hp: number; maxHp: number; dead = false; downed = 0; angry = false; provoked = false; disabled = false;
  body: RAPIER.RigidBody; collider: RAPIER.Collider; outer = new THREE.Group(); inner = new THREE.Group();
  parts: { legL?: THREE.Object3D; legR?: THREE.Object3D; armL?: THREE.Object3D; armR?: THREE.Object3D; head?: THREE.Object3D; eye?: THREE.MeshBasicMaterial } = {};
  r: number; halfH: number; height: number;
  home = V(); patrol = 8; yaw = Math.random() * 6.28; moving = 0; animT = 0;
  state = 'idle'; stateT = 0; senseT = Math.random() * 0.3; wanderT = 1 + Math.random() * 3; wanderTo: THREE.Vector3 | null = null;
  lastKnown = V(); noisePos = V(); sawT = 99; tgt: { kind: string; actor?: Actor } | null = null; los = false;
  fireT = 1 + Math.random(); burst = 0; mag = 12; reloadT = 0; stun = 0; legT = 0; armT = 0; blindT = 0; hurtT = 99; coverT = 0; coverPt: THREE.Vector3 | null = null; coverCd = 0;
  strafeDir = Math.random() < 0.5 ? 1 : -1; strafeT = 1; avoidAng = 0; avoidT = 0; fleeT = 0; wpn: WeaponStats;
  prevP = V(); curP = V(); prevQ = new THREE.Quaternion(); curQ = new THREE.Quaternion();
  lootTable?: { id: string; qty: number }[];
  chunk = '';

  constructor(o: ActorOpts) {
    this.id = o.id; this.type = o.type; this.st = STATS[o.type]; this.spec = o.spec;
    this.name = o.spec?.name ?? o.name ?? this.st.name; this.role = o.spec?.role ?? '';
    this.maxHp = this.hp = this.st.hp; this.height = this.st.height; this.r = 0.32 * this.st.scale;
    this.halfH = Math.max(0.05, (this.height - 2 * this.r) / 2);
    this.patrol = o.patrol ?? (o.spec?.look.robot ? 8 : 4);
    const gy = (o.y ?? heightAt(o.x, o.z));
    const cy = o.type === 'turret' ? gy + 0.6 : gy + this.halfH + this.r + 0.15;
    this.home.set(o.x, gy, o.z);
    const rbd = o.type === 'turret' ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic().enabledRotations(false, false, false).setLinearDamping(0.3).setCanSleep(false);
    this.body = ctx.physics.world.createRigidBody(rbd.setTranslation(o.x, cy, o.z));
    const cd = o.type === 'turret' ? RAPIER.ColliderDesc.cuboid(0.45, 0.6, 0.45) : RAPIER.ColliderDesc.capsule(this.halfH, this.r).setMass(70 * Math.pow(this.st.scale, 3)).setFriction(0).setRestitution(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    this.collider = ctx.physics.world.createCollider(cd, this.body);
    ctx.physics.reg(this.collider, { type: 'actor', obj: this });
    this.wpn = o.type === 'raider' ? (strHash(o.id) % 2 ? EW.raiderCarbine : EW.raiderPistol) : (EW as any)[o.type] ?? EW.npc;
    this.mag = this.wpn.mag || 12;
    this.buildMesh(o.spec);
    anchorDetailToObject(this.outer);
    this.curP.set(o.x, cy, o.z); this.prevP.copy(this.curP);
    this.state = o.type === 'npc' ? 'idle' : o.type === 'companion' ? 'follow' : o.type === 'turret' ? 'scan' : 'patrol';
    ctx.scene.add(this.outer);
    this.render(1);
  }

  get faction(): 'hostile' | 'friendly' | 'companion' {
    if (this.type === 'companion') return 'companion';
    if (this.type === 'npc') return this.angry ? 'hostile' : 'friendly';
    return 'hostile';
  }
  get peaceful() { return this.st.machine && !!ctx.machinesFriendly && !this.provoked; }

  buildMesh(spec?: NpcSpec) {
    const t = this.type, o = this.inner;
    const robot = this.st.machine || !!spec?.look.robot;
    this.inner.position.y = -(this.halfH + this.r);
    if (t === 'turret') {
      this.inner.position.y = -0.6;
      o.add(box(mats.metal, 0.8, 0.5, 0.8, 0, 0.3, 0));
      const head = new THREE.Group(); head.position.y = 0.95; o.add(head);
      head.add(box(mats.concreteDark, 0.55, 0.38, 0.6));
      const barrel = new THREE.Mesh(geo.cyl8, mats.black); barrel.scale.set(0.05, 0.9, 0.05); barrel.rotation.x = Math.PI / 2; barrel.position.z = 0.6; head.add(barrel);
      const eye = new THREE.MeshBasicMaterial({ color: 0xff2a1a }); const e = new THREE.Mesh(geo.box, eye); e.scale.set(0.2, 0.06, 0.04); e.position.set(0, 0.08, 0.31); head.add(e);
      this.parts.head = head; this.parts.eye = eye;
      this.outer.add(o);
      return;
    }
    const cloth = new THREE.MeshStandardMaterial({ color: spec?.look.cloth ?? (t === 'raider' ? 0x4a3a2a : t === 'companion' ? 0x2f3b36 : 0x555555), roughness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: new THREE.Color(cloth.color).multiplyScalar(0.55), roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: spec?.look.skin ?? (t === 'companion' ? 0xd0a890 : 0xb08a70), roughness: 0.8 });
    const metal = t === 'heavy' ? new THREE.MeshStandardMaterial({ color: 0x4a2a24, roughness: 0.5, metalness: 0.7 }) : t === 'drone' ? new THREE.MeshStandardMaterial({ color: 0x40464a, roughness: 0.5, metalness: 0.7 }) : new THREE.MeshStandardMaterial({ color: spec?.look.cloth ?? 0x5a5a5a, roughness: 0.5, metalness: 0.7 });
    const eyeCol = t === 'heavy' ? 0xff3010 : spec?.look.robot ? 0xffb030 : 0xff4020;
    const eye = new THREE.MeshBasicMaterial({ color: eyeCol }); this.parts.eye = eye;
    const mk = (m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => box(m, sx, sy, sz, x, y, z);
    if (robot) {
      o.add(mk(metal, 0.56, 0.52, 0.38, 0, 1.15, 0));
      o.add(mk(mats.amber, 0.3, 0.2, 0.04, 0, 1.2, 0.2));
      const head = new THREE.Group(); head.position.y = 1.6; head.add(mk(metal, 0.3, 0.22, 0.3, 0, 0, 0));
      const e = new THREE.Mesh(geo.box, eye); e.scale.set(0.2, 0.07, 0.04); e.position.set(0, 0.02, 0.16); head.add(e);
      const ant = new THREE.Mesh(geo.cyl8, mats.black); ant.scale.set(0.01, 0.25, 0.01); ant.position.set(0.1, 0.2, 0); head.add(ant);
      o.add(head); this.parts.head = head;
      o.add(mk(mats.black, 0.4, 0.14, 0.26, 0, 0.82, 0));
      for (const s of [-1, 1]) {
        const leg = new THREE.Group(); leg.position.set(s * 0.14, 0.78, 0); leg.add(mk(mats.black, 0.1, 0.78, 0.12, 0, -0.39, 0)); o.add(leg);
        if (s < 0) this.parts.legL = leg; else this.parts.legR = leg;
        const arm = new THREE.Group(); arm.position.set(s * 0.34, 1.38, 0); arm.add(mk(metal, 0.1, 0.55, 0.1, 0, -0.27, 0));
        if (s > 0) arm.add(mk(mats.black, 0.08, 0.1, 0.45, 0, -0.55, 0.2));
        o.add(arm);
        if (s < 0) this.parts.armL = arm; else this.parts.armR = arm;
      }
      if (t === 'heavy') { o.add(mk(metal, 0.9, 0.2, 0.5, 0, 1.5, 0)); }
    } else {
      o.add(mk(dark, 0.36, 0.2, 0.22, 0, 0.82, 0));
      o.add(mk(cloth, 0.44, 0.6, 0.24, 0, 1.18, 0));
      const head = new THREE.Group(); head.position.y = 1.62; head.add(mk(skin, 0.22, 0.24, 0.22, 0, 0, 0)); head.add(mk(dark, 0.25, 0.09, 0.25, 0, 0.12, 0));
      o.add(head); this.parts.head = head;
      for (const s of [-1, 1]) {
        const leg = new THREE.Group(); leg.position.set(s * 0.1, 0.78, 0); leg.add(mk(dark, 0.16, 0.76, 0.18, 0, -0.38, 0)); o.add(leg);
        if (s < 0) this.parts.legL = leg; else this.parts.legR = leg;
        const arm = new THREE.Group(); arm.position.set(s * 0.28, 1.4, 0); arm.add(mk(cloth, 0.12, 0.56, 0.14, 0, -0.27, 0)); arm.add(mk(skin, 0.1, 0.1, 0.1, 0, -0.58, 0));
        if (s > 0 && (t === 'raider' || t === 'companion')) arm.add(mk(mats.black, 0.07, 0.1, 0.42, 0, -0.58, 0.2));
        o.add(arm);
        if (s < 0) this.parts.armL = arm; else this.parts.armR = arm;
      }
    }
    o.scale.setScalar(this.st.scale);
    o.position.y = -(this.halfH + this.r);
    this.outer.add(o);
  }

  center() { return this.curP; }
  feetY() { return this.curP.y - (this.halfH + this.r); }
  eyePos() { return V(this.curP.x, this.type === 'turret' ? this.curP.y + 0.4 : this.feetY() + this.height * 0.92, this.curP.z); }
  chestPos() { return V(this.curP.x, this.type === 'turret' ? this.curP.y + 0.3 : this.feetY() + this.height * 0.62, this.curP.z); }
  partAt(p: THREE.Vector3): Part {
    if (this.dead || this.type === 'turret') return 'torso';
    const rel = (p.y - this.feetY()) / this.height;
    const lat = Math.hypot(p.x - this.curP.x, p.z - this.curP.z);
    if (rel > 0.84) return 'head';
    if (rel < 0.45) return 'legs';
    if (lat > this.r * 0.75) return 'arm';
    return 'torso';
  }

  snap() { this.prevP.copy(this.curP); this.prevQ.copy(this.curQ); }
  read() {
    const t = this.body.translation(), r = this.body.rotation();
    this.curP.set(t.x, t.y, t.z); this.curQ.set(r.x, r.y, r.z, r.w);
  }
  render(a: number) {
    this.outer.position.lerpVectors(this.prevP, this.curP, a);
    if (this.dead && this.type !== 'turret') this.outer.quaternion.slerpQuaternions(this.prevQ, this.curQ, a);
    else if (this.type !== 'turret') this.outer.rotation.y = this.yaw;
    if (this.downed > 0) { this.inner.rotation.x = -1.45; }
    else this.inner.rotation.x = 0;
    // анимация конечностей
    if (!this.dead) {
      const sp = this.moving;
      this.animT += sp * 0.018;
      const sw = Math.sin(this.animT * 6) * Math.min(1, sp / 2.5) * 0.8;
      if (this.parts.legL) this.parts.legL.rotation.x = sw;
      if (this.parts.legR) this.parts.legR.rotation.x = -sw;
      const aim = (this.state === 'combat' && this.los) || (this.type === 'companion' && this.los);
      if (this.parts.armL) this.parts.armL.rotation.x = -sw * 0.8;
      if (this.parts.armR) this.parts.armR.rotation.x = aim ? -1.45 : sw * 0.8;
    }
  }

  // ---------- Урон ----------
  damage(amount: number, part: Part, src: string, dir?: THREE.Vector3) {
    if (this.dead || (this.type === 'companion' && this.downed > 0)) return;
    let mul = part === 'head' ? 2.4 : part === 'torso' ? 1 : 0.8;
    if (src === 'player') {
      if (part === 'head' && ctx.hasPerk?.('sniper')) mul *= 1.5;
      if (this.st.machine && ctx.hasPerk?.('robotics')) mul *= 1.3;
      if (Math.random() < ctx.critChance?.()) { mul *= 1.8; ctx.notify?.('Критическое попадание!', 'good'); }
    }
    if (part === 'head' && this.st.machine) mul = 1.6;
    const dealt = amount * mul;
    this.hp -= dealt; this.hurtT = 0;
    if (part === 'head') { if (this.st.machine) this.blindT = 6; else this.stun = 0.35; }
    if (part === 'arm') this.armT = 10;
    if (part === 'legs') this.legT = 10;
    const pos = this.chestPos();
    ctx.fx.emit(pos, this.st.machine ? 0xffaa44 : 0xaa1818, this.st.machine ? 10 : 8, 3.5, 0.5, 9, dir);
    if (src === 'player' && ctx.audio?.impact) {
      // звук попадания по материалу цели: попадание в голову, по броне, по машине, по мясу
      const resist = this.st.resist;
      ctx.audio.impact(part === 'head' ? 'headshot' : this.st.machine ? 'metal' : resist > 0.25 ? 'armor' : 'flesh');
    } else {
      ctx.audio?.hit(pos, this.st.machine);
    }
    if (src === 'player') {
      const kind = this.hp <= 0 ? 'kill' : part === 'head' ? 'head' : this.st.resist > 0.25 && !this.st.machine ? 'armor' : 'hit';
      ctx.hitMark?.(part === 'head' || dealt > 60 || this.hp <= 0, kind, dealt > 60);
      if (part === 'head' && this.hp <= 0) runStats.headshots++;
      ctx.engine?.hitStopFor?.(this.hp <= 0 ? 'kill' : part === 'head' ? 'head' : 'body');
      if (this.faction === 'friendly') ctx.onCrime?.(this, this.hp <= 0);
      if (this.st.machine) this.provoked = true;
    }
    if (this.hp <= 0 && this.type !== 'companion') { this.die(dir, src); return; }
    if (this.type === 'companion' && this.hp <= 0) { this.downed = 35; this.hp = 1; ctx.notify?.('Мира ранена и выбыла из боя', 'bad'); return; }
    if (this.faction === 'hostile' && (this.state === 'patrol' || this.state === 'investigate' || this.state === 'search')) {
      this.state = 'combat'; this.lastKnown.copy(ctx.player.eye);
    }
    if (this.faction === 'friendly' && src === 'player') {
      if (this.role === 'Охрана') this.angry = true; else { this.state = 'flee'; this.fleeT = 12; }
    }
  }

  push(impulse: THREE.Vector3, stun = 0.7) {
    if (this.type === 'turret') return;
    this.body.applyImpulse({ x: impulse.x, y: impulse.y, z: impulse.z }, true);
    this.stun = Math.max(this.stun, stun);
  }

  die(dir?: THREE.Vector3, src = '') {
    if (this.dead) return;
    this.dead = true; this.state = 'dead';
    this.collider.setFriction(0.8);
    if (this.type !== 'turret') {
      this.body.setEnabledRotations(true, true, true, true);
      this.body.setAngularDamping(2.0); this.body.setLinearDamping(0.6);
      const d = dir ?? V(0, 0, 0);
      this.body.applyImpulse({ x: d.x * 40, y: 25, z: d.z * 40 }, true);
      this.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * 30, y: 0, z: (Math.random() - 0.5) * 30 }, true);
    } else ctx.fx.emit(this.curP, 0xff8844, 30, 5, 1.2);
    if (this.parts.eye) this.parts.eye.color.set(0x111111);
    ctx.ws.dead[this.id] = true;
    ctx.onActorDeath?.(this, src);
  }

  makeLoot(): { id: string; qty: number }[] {
    if (this.lootTable) return this.lootTable;
    const rng = mulberry32(strHash(this.id));
    let items: { id: string; qty: number }[] = [];
    if (this.type === 'raider') { items = lootFor(rng, 1); if (rng() < 0.5) items.push({ id: this.wpn === EW.raiderCarbine ? 'ammo_545' : 'ammo_9mm', qty: 8 + Math.floor(rng() * 10) }); if (rng() < 0.15) items.push({ id: 'pistol_r9', qty: 1 }); }
    else if (this.st.machine) items = [{ id: 'scrap_metal', qty: 2 + Math.floor(rng() * 4) }, { id: 'wire', qty: 1 + Math.floor(rng() * 3) }, ...(rng() < 0.4 ? [{ id: 'circuit', qty: 1 }] : []), ...(rng() < 0.2 ? [{ id: 'energy_cell', qty: 4 }] : []), ...(this.type === 'heavy' ? [{ id: 'power_core', qty: 1 }] : [])];
    else items = [{ id: 'credits', qty: 5 + Math.floor(rng() * 25) }];
    this.lootTable = items;
    return items;
  }

  // ---------- Движение ----------
  moveDir(dx: number, dz: number, speed: number, dt: number, accel = 24) {
    if (this.stun > 0 || this.dead) return;
    const v = this.body.linvel();
    const len = Math.hypot(dx, dz);
    const sp = speed * (this.legT > 0 ? 0.45 : 1);
    const tx = len > 1e-3 ? (dx / len) * sp : 0, tz = len > 1e-3 ? (dz / len) * sp : 0;
    const ddx = tx - v.x, ddz = tz - v.z, dl = Math.hypot(ddx, ddz), md = accel * dt;
    const k = dl > md ? md / dl : 1;
    this.body.setLinvel({ x: v.x + ddx * k, y: v.y, z: v.z + ddz * k }, true);
    this.moving = len > 1e-3 ? Math.hypot(v.x, v.z) : Math.hypot(v.x, v.z) * 0.5;
    if (len > 1e-3 && !this.faceOverride) this.faceYaw(Math.atan2(dx, dz), dt);
  }
  faceOverride = false;
  faceYaw(target: number, dt: number) { this.yaw += angDiff(this.yaw, target) * Math.min(1, dt * 9); }
  faceTo(p: THREE.Vector3, dt: number) { this.faceYaw(Math.atan2(p.x - this.curP.x, p.z - this.curP.z), dt); }

  steer(dx: number, dz: number, dt: number): [number, number] {
    this.avoidT -= dt;
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) return [0, 0];
    const nx = dx / len, nz = dz / len;
    if (this.avoidT <= 0) {
      this.avoidT = 0.2;
      const o = V(this.curP.x, this.feetY() + 0.6, this.curP.z);
      const test = (a: number) => {
        const c = Math.cos(a), s = Math.sin(a);
        const d = V(nx * c - nz * s, 0, nx * s + nz * c);
        const h = ctx.physics.cast(o, d, 1.6, this.collider);
        return !h || h.ref?.type === 'prop' && h.ref.obj.mass < 40;
      };
      this.avoidAng = 0;
      if (!test(0)) for (const a of [0.7, -0.7, 1.4, -1.4, 2.2, -2.2]) if (test(a)) { this.avoidAng = a; break; }
    }
    const c = Math.cos(this.avoidAng), s = Math.sin(this.avoidAng);
    return [nx * c - nz * s, nx * s + nz * c];
  }

  goTo(p: THREE.Vector3, speed: number, dt: number, stopDist = 0.8) {
    const dx = p.x - this.curP.x, dz = p.z - this.curP.z;
    if (Math.hypot(dx, dz) < stopDist) { this.moveDir(0, 0, 0, dt); return true; }
    const [sx, sz] = this.steer(dx, dz, dt);
    this.moveDir(sx, sz, speed, dt);
    return false;
  }

  // ---------- ИИ ----------
  update(dt: number, now: number) {
    if (this.dead) return;
    this.hurtT += dt; this.stun = Math.max(0, this.stun - dt); this.legT = Math.max(0, this.legT - dt); this.armT = Math.max(0, this.armT - dt); this.blindT = Math.max(0, this.blindT - dt);
    this.fireT -= dt; this.coverCd -= dt; this.stateT += dt;
    if (this.parts.eye && this.type !== 'npc' && !this.dead) this.parts.eye.color.set(this.disabled || this.blindT > 0 ? 0x221111 : this.state === 'combat' ? 0xff2010 : 0xffa020);
    if (this.type === 'turret') return this.updateTurret(dt);
    if (this.disabled) { this.moveDir(0, 0, 0, dt); return; }
    if (this.type === 'npc') {
      if (this.faction === 'hostile') return this.updateHostile(dt);
      return this.updateNpc(dt);
    }
    if (this.type === 'companion') return this.updateCompanion(dt, now);
    if (this.peaceful) return this.updateNpcLike(dt, 8);
    this.updateHostile(dt);
  }

  updateNpc(dt: number) {
    const night = ctx.hour >= 22 || ctx.hour < 6;
    if (ctx.talkingTo === this.id) { this.moveDir(0, 0, 0, dt); this.faceTo(ctx.player.pos, dt); return; }
    if (this.state === 'flee') {
      this.fleeT -= dt;
      this.moveDir(this.curP.x - ctx.player.pos.x, this.curP.z - ctx.player.pos.z, 4.2, dt);
      if (this.fleeT <= 0) this.state = 'idle';
      return;
    }
    if (this.role === 'Охрана' || (night && !this.spec?.look.robot)) { this.moveDir(0, 0, 0, dt); if (this.role === 'Охрана' && ctx.player.pos.distanceTo(this.curP) < 6) this.faceTo(ctx.player.pos, dt); return; }
    this.updateNpcLike(dt, this.spec?.look.robot ? 9 : this.patrol);
  }
  updateNpcLike(dt: number, radius: number) {
    this.wanderT -= dt;
    if (!this.wanderTo) {
      this.moveDir(0, 0, 0, dt);
      if (this.wanderT <= 0) {
        const a = Math.random() * 6.28, d = Math.random() * radius;
        this.wanderTo = V(this.home.x + Math.cos(a) * d, 0, this.home.z + Math.sin(a) * d);
        this.wanderT = 6 + Math.random() * 6;
      }
    } else if (this.goTo(this.wanderTo, 1.3, dt, 0.8) || this.wanderT <= 0) { this.wanderTo = null; this.wanderT = 2 + Math.random() * 6; }
  }

  /**
   * Публикует «осведомлённость» врага для HUD-индикатора скрытности:
   * 0 — не подозревает, 1 — вот-вот обнаружит. Дальность видимости врага (detectRange)
   * используется как верхняя граница, поэтому индикатор честно отражает математику стелса.
   */
  publishAwareness() {
    if (this.dead || this.type === 'turret' || this.type === 'companion' || this.faction !== 'hostile') return;
    const d = this.curP.distanceTo(ctx.player.pos);
    const range = this.detectRange('player');
    let a = 0;
    if (this.los) a = 1;
    else if (this.state === 'combat') a = 1;
    else if (this.state === 'investigate' || this.state === 'search') a = 0.5;
    else if (d < range) a = 0.35 * (1 - d / Math.max(1, range)) + 0.1;
    else if (d < range * 1.6) a = 0.08;
    const prev = ctx.awareness ?? 0;
    // берём максимум по всем врагам: индикатор гаснет, когда рядом никого нет
    ctx.awareness = a > prev ? a : Math.max(a, prev * 0.94);
  }

  detectRange(kind: string): number {
    if (kind === 'companion') return 24;
    const p = ctx.player;
    let r = 30 * (1 - p.stealth / 200);
    if (p.crouch) r *= ctx.hasPerk?.('ghost') ? 0.3 : 0.55;
    if (p.sprint) r *= 1.35;
    if (p.speed < 0.5) r *= 0.7;
    r *= 1 - 0.45 * ctx.night;
    if (p.flashlight && ctx.night > 0.3) r *= 1.5;
    if (this.st.machine) r *= 1.15;
    return r;
  }

  sense() {
    const targets: { kind: string; eye: THREE.Vector3; actor?: Actor; ref: any }[] = [];
    if (this.faction === 'hostile') {
      if (ctx.player.alive) targets.push({ kind: 'player', eye: ctx.player.eye, ref: 'player' });
      if (!this.angry && ctx.companion && !ctx.companion.dead && ctx.companion.downed <= 0) targets.push({ kind: 'companion', eye: ctx.companion.eyePos(), actor: ctx.companion, ref: ctx.companion });
    }
    const my = this.eyePos();
    const fwd = V(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let found: typeof targets[0] | null = null;
    this.los = false;
    for (const t of targets) {
      const d = my.distanceTo(t.eye);
      const range = this.detectRange(t.kind) * (this.state === 'combat' ? 1.7 : 1);
      if (d > range || this.blindT > 0) continue;
      const dir = t.eye.clone().sub(my).normalize();
      if (this.state !== 'combat' && d > 7 && fwd.x * dir.x + fwd.z * dir.z < 0.38 && this.type !== 'turret') continue;
      const hit = ctx.physics.cast(my, dir, d, this.collider);
      const ok = !hit || hit.toi > d - 0.4 || (t.kind === 'player' && hit.ref?.type === 'player') || (t.actor && hit.ref?.type === 'actor' && hit.ref.obj === t.actor);
      if (ok) { found = t; break; }
    }
    if (found) {
      this.los = true; this.sawT = 0;
      this.tgt = { kind: found.kind, actor: found.actor };
      this.lastKnown.copy(found.eye);
      if (this.state !== 'combat') {
        this.state = 'combat'; this.stateT = 0;
        ctx.alertAllies?.(this);
        ctx.audio?.alert?.(this.curP);
      }
    }
  }

  updateHostile(dt: number) {
    this.senseT -= dt;
    if (this.senseT <= 0) { this.senseT = 0.2 + Math.random() * 0.1; this.sense(); this.publishAwareness(); }
    if (!this.los) this.sawT += dt;
    const speed = this.st.speed;
    switch (this.state) {
      case 'patrol': {
        this.wanderT -= dt;
        if (!this.wanderTo) {
          this.moveDir(0, 0, 0, dt);
          if (this.wanderT <= 0) { const a = Math.random() * 6.28, d = 3 + Math.random() * this.patrol; this.wanderTo = V(this.home.x + Math.cos(a) * d, 0, this.home.z + Math.sin(a) * d); this.wanderT = 12; }
        } else if (this.goTo(this.wanderTo, speed * 0.4, dt, 1) || this.wanderT <= 0) { this.wanderTo = null; this.wanderT = 2 + Math.random() * 5; }
        break;
      }
      case 'investigate': {
        if (this.goTo(this.noisePos, speed * 0.75, dt, 2) || this.stateT > 10) { this.state = 'search'; this.stateT = 0; }
        break;
      }
      case 'search': {
        this.moveDir(0, 0, 0, dt);
        this.yaw += dt * 1.1;
        if (this.stateT > 5) { this.state = 'patrol'; this.stateT = 0; this.wanderTo = null; }
        break;
      }
      case 'combat': this.combat(dt); break;
    }
  }

  combat(dt: number) {
    const tgtPos = this.lastKnown;
    const my = this.curP;
    const dx = tgtPos.x - my.x, dz = tgtPos.z - my.z, dist = Math.hypot(dx, dz);
    const st = this.st;
    if (this.sawT > 7) { this.state = 'search'; this.stateT = 0; this.tgt = null; return; }
    this.faceOverride = this.los;
    if (this.los) this.faceTo(tgtPos, dt);
    this.coverT -= dt; this.strafeT -= dt;
    if (this.strafeT <= 0) { this.strafeDir *= -1; this.strafeT = 1.2 + Math.random() * 2; }
    // Utility-оценки действий
    const fleeScore = this.type === 'raider' || this.angry ? (1 - this.hp / this.maxHp) * 1.6 - 0.35 : -1;
    const coverScore = this.type === 'raider' && this.hurtT < 1.8 && this.coverCd <= 0 ? 0.8 : 0;
    const advScore = !this.los ? 1 : dist > st.pref + 4 ? 0.7 : 0;
    const retreatScore = this.los && dist < 5 && this.type !== 'heavy' ? 0.8 : 0;
    const best = Math.max(fleeScore, coverScore, advScore, retreatScore);
    if (best === fleeScore && fleeScore > 0.15) {
      this.moveDir(-dx, -dz, st.speed * 1.05, dt);
      if (this.hp / this.maxHp < 0.12 && Math.random() < 0.002) ctx.notify?.(`${this.name} бежит с поля боя`, 'info');
    } else if (this.coverT > 0 && this.coverPt) {
      if (this.goTo(this.coverPt, st.speed, dt, 0.7)) { this.moveDir(0, 0, 0, dt); }
    } else if (best === coverScore && coverScore > 0) {
      this.coverCd = 4; this.findCover();
    } else if (best === advScore && advScore > 0) {
      const dst = this.los ? tgtPos : this.lastKnown;
      this.goTo(dst, st.speed, dt, st.pref);
    } else if (best === retreatScore) {
      this.moveDir(-dx, -dz, st.speed * 0.8, dt);
    } else if (this.los && this.type !== 'heavy') {
      this.moveDir(-dz * this.strafeDir, dx * this.strafeDir, st.speed * 0.5, dt);
    } else this.moveDir(0, 0, 0, dt);
    // Стрельба
    if (this.los && dist < st.range + 4 && this.reloadT <= 0 && this.blindT <= 0) {
      if (this.mag <= 0) { this.reloadT = 2.2; this.mag = this.wpn.mag || 12; }
      else if (this.fireT <= 0) this.shoot(tgtPos);
    }
    this.reloadT -= dt;
  }

  findCover() {
    const t = this.lastKnown; const best: { p: THREE.Vector3; d: number } | null = null as any; let bestC: { p: THREE.Vector3; d: number } | null = best;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283 + Math.random() * 0.4, d = 4 + Math.random() * 6;
      const p = V(this.curP.x + Math.cos(a) * d, this.curP.y, this.curP.z + Math.sin(a) * d);
      const from = V(t.x, t.y, t.z), to = V(p.x, this.feetY() + 1.0, p.z);
      const dir = to.clone().sub(from); const L = dir.length(); dir.normalize();
      const hit = ctx.physics.cast(from, dir, L - 0.3);
      if (hit && hit.ref?.type !== 'actor' && hit.ref?.type !== 'player') { if (!bestC || d < bestC.d) bestC = { p, d }; }
    }
    if (bestC) { this.coverPt = bestC.p; this.coverT = 3.5; }
  }

  shoot(at: THREE.Vector3) {
    const w = this.wpn;
    const origin = this.eyePos(); origin.y -= 0.25;
    const aim = at.clone(); aim.y -= 0.35;
    const dir = aim.sub(origin);
    const dist = dir.length(); dir.normalize();
    const spread = (w.spread + dist * 0.04 + (this.armT > 0 ? 2.5 : 0) + (this.hp < this.maxHp * 0.4 ? 0.8 : 0)) * (Math.PI / 180);
    const perp1 = V(-dir.z, 0, dir.x).normalize(), perp2 = dir.clone().cross(perp1).normalize();
    const r1 = (Math.random() - 0.5) * 2 * spread, r2 = (Math.random() - 0.5) * 2 * spread;
    dir.addScaledVector(perp1, r1).addScaledVector(perp2, r2).normalize();
    ctx.fireProjectile({ origin: origin.addScaledVector(dir, 0.6), dir, w, owner: this.type === 'companion' ? 'companion' : 'enemy', actor: this, dmgMul: 1 });
    this.mag--;
    const rate = 60 / w.rpm;
    if (this.type === 'heavy') { this.burst++; if (this.burst >= 10) { this.burst = 0; this.fireT = 1.6; } else this.fireT = rate; }
    else if (this.type === 'drone') this.fireT = rate + 0.35 + Math.random() * 0.8;
    else this.fireT = rate + Math.random() * 0.35;
  }

  updateTurret(dt: number) {
    const off = this.disabled || ctx.turretsOff;
    if (off) { if (this.parts.eye) this.parts.eye.color.set(0x221111); return; }
    this.senseT -= dt;
    if (this.senseT <= 0) { this.senseT = 0.25; this.state = 'scan'; this.sense(); this.state = this.los ? 'combat' : 'scan'; this.publishAwareness(); }
    const head = this.parts.head!;
    if (this.los) {
      const t = this.lastKnown, my = this.curP;
      const want = Math.atan2(t.x - my.x, t.z - my.z);
      const cur = head.rotation.y;
      const d = angDiff(cur, want);
      head.rotation.y += Math.sign(d) * Math.min(Math.abs(d), 3.2 * dt);
      if (Math.abs(d) < 0.25 && this.fireT <= 0) {
        const w = this.wpn;
        const o = V(my.x + Math.sin(head.rotation.y) * 0.9, my.y + 0.55, my.z + Math.cos(head.rotation.y) * 0.9);
        const dir = t.clone().sub(o); dir.y -= 0.4; dir.normalize();
        const sp = (w.spread + 0.6) * Math.PI / 180;
        dir.x += (Math.random() - 0.5) * sp; dir.y += (Math.random() - 0.5) * sp; dir.z += (Math.random() - 0.5) * sp; dir.normalize();
        ctx.fireProjectile({ origin: o, dir, w, owner: 'enemy', actor: this, dmgMul: 1 });
        this.burst++;
        if (this.burst >= 6) { this.burst = 0; this.fireT = 1.5; } else this.fireT = 60 / w.rpm;
      }
    } else head.rotation.y += Math.sin(performance.now() * 0.0007 + this.home.x) * 0.4 * dt;
  }

  updateCompanion(dt: number, now: number) {
    if (this.downed > 0) {
      this.downed -= dt; this.moveDir(0, 0, 0, dt);
      if (this.downed <= 0) { this.hp = this.maxHp * 0.4; ctx.notify?.('Мира пришла в себя', 'good'); }
      return;
    }
    const pl = ctx.player;
    const dToPl = this.curP.distanceTo(pl.pos);
    if (dToPl > 45) { this.teleport(pl.pos, pl.fwd); return; }
    this.senseT -= dt;
    let enemy: Actor | null = null;
    if (this.senseT <= 0) {
      this.senseT = 0.3;
      let bd = 40;
      const my = this.eyePos();
      for (const a of ctx.actors as Set<Actor>) {
        if (a.dead || a.faction !== 'hostile' || a.disabled || a.peaceful) continue;
        if (a.type === 'turret' && (ctx.turretsOff || a.disabled)) continue;
        const d = a.curP.distanceTo(this.curP);
        if (d > bd) continue;
        const dir = a.chestPos().sub(my); const L = dir.length(); dir.normalize();
        const h = ctx.physics.cast(my, dir, L, this.collider);
        if (!h || (h.ref?.type === 'actor' && h.ref.obj === a)) { bd = d; enemy = a; }
      }
      this.tgt = enemy ? { kind: 'enemy', actor: enemy } : null;
      this.los = !!enemy;
    }
    const tg = this.tgt?.actor;
    if (tg && !tg.dead && this.los) {
      const tp = tg.chestPos();
      const d = Math.hypot(tp.x - this.curP.x, tp.z - this.curP.z);
      this.faceOverride = true; this.faceTo(tp, dt);
      if (d > 14) this.goTo(tp, 4.5, dt, 12);
      else if (d < 6) this.moveDir(this.curP.x - tp.x, this.curP.z - tp.z, 3, dt);
      else this.moveDir(0, 0, 0, dt);
      if (this.reloadT > 0) this.reloadT -= dt;
      else if (this.mag <= 0) { this.reloadT = 2; this.mag = 30; }
      else if (this.fireT <= 0) this.shoot(tp);
      return;
    }
    this.faceOverride = false;
    // следование
    const back = pl.fwd.clone().multiplyScalar(-2.4); const side = V(-pl.fwd.z, 0, pl.fwd.x).multiplyScalar(1.4);
    const want = pl.pos.clone().add(back).add(side);
    const sp = dToPl > 12 ? 6 : dToPl > 5 ? 4.2 : 2.2;
    if (dToPl > 3.2) this.goTo(want, sp, dt, 1.2); else { this.moveDir(0, 0, 0, dt); }
    void now;
  }

  teleport(near: THREE.Vector3, fwd: THREE.Vector3) {
    const x = near.x - fwd.x * 3, z = near.z - fwd.z * 3;
    this.body.setTranslation({ x, y: heightAt(x, z) + this.halfH + this.r + 0.4, z }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.curP.set(x, heightAt(x, z) + this.halfH + this.r + 0.4, z); this.prevP.copy(this.curP);
  }

  disposed = false;
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    ctx.physics.removeBody(this.body);
    ctx.scene.remove(this.outer);
  }
}
