import * as THREE from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { ctx } from './ctx';
import { useGame } from './store';
import { geo } from './gfx';
import type { WeaponStats } from './data';
import type { Actor } from './actor';
import type { Prop } from './entities';
import type { Engine } from './engine';

interface Proj { p: THREE.Vector3; v: THREE.Vector3; w: WeaponStats; owner: 'player' | 'enemy' | 'companion'; actor?: Actor; dmg: number; life: number; mesh: THREE.Mesh; excl?: Collider; len: number }
export interface FireOpts { origin: THREE.Vector3; dir: THREE.Vector3; w: WeaponStats; owner: 'player' | 'enemy' | 'companion'; actor?: Actor; dmgMul?: number }

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Combat {
  projs: Proj[] = [];
  free: THREE.Mesh[] = [];
  pending: { t: number; prop: Prop; src: string }[] = [];
  flashes: { mesh: THREE.Mesh; t: number; dur: number; R: number }[] = [];
  light: THREE.PointLight;
  shake = 0;
  lastCrime = 0;
  constructor(private e: Engine) {
    this.light = new THREE.PointLight(0xffa050, 0, 40, 2);
    ctx.scene.add(this.light);
    for (let i = 0; i < 90; i++) {
      const m = new THREE.Mesh(geo.box, new THREE.MeshBasicMaterial({ color: 0xffd080 }));
      m.visible = false; m.frustumCulled = false; ctx.scene.add(m); this.free.push(m);
    }
    ctx.fireProjectile = (o: FireOpts) => this.fire(o);
    ctx.scheduleExplosion = (p: Prop, src: string) => this.pending.push({ t: 0.12 + Math.random() * 0.1, prop: p, src });
    ctx.onActorDeath = (a: Actor, src: string) => this.onActorDeath(a, src);
    ctx.onCrime = (a: Actor, killed: boolean) => this.onCrime(a, killed);
    ctx.noise = (p: THREE.Vector3, r: number) => this.noise(p, r);
    ctx.alertAllies = (a: Actor) => {
      for (const o of ctx.actors as Set<Actor>) {
        if (o === a || o.dead || o.faction !== 'hostile' || o.disabled || o.peaceful || o.type === 'turret') continue;
        if (o.curP.distanceTo(a.curP) < 38 && (o.state === 'patrol' || o.state === 'search' || o.state === 'investigate')) { o.state = 'investigate'; o.stateT = 0; o.noisePos.copy(a.lastKnown); }
      }
    };
  }
  reset() {
    for (const p of this.projs) { p.mesh.visible = false; this.free.push(p.mesh); }
    this.projs = []; this.pending = [];
    for (const f of this.flashes) ctx.scene.remove(f.mesh);
    this.flashes = [];
  }

  fire(o: FireOpts) {
    const m = this.free.pop();
    if (!m) return;
    const w = o.w;
    const mat = m.material as THREE.MeshBasicMaterial;
    mat.color.set(w.color ?? (o.owner === 'player' ? 0xffe0a0 : 0xff9050));
    const speed = w.vel * (1 + (Math.random() - 0.5) * 0.02);
    const excl = o.owner === 'player' ? this.e.playerCol : o.actor?.collider;
    m.visible = true;
    const len = w.energy ? 1.4 : 2.2;
    m.scale.set(w.energy ? 0.09 : 0.03, w.energy ? 0.09 : 0.03, len);
    this.projs.push({ p: o.origin.clone(), v: o.dir.clone().multiplyScalar(speed), w, owner: o.owner, actor: o.actor, dmg: w.dmg * (o.dmgMul ?? 1), life: 5, mesh: m, excl, len });
    if (o.owner !== 'player') ctx.audio?.shot(o.origin, w.snd, !!w.energy);
    ctx.noise(o.origin, 55 * w.snd);
  }

  step(h: number) {
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const pr = this.projs[i];
      pr.v.y -= 9.81 * pr.w.grav * h;
      const speed = pr.v.length();
      if (pr.w.drag > 0) pr.v.multiplyScalar(Math.max(0, 1 - pr.w.drag * speed * h));
      const dist = pr.v.length() * h;
      const dir = pr.v.clone().normalize();
      const hit = ctx.physics.cast(pr.p, dir, dist, pr.excl);
      if (hit) { this.impact(pr, hit, dir); this.kill(i); continue; }
      pr.p.addScaledVector(pr.v, h);
      pr.life -= h;
      if (pr.life <= 0 || pr.p.y < -400) this.kill(i);
    }
  }
  kill(i: number) { const pr = this.projs[i]; pr.mesh.visible = false; this.free.push(pr.mesh); this.projs.splice(i, 1); }

  updateVisual() {
    for (const pr of this.projs) {
      const d = pr.v.clone().normalize();
      pr.mesh.position.copy(pr.p).addScaledVector(d, -pr.len * 0.4);
      pr.mesh.quaternion.setFromUnitVectors(V(0, 0, 1), d);
    }
  }

  impact(pr: Proj, hit: { point: THREE.Vector3; normal: THREE.Vector3; ref?: any }, dir: THREE.Vector3) {
    const ref = hit.ref, pt = hit.point, w = pr.w;
    const speed = pr.v.length();
    const mom = dir.clone().multiplyScalar(w.bm * speed);
    let color = 0xbbaa88, n = 6;
    if (ref?.type === 'actor') {
      const a: Actor = ref.obj;
      const ok = (pr.owner === 'player' && a.faction !== 'companion') || (pr.owner === 'enemy' && (a.faction === 'companion')) || (pr.owner === 'companion' && a.faction === 'hostile');
      if (ok) {
        const base = pr.dmg * (1 - Math.min(0.85, Math.max(0, a.st.resist - w.pen)));
        a.damage(base, a.partAt(pt), pr.owner, dir);
        if (a.type !== 'turret') a.body.applyImpulseAtPoint({ x: mom.x, y: mom.y, z: mom.z }, { x: pt.x, y: pt.y, z: pt.z }, true);
      }
      color = 0; n = 0;
    } else if (ref?.type === 'player') {
      if (pr.owner !== 'player') this.e.damagePlayer(pr.dmg, pr.owner, pt);
      color = 0; n = 0;
    } else if (ref?.type === 'prop') {
      const p: Prop = ref.obj;
      p.body.applyImpulseAtPoint({ x: mom.x, y: mom.y, z: mom.z }, { x: pt.x, y: pt.y, z: pt.z }, true);
      p.damage(pr.dmg * 0.7, pr.owner);
      color = 0xffcc66; n = 8;
    } else if (ref?.type === 'door') {
      ref.obj.damage(pr.dmg * (ref.obj.kind === 'weak' ? 0.8 : 0.1));
      color = 0xffcc66; n = 8;
    } else if (ref?.type === 'terrain') { color = 0x8a7a5a; n = 7; }
    else color = 0xcccccc;
    if (w.energy) { color = w.color ?? 0x66ffcc; n = 14; }
    if (n > 0) ctx.fx.emit(pt, color, n, 3.2, 0.5, 9, hit.normal);
    if (pr.owner === 'player' && ref?.type !== 'actor') ctx.audio?.thud(pt, 0.2);
  }

  noise(p: THREE.Vector3, r: number) {
    for (const a of ctx.actors as Set<Actor>) {
      if (a.dead || a.faction !== 'hostile' || a.disabled || a.peaceful || a.type === 'turret') continue;
      if (a.state === 'combat') continue;
      if (a.curP.distanceTo(p) < r) { a.state = 'investigate'; a.stateT = 0; a.noisePos.copy(p); }
    }
  }

  explode(pos: THREE.Vector3, R: number, dmg: number, imp: number, src: string) {
    const eng = ctx.hasPerk?.('engineer') && src === 'player' ? 1.35 : 1;
    dmg *= eng; imp *= eng;
    ctx.fx.emit(pos, 0xff8a30, 70, 9, 0.9, -2);
    ctx.fx.emit(pos, 0xffd080, 30, 14, 0.4, 3);
    ctx.fx.emit(pos, 0x555555, 40, 4, 2.2, -0.5);
    const mesh = new THREE.Mesh(geo.sph, new THREE.MeshBasicMaterial({ color: 0xff9a40, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.position.copy(pos); ctx.scene.add(mesh);
    this.flashes.push({ mesh, t: 0, dur: 0.45, R });
    this.light.position.copy(pos); this.light.intensity = 60;
    ctx.audio?.explosion(pos, R > 6 ? 1 : 0.8);
    const camD = ctx.camera.position.distanceTo(pos);
    this.shake = Math.max(this.shake, Math.min(1, 12 / (camD + 3)));
    ctx.noise(pos, 90);
    // пропы
    for (const p of [...ctx.props.values()] as Prop[]) {
      const d = p.curP.distanceTo(pos);
      if (d > R * 1.5) continue;
      const f = 1 - d / (R * 1.5);
      const dir = p.curP.clone().sub(pos).add(V(0, 0.5, 0)).normalize();
      p.body.applyImpulse({ x: dir.x * imp * f, y: dir.y * imp * f, z: dir.z * imp * f }, true);
      p.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * imp * f * 0.05, y: 0, z: (Math.random() - 0.5) * imp * f * 0.05 }, true);
      if (p.kind !== 'grenade') p.damage(dmg * f * f * 0.9, src);
    }
    for (const a of ctx.actors as Set<Actor>) {
      if (a.dead) continue;
      const c = a.chestPos(), d = c.distanceTo(pos);
      if (d > R) continue;
      let f = 1 - d / R; f *= f;
      const dir = c.clone().sub(pos); const L = dir.length(); dir.normalize();
      const hit = ctx.physics.cast(pos.clone().add(V(0, 0.3, 0)), dir, L);
      const blocked = hit && hit.toi < L - 0.5 && !(hit.ref?.type === 'actor' && hit.ref.obj === a);
      if (a.faction === 'companion' && src === 'player') f *= 0.2;
      a.damage(dmg * f * (blocked ? 0.25 : 1), 'torso', src === 'player' && a.faction !== 'companion' ? 'player' : 'explosion', dir);
      if (!a.dead) a.push(dir.clone().multiplyScalar(imp * f * 0.5).add(V(0, imp * f * 0.15, 0)));
    }
    for (const d of ctx.doors.values()) {
      if (d.broken) continue;
      const dd = d.base.distanceTo(pos);
      if (dd < R * 1.3) d.damage(dmg * (1 - dd / (R * 1.3)) * 1.5);
    }
    const pd = this.e.playerEye().distanceTo(pos);
    if (pd < R) {
      let f = 1 - pd / R; f *= f;
      const eye = this.e.playerEye(); const dir = eye.clone().sub(pos); const L = dir.length(); dir.normalize();
      const hit = ctx.physics.cast(pos.clone().add(V(0, 0.3, 0)), dir, L, undefined);
      const blocked = hit && hit.toi < L - 0.6 && hit.ref?.type !== 'player';
      this.e.damagePlayer(dmg * f * (blocked ? 0.25 : 1), 'explosion', pos);
      this.e.playerBody.applyImpulse({ x: dir.x * imp * f * 0.35, y: Math.max(0, dir.y) * imp * f * 0.35 + imp * f * 0.1, z: dir.z * imp * f * 0.35 }, true);
    }
  }

  step2(h: number) {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const q = this.pending[i]; q.t -= h;
      if (q.t > 0) continue;
      this.pending.splice(i, 1);
      const p = q.prop;
      if (!ctx.props.has(p.id)) continue;
      const pos = p.curP.clone();
      const grenade = p.kind === 'grenade';
      ctx.removeProp(p, true);
      this.explode(pos, grenade ? 7 : 6.5, grenade ? 150 : 170, grenade ? 800 : 650, q.src);
    }
  }

  update(dt: number) {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]; f.t += dt;
      const k = f.t / f.dur;
      if (k >= 1) { ctx.scene.remove(f.mesh); (f.mesh.material as THREE.Material).dispose(); this.flashes.splice(i, 1); continue; }
      f.mesh.scale.setScalar(0.5 + f.R * 0.55 * Math.sqrt(k));
      (f.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k);
    }
    this.light.intensity = Math.max(0, this.light.intensity - dt * 160);
    this.shake = Math.max(0, this.shake - dt * 1.4);
  }

  onActorDeath(a: Actor, src: string) {
    const G = useGame.getState();
    if (a.parts.eye) a.parts.eye.color.set(0x111111);
    const cid = 'corpse_' + a.id;
    if (!ctx.ws.containers[cid]) ctx.ws.containers[cid] = { items: a.makeLoot().map((x) => ({ ...x })), unlocked: true };
    const ch = this.e.mgr.chunks.get(a.chunk);
    const st = ctx.ws.containers[cid];
    if (a.type !== 'companion') ch?.addInter({
      id: cid, kind: 'corpse', pos: () => a.chestPos(), radius: 1.3,
      hidden: () => st.items.length === 0 && a.type === 'turret',
      label: () => (st.items.length ? `Обыскать: ${a.name} (${a.type === 'turret' || a.st.machine ? 'обломки' : 'тело'})` : `${a.name} — пусто`),
      use: () => ctx.engine.openContainer(cid, a.name, 0),
    });
    if (src === 'load') return;
    if (a.faction === 'hostile' && !a.angry) {
      if (src === 'player') { G.giveXp(a.st.xp, `уничтожен: ${a.name}`); }
      else if (src === 'companion') G.giveXp(Math.round(a.st.xp / 2), `Мира уничтожила: ${a.name}`);
      if (a.id === 'raider_r1' || a.id === 'raider_r2') G.setFlag('ruinCleared', (G.flag('ruinCleared') ?? 0) + 1);
    }
    if (a.faction === 'friendly' || a.angry) {
      if (src === 'player') { this.onCrime(a, true); }
    }
  }

  onCrime(a: Actor, killed: boolean) {
    const G = useGame.getState();
    const now = performance.now();
    if (!killed && now - this.lastCrime < 6000) return;
    this.lastCrime = now;
    if (a.type !== 'npc') return;
    if (killed) {
      G.addRep('obshchina', -25); G.addKarma(-15);
      G.notify(`Вы убили ${a.name}. Это не забудут.`, 'bad');
      if (G.companion.recruited) { useGame.setState({ companion: { ...G.companion, rel: G.companion.rel - 20 } }); G.notify('Мира: «Ты убил невиновного.»', 'bad'); }
    } else { G.addRep('obshchina', -6); G.addKarma(-4); }
    for (const o of ctx.actors as Set<Actor>) if (o.type === 'npc' && o.role === 'Охрана' && !o.dead && o.curP.distanceTo(a.curP) < 90) { o.angry = true; o.state = 'combat'; o.lastKnown.copy(ctx.player.eye); }
  }
}
