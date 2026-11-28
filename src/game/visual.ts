import * as THREE from 'three';
import { ctx } from './ctx';
import { useGame, useHud } from './store';
import { areasNear } from './terrain';
import { bobOffset, smoothTo, leanRoll, landDip } from './camera-fx';
import { clearRecoil, stepRecoil, breathSway } from './recoil';
import { skyAt, shared, mats, glowMaterial, anchorDetailToObject } from './gfx';
import type { Engine } from './engine';
import { makeR9 } from './viewmodel';

const Q: Record<string, { pr: number; shadow: number; R: number }> = {
  low: { pr: 1, shadow: 0, R: 3 }, medium: { pr: 1.25, shadow: 1024, R: 4 }, high: { pr: 1.5, shadow: 2048, R: 5 }, ultra: { pr: 2, shadow: 4096, R: 6 },
};

export class Visual {
  constructor(private e: Engine) {}

  buildViewModel(force = false) {
    const e = this.e;
    const { id, w } = e.weapons.weapon();
    const key = id ?? 'unarmed';
    if (!force && key === e.vmId) return;
    e.vmId = key;
    clearRecoil(e.recoil);
    while (e.vm.children.length) {
      const child = e.vm.children[0];
      child.traverse((object) => { if (object instanceof THREE.Mesh) object.geometry.dispose(); });
      e.vm.remove(child);
    }
    const dark = mats.black, acc = mats.amber, metal = mats.metal;
    const add = (m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); e.vm.add(b); return b; };
    if (id === 'pistol_r9' && w.kind === 'gun') {
      e.vm.add(makeR9());
    } else if (w.kind === 'gun') {
      const L = w.len;
      add(dark, 0.06, 0.09, L * 0.6, 0, 0, -L * 0.3);
      add(metal, 0.035, 0.035, L * 0.5, 0, 0.015, -L * 0.7);
      add(dark, 0.05, 0.14, 0.07, 0, -0.1, -0.02);
      add(acc, 0.065, 0.02, 0.1, 0, 0.055, -L * 0.3);
      if (w.energy) add(new THREE.MeshBasicMaterial({ color: w.color ?? 0x66ffcc }), 0.07, 0.04, 0.12, 0, 0.02, -L * 0.45);
      if (w.mag > 20 && !w.energy) add(dark, 0.07, 0.13, 0.1, 0, -0.1, -L * 0.3);
      add(mats.skin, 0.07, 0.07, 0.09, 0.01, -0.12, 0.02);
    } else if (w.kind === 'melee' && id) {
      add(metal, 0.04, 0.04, 0.38, 0, 0, -0.2); add(metal, 0.12, 0.08, 0.05, 0, 0, -0.42); add(mats.skin, 0.07, 0.07, 0.09, 0, -0.01, 0.0);
    } else if (w.kind === 'thrown') {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), mats.green); s.position.set(0, 0, -0.25); e.vm.add(s); add(mats.skin, 0.08, 0.08, 0.1, 0, -0.04, -0.15);
    } else { add(mats.skin, 0.09, 0.09, 0.14, 0, -0.05, -0.2); add(mats.skin, 0.09, 0.09, 0.14, -0.4, -0.08, -0.25); }
    anchorDetailToObject(e.vm);
  }

  visual(real: number, dt: number) {
    const e = this.e;
    const G = useGame.getState();
    const a = e.alpha;
    const px = e.prevP.x + (e.curP.x - e.prevP.x) * a, py = e.prevP.y + (e.curP.y - e.prevP.y) * a, pz = e.prevP.z + (e.curP.z - e.prevP.z) * a;
    const feet = py - (e.halfH + 0.35);
    const target = e.crouched ? 1.08 : 1.58;
    e.eyeH = smoothTo(e.eyeH, target, 12, real);
    const bobAmp = (e.grounded ? Math.min(1, e.speedNow / 4) : 0) * e.bobScale();
    const bob = bobOffset(e.bobDist, e.sprinting ? 2.2 : 1.7, bobAmp);
    e.landT += real;
    const landDipV = landDip(e.landVy, e.landT);
    const yawRate = real > 0 ? (e.yaw - e.prevYaw) / real : 0;
    e.prevYaw = e.yaw;
    e.yawVel = smoothTo(e.yawVel, yawRate, 18, real);
    e.roll = smoothTo(e.roll, leanRoll(e.yawVel, e.strafeT, e.grounded), 10, real);
    const cam = e.camera;
    cam.position.set(px + bob.x, feet + e.eyeH + bob.y + landDipV, pz);
    if (e.combat.shake > 0 || e.hurtT > 0) { const s = (e.combat.shake * 0.12 + e.hurtT * 0.02) * e.shakeScale(); cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; }
    e.hurtT = Math.max(0, e.hurtT - real * 2);
    e.sinceShot += real;
    stepRecoil(e.recoil, real, e.sinceShot);
    const breath = breathSway(e.playTime, 1 - e.stamina / 100, e.aimT);
    const hud = useHud.getState();
    if (hud.hurt > 0) useHud.setState({ hurt: Math.max(0, hud.hurt - real * 1.5) });
    cam.rotation.order = 'YXZ';
    const aimPitch = e.pitch + e.kick * 0.01 + e.recoil.pitch + breath.pitch;
    const aimYaw = e.yaw + e.recoil.yaw + breath.yaw;
    cam.rotation.y = aimYaw; cam.rotation.x = aimPitch; cam.rotation.z = bob.roll + e.roll + e.shakeV.x * e.hurtT;
    e.eye.copy(cam.position);
    e.fwd.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw));
    if ((e.clock * 15 | 0) % 4 === 0) {
      const dir = e.lookDir(); const hit = ctx.physics.cast(e.eye, dir, 0.7, e.playerCol);
      const t2 = hit && hit.toi < 0.6 ? 1 - hit.toi / 0.6 : 0;
      e.vmWall += (t2 - e.vmWall) * Math.min(1, real * 10);
    }
    const sway = e.speedNow * 0.002;
    let dip = 0, tilt = 0, side = 0;
    if (e.reloadT > 0 && e.reloadDur > 0) {
      const p = 1 - e.reloadT / e.reloadDur;
      if (p < 0.22) { const k = p / 0.22; dip = k * 0.32; tilt = k * 0.85; side = -k * 0.14; }
      else if (p < 0.48) { const k = (p - 0.22) / 0.26; dip = 0.32; tilt = 0.85 - k * 0.28; side = -0.14 + k * 0.3; }
      else if (p < 0.78) { const k = (p - 0.48) / 0.30; dip = 0.32 * (1 - k * 0.45); tilt = 0.57 + Math.sin(k * Math.PI) * 0.18; side = 0.16 - k * 0.16; }
      else { const k = (p - 0.78) / 0.22; dip = 0.176 * (1 - k); tilt = 0.57 * (1 - k); side = 0; }
    }
    const idleSway = Math.sin(e.playTime * 0.7) * 0.003 * (1 - e.aimT * 0.7) + Math.sin(e.playTime * 1.3) * 0.0015;
    const sprintOff = e.sprinting ? 0.06 : 0;
    const landVmDip = Math.max(0, -landDipV * 0.35);
    const wallBack = e.vmWall * 0.18, wallDown = e.vmWall * 0.12;
    e.vm.position.set(0.2 - e.aimT * 0.2 + bob.x * 0.55 + Math.sin(e.bob * 1.2) * sway + side + idleSway + sprintOff * 0.3, -0.2 + e.aimT * 0.04 - dip - wallDown + Math.sin(e.bob * 2.4) * sway * 0.55 - (e.swapT > 0 ? 0.2 : 0) + idleSway * 0.6 - landVmDip, -0.42 + e.vmKick * 0.06 - wallBack - sprintOff * 0.08);
    e.vm.rotation.set(e.vmKick * 0.08 + tilt + landVmDip * 0.6, -e.vmWall * 0.25 + side * 0.5, -e.roll * 1.6 - bob.roll * 0.5 - e.vmWall * 0.4 + idleSway * 1.2);
    for (const p of ctx.props.values() as Iterable<import('./entities').Prop>) (p as any).render(a);
    for (const ac of ctx.actors as Set<import('./actor').Actor>) (ac as any).render(a);
    e.combat.updateVisual(); e.combat.update(real);
    e.fx.update(real);
    for (const ch of (e.mgr as any).chunks?.values?.() ?? []) for (const ent of (ch as any).ents ?? []) if (ent.userData?.pod) { const pod = ent.userData.pod; const ph = pod.ph + e.clock * 1.2; pod.glow.material.opacity = 0.16 + Math.sin(ph) * 0.07; pod.glow.scale.setScalar(pod.s * (2.7 + Math.sin(ph * 1.1) * 0.3)); }
    e.skyT -= real;
    // AAA: плавный день/ночь — обновляем экспозицию и небо каждый кадр частично
    const skyMat = e.sky.material as THREE.ShaderMaterial;
    if (skyMat.uniforms?.uTime) skyMat.uniforms.uTime.value = e.clock * 0.08;
    if (e.skyT <= 0) { e.skyT = 0.4; this.applySky(G); }
    // экспозиция — лёгкая адаптация к ночи/дню (auto-exposure)
    const targetExp = 0.98 + (ctx.night ?? 0) * 0.22 + (e.curArea?.kind === 'bunker' ? -0.18 : 0);
    (e as any)._exp = (e as any)._exp ?? targetExp;
    (e as any)._exp += (targetExp - (e as any)._exp) * Math.min(1, real * 0.7);
    e.renderer.toneMappingExposure = (e as any)._exp;
    e.sky.position.copy(cam.position);
    e.sun.position.copy(cam.position).addScaledVector(e.sunDirV, 120); e.sun.target.position.copy(cam.position);
    // AAA: bounce light — отражение от земли слабее ночью
    const bounce = (e as any)._bounce as THREE.HemisphereLight | undefined;
    if (bounce) bounce.intensity = 0.22 * (1 - (ctx.night ?? 0) * 0.65);
    e.flash.intensity = e.flashOn ? 62 : 0;
    this.updateLamps(real);
    e.mgr.update(cam.position.x, cam.position.z, 1);
    e.senseT -= real;
    if (e.senseT <= 0) { e.senseT = 0.12; e.target = e.findTarget(); e.world.updateThreatAndArea(G); const aw = ctx.awareness ?? 0; ctx.awareness = aw > 0.02 ? aw * 0.75 : 0; }
    e.hudT2 += real;
    if (e.hudT2 > 0.1) { e.hudT2 = 0; e.world.publishHud(G); }
    e.procT = (e.procT ?? 0) + real; if (e.procT > 1) { e.procT = 0; (G as any).tickProcQuests?.(e.curP.x, e.curP.z); }
    const isBun = e.curArea?.kind === 'bunker' && e.curArea && Math.hypot(e.curArea.x - px, e.curArea.z - pz) < 12;
    const area = isBun ? 'bunker' : e.curArea?.kind === 'settlement' ? 'settlement' : e.curArea?.kind === 'ruin' ? 'ruin' : 'wild';
    const arch = (e.curArea as any)?.archetype as string | undefined;
    e.audio.update(real, cam, { threat: e.threat, area, archetype: arch, night: ctx.night, speed: e.speedNow });
    e.audio.tickAmbient(real, arch, !!isBun);
    if (e.skyT <= 0) { const zone = isBun ? 'bunker' : area === 'ruin' ? 'ruin' : e.curArea?.kind === 'settlement' ? 'street' : 'none'; e.audio.setReverb(zone as any, zone === 'bunker' ? 0.22 : zone === 'ruin' ? 0.14 : 0.09); }
    void dt;
  }

  applySky(G: ReturnType<typeof useGame.getState>) {
    const e = this.e;
    const hour = ((G.time / 60) % 24 + 24) % 24;
    ctx.hour = hour;
    const s = skyAt(hour);
    ctx.night = s.night;
    shared.fogColor.copy(s.hor); shared.sunDir.copy(s.sunDir);
    (e.scene.fog as THREE.Fog).color.copy(s.hor);
    // AAA: объёмный туман — дальность зависит от погоды/ночи
    (e.scene.fog as THREE.Fog).color.copy(s.hor).multiplyScalar(1.02);
    const m = (e.sky.material as THREE.ShaderMaterial).uniforms;
    m.uTop.value.copy(s.top); m.uHor.value.copy(s.hor); m.uSun.value.copy(s.sunDir); m.uSunCol.value.copy(s.sun); m.uNight.value = s.night;
    e.sun.color.copy(s.sun); e.sun.intensity = s.sunI * (s.night > 0.6 ? 0.85 : 1.0);
    e.sunDirV.copy(s.lightDir);
    e.hemi.color.copy(s.hs); e.hemi.groundColor.copy(s.hg); e.hemi.intensity = s.hi * (s.night > 0.5 ? 1.35 : 1.0);
    e.scene.environmentIntensity = 0.14 + (1 - s.night) * 0.32;
    const base = (e.scene.fog as THREE.Fog);
    const q2 = Q[useGame.getState().settings.quality];
    // AAA: дальний туман — днём почти прозрачный, ночью гуще
    const nightFade = s.night * 0.22;
    base.near = q2.R * 18 * (1 - nightFade * 0.4); base.far = q2.R * 86 * 0.98 * (1 - nightFade);
    base.color.copy(s.hor).multiplyScalar(1.04);
  }

  lampMode(areaId: string): 'on' | 'emerg' | 'off' {
    const e = this.e; const G = useGame.getState();
    const power = (G.flags.power ?? 'dark') as string;
    if (areaId === 'tihiy_shlyuz') return power === 'restored' || power === 'shared' || power === 'cut' ? 'on' : 'emerg';
    if (areaId === 'omega3') return power === 'cut' ? 'off' : 'on';
    if (areaId === 'ruin_depot' || areaId === 'vault_echo') return 'off';
    const a = areasNear(e.curP.x, e.curP.z, 2).find((x) => x.id === areaId);
    return a ? (a.powered ? 'on' : 'emerg') : 'off';
  }
  updateLamps(real: number) {
    const e = this.e;
    e.lampT -= real;
    // AAA: per-lamp flicker seed — глобальный flicker + локальный шум
    shared.flicker = 0.92 + Math.sin(e.clock * 3.7) * 0.06 + Math.sin(e.clock * 7.3 + 1.1) * 0.035 + (Math.random() - 0.5) * 0.015;
    const cam = e.camera.position;
    if (e.lampT <= 0) {
      e.lampT = 0.30;
      const cands: { l: any; d: number; mode: string }[] = [];
      const cache = new Map<string, string>();
      for (const l of ctx.lamps) {
        let mode = cache.get(l.area); if (!mode) { mode = this.lampMode(l.area); cache.set(l.area, mode); }
        const matsOn = mode === 'on' ? mats.lampOn : mode === 'emerg' ? mats.lampEmerg : mats.lampOff;
        if ((l.bulb as any).isMesh) (l.bulb as any).material = matsOn;
        else (l.bulb as any).traverse?.((o: any) => { if (o.isMesh && o.material === mats.lampOn || o.material === mats.lampOff || o.material === mats.lampEmerg) o.material = matsOn; });
        if (l.glow) {
          l.glow.visible = mode !== 'off';
          if (mode !== 'off') l.glow.material = glowMaterial(mode === 'on' ? 'on' : 'emerg');
          // AAA: пульсация glow по дистанции — дальние тусклее
          if (l.glow.visible) (l.glow.material as THREE.MeshBasicMaterial).opacity = mode === 'on' ? 0.42 : 0.34;
        }
        if (mode === 'off') continue;
        const d = l.pos.distanceToSquared(cam);
        if (d < 60 * 60) cands.push({ l, d, mode });
      }
      cands.sort((a, b) => a.d - b.d);
      void e.lampLights.length;
      e.lampLights.forEach((pl, i) => {
        const c = cands[i];
        if (!c) { pl.intensity = 0; pl.userData.mode = 'off'; pl.castShadow = false; return; }
        pl.position.copy(c.l.pos);
        pl.color.set(c.mode === 'on' ? 0xffd9a0 : 0xff2a18);
        pl.userData.mode = c.mode;
        // AAA: интенсивность с falloff по расстоянию + цветовая температура
        const dist = Math.sqrt(c.d);
        const attn = 1 - Math.min(0.35, dist / 120);
        pl.userData.base = (c.mode === 'on' ? 24 : 8) * attn;
        pl.distance = c.l.kind === 'ceil' ? 18 : 26; pl.decay = 1.8;
        pl.castShadow = i === 0 && useGame.getState().settings.quality === 'ultra' && e.renderer.shadowMap.enabled;
      });
    }
    for (const pl of e.lampLights) {
      if (pl.userData.mode === 'off' || !pl.userData.base) { pl.intensity = 0; continue; }
      // AAA: локальный flicker — каждая лампа со своим фазовым сдвигом
      const seed = (pl.position.x * 0.31 + pl.position.z * 0.47) % 6.28;
      const localF = 0.96 + Math.sin(e.clock * 4.1 + seed) * 0.04 + Math.sin(e.clock * 9.3 + seed * 1.7) * 0.02;
      const globalF = pl.userData.mode === 'emerg' ? 0.5 + 0.5 * Math.abs(Math.sin(e.clock * 2.5 + seed)) : (useGame.getState().flags.power === 'dark' ? shared.flicker * localF : 1);
      pl.intensity = pl.userData.base * globalF;
    }
  }
}
