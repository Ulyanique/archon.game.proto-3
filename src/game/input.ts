import { useGame, useHud, isUiOpen } from './store';
import { ITEMS } from './data';
import type { Engine } from './engine';

export class Input {
  constructor(private e: Engine) {}

  action(code: string): string | undefined {
    const b = useGame.getState().settings.bindings;
    return Object.keys(b).find((k) => b[k] === code);
  }
  held(a: string) { return this.e.keys.has(useGame.getState().settings.bindings[a]) || (a === 'crouch' && this.e.keys.has('KeyX')); }
  relock() { const e = this.e; if (e.canvas && useGame.getState().phase === 'playing' && !isUiOpen()) { try { (e.canvas.requestPointerLock() as any)?.catch?.(() => undefined); } catch { /* ignore */ } } }
  onLockChange() {
    const e = this.e;
    e.locked = document.pointerLockElement === e.canvas;
    useHud.setState({ locked: e.locked });
    const G = useGame.getState();
    if (!e.locked && G.phase === 'playing' && !isUiOpen() && e.alive) G.setUi({ panel: 'pause' });
  }
  onKey(ev: KeyboardEvent, down: boolean) {
    const e = this.e;
    const G = useGame.getState();
    if (G.phase !== 'playing') return;
    const tag = (ev.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (!down) { e.keys.delete(ev.code); return; }
    if (ev.code === 'Tab' || ev.code === 'Space' || ev.code === 'ControlLeft') ev.preventDefault();
    if (isUiOpen()) {
      if (G.ui.dead) return;
      if (ev.code === 'Escape') { if (G.ui.panel === 'pause' || G.ui.panel === 'settings' || !G.ui.panel) { G.closeUi(); } else G.closeUi(); return; }
      const a = this.action(ev.code);
      const map: Record<string, any> = { inventory: 'inventory', character: 'character', map: 'map', journal: 'quests', menu: 'character' };
      if (a && map[a] && G.ui.panel === map[a] && !G.ui.dialogue && !G.ui.terminal) G.closeUi();
      return;
    }
    e.keys.add(ev.code);
    if (ev.repeat) return;
    const a = this.action(ev.code);
    if (ev.code === 'Escape') { G.setUi({ panel: 'pause' }); return; }
    if (ev.code.startsWith('Digit')) { const n = parseInt(ev.code.slice(5)); if (n >= 1 && n <= 8) e.hotbar(n - 1); return; }
    switch (a) {
      case 'jump': e.jumpBuf = 0.15; break;
      case 'interact': e.interact(); break;
      case 'reload': e.reload(); break;
      case 'grab': e.toggleGrab(); break;
      case 'inventory': G.setUi({ panel: 'inventory' }); break;
      case 'character': G.setUi({ panel: 'character' }); break;
      case 'map': G.setUi({ panel: 'map' }); break;
      case 'journal': G.setUi({ panel: 'quests' }); break;
      case 'menu': G.setUi({ panel: 'character' }); break;
      case 'tactical': e.toggleTactical(); break;
      case 'endTurn': if (e.tact.on) e.endTurn(); break;
      case 'focus': if (ev.type === 'keydown') e.tactFocus(); break;
      case 'overwatch': if (ev.type === 'keydown') e.tactOverwatch(); break;
      case 'flashlight': e.flashOn = !e.flashOn; e.audio.click(); break;
    }
  }
  onMouse(ev: MouseEvent, down: boolean) {
    const e = this.e;
    const G = useGame.getState();
    if (G.phase !== 'playing') return;
    if (down && !e.locked && !isUiOpen() && e.alive) { e.audio.init(); e.relock(); return; }
    if (!e.locked) return;
    if (ev.button === 0) { e.fireHeld = down; if (down) e.fireClick = true; }
    if (ev.button === 2) e.aim = down;
  }
  onMove(ev: MouseEvent) {
    const e = this.e;
    if (!e.locked) return;
    const s = useGame.getState().settings;
    const k = 0.0022 * s.sens * (e.aim ? s.adsSens : 1) * (e.camera.fov / 75);
    e.yaw -= ev.movementX * k;
    e.pitch -= ev.movementY * k * (s.invertY ? -1 : 1);
    e.pitch = Math.max(-1.5, Math.min(1.5, e.pitch));
  }
  onWheel(ev: WheelEvent) {
    const e = this.e;
    if (!e.locked || isUiOpen()) return;
    const hb = useGame.getState().hotbar; const cur = hb.indexOf(useGame.getState().equipped.weapon);
    for (let k = 1; k <= 8; k++) { const i = (((cur + (ev.deltaY > 0 ? k : -k)) % 8) + 8) % 8; const id = hb[i]; if (id && ITEMS[id]?.weapon) { e.hotbar(i); break; } }
  }
  hotbar(i: number) {
    const e = this.e;
    const G = useGame.getState(); const id = G.hotbar[i];
    if (!id || G.count(id) < 1) return;
    const d = ITEMS[id];
    if (d.weapon) { if (G.equipped.weapon !== id) { G.equip(id); e.swapT = 0.35; e.reloadT = 0; e.buildViewModel(); e.audio.click(); } }
    else G.useItem(id);
  }
  pollPad(dt: number) {
    const e = this.e;
    const pads = navigator.getGamepads?.(); const p = pads && pads[0];
    if (!p) return { mx: 0, mz: 0 };
    const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
    e.yaw -= dz(p.axes[2]) * 2.6 * dt * useGame.getState().settings.sens; e.pitch = Math.max(-1.5, Math.min(1.5, e.pitch - dz(p.axes[3]) * 2.2 * dt));
    const b = (p.buttons as any[]).map((x: any) => x.pressed);
    const edge = (i: number) => b[i] && !e.padPrev[i];
    if (edge(0)) e.jumpBuf = 0.15; if (edge(2)) e.interact(); if (edge(3)) e.reload(); if (edge(4)) e.toggleGrab(); if (edge(9)) useGame.getState().setUi({ panel: 'pause' }); if (edge(5)) e.toggleTactical();
    if (edge(7)) e.fireClick = true;
    e.fireHeld = e.fireHeld || b[7]; if (!b[7] && e.padPrev[7]) e.fireHeld = false;
    e.aim = e.aim || b[6];
    e.padPrev = b;
    return { mx: dz(p.axes[0]), mz: -dz(p.axes[1]) };
  }
}
