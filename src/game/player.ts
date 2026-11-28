import * as THREE from 'three';
import { ctx } from './ctx';
import { useGame, useHud } from './store';
import { ITEMS } from './data';
import { surfaceAt, type Surface } from './terrain';
import type { Engine } from './engine';
import { run } from './runstats';

export class Player {
  constructor(private e: Engine) {}

  reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  bobScale(): number {
    const v = useGame.getState().settings.bob;
    return this.reducedMotion ? Math.min(0.25, v) : Math.max(0, v ?? 1);
  }
  shakeScale(): number {
    const v = useGame.getState().settings.shake;
    return this.reducedMotion ? Math.min(0.4, v) : Math.max(0, v ?? 1);
  }
  surfaceCacheKey = ''; surfaceCacheVal: Surface = 'dirt';
  surface(): Surface {
    const e = this.e;
    const key = (Math.round(e.curP.x / 2) | 0) + ':' + (Math.round(e.curP.z / 2) | 0);
    if (key !== this.surfaceCacheKey) { this.surfaceCacheKey = key; this.surfaceCacheVal = surfaceAt(e.curP.x, e.curP.z); }
    return this.surfaceCacheVal;
  }
  hitStopFor(kind: 'body' | 'head' | 'kill' | 'explosion') {
    const e = this.e;
    if (e.tact.on) return;
    const dur = kind === 'kill' ? 0.09 : kind === 'head' ? 0.06 : kind === 'explosion' ? 0.12 : 0.028;
    e.hitStop = Math.max(e.hitStop, dur);
  }
  damagePlayer(amount: number, src: string, from?: THREE.Vector3) {
    const e = this.e;
    if (!e.alive || amount <= 0) return;
    const G = useGame.getState();
    const armor = G.equipped.armor ? ITEMS[G.equipped.armor]?.armor ?? 0 : 0;
    const dmg = src === 'fall' || src === 'shock' || src === 'radiation' ? amount : amount * (1 - armor);
    G.setHp(G.hp - dmg); run.damageTaken += dmg;
    e.hurtT = 1; e.shakeV.set((Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04, 0);
    let dmgDir: number | null = null;
    if (from) {
      const dx = from.x - e.camera.position.x, dz = from.z - e.camera.position.z;
      const fwdX = -Math.sin(e.yaw), fwdZ = -Math.cos(e.yaw);
      const rightX = Math.cos(e.yaw), rightZ = -Math.sin(e.yaw);
      dmgDir = (Math.atan2(dx * rightX + dz * rightZ, dx * fwdX + dz * fwdZ) * 180) / Math.PI;
    }
    useHud.setState({ hurt: Math.min(1, dmg / 30 + 0.3), hurtDir: dmgDir });
    e.audio.hurt();
    if (useGame.getState().hp <= 0) this.die();
  }
  die() {
    const e = this.e;
    if (!e.alive) return;
    e.alive = false; ctx.player.alive = false;
    e.dropHeld(); e.tact.on = false;
    useGame.getState().setUi({ dead: true });
    if (document.pointerLockElement) document.exitPointerLock();
  }
}
