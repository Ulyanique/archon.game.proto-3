import { ctx } from './ctx';
import { useGame, useHud, isUiOpen } from './store';
import { heightAt } from './terrain';
import { exposurePerSecond, sicknessDamage, nearestZone, RAD_SICK_AT, RAD_CRITICAL_AT } from './radiation';
import type { Engine } from './engine';
import type { Actor } from './actor';
import type { Prop } from './entities';
import type { Door } from './entities';

const STEP = 1 / 60;

export class Loop {
  constructor(private e: Engine) {}

  timeScale(): number {
    const e = this.e;
    if (isUiOpen() || !e.alive) return 0;
    if (e.hitStop > 0) return 0.12;
    if (!e.tact.on) return 1;
    if (e.tact.phase === 'enemy') return 1;
    return e.tact.act > 0 || !e.grounded || (e.moveIntent && e.tact.ap > 0) ? 1 : 0;
  }

  frame(now: number) {
    const e = this.e;
    if (!e.running) return;
    e.raf = requestAnimationFrame((t) => this.frame(t));
    const real = Math.min(0.1, (now - e.last) / 1000); e.last = now;
    if (e.contextLost) return;
    try { this.tick(real); } catch (err) { console.error('frame error', err); }
  }

  tick(real: number) {
    const e = this.e;
    const G = useGame.getState();
    e.fpsAcc += real; e.fpsN++;
    if (e.fpsAcc > 0.5) { e.fpsShown = Math.round(e.fpsN / e.fpsAcc); e.fpsAcc = 0; e.fpsN = 0; }
    const pad = e.pollPad(real);
    const ts = this.timeScale();
    const dt = real * ts;
    if (e.hitStop > 0) e.hitStop = Math.max(0, e.hitStop - real);
    if (e.tact.on) {
      if (e.tact.act > 0) e.tact.act -= real;
      if (e.tact.phase === 'enemy') { e.tact.enemyT -= real; if (e.tact.overwatch && e.tact.enemyT < 1.8 && e.tact.enemyT > 1.6) e.tryOverwatchShot(); if (e.tact.enemyT <= 0) { e.tact.phase = 'player'; e.tact.ap = e.tact.maxAp; e.tact.overwatch = false; G.notify('Ваш ход', 'good'); } }
      else if (e.tact.ap <= 0.01 && e.tact.act <= 0 && e.grounded) e.endTurn();
    }
    e.pad = pad;
    if (e.alive && !isUiOpen()) e.handleActions(real);
    e.acc += dt;
    let guard = 0;
    while (e.acc >= STEP && guard++ < 6) { this.fixedStep(STEP); e.acc -= STEP; }
    if (guard >= 6) e.acc = 0;
    e.alpha = e.acc / STEP;
    if (dt > 0) this.simFrame(dt);
    e.vis.visual(real, dt);
    this.render(real);
    this.adaptResolution(real);
  }

  /** Кадр: через постобработку, если включена, иначе напрямую. После — снимок экрана по запросу. */
  render(real: number) {
    const e = this.e;
    if (e.post && e.usePost) {
      const G = useGame.getState();
      const maxHp = Math.max(1, G.maxHp());
      const punch = Math.max(e.hitStop > 0 ? 0.65 : 0, Math.min(1, e.combat.shake * 0.9), Math.min(0.5, e.kick * 0.12));
      e.post.render(real, {
        hurt: Math.min(1, e.hurtT),
        lowHp: e.alive ? Math.max(0, Math.min(1, (0.45 - G.hp / maxHp) / 0.45)) : 1,
        rad: Math.max(0, Math.min(1, (G.rad - 20) / 80)),
        night: Math.max(0, Math.min(1, ctx.night ?? 0)),
        speed: e.sprinting && e.grounded ? Math.min(1, e.speedNow / 8) : 0,
        aim: e.aimT,
        tact: e.tact.on,
        punch,
        indoor: e.curArea?.kind === 'bunker' || e.curArea?.kind === 'vault',
      });
    } else {
      e.renderer.render(e.scene, e.camera);
    }
    if (e.shotReq) {
      e.shotReq = false;
      try {
        e.canvas.toBlob((b) => {
          if (!b) return;
          const a = document.createElement('a');
          a.href = URL.createObjectURL(b);
          a.download = `archon-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        }, 'image/png');
      } catch (err) { console.warn('Снимок не удался', err); }
    }
  }

  /** Динамическое разрешение: быстро снижаем при просадке, медленно возвращаем при запасе. */
  adaptResolution(real: number) {
    const e = this.e;
    if (!useGame.getState().settings.dynRes) {
      if (e.dynScale !== 1) { e.dynScale = 1; e.bootstrap.applyPixelRatio(); e.resize(); }
      return;
    }
    e.dynT += real;
    if (e.dynT < 2 || e.fpsShown === 0) return;
    e.dynT = 0;
    let next = e.dynScale;
    if (e.fpsShown < 38) { next = Math.max(0.6, e.dynScale - 0.1); e.dynGood = 0; }
    else if (e.fpsShown >= 57 && e.dynScale < 1) { if (++e.dynGood >= 3) { next = Math.min(1, e.dynScale + 0.1); e.dynGood = 0; } }
    else e.dynGood = 0;
    next = Math.round(next * 10) / 10;
    if (next !== e.dynScale) { e.dynScale = next; e.bootstrap.applyPixelRatio(); e.resize(); useHud.setState({ renderScale: next }); }
  }

  simFrame(dt: number) {
    const e = this.e;
    const G = useGame.getState();
    e.clock += dt; e.playTime += dt;
    const minutes = (G.time + dt * 1) % 1440;
    ctx.hour = (minutes / 60) % 24;
    e.hudT += dt;
    const now = performance.now() / 1000;
    for (const a of ctx.actors as Set<Actor>) a.update(dt, now);
    e.safetyT += dt;
    if (e.safetyT > 1) {
      e.safetyT = 0;
      for (const p of [...ctx.props.values()] as Prop[]) {
        const gy = heightAt(p.curP.x, p.curP.z);
        if (p.curP.y < gy - 3) { p.body.setTranslation({ x: p.curP.x, y: gy + 1.5, z: p.curP.z }, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
        if (p.life > 0) { p.life -= 1; if (p.life <= 0) ctx.removeProp(p, false); }
        else if (!p.home && p.curP.distanceTo(e.curP) > 150) ctx.removeProp(p, false);
      }
      const py = e.playerBody.translation();
      const ph = heightAt(py.x, py.z);
      if (py.y < ph - 4) { e.playerBody.setTranslation({ x: py.x, y: ph + 2, z: py.z }, true); e.playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true); }
      for (const a of ctx.actors as Set<Actor>) {
        const t = a.body.translation(); const gh = heightAt(t.x, t.z);
        if (a.type !== 'turret' && t.y < gh - 4) a.body.setTranslation({ x: t.x, y: gh + 2, z: t.z }, true);
      }
      for (const it of [...ctx.interactables]) if ((it as any).kind === 'pickup' && (it as any).prop && !ctx.props.has((it as any).prop.id)) ctx.interactables.delete(it);
    }
    e.survT += dt;
    if (e.survT >= 1) {
      e.survT = 0;
      const s = G.settings.survival, rate = s === 'off' ? 0 : s === 'light' ? 0.04 : 0.08;
      const mult = (G.hasPerk('survivor') ? 0.5 : 1) * (1 - G.skill('survival') / 400);
      let hunger = G.hunger + rate * mult, thirst = G.thirst + rate * 1.3 * mult;
      hunger = Math.min(100, hunger); thirst = Math.min(100, thirst);
      let hp = G.hp;
      if ((hunger >= 100 || thirst >= 100) && s !== 'off') hp -= 0.3;
      else if (hp < G.maxHp() && hunger < 70 && thirst < 70) hp = Math.min(G.maxHp(), hp + 0.03);
      useGame.setState({ time: (G.time + 1 / 3) % 1440, hunger, thirst, hp });
      if (hp <= 0 && e.alive) e.die();
      const suitOn = G.equipped.armor === 'techsuit';
      const radRate = exposurePerSecond(e.curP.x, e.curP.z, { hasTechsuit: suitOn, survival: G.skill('survival') });
      useHud.setState({ radRate });
      if (radRate > 0.004) {
        G.addRad(radRate);
        if (Math.random() < 0.3 + radRate * 0.4) e.audio.geiger(Math.min(1, 0.4 + radRate * 0.2));
      }
      const G2 = useGame.getState();
      if (radRate > 0.004 && !G2.flag('radWarned')) {
        G2.setFlag('radWarned', true);
        const zn = nearestZone(e.curP.x, e.curP.z);
        G2.notify(suitOn
          ? `Фон держит технокостюм (${zn?.name ?? 'неизвестная зона'}).`
          : `Счётчик Гейгера трещит! Источник: ${zn?.name ?? 'неизвестно'}. Нужен технокостюм или быстрый уход.`, 'bad');
      }
      const radNow = G2.rad;
      if (radNow >= RAD_SICK_AT) {
        e.radHurtT -= 1;
        if (e.radHurtT <= 0) { e.damagePlayer(sicknessDamage(radNow), 'radiation'); e.radHurtT = 3; }
        if (!G2.flag('radStage55')) { G2.setFlag('radStage55', true); G2.notify('Горечь во рту, тремор пальцев. Нужен антирад или медик.', 'bad'); }
        if (radNow >= RAD_CRITICAL_AT && !G2.flag('radStage85')) { G2.setFlag('radStage85', true); G2.notify('Вас лихорадит и бросает в жар. Это лучевая болезнь — срочно к медицине.', 'bad'); }
      } else e.radHurtT = 0;
      e.autosaveT += 1;
      if (e.autosaveT > 240 && G.settings.autosave && !e.tact.on && e.threat < 1) { e.autosaveT = 0; e.save('auto'); }
      e.dustT += 1;
      if (e.dustT > 9 && !e.tact.on) {
        e.dustT = 0;
        const wild = !e.curArea || e.curArea.kind !== 'settlement';
        if (wild && Math.random() < 0.7) {
          const r = 18 + Math.random() * 22, a = Math.random() * Math.PI * 2;
          const p = { x: e.curP.x + Math.cos(a) * r, y: e.curP.y + 4 + Math.random() * 6, z: e.curP.z + Math.sin(a) * r };
          e.fx.emit(p, wild ? 0x8a8a78 : 0x9a9a82, 1, 0.15 + Math.random() * 0.4, 8 + Math.random() * 6, -0.04 + Math.random() * 0.08);
        }
      }
    }
  }

  fixedStep(h: number) {
    const e = this.e;
    for (const p of ctx.props.values() as Iterable<Prop>) (p as any).snap();
    for (const a of ctx.actors as Set<Actor>) (a as any).snap();
    ctx.companion?.snap();
    e.prevP.copy(e.curP);
    e.movement.playerStep(h);
    e.movement.holdStep(h);
    for (const d of ctx.doors.values() as Iterable<Door>) (d as any).step(h);
    e.physics.step();
    const t = e.playerBody.translation(); e.curP.set(t.x, t.y, t.z);
    for (const p of ctx.props.values() as Iterable<Prop>) {
      (p as any).read();
      if ((p as any).fuse > 0) { (p as any).fuse -= h; if ((p as any).fuse <= 0) { (p as any).exploded = true; ctx.scheduleExplosion(p, (p as any).thrownBy || 'player'); } }
    }
    for (const a of ctx.actors as Set<Actor>) (a as any).read();
    e.combat.step(h); e.combat.step2(h);
  }
}
