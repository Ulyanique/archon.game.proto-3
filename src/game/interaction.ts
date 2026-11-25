import { ctx } from './ctx';
import { useGame } from './store';
import { ITEMS } from './data';
import { getDialogue } from './content';
import { heightAt } from './terrain';
import { Prop } from './entities';
import { Actor } from './actor';
import type { Door } from './entities';
import type { Engine } from './engine';

const LOCKS: Record<string, { name: string; keycard?: boolean; hack?: number; pick?: number }> = {
  door_bunker: { name: 'Шлюз Ω-3', keycard: true, hack: 45, pick: 55 },
};

export class Interaction {
  constructor(private e: Engine) {}

  findTarget() {
    const e = this.e;
    const o = e.camera.position, d = e.lookDir();
    const wall = e.physics.cast(o, d, 4.2, e.playerCol);
    const wallT = wall ? wall.toi : 4.2;
    const G = useGame.getState();
    const seeHidden = G.hasPerk('observer');
    let best: any = null, bs = 1e9;
    for (const it of ctx.interactables as Set<any>) {
      if (it.hidden?.()) continue;
      const pos: import('three').Vector3 = it.pos();
      const rel = pos.clone().sub(o);
      const t = rel.dot(d);
      if (t < 0 || t > 4.2) continue;
      const perp = rel.sub(d.clone().multiplyScalar(t)).length();
      if (perp > it.radius * 0.7 + 0.25) continue;
      if (t > wallT + it.radius + 0.3) continue;
      const sc = perp + t * 0.15;
      if (sc < bs) { bs = sc; best = it; }
    }
    void seeHidden;
    e.propHint = null;
    if (!best && wall && wall.ref?.type === 'prop' && wall.toi < 3.4 && !e.heldProp) e.propHint = wall.ref.obj as Prop;
    return best;
  }
  interact() {
    const e = this.e;
    if (e.heldProp) { e.dropHeld(); return; }
    const t = e.target ?? this.findTarget();
    if (t) { e.audio.click(); t.use(); }
  }

  talkTo(a: Actor) {
    const G = useGame.getState();
    const spec = a.spec; if (!spec) return;
    const dlg = getDialogue(spec.dialogue);
    const entry = dlg.entry ? dlg.entry() : 'start';
    ctx.talkingTo = a.id;
    G.setUi({ dialogue: { npcId: a.id, name: a.name, node: entry, role: a.role, dlg: spec.dialogue, trader: spec.trader } });
    const node = dlg.nodes[entry]; node?.enter?.();
  }
  openTerminal(id: string, content: string) {
    const G = useGame.getState();
    G.setUi({ terminal: { id, content } });
    this.e.audio.ui('tick');
    void G;
  }
  openContainer(id: string, name: string, lock: number) {
    const G = useGame.getState(); const st = ctx.ws.containers[id];
    if (!st) return;
    if (!st.unlocked) {
      const r = G.check('lockpicking', lock);
      if (r === 'fail') { G.notify('Замок не поддаётся. Попробуйте ещё раз.', 'bad'); this.e.audio.ui('bad'); return; }
      st.unlocked = true;
      if (r === 'partial') {
        if (G.count('lockpicks') > 0) { G.removeItem('lockpicks', 1); G.notify('Замок вскрыт, но отмычка сломалась', 'info'); }
        else G.notify('Замок вскрыт — грубо и шумно', 'info');
        ctx.noise?.(this.e.curP, 25);
      } else { G.notify('Замок вскрыт', 'good'); G.giveXp(15, 'взлом замка'); }
      this.e.audio.ui('good');
    }
    G.setUi({ loot: { id, name } });
  }
  useDoor(d: Door) {
    const G = useGame.getState();
    if (d.locked) { G.setUi({ lock: { doorId: d.id, name: LOCKS[d.id]?.name ?? 'Замок' } }); return; }
    d.toggle();
  }
  lockMethods(doorId: string) {
    const G = useGame.getState(); const L = LOCKS[doorId]; if (!L) return [];
    const out: { id: string; label: string; ok: boolean; chance?: number }[] = [];
    if (L.keycard) out.push({ id: 'keycard', label: 'Приложить ключ-карту «Ω-3»', ok: G.count('keycard') > 0 });
    if (L.hack) out.push({ id: 'hack', label: `Взломать панель доступа [Взлом систем ${L.hack}]`, ok: true, chance: G.chance('hacking', L.hack) });
    if (L.pick) out.push({ id: 'pick', label: `Вскрыть механический замок [Взлом замков ${L.pick}]`, ok: true, chance: G.chance('lockpicking', L.pick) });
    out.push({ id: 'terminal', label: 'Найти внешний терминал шлюза… (закрыть)', ok: true });
    return out;
  }
  useLock(doorId: string, method: string): string {
    const G = useGame.getState(); const L = LOCKS[doorId]; const d = ctx.doors.get(doorId);
    if (!L || !d) return '';
    const open = (txt: string, xp: number) => { d.unlock(); d.toggle(true); G.setFlag('bunkerOpened', true); G.closeUi(); G.notify(txt, 'good'); if (xp) G.giveXp(xp, 'шлюз открыт'); };
    if (method === 'keycard') { if (!G.count('keycard')) return 'У вас нет ключ-карты.'; open('Карта принята. Шлюз открывается.', 120); return ''; }
    if (method === 'hack') {
      const r = G.check('hacking', L.hack!);
      if (r === 'full') { open('Панель взломана. Шлюз открывается.', 150); return ''; }
      if (r === 'partial') { open('Шлюз открыт, но сработала тихая тревога!', 90); this.alarm(); return ''; }
      this.e.damagePlayer(6, 'shock'); return 'Панель ударила током. Взлом не удался (-6 здоровья).';
    }
    if (method === 'pick') {
      const r = G.check('lockpicking', L.pick!);
      if (r === 'full') { open('Замок поддался. Шлюз открывается.', 130); return ''; }
      if (r === 'partial') { open('Шлюз открыт, но замок сорвал сигнализацию!', 80); this.alarm(); return ''; }
      return 'Отмычка соскочила. Замок упорствует.';
    }
    G.closeUi(); return '';
  }
  alarm() {
    useGame.getState().notify('ТРЕВОГА! Системы безопасности активированы', 'bad');
    for (const a of ctx.actors as Set<Actor>) if (a.faction === 'hostile' && !a.dead && a.curP.distanceTo(this.e.curP) < 80 && a.state !== 'combat') { a.state = 'investigate'; a.noisePos.copy(this.e.curP); a.stateT = 0; }
    this.e.audio.alert(this.e.curP);
  }
  inspectGenerator(id: string) {
    const G = useGame.getState();
    if (id !== 'gen_main') { G.notify('Генератор гудит ровно. Кому-то повезло.'); return; }
    if (G.flag('genInspected')) { G.notify('Генератор исправен. Нагрузка падает на линии «ШЛЮЗ-4».'); return; }
    const r = G.check('repair', 30);
    if (r === 'fail') { G.notify('Вы смотрите на генератор. Генератор смотрит на вас. Никто ничего не понял.', 'info'); return; }
    G.setFlag('genInspected', true);
    G.notify(r === 'full' ? 'Генератор исправен — энергия уходит по линии «ШЛЮЗ-4» на северо-восток.' : 'Генератор вроде исправен. Но что-то не так с линией.', 'good');
    G.giveXp(40, 'осмотр генератора');
    if (G.quests.darkgrid) G.advanceQuest('darkgrid', 2, 'Генератор исправен. Энергию «съедает» линия «ШЛЮЗ-4» — нужен терминал или Тихон, чтобы узнать, куда она ведёт.');
  }
  sleep() {
    const e = this.e; const G = useGame.getState();
    if (e.threat >= 1) { G.notify('Слишком опасно, чтобы спать.', 'bad'); return; }
    useGame.setState({ time: (G.time + 480) % 1440, hunger: Math.min(100, G.hunger + 12), thirst: Math.min(100, G.thirst + 15), hp: G.maxHp() });
    ctx.hour = ((G.time + 480) / 60) % 24;
    e.stamina = 100;
    G.notify('Вы проспали 8 часов. Здоровье восстановлено.', 'good');
    e.save('auto');
  }
  travelTo(x: number, z: number, dist: number) {
    const e = this.e; const G = useGame.getState();
    if (e.threat > 0) { G.notify('Нельзя уходить в разгар опасности', 'bad'); return; }
    e.dropHeld();
    for (let i = 0; i < 6; i++) e.mgr.update(x, z, 40);
    const y = heightAt(x, z) + 1.4;
    e.playerBody.setTranslation({ x, y, z }, true); e.playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    e.curP.set(x, y, z); e.prevP.copy(e.curP);
    const mins = Math.max(2, dist / 60);
    useGame.setState({ time: (G.time + mins) % 1440, hunger: Math.min(100, G.hunger + dist * 0.006), thirst: Math.min(100, G.thirst + dist * 0.008) });
    G.closeUi(); G.notify(`Вы добрались пешим маршрутом (${Math.round(mins)} мин.)`, 'info');
  }
  toggleTurrets() {
    const e = this.e; const G = useGame.getState();
    ctx.turretsOff = !ctx.turretsOff; ctx.ws.misc.turretsOff = ctx.turretsOff;
    G.notify(ctx.turretsOff ? 'Турели обесточены' : 'Турели снова активны', ctx.turretsOff ? 'good' : 'bad');
    if (ctx.turretsOff && !G.flag('breakerUsed')) { G.setFlag('breakerUsed', true); G.giveXp(60, 'тихое отключение турелей'); }
    e.audio.door(e.curP);
  }
  recruitMira(silent = false) {
    const e = this.e;
    for (const a of ctx.actors as Set<Actor>) if (a.id === 'npc_mira') { a.dead = true; a.dispose(); ctx.actors.delete(a); }
    ctx.companion?.dispose();
    const x = e.curP.x - 2, z = e.curP.z - 2;
    const c = new Actor({ id: 'companion_mira', name: 'Мира', type: 'companion', x, z });
    ctx.companion = c; ctx.actors.add(c); c.chunk = '';
    useGame.setState({ companionPresent: true });
    if (!silent) e.audio.ui('good');
  }
  dismissMira() {
    if (ctx.companion) { ctx.companion.dispose(); ctx.actors.delete(ctx.companion); ctx.companion = null; }
    this.e.mgr.refreshAt(0, -68);
  }
  dropItem(id: string, qty: number) {
    const G = useGame.getState(); const e = this.e;
    if (!G.removeItem(id, qty)) return;
    const d = e.lookDir();
    const p = new Prop('loose_' + e.loose++, 'pickup', e.camera.position.x + d.x * 1.2, e.camera.position.y - 0.3, e.camera.position.z + d.z * 1.2, e.yaw);
    p.itemId = id; p.qty = qty; ctx.props.set(p.id, p);
    ctx.interactables.add({ id: p.id, kind: 'pickup', prop: p, chunk: '', pos: () => p.curP, radius: 0.6, hidden: () => !ctx.props.has(p.id), label: () => `Подобрать: ${ITEMS[id].name}${qty > 1 ? ' ×' + qty : ''}`, use: () => { G.addItem(id, qty); ctx.removeProp(p, false); e.audio.ui('tick'); } });
    if (G.equipped.weapon === id && G.count(id) < 1) e.buildViewModel();
  }
  removeProp(p: Prop, rec: boolean) {
    const e = this.e;
    ctx.props.delete(p.id);
    const ch = e.mgr.chunks.get(p.home);
    if (ch) ch.props = ch.props.filter((x) => x !== p);
    if (rec && p.home) ctx.ws.props[p.id] = { x: 0, y: 0, z: 0, removed: true };
    if (e.heldProp === p) e.dropHeld();
    p.dispose();
  }
  spawnDebris(pos: import('three').Vector3) {
    const e = this.e;
    const p = new Prop('loose_' + e.loose++, 'debris', pos.x + (Math.random() - 0.5), pos.y + 0.4, pos.z + (Math.random() - 0.5), Math.random() * 3);
    p.life = 10 + Math.random() * 6; p.body.setLinvel({ x: (Math.random() - 0.5) * 5, y: 2 + Math.random() * 3, z: (Math.random() - 0.5) * 5 }, true);
    ctx.props.set(p.id, p);
  }
}
