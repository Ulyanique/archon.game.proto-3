import * as THREE from 'three';
import { RADIO_LINES } from '../content';
import { ctx } from '../ctx';
import { box,geo,mats } from '../gfx';
import { RAPIER } from '../physics';
import { makeTrashPile } from '../prefabs';
import { useGame } from '../store';
import { heightAt,type ExtraSpec } from '../terrain';
import { makeMailbox,makeSatDish,makeWreck } from '../vehicle-kit';

import type { Chunk } from './chunk';

export function spawnChunkExtra(chunk: Chunk, e: ExtraSpec, body: RAPIER.RigidBody) {
    const y = heightAt(e.x, e.z), G = useGame.getState;
    const g = new THREE.Group(); g.position.set(e.x, y, e.z); g.rotation.y = e.ry;
    const pos = (h: number) => new THREE.Vector3(e.x, y + h, e.z);
    const add = () => chunk.addEnt(g);
    switch (e.kind) {
      case 'generator': {
        g.add(box(mats.metal, 3, 1.8, 1.8, 0, 0.9, 0)); g.add(box(mats.amber, 3.05, 0.2, 1.85, 0, 1.4, 0));
        const cy = new THREE.Mesh(geo.cyl, mats.rust); cy.scale.set(0.5, 1.2, 0.5); cy.position.set(-0.8, 2.3, 0); cy.castShadow = true; g.add(cy);
        g.add(box(mats.screen, 0.5, 0.25, 0.04, 0.8, 1.2, 0.92)); add();
        chunk.staticBox(body, e.x, y + 0.9, e.z, 1.5, 0.9, 0.9, e.ry);
        chunk.addInter({ id: e.id, kind: 'generator', pos: () => pos(1), radius: 2.4, label: () => 'Осмотреть генератор', use: () => ctx.engine.inspectGenerator(e.id) });
        break;
      }
      case 'bed': {
        g.add(box(mats.metal, 2, 0.4, 0.9, 0, 0.3, 0)); g.add(box(mats.plastic, 1.9, 0.14, 0.82, 0, 0.55, 0)); g.add(box(mats.panel, 0.4, 0.12, 0.6, -0.7, 0.7, 0)); add();
        chunk.staticBox(body, e.x, y + 0.35, e.z, 1, 0.35, 0.45, e.ry);
        chunk.addInter({ id: e.id, kind: 'bed', pos: () => pos(0.6), radius: 1.5, label: () => 'Лечь спать (8 часов)', use: () => ctx.engine.sleep() });
        break;
      }
      case 'medstation': {
        g.add(box(mats.panel, 0.9, 1.7, 0.5, 0, 0.85, 0)); g.add(box(mats.red, 0.3, 0.3, 0.04, 0, 1.3, 0.26)); g.add(box(mats.screen, 0.4, 0.2, 0.04, 0, 0.9, 0.26)); add();
        chunk.staticBox(body, e.x, y + 0.85, e.z, 0.45, 0.85, 0.25, e.ry);
        chunk.addInter({ id: e.id, kind: 'med', pos: () => pos(1.1), radius: 1.5, label: () => 'Медицинская станция (15 кр.)', use: () => {
          const s = G(); if (s.hp >= s.maxHp()) { s.notify('Вы здоровы. Станция разочарована.'); return; }
          if (!s.removeItem('credits', 15)) { s.notify('Недостаточно кредитов', 'bad'); return; }
          s.setHp(s.maxHp()); s.notify('Станция залатала вас: «Ваша боль нам небезразлична. Ваш кошелёк — тоже.»', 'good'); ctx.audio?.ui('good');
        } });
        break;
      }
      case 'vending': {
        g.add(box(mats.explosive, 1, 1.9, 0.8, 0, 0.95, 0)); g.add(box(mats.screen, 0.7, 1.0, 0.04, 0, 1.15, 0.41)); add();
        chunk.staticBox(body, e.x, y + 0.95, e.z, 0.5, 0.95, 0.4, e.ry);
        chunk.addInter({ id: e.id, kind: 'vending', pos: () => pos(1.1), radius: 1.5, label: () => 'Торговый автомат: паёк (12 кр.)', use: () => {
          const s = G(); if (!s.removeItem('credits', 12)) { s.notify('Автомат: «Ваша платёжеспособность не подтверждена.»', 'bad'); return; }
          s.addItem('ration', 1); s.notify('Автомат: «Вы — наш 4 000 000-й клиент! Приз не предусмотрен.»');
        } });
        break;
      }
      case 'workbench': {
        g.add(box(mats.wood, 2.2, 0.9, 0.9, 0, 0.45, 0)); g.add(box(mats.metal, 0.5, 0.3, 0.4, 0.6, 1.05, 0)); add();
        chunk.staticBox(body, e.x, y + 0.45, e.z, 1.1, 0.45, 0.45, e.ry);
        chunk.addInter({ id: e.id, kind: 'workbench', pos: () => pos(1), radius: 1.8, label: () => 'Верстак: ремонт и крафт', use: () => G().setUi({ craft: true }) });
        break;
      }
      case 'radio': {
        g.add(box(mats.plastic, 0.5, 0.3, 0.25, 0, 0.15, 0)); g.add(box(mats.screen, 0.2, 0.1, 0.02, 0, 0.17, 0.13)); add();
        chunk.staticBox(body, e.x, y + 0.15, e.z, 0.25, 0.15, 0.13, e.ry);
        let i = 0;
        chunk.addInter({ id: e.id, kind: 'radio', pos: () => pos(0.2), radius: 1.3, label: () => 'Включить радио', use: () => { G().notify(RADIO_LINES[(i++ + Math.floor(Math.random() * 3)) % RADIO_LINES.length]); ctx.audio?.radio(pos(0.2)); G().addCodex('bureau'); } });
        break;
      }
      case 'sign': {
        g.add(box(mats.metal, 0.1, 1.6, 0.1, 0, 0.8, 0)); g.add(box(mats.amber, 1.2, 0.7, 0.06, 0, 1.6, 0)); add();
        chunk.addInter({ id: e.id, kind: 'sign', pos: () => pos(1.5), radius: 2, label: () => 'Прочитать табличку', use: () => {
          G().notify(e.text ?? '…', 'info');
          if (e.id === 'sign_vault') { G().setFlag('foundSecret', true); if (!G().quests.echo) G().startQuest('echo', 'Надпись на бетоне: «Проверь стену — ту, что слишком ровная». Осмотрите стены рядом.'); }
        } });
        break;
      }
      case 'breaker': {
        g.add(box(mats.metal, 0.5, 0.9, 0.2, 0, 1.1, 0)); g.add(box(mats.red, 0.1, 0.3, 0.1, 0, 1.2, 0.12)); add();
        chunk.staticBox(body, e.x, y + 1.1, e.z, 0.25, 0.45, 0.1, e.ry);
        chunk.addInter({ id: e.id, kind: 'breaker', pos: () => pos(1.1), radius: 1.5, label: () => (ctx.turretsOff ? 'Рубильник: включить турели' : 'Рубильник: обесточить турели'), use: () => ctx.engine.toggleTurrets() });
        break;
      }
      case 'table': case 'counter': case 'crateStatic': {
        const sx = e.sx ?? 1, sy = e.sy ?? 1, sz = e.sz ?? 1;
        if (e.kind === 'table') { // стол с ножками
          g.add(box(mats.wood, sx, 0.06, sz, 0, sy - 0.03, 0));
          const legW = 0.06; for (let lx of [-1, 1]) for (let lz of [-1, 1]) g.add(box(mats.wood, legW, sy - 0.06, legW, lx * (sx / 2 - 0.08), (sy - 0.06) / 2, lz * (sz / 2 - 0.08)));
        } else { g.add(box(e.kind === 'counter' ? mats.amber : mats.wood, sx, sy, sz, 0, sy / 2, 0)); }
        add(); chunk.staticBox(body, e.x, y + sy / 2, e.z, sx / 2, sy / 2, sz / 2, e.ry); break;
      }
      case 'bench': {
        g.add(box(mats.wood, 1.6, 0.08, 0.4, 0, 0.35, 0));
        for (let lx of [-0.65, 0.65]) { g.add(box(mats.metal, 0.06, 0.35, 0.4, lx, 0.18, 0)); g.add(box(mats.metal, 0.5, 0.06, 0.06, lx, 0.45, -0.12)); }
        add(); chunk.staticBox(body, e.x, y + 0.22, e.z, 0.8, 0.22, 0.22, e.ry); break;
      }
      case 'shelf': {
        for (let ly = 0; ly < 3; ly++) g.add(box(mats.wood, 0.9, 0.04, 0.4, 0, 0.3 + ly * 0.5, 0));
        g.add(box(mats.metal, 0.04, 1.5, 0.4, -0.4, 0.75, 0)); g.add(box(mats.metal, 0.04, 1.5, 0.4, 0.4, 0.75, 0));
        // банки/коробки на полках
        for (let ly = 0; ly < 3; ly++) for (let k = 0; k < 2; k++) g.add(box(mats.amber, 0.18, 0.14, 0.18, -0.2 + k * 0.4, 0.42 + ly * 0.5, 0));
        add(); chunk.staticBox(body, e.x, y + 0.75, e.z, 0.45, 0.75, 0.22, e.ry); break;
      }
      case 'trash': {
        const tp = makeTrashPile(1.1); tp.position.set(0, 0.12, 0); g.add(tp); add(); break;
      }
      case 'fence': {
        const len = e.sx ?? 6; const h = 1.4;
        for (let seg = 0; seg < 3; seg++) {
          const px = -len / 2 + seg * (len / 3) + len / 6;
          g.add(box(mats.metal, 0.08, h, 0.08, px, h / 2, 0));
          g.add(box(mats.wood, len / 3 - 0.06, h * 0.9, 0.04, px, h / 2, 0));
        }
        add(); chunk.staticBox(body, e.x, y + h / 2, e.z, len / 2, h / 2, 0.05, e.ry); break;
      }
      case 'antenna': {
        g.add(box(mats.metal, 0.12, 6, 0.12, 0, 3, 0)); g.add(box(mats.metal, 0.04, 3.2, 0.04, 1.2, 2.2, 0)); g.add(box(mats.metal, 0.04, 3.2, 0.04, -1.2, 2.2, 0)); g.add(box(mats.red, 0.2, 0.2, 0.2, 0, 6.1, 0));
        chunk.staticBox(body, e.x, y + 3, e.z, 0.15, 3, 0.15, e.ry); add(); break;
      }
      case 'laundry': {
        g.add(box(mats.wood, 0.08, 1.7, 0.08, -1.4, 0.85, 0)); g.add(box(mats.wood, 0.08, 1.7, 0.08, 1.4, 0.85, 0));
        const cloths = [0xe8dcc4, 0x6ab0ff, 0xd8452f, 0xe3a23c];
        for (let i = 0; i < 4; i++) g.add(box(new THREE.MeshStandardMaterial({ color: cloths[i], roughness: 0.95 }), 0.45, 0.32, 0.02, -0.9 + i * 0.6, 1.15, 0));
        add(); break;
      }
      case 'wreck': {
        const kind = (e as any).wreck ?? 'car';
        const w = makeWreck(kind); w.position.set(0, 0.25, 0); g.add(w); add();
        chunk.staticBox(body, e.x, y + 0.7, e.z, 2.0, 0.7, 1.0, e.ry);
        // лут в багажнике
        chunk.addInter({ id: e.id, kind: 'container', pos: () => pos(0.8), radius: 1.6, label: () => 'Обыскать остов', use: () => { if (!ctx.ws.containers[e.id]) ctx.ws.containers[e.id] = { items: [{ id: 'scrap_metal', qty: 3 + Math.floor(Math.random() * 5) }, { id: 'wire', qty: 2 }], unlocked: true }; ctx.engine.openContainer(e.id, 'Остов', 0); } });
        break;
      }
      case 'mailbox': { const m = makeMailbox(); g.add(m); add(); chunk.staticBox(body, e.x, y + 0.55, e.z, 0.16, 0.55, 0.09, e.ry); break; }
      case 'satdish': { const s = makeSatDish(); g.add(s); s.position.y = 1.2; add(); break; }
      case 'cable': {
        g.add(box(mats.black, (e.sx ?? 4), 0.06, 0.06, 0, 3.2, 0)); add(); break;
      }
      default: break;
    }
  }
