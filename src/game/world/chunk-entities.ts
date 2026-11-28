import * as THREE from 'three';
import { Actor } from '../actor';
import { ctx } from '../ctx';
import { Door,Prop,PROP_DEFS } from '../entities';
import { box,mats } from '../gfx';
import { RAPIER } from '../physics';
import { makeTerminal } from '../prefabs';
import { useGame } from '../store';
import { heightAt } from '../terrain';

import type { Chunk } from './chunk';

export function spawnChunkEntities(chunk: Chunk, body: RAPIER.RigidBody) {
    const sp = chunk.spec, G = useGame.getState;
    // двери
    for (const b of sp.buildings) {
      const y = heightAt(b.x, b.z);
      for (const gap of b.gaps) {
        if (gap.kind === 'open') continue;
        const d = new Door(gap, b, y, chunk.key);
        chunk.doors.push(d); ctx.doors.set(d.id, d);
        if (gap.kind === 'door') chunk.addInter({
          id: d.id, kind: 'door', pos: () => d.mesh.position.clone().setY(d.base.y), radius: 2.2,
          label: () => (d.broken ? '' : d.locked ? 'Шлюз (закрыт) — осмотреть замок' : d.isOpen() ? 'Закрыть шлюз' : 'Открыть шлюз'),
          hidden: () => d.broken, use: () => ctx.engine.useDoor(d),
        });
        if (gap.kind === 'hidden') chunk.addInter({
          id: d.id, kind: 'hidden', pos: () => d.base.clone(), radius: 1.6,
          label: () => 'Нажать на подозрительную панель', hidden: () => d.broken || !(G().special('PER') >= 7 || G().hasPerk('observer') || G().flag('foundSecret')),
          use: () => { d.toggle(true); G().setFlag('foundSecret', true); if (!G().quests.echo) G().startQuest('echo', 'Вы нашли скрытую дверь в бетонной стене. Внутри — архив.'); G().giveXp(60, 'найден секрет'); },
        });
      }
    }
    // пропы
    for (const p of sp.props) {
      const st = ctx.ws.props[p.id];
      if (st?.removed) continue;
      const def = PROP_DEFS[p.kind];
      const hh = def.shape === 'cyl' ? def.size[1] / 2 : def.size[1] / 2;
      const x = st?.x ?? p.x, z = st?.z ?? p.z;
      const ground = heightAt(x, z);
      const y = st ? Math.max(st.y, ground + hh + 0.05) : ground + (p.y ?? 0) + hh + 0.03;
      const pr = new Prop(p.id, p.kind, x, y, z, p.ry, chunk.key);
      chunk.props.push(pr); ctx.props.set(p.id, pr);
    }
    // NPC и враги
    for (const n of sp.npcs) {
      if (n.id === 'npc_mira' && useGame.getState().companion.recruited) continue;
      const a = new Actor({ id: n.id, type: 'npc', x: n.x, z: n.z, spec: n });
      chunk.addActor(a);
      chunk.addInter({
        id: n.id, kind: 'npc', pos: () => a.chestPos(), radius: 1.4, hidden: () => a.dead,
        label: () => `Поговорить: ${a.name}${a.role ? ' (' + a.role + ')' : ''}${(ctx.hour >= 22 || ctx.hour < 6) && a.role !== 'Охрана' && !a.spec?.look.robot ? ' — сонный' : ''}`,
        use: () => ctx.engine.talkTo(a),
      });
    }
    for (const e of sp.enemies) {
      const a = new Actor({ id: e.id, type: e.type, x: e.x, z: e.z, patrol: e.patrol });
      if (e.type === 'turret' && ctx.ws.misc.turretsOff) a.disabled = true;
      if (a.st.machine && ctx.machinesDisabled) a.disabled = true;
      chunk.addActor(a);
    }
    // терминалы — теперь из примитивов
    for (const t of sp.terminals) {
      const y = heightAt(t.x, t.z);
      const g = makeTerminal();
      g.position.set(t.x, y, t.z); g.rotation.y = t.ry;
      chunk.addEnt(g);
      chunk.staticBox(body, t.x, y + 0.55, t.z, 0.35, 0.55, 0.25, t.ry);
      chunk.addInter({ id: t.id, kind: 'terminal', pos: () => new THREE.Vector3(t.x, y + 1.1, t.z), radius: 1.1, label: () => 'Терминал', use: () => ctx.engine.openTerminal(t.id, t.content) });
    }
    // контейнеры
    for (const c of sp.containers) {
      const y = heightAt(c.x, c.z);
      if (!ctx.ws.containers[c.id]) ctx.ws.containers[c.id] = { items: c.loot.map((x) => ({ ...x })), unlocked: c.lock === 0 };
      const st = ctx.ws.containers[c.id];
      const g = new THREE.Group(); g.position.set(c.x, y, c.z); g.rotation.y = c.ry;
      let h = 0.5;
      if (c.corpse) { g.add(box(mats.concreteDark, 1.7, 0.22, 0.5, 0, 0.12, 0)); g.add(box(mats.skin, 0.24, 0.22, 0.24, 0.95, 0.14, 0)); h = 0.3; chunk.staticBox(body, c.x, y + 0.15, c.z, 0.85, 0.15, 0.25, c.ry); }
      else if (/Шкаф|Сейф|Контейнер|Служебн/.test(c.name)) { g.add(box(mats.metal, 0.9, 1.9, 0.55, 0, 0.95, 0)); g.add(box(mats.amber, 0.6, 0.06, 0.02, 0, 1.4, 0.28)); h = 1.0; chunk.staticBox(body, c.x, y + 0.95, c.z, 0.45, 0.95, 0.28, c.ry); }
      else { g.add(box(mats.wood, 1.1, 0.7, 0.75, 0, 0.35, 0)); g.add(box(mats.metal, 1.14, 0.1, 0.8, 0, 0.7, 0)); h = 0.5; chunk.staticBox(body, c.x, y + 0.35, c.z, 0.55, 0.35, 0.38, c.ry); }
      chunk.addEnt(g);
      chunk.addInter({
        id: c.id, kind: 'container', pos: () => new THREE.Vector3(c.x, y + h, c.z), radius: 1.2,
        label: () => (st.items.length === 0 ? `${c.name} (пусто)` : !st.unlocked ? `${c.name} — заперто [Взлом замков ${c.lock}]` : `Обыскать: ${c.name}`),
        use: () => ctx.engine.openContainer(c.id, c.name, c.lock),
      });
    }
    // прочее
    for (const e of sp.extras) chunk.spawnExtra(e, body);
  }
