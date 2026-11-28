import * as THREE from 'three';
import { ctx } from './ctx';
import { useGame } from './store';
import { ITEMS, type WeaponStats } from './data';
import { wearPerShot, dmgFactor, jamChance } from './durability';
import { tacticalAp, apCostFor, movementSpreadFactor, FOCUS_COST, OVERWATCH_COST, FOCUS_SPREAD, FOCUS_DMG, OVERWATCH_SPREAD, OVERWATCH_DMG } from './tactics';
import { addRecoil, clearRecoil } from './recoil';
import type { Engine } from './engine';
import type { Prop } from './entities';
import type { Actor } from './actor';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const UNARMED: WeaponStats = { skill: 'unarmed', kind: 'melee', dmg: 8, vel: 6, bm: 1.0, rpm: 100, mag: 0, ammo: '', pellets: 1, spread: 0, reload: 0, ap: 2, pen: 0, auto: false, recoil: 0.2, drag: 0, grav: 0, range: 2, len: 0.3, snd: 0 };

export class Weapons {
  constructor(private e: Engine) {}

  weapon(): { id: string | null; w: WeaponStats } {
    const id = useGame.getState().equipped.weapon;
    return { id, w: id && ITEMS[id]?.weapon ? ITEMS[id].weapon! : UNARMED };
  }

  handleActions(real: number) {
    const G = useGame.getState();
    const e = this.e;
    e.fireT -= real; e.swapT -= real; e.meleeT -= real;
    e.aimT += ((e.aim && e.reloadT <= 0 ? 1 : 0) - e.aimT) * Math.min(1, real * 10);
    e.bloom = Math.max(0, e.bloom - real * 3);
    e.kick = Math.max(0, e.kick - real * 6);
    e.vmKick = Math.max(0, e.vmKick - real * 8);
    if (e.reloadT > 0) {
      e.reloadT -= real;
      if (e.reloadT <= 0) this.finishReload();
    }
    const { id, w } = this.weapon();
    const wantFire = (w.auto ? e.fireHeld : e.fireClick) && e.alive;
    e.fireClick = false;
    if (e.heldProp && e.fireHeld === true && wantFire) { e.throwHeld(); e.fireHeld = false; return; }
    if (wantFire && e.fireT <= 0 && e.swapT <= 0 && e.reloadT <= 0 && !(e.tact.on && e.tact.phase !== 'player')) {
      if (w.kind === 'gun') {
        const mag = id ? G.mags[id] ?? 0 : 0;
        const wear = id ? G.durability[id] ?? 100 : 100;
        if (wear <= 0) { e.audio.click(); G.notify('Оружие сломано — нужен ремонт на верстаке', 'bad'); e.fireT = 0.5; }
        else if (wear <= 20 && Math.random() < jamChance(wear)) { e.audio.click(); G.notify('Осечка! Оружие просит ремонта.', 'bad'); e.fireT = 0.8; }
        else if (mag <= 0) { e.audio.click(); e.fireT = 0.25; if (G.count(w.ammo) > 0) this.reload(); else if (!w.auto) G.notify('Нет патронов', 'bad'); }
        else if (this.tactCost(w.ap)) this.shootGun(id!, w);
      } else if (w.kind === 'melee') { if (this.tactCost(w.ap)) this.melee(id!, w); }
      else if (w.kind === 'thrown' && id && G.count(id) > 0) { if (this.tactCost(w.ap)) this.throwGrenade(id, w); }
    }
    const s = G.settings;
    const baseFov = s.fov, zoom = w.spread < 0.2 && w.kind === 'gun' ? 0.35 : 0.72;
    const fov = baseFov * (1 - e.aimT * (1 - zoom));
    if (Math.abs(e.camera.fov - fov) > 0.05) { e.camera.fov = fov; e.camera.updateProjectionMatrix(); }
  }

  tactCost(cost: number): boolean {
    const e = this.e;
    if (!e.tact.on) return true;
    if (e.tact.phase !== 'player') return false;
    const need = apCostFor(cost, useGame.getState().hasPerk('fast_reflex'));
    if (e.tact.ap < need) { useGame.getState().notify('Недостаточно очков действий', 'bad'); e.fireT = 0.3; return false; }
    e.tact.ap -= need; e.tact.act = 0.55;
    return true;
  }
  toggleTactical() {
    const G = useGame.getState(); const e = this.e;
    if (e.tact.on) { e.tact.on = false; G.notify('Реальное время'); return; }
    e.tact.on = true; e.tact.phase = 'player';
    e.tact.maxAp = tacticalAp(G.character.special.AGI, G.hasPerk('fast_reflex')); e.tact.ap = e.tact.maxAp; e.tact.act = 0; e.tact.focus = false; e.tact.overwatch = false;
    G.notify('Тактический режим: время идёт, пока вы действуете. Enter — закончить ход. Q — прицел (1 ОД), V — овервотч (3 ОД).', 'good');
  }
  endTurn() { const e = this.e; if (!e.tact.on || e.tact.phase !== 'player') return; e.tact.phase = 'enemy'; e.tact.enemyT = 2.6; e.tact.act = 0; e.tact.focus = false; useGame.getState().notify(e.tact.overwatch ? 'Овервотч — ждём движения врага…' : 'Ход противников…'); }
  tactFocus() {
    const e = this.e; if (!e.tact.on || e.tact.phase !== 'player') return;
    if (e.tact.focus) { useGame.getState().notify('Уже целитесь — следующий выстрел усилен', 'good'); return; }
    if (!this.tactCost(FOCUS_COST)) return;
    e.tact.focus = true; useGame.getState().notify('Прицеливание: следующий выстрел ×0.5 разброс, ×1.5 урон (1 ОД)', 'good');
  }
  tactOverwatch() {
    const e = this.e; if (!e.tact.on || e.tact.phase !== 'player') return;
    if (e.tact.overwatch) { useGame.getState().notify('Овервотч уже активен', 'good'); return; }
    if (!this.tactCost(OVERWATCH_COST)) return;
    e.tact.overwatch = true; useGame.getState().notify('Овервотч: авто-выстрел в ход врага (3 ОД)', 'good');
  }
  tryOverwatchShot() {
    const e = this.e; if (!e.tact.on || !e.tact.overwatch || e.tact.phase !== 'enemy') return;
    const G = useGame.getState(); const { id, w } = this.weapon();
    if (!id || !w || w.kind !== 'gun') return;
    if ((G.mags[id] ?? 0) <= 0) return;
    let best: Actor | null = null; let bestD = Infinity;
    for (const a of (ctx.actors as Set<Actor>)) { if (a.dead || a.faction !== 'hostile') continue; const d = a.chestPos().distanceTo(e.camera.position); if (d > 55) continue; const dir = a.chestPos().sub(e.camera.position).normalize(); const hit = e.physics.cast(e.camera.position, dir, d + 1, e.playerCol); if (hit?.ref?.type === 'actor' && (hit.ref.obj as Actor) === a && d < bestD) { best = a; bestD = d; } }
    if (!best) return;
    e.tact.overwatch = false;
    const o = e.camera.position.clone(); const dir0 = best.chestPos().sub(o).normalize();
    const spread = this.effectiveSpread(w) * OVERWATCH_SPREAD * Math.PI / 180; const wearMul = dmgFactor(G.durability[id] ?? 100) * OVERWATCH_DMG;
    const right = V(Math.cos(e.yaw), 0, -Math.sin(e.yaw)), up = V().crossVectors(right, dir0).normalize();
    for (let i = 0; i < w.pellets; i++) { const r = Math.sqrt(Math.random()) * spread, a = Math.random() * 6.283; const d = dir0.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize(); e.combat.fire({ origin: o.clone().addScaledVector(d, 0.4), dir: d, w, owner: 'player', dmgMul: wearMul }); }
    G.setMag(id, Math.max(0, (G.mags[id] ?? 0) - 1)); G.wearWeapon(id, wearPerShot(w));
    e.fireT = 0.4; e.audio.shot(undefined, w.snd, !!w.energy); e.kick += w.recoil * 0.9; e.bloom += 1.2 * w.recoil; addRecoil(e.recoil, w.recoil, false);
    G.notify('Овервотч — огонь!', 'good');
  }

  effectiveSpread(w: WeaponStats): number {
    const G = useGame.getState(); const e = this.e;
    const skill = G.skill(w.skill) / 100;
    let s = w.spread * (1.55 - skill) * (1 - (G.character.special.PER - 5) * 0.02);
    if (e.aim) s *= G.hasPerk('sniper') ? 0.25 : 0.5;
    if (e.tact.focus) s *= FOCUS_SPREAD;
    if (e.crouched) s *= 0.8;
    s *= movementSpreadFactor(e.speedNow, e.aim, e.tact.on);
    if (!e.grounded) s *= 2.5;
    return s + e.bloom * 0.35;
  }

  shootGun(id: string, w: WeaponStats) {
    const G = useGame.getState(); const e = this.e;
    G.setMag(id, Math.max(0, (G.mags[id] ?? 0) - 1));
    const wear = G.durability[id] ?? 100;
    G.wearWeapon(id, wearPerShot(w));
    e.fireT = 60 / w.rpm;
    const o = e.camera.position.clone();
    const dir0 = e.lookDir();
    const spread = this.effectiveSpread(w) * Math.PI / 180;
    let dmgMul0 = dmgFactor(wear);
    if (e.tact.focus) { dmgMul0 *= FOCUS_DMG; e.tact.focus = false; }
    const wearMul = dmgMul0;
    const right = V(Math.cos(e.yaw), 0, -Math.sin(e.yaw)), up = V().crossVectors(right, dir0).normalize();
    for (let i = 0; i < w.pellets; i++) {
      const r = Math.sqrt(Math.random()) * spread, a = Math.random() * 6.283;
      const d = dir0.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      e.combat.fire({ origin: o.clone().addScaledVector(d, 0.4), dir: d, w, owner: 'player', dmgMul: wearMul });
    }
    e.audio.shot(undefined, w.snd, !!w.energy);
    e.kick += w.recoil * 0.9 * (e.aim ? 0.6 : 1); e.vmKick = 1; e.bloom += 1.2 * w.recoil;
    addRecoil(e.recoil, w.recoil, e.aim);
    e.sinceShot = 0;
    e.fx.emit(o.clone().addScaledVector(dir0, 0.9), w.energy ? (w.color ?? 0x66ffcc) : 0xffc060, 6, 3, 0.12, 0, dir0);
    e.combat.light.position.copy(o).addScaledVector(dir0, 1.2); e.combat.light.intensity = Math.max(e.combat.light.intensity, 6); e.combat.light.color.set(w.energy ? 0x66ffcc : 0xffa050);
    if ((G.mags[id] ?? 1) - 0 <= 0 && G.count(w.ammo) > 0) setTimeout(() => this.reload(), 150);
  }

  melee(id: string, w: WeaponStats) {
    const G = useGame.getState(); const e = this.e;
    if (e.meleeT > 0) return;
    e.meleeT = 60 / w.rpm; e.fireT = 60 / w.rpm; e.vmKick = 1.5;
    const o = e.camera.position.clone(), d = e.lookDir();
    const hit = e.physics.cast(o, d, w.range ?? 2.2, e.playerCol);
    const skill = G.skill(w.skill) / 100;
    e.audio.click();
    if (!hit) return;
    const wear = G.durability[id] ?? 100;
    G.wearWeapon(id, wearPerShot(w));
    const dmg = w.dmg * (1 + G.character.special.STR * 0.06) * (0.6 + skill * 0.7) * dmgFactor(wear);
    const ref = hit.ref;
    const imp = d.clone().multiplyScalar(w.bm * 9 * (0.7 + G.character.special.STR * 0.07));
    if (ref?.type === 'actor') { const a = ref.obj as Actor; a.damage(dmg, a.partAt(hit.point), 'player', d); if (!a.dead) a.push(imp, 0.5); }
    else if (ref?.type === 'prop') { const p = ref.obj as Prop; p.body.applyImpulseAtPoint({ x: imp.x, y: imp.y, z: imp.z }, { x: hit.point.x, y: hit.point.y, z: hit.point.z }, true); p.damage(dmg * 0.5, 'player'); }
    else if (ref?.type === 'door') ref.obj.damage(dmg * (ref.obj.kind === 'weak' ? 0.5 : 0.04));
    e.fx.emit(hit.point, 0xddccaa, 6, 2.5, 0.4, 9, hit.normal);
    e.audio.thud(hit.point, 0.6);
    ctx.noise?.(hit.point, 14);
  }

  throwGrenade(id: string, _w: WeaponStats) {
    const G = useGame.getState(); const e = this.e;
    if (!G.removeItem(id, 1)) return;
    e.fireT = 0.8; e.vmKick = 1.2;
    const d = e.lookDir();
    const p = new (require('./entities').Prop)('loose_' + e.loose++, 'grenade', e.camera.position.x + d.x * 0.6, e.camera.position.y + d.y * 0.6, e.camera.position.z + d.z * 0.6, 0);
    const pv = e.playerBody.linvel();
    const speed = 12 + G.character.special.STR * 0.9;
    p.body.setLinvel({ x: d.x * speed + pv.x, y: d.y * speed + 2 + pv.y, z: d.z * speed + pv.z }, true);
    p.fuse = 3.0; p.thrownBy = 'player'; ctx.props.set(p.id, p);
    e.audio.click();
    if (G.count(id) < 1) e.buildViewModel();
  }

  reload() {
    const G = useGame.getState(); const e = this.e; const { id, w } = this.weapon();
    if (!id || w.kind !== 'gun' || e.reloadT > 0) return;
    clearRecoil(e.recoil);
    const cur = G.mags[id] ?? 0;
    if (cur >= w.mag) return;
    if (G.count(w.ammo) < 1) { G.notify('Нет патронов', 'bad'); return; }
    if (!this.tactCost(2)) return;
    e.reloadWpn = id;
    e.reloadDur = w.reload * (G.hasPerk('fast_reflex') ? 0.7 : 1) * (1.2 - G.character.special.AGI * 0.02);
    e.reloadT = e.reloadDur;
    e.audio.reload();
  }
  finishReload() {
    const G = useGame.getState(); const e = this.e; const id = e.reloadWpn;
    if (!id || G.equipped.weapon !== id) return;
    const w = ITEMS[id].weapon!;
    const cur = G.mags[id] ?? 0;
    const n = Math.min(w.mag - cur, G.count(w.ammo));
    if (n > 0) { G.removeItem(w.ammo, n); G.setMag(id, cur + n); }
  }
}
