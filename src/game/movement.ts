import * as THREE from 'three';
import { ctx } from './ctx';
import { useGame, isUiOpen } from './store';
import { smoothTo } from './camera-fx';
import type { Engine } from './engine';
import type { Prop } from './entities';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Movement {
  constructor(private e: Engine) {}

  toggleGrab() {
    const e = this.e;
    if (e.heldProp) { e.dropHeld(); return; }
    const G = useGame.getState();
    const o = e.camera.position, d = e.lookDir();
    const hit = e.physics.cast(o, d, 3.4, e.playerCol);
    if (!hit || hit.ref?.type !== 'prop') return;
    const p = hit.ref.obj as Prop;
    if (p.kind === 'grenade' || p.itemId) return;
    const cap = 25 + G.character.special.STR * 8;
    if (p.mass > cap) { G.notify(`Слишком тяжело: ${Math.round(p.mass)} кг (вы поднимете до ${cap} кг). Можно толкать.`, 'bad'); return; }
    e.heldProp = p; ctx.heldProp = p; p.held = true; p.body.setGravityScale(0, true);
    e.holdDist = Math.max(1.4, Math.min(2.4, hit.toi + 0.2));
  }
  dropHeld() {
    const e = this.e;
    const p = e.heldProp; if (!p) return;
    p.held = false; try { p.body.setGravityScale(1, true); } catch { /* removed */ }
    e.heldProp = null; ctx.heldProp = null;
  }
  throwHeld() {
    const e = this.e;
    const p = e.heldProp; if (!p) return;
    const G = useGame.getState(); const d = e.lookDir();
    const cap = 90 + G.character.special.STR * 18;
    const v = Math.min(18, cap / p.mass);
    e.dropHeld();
    const pv = e.playerBody.linvel();
    p.body.setLinvel({ x: d.x * v + pv.x, y: d.y * v + pv.y + 0.5, z: d.z * v + pv.z }, true);
    e.vmKick = 1;
  }

  playerStep(h: number) {
    const e = this.e;
    const G = useGame.getState();
    const b = e.playerBody, v = b.linvel(), t = b.translation();
    const feetOff = e.halfH + 0.35;
    const down = e.physics.cast(V(t.x, t.y, t.z), V(0, -1, 0), feetOff + 0.16, e.playerCol);
    const was = e.grounded;
    e.grounded = !!down && down.normal.y > 0.5 && v.y < 2.5;
    if (!e.grounded) { e.airVy = Math.min(e.airVy, v.y); }
    if (e.grounded && !was) {
      const impact = -e.airVy;
      e.landT = 0; e.landVy = Math.max(0, impact);
      if (impact > 9) {
        const dmg = (impact - 9) * 7 * (G.hasPerk('survivor') ? 0.5 : 1) * (1 - G.character.special.END * 0.03);
        e.damagePlayer(dmg, 'fall');
        e.audio.thud(e.camera.position, 1.5);
      } else if (impact > 3) e.audio.thud(e.camera.position, 0.4);
      e.airVy = 0;
    }
    if (e.grounded) { e.coyote = 0.12; e.airVy = 0; } else e.coyote -= h;
    e.jumpBuf -= h;
    const wantCrouch = e.held('crouch');
    if (wantCrouch && !e.crouched) { e.playerCol.setHalfHeight(0.2); b.setTranslation({ x: t.x, y: t.y - 0.25, z: t.z }, true); e.halfH = 0.2; e.crouched = true; }
    else if (!wantCrouch && e.crouched) {
      const up = e.physics.cast(V(t.x, t.y, t.z), V(0, 1, 0), 0.9, e.playerCol);
      if (!up) { e.playerCol.setHalfHeight(0.45); b.setTranslation({ x: t.x, y: t.y + 0.25, z: t.z }, true); e.halfH = 0.45; e.crouched = false; }
    }
    let ix = (e.held('right') ? 1 : 0) - (e.held('left') ? 1 : 0) + e.pad.mx;
    let iz = (e.held('forward') ? 1 : 0) - (e.held('back') ? 1 : 0) + e.pad.mz;
    if (!e.alive || isUiOpen()) { ix = 0; iz = 0; }
    const tactBlock = e.tact.on && (e.tact.phase !== 'player' || e.tact.ap <= 0);
    if (tactBlock) { ix = 0; iz = 0; }
    e.moveIntent = ix !== 0 || iz !== 0;
    e.strafeT = smoothTo(e.strafeT, ix, 8, h);
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    const sinY = Math.sin(e.yaw), cosY = Math.cos(e.yaw);
    const wx = -sinY * iz + cosY * ix, wz = -cosY * iz - sinY * ix;
    const wantSprint = e.held('sprint') && iz > 0.1 && !e.crouched && e.stamina > 4 && !e.heldProp && !e.aim && !e.tact.on;
    e.sprinting = wantSprint && e.moveIntent;
    const agi = 1 + (G.character.special.AGI - 5) * 0.025;
    const over = G.weight() > G.carryCap() ? 0.55 : 1;
    let spd = (e.crouched ? 1.9 : e.sprinting ? 6.4 : 3.8) * agi * over * (e.aim ? 0.7 : 1);
    if (e.grounded) {
      const dx = wx * spd - v.x, dz = wz * spd - v.z, dl = Math.hypot(dx, dz), md = 34 * h;
      const k = dl > md ? md / dl : 1;
      v.x += dx * k; v.z += dz * k;
    } else {
      v.x += wx * 3.2 * h; v.z += wz * 3.2 * h;
      const hs = Math.hypot(v.x, v.z); const lim = Math.max(spd, 6.5);
      if (hs > lim && e.moveIntent) { v.x *= lim / hs; v.z *= lim / hs; }
    }
    if (e.jumpBuf > 0 && e.coyote > 0 && !tactBlock) {
      if (e.tact.on) { e.tact.ap -= 1; e.tact.act = 0.9; }
      v.y = 4.9; e.jumpBuf = 0; e.coyote = 0; e.grounded = false;
    }
    b.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
    const hs = Math.hypot(v.x, v.z);
    e.speedNow = hs;
    if (e.tact.on && e.tact.phase === 'player' && e.grounded) e.tact.ap = Math.max(0, e.tact.ap - hs * h * 0.5);
    if (e.sprinting) e.stamina = Math.max(0, e.stamina - 15 * h); else e.stamina = Math.min(100, e.stamina + (12 + G.character.special.END) * h * (hs < 0.5 ? 1.4 : 1));
    if (e.grounded && hs > 1) {
      e.stepDist += hs * h; e.bobDist += hs * h;
      if (e.stepDist > (e.sprinting ? 2.2 : 1.7)) {
        e.stepDist = 0;
        e.audio.step(hs, e.crouched, e.surface());
        ctx.noise?.(e.curP, e.sprinting ? 22 : e.crouched ? 3 : 9);
      }
    }
    const p = ctx.player;
    p.alive = e.alive; p.crouch = e.crouched; p.sprint = e.sprinting; p.speed = hs; p.stealth = G.skill('stealth'); p.flashlight = e.flashOn; p.pos = e.curP;
  }

  holdStep(h: number) {
    const e = this.e;
    const p = e.heldProp;
    if (!p) return;
    const target = e.camera.position.clone().addScaledVector(e.lookDir(), e.holdDist);
    const pos = p.body.translation();
    const d = V(target.x - pos.x, target.y - pos.y, target.z - pos.z);
    if (d.length() > 3.2 || !ctx.props.has(p.id)) { e.dropHeld(); return; }
    const sp = Math.min(14, d.length() * 12);
    d.normalize().multiplyScalar(sp);
    const pv = e.playerBody.linvel();
    p.body.setLinvel({ x: d.x + pv.x * 0.3, y: d.y + pv.y * 0.3, z: d.z + pv.z * 0.3 }, true);
    const av = p.body.angvel(); p.body.setAngvel({ x: av.x * 0.8, y: av.y * 0.8, z: av.z * 0.8 }, true);
    void h;
  }
}
