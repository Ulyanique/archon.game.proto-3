import * as THREE from 'three';
import { ctx } from './ctx';
import { useGame, useHud } from './store';
import { ITEMS } from './data';
import { areasNear } from './terrain';
import { QUESTS } from './content';
import type { Engine } from './engine';
import type { Area } from './terrain';
import type { Actor } from './actor';
import type { Prop } from './entities';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class WorldBridge {
  constructor(private e: Engine) {}

  updateThreatAndArea(G: ReturnType<typeof useGame.getState>) {
    const e = this.e;
    let th = 0;
    for (const a of ctx.actors as Set<Actor>) {
      if (a.dead || a.faction !== 'hostile' || a.disabled) continue;
      const d = a.curP.distanceTo(e.curP);
      if (a.state === 'combat' && d < 70) th = 2;
      else if ((a.state === 'investigate' || a.state === 'search') && d < 50) th = Math.max(th, 1);
    }
    e.threat = th;
    const areas = areasNear(e.curP.x, e.curP.z, 1);
    let best: Area | null = null, bd = 1e9;
    for (const a of areas) { const d = Math.hypot(a.x - e.curP.x, a.z - e.curP.z); if (d < a.radius && d < bd) { bd = d; best = a; } }
    for (const a of areas) { if (Math.hypot(a.x - e.curP.x, a.z - e.curP.z) < a.radius * 1.2 && !G.discovered.includes(a.id)) { G.discover(a.id); G.notify(`Открыто новое место: ${a.name}`, 'good'); G.giveXp(25, 'исследование'); } }
    if (best?.id !== e.curArea?.id) { e.curArea = best; e.areaName = best?.name ?? ''; if (best) G.notify(best.name); }
    if (best?.id === 'omega3' && !G.flag('eidosTrusted') && useGame.getState().rep.eidos >= 50) {
      G.setFlag('eidosTrusted', true);
      ctx.machinesFriendly = true; ctx.ws.misc.machinesFriendly = true;
      G.notify('Ω-3: машины сверяют вас со списком. Вы… в списке.', 'good');
    }
    if (G.quests.darkgrid && !G.flag('enteredOmega') && best?.id === 'omega3' && e.curP.distanceTo(V(best.x, e.curP.y, best.z)) < 5) { G.setFlag('enteredOmega', true); G.giveXp(80, 'проникновение на Ω-3'); }
  }

  publishHud(G: ReturnType<typeof useGame.getState>) {
    const e = this.e;
    const { id, w } = e.weapons.weapon();
    const mag = id && w.kind === 'gun' ? G.mags[id] ?? 0 : 0;
    const reserve = w.kind === 'gun' ? G.count(w.ammo) : id ? G.count(id) : 0;
    let label: string | null = null, locked = false;
    if (e.heldProp) label = 'ЛКМ — бросить · G — отпустить';
    else if (e.target) { const l = e.target.label(); label = l ? `[E] ${l}` : null; locked = !!e.target.locked?.(); }
    else if (e.propHint) label = `[G] Схватить (${Math.round(e.propHint.mass)} кг)${e.propHint.def.explosive ? ' — ВЗРЫВООПАСНО' : ''}`;
    const targets: any[] = [];
    if (e.tact.on) {
      const spread = e.weapons.effectiveSpread(w) * Math.PI / 180;
      for (const a of ctx.actors as Set<Actor>) {
        if (a.dead || a.faction !== 'hostile') continue;
        const c = a.chestPos(); const d = c.distanceTo(e.camera.position); if (d > 70) continue;
        const p = c.clone().project(e.camera); if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) continue;
        const hitChance = Math.round(100 * Math.min(1, 0.32 / (d * Math.tan(spread) + 0.12)));
        targets.push({ x: (p.x * 0.5 + 0.5) * 100, y: (-p.y * 0.5 + 0.5) * 100, name: a.name, hp: a.hp / a.maxHp, chance: Math.max(2, Math.min(98, hitChance)) });
      }
    }
    const markers: any[] = [];
    if (G.settings.markers) {
      for (const [id, def] of Object.entries(QUESTS)) if ((def as any).markers) markers.push(...(def as any).markers(G.quests[id], (k: string) => G.flag(k)));
      for (const [id, q] of Object.entries(G.quests)) if (id.startsWith('proc_') && q.status === 'active') { const pd = (G as any).procQuests?.[id]; if (pd) markers.push({ ...pd.target }); }
    }
    const enemies: { x: number; z: number }[] = [];
    if (G.hasPerk('observer') || e.threat > 0) for (const a of ctx.actors as Set<Actor>) if (!a.dead && a.faction === 'hostile' && a.curP.distanceTo(e.curP) < 60 && (G.hasPerk('observer') || a.state === 'combat')) enemies.push({ x: a.curP.x, z: a.curP.z });
    let covers: { x: number; z: number }[] = [];
    if (e.tact.on) {
      const hostiles = [...(ctx.actors as Set<Actor>)].filter(a => !a.dead && a.faction === 'hostile');
      for (const pr of (ctx.props.values() as any as Iterable<Prop>)) {
        const d0 = pr.curP.distanceTo(e.curP); if (d0 > 12 || d0 < 1.5) continue;
        let isCover = false;
        for (const a of hostiles) { const de = a.curP.distanceTo(e.curP); if (de < 8) continue; const mid = pr.curP; const toA = a.curP.clone().sub(e.curP); const toP = mid.clone().sub(e.curP); const proj = toP.dot(toA) / Math.max(1, toA.lengthSq()); if (proj < 0.05 || proj > 0.95) continue; const perp = toP.clone().sub(toA.clone().multiplyScalar(proj)); if (perp.length() < 2.5) { isCover = true; break; } }
        if (isCover) covers.push({ x: pr.curP.x, z: pr.curP.z });
        if (covers.length >= 6) break;
      }
    }
    useHud.setState({
      mag, reserve, weapon: id ? ITEMS[id].name : 'Кулаки', interact: label, interactLocked: locked, threat: e.threat, aim: e.aim, yaw: e.yaw,
      px: e.curP.x, pz: e.curP.z, py: e.curP.y, tactical: e.tact.on, ap: Math.round(e.tact.ap * 10) / 10, maxAp: e.tact.maxAp, phase: e.tact.phase,
      targets, locked: e.locked, reloading: e.reloadT > 0, flash: e.flashOn, area: e.areaName, markers, enemies, fps: e.fpsShown, chunks: e.mgr.count,
      bodies: e.physics.world.bodies.len(), held: e.heldProp ? 'объект' : null, speed: e.speedNow,
      stamina: e.stamina, awareness: ctx.awareness ?? 0, focus: e.tact.focus, overwatch: e.tact.overwatch, covers,
      hitMark: Math.max(0, useHud.getState().hitMark - 1),
    });
  }
}
