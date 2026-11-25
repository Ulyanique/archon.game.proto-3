import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Physics, RAPIER } from './physics';
import { ctx, newWorldState } from './ctx';
import { exposurePerSecond, sicknessDamage, nearestZone, RAD_SICK_AT, RAD_CRITICAL_AT } from './radiation';
import { wearPerShot, dmgFactor, jamChance } from './durability';
import { tacticalAp, apCostFor, movementSpreadFactor, FOCUS_COST, OVERWATCH_COST, FOCUS_SPREAD, FOCUS_DMG, OVERWATCH_SPREAD, OVERWATCH_DMG } from './tactics';
import { useGame, useHud, isUiOpen, type Character } from './store';
import { ITEMS, type WeaponStats } from './data';
import { ChunkManager } from './world';
import { Actor } from './actor';
import { Prop } from './entities';
import { Combat } from './combat';
import { AudioManager } from './audio';
import { makeSky, Particles, skyAt, shared, mats, glowMaterial } from './gfx';
import { QUESTS } from './content';
import { heightAt, areasNear, surfaceAt, type Area, type Surface } from './terrain';
import { bobOffset, smoothTo, leanRoll, landDip } from './camera-fx';
import { newRecoil, addRecoil, stepRecoil, clearRecoil, breathSway } from './recoil';
import { bus } from './bus';
import { writeSave, readSave } from './save';
import { getDialogue, RADIO_LINES } from './content';
import type { Door } from './entities';

const Q = {
  low: { pr: 1, shadow: 0, R: 3 }, medium: { pr: 1.25, shadow: 1024, R: 4 }, high: { pr: 1.5, shadow: 2048, R: 5 }, ultra: { pr: 2, shadow: 4096, R: 6 },
};
const STEP = 1 / 60;
const LOCKS: Record<string, { name: string; keycard?: boolean; hack?: number; pick?: number }> = {
  door_bunker: { name: 'Шлюз Ω-3', keycard: true, hack: 45, pick: 55 },
};
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UNARMED: WeaponStats = { skill: 'unarmed', kind: 'melee', dmg: 8, vel: 6, bm: 1.0, rpm: 100, mag: 0, ammo: '', pellets: 1, spread: 0, reload: 0, ap: 2, pen: 0, auto: false, recoil: 0.2, drag: 0, grav: 0, range: 2, len: 0.3, snd: 0 };

export class Engine {
  renderer!: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(75, 1, 0.1, 7000);
  container!: HTMLElement; canvas!: HTMLCanvasElement;
  physics!: Physics; mgr = new ChunkManager(); combat!: Combat; audio = new AudioManager(); fx!: Particles;
  sky!: THREE.Mesh; sun!: THREE.DirectionalLight; hemi!: THREE.HemisphereLight; flash!: THREE.SpotLight; lampLights: THREE.PointLight[] = [];
  inited = false; running = false; raf = 0; last = 0; acc = 0; alpha = 0;
  // игрок
  playerBody!: RAPIER.RigidBody; playerCol!: RAPIER.Collider; halfH = 0.45; crouched = false; grounded = false; coyote = 0; jumpBuf = 0; prevVy = 0; airVy = 0;
  yaw = 0; pitch = 0; stamina = 100; sprinting = false; eyeH = 1.55; speedNow = 0; stepDist = 0; alive = true; flashOn = false; aim = false; aimT = 0;
  prevP = V(); curP = V(); eye = V(); fwd = V(0, 0, -1); kick = 0; bloom = 0; bob = 0; hurtT = 0;
  // камера: фаза покачивания привязана к пройденному расстоянию, а не ко времени
  bobDist = 0; roll = 0; landT = 99; landVy = 0; strafeT = 0; prevYaw = 0; yawVel = 0;
  recoil = newRecoil(); sinceShot = 99;
  // ввод
  keys = new Set<string>(); fireHeld = false; fireClick = false; padPrev: boolean[] = []; locked = false; interactT = 0; target: any = null; propHint: Prop | null = null;
  // оружие
  fireT = 0; reloadT = 0; reloadDur = 0; reloadWpn = ''; swapT = 0; vm = new THREE.Group(); vmId = ''; vmKick = 0; meleeT = 0; vmWall = 0;
  heldProp: Prop | null = null; holdDist = 2;
  // тактика
  tact = { on: false, ap: 0, maxAp: 0, phase: 'player' as 'player' | 'enemy', enemyT: 0, act: 0, focus: false, overwatch: false };
  // мир
  clock = 0; hudT = 0; senseT = 0; threat = 0; threatSmooth = 0; areaName = ''; curArea: Area | null = null; loose = 0; fpsAcc = 0; fpsN = 0; fpsShown = 0;
  autosaveT = 0; playTime = 0; survT = 0; lampT = 0; skyT = 0; safetyT = 0; radHurtT = 0; dustT = 0; contextLost = false; shakeV = V(); procT = 0;
  /** микро-замедление времени на попадании: главный источник «дорогого» ощущения стрельбы */
  hitStop = 0;

  constructor() {
    bus.on('door:unlock', (id: string) => { const d = ctx.doors.get(id); if (d) { d.unlock(); d.toggle(true); } });
    bus.on('machines:disable', () => { ctx.machinesDisabled = true; ctx.ws.misc.machinesDisabled = true; for (const a of ctx.actors as Set<Actor>) if (a.st.machine) a.disabled = true; });
    bus.on('machines:friendly', () => { ctx.machinesFriendly = true; ctx.ws.misc.machinesFriendly = true; });
    bus.on('companion:recruit', () => this.recruitMira());
    bus.on('companion:dismiss', () => this.dismissMira());
    bus.on('world:power', () => this.lampT = 0);
  }

  // ======================= ИНИЦИАЛИЗАЦИЯ =======================
  mount(container: HTMLElement) {
    if (this.container === container) return;
    this.container = container;
    const q = useGame.getState().settings.quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: q !== 'low', powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.canvas.style.cssText = 'width:100%;height:100%;display:block';
    container.appendChild(this.canvas);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.contextLost = true; useHud.setState({ contextLost: true }); });
    this.canvas.addEventListener('webglcontextrestored', () => { this.contextLost = false; useHud.setState({ contextLost: false }); });
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('mousedown', (e) => this.onMouse(e, true));
    window.addEventListener('mouseup', (e) => this.onMouse(e, false));
    window.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('wheel', (e) => this.onWheel(e), { passive: true });
    window.addEventListener('contextmenu', (e) => { if (useGame.getState().phase === 'playing') e.preventDefault(); });
    // Предупреждение о закрытии вкладки: только при активной игре, включённом автозахвате
    // и если игрок сам не отключил его в настройках (иначе браузер «не отпускает» страницу).
    window.addEventListener('beforeunload', (ev) => {
      const st = useGame.getState();
      if (st.phase === 'playing' && this.alive && st.settings.autosave && this.playTime > 60) {
        ev.preventDefault(); ev.returnValue = '';
      }
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.fireHeld = false; this.aim = false; });
    document.addEventListener('pointerlockchange', () => this.onLockChange());
    document.addEventListener('visibilitychange', () => { if (document.hidden && useGame.getState().phase === 'playing' && this.alive && useGame.getState().settings.autosave) this.save('auto'); });
    useGame.subscribe((s, p) => {
      const o = (u: typeof s.ui) => !!(u.panel || u.dialogue || u.terminal || u.loot || u.trade || u.lock || u.craft || u.dead);
      if (s.phase !== 'playing') return;
      if (o(s.ui) && !o(p.ui)) { this.keys.clear(); this.fireHeld = false; this.aim = false; if (document.pointerLockElement) document.exitPointerLock(); }
      if (!o(s.ui) && o(p.ui)) { ctx.talkingTo = null; this.relock(); }
      if (s.settings !== p.settings) { this.applySettings(); }
    });
    this.resize();
  }

  initScene() {
    if (this.inited) return;
    this.inited = true;
    const scene = this.scene;
    scene.add(this.camera);
    try {
      const pm = new THREE.PMREMGenerator(this.renderer);
      scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.3;
    } catch (e) { console.warn('Environment map unavailable', e); }
    scene.fog = new THREE.Fog(0x889088, 40, 300);
    this.sky = makeSky(); scene.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
    this.sun.castShadow = true; this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 260;
    const sc = this.sun.shadow.camera; sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xa0b0b8, 0x4a4a40, 1);
    scene.add(this.hemi);
    this.flash = new THREE.SpotLight(0xfff2d0, 0, 45, 0.5, 0.5, 1.6);
    this.camera.add(this.flash, this.flash.target); this.flash.target.position.set(0, 0, -5);
    for (let i = 0; i < 16; i++) { const l = new THREE.PointLight(0xffd9a0, 0, 20, 2); l.castShadow = false; l.shadow.mapSize.set(512, 512); scene.add(l); this.lampLights.push(l); }
    this.fx = new Particles(scene);
    this.camera.add(this.vm); this.vm.position.set(0.22, -0.2, -0.45);
    ctx.scene = scene; ctx.camera = this.camera; ctx.fx = this.fx; ctx.audio = this.audio; ctx.engine = this;
    ctx.actors = new Set(); ctx.props = new Map(); ctx.doors = new Map(); ctx.interactables = new Set(); ctx.lamps = [];
    ctx.hasPerk = (id: string) => useGame.getState().hasPerk(id);
    ctx.critChance = () => 0.03 + useGame.getState().character.special.LCK * 0.012;
    ctx.notify = (t: string, k?: any) => useGame.getState().notify(t, k);
    ctx.hitMark = (big: boolean, kind?: 'hit' | 'head' | 'kill' | 'armor', critical?: boolean) =>
      useHud.setState({ hitMark: big ? 2 : 1, hitKind: kind ?? 'hit', critical: !!critical });
    ctx.removeProp = (p: Prop, rec: boolean) => this.removeProp(p, rec);
    ctx.spawnDebris = (pos: THREE.Vector3) => this.spawnDebris(pos);
    ctx.player = { pos: this.curP, eye: this.eye, fwd: this.fwd, alive: true, crouch: false, sprint: false, speed: 0, stealth: 0, flashlight: false };
    ctx.hour = 17.5; ctx.night = 0; ctx.talkingTo = null; ctx.companion = null;
    this.audio.occluded = (p) => { const o = this.camera.position; const d = p.clone().sub(o); const L = d.length(); if (L < 3) return false; const h = ctx.physics.cast(o, d.normalize(), L - 0.5, this.playerCol); return !!h && h.ref?.type !== 'prop'; };
    this.applySettings();
  }

  applySettings() {
    const s = useGame.getState().settings, q = Q[s.quality];
    if (!this.renderer) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr));
    this.renderer.shadowMap.enabled = q.shadow > 0;
    if (this.sun) {
      this.sun.castShadow = q.shadow > 0;
      if (this.sun.shadow.mapSize.x !== q.shadow && q.shadow > 0) { this.sun.shadow.mapSize.set(q.shadow, q.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null as any; }
    }
    this.mgr.R = q.R; this.mgr.RP = Math.min(2, q.R - 1);
    if (this.scene.fog) { (this.scene.fog as THREE.Fog).near = q.R * 12; (this.scene.fog as THREE.Fog).far = q.R * 64 * 0.92; }
    this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx, ambient: s.ambient });
    this.resize();
    useHud.setState({ backend: (navigator as any).gpu ? 'WebGL2 (WebGPU доступен — резервный режим)' : 'WebGL2' });
  }
  resize() {
    if (!this.renderer || !this.container) return;
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  // ======================= СТАРТ / ЗАГРУЗКА / СОХРАНЕНИЕ =======================
  async startNew(c: Character) { useGame.getState().newGame(c); await this.begin(null); }
  async startLoad(slot: string) {
    useGame.getState().setPhase('loading'); useGame.getState().setLoading('Чтение сохранения…', 0.02);
    const data = await readSave(slot);
    if (!data) { useGame.getState().notify('Сохранение повреждено или не найдено', 'bad'); useGame.getState().setPhase('menu'); return; }
    useGame.getState().restore(data.game);
    await this.begin(data);
  }
  snapshot() {
    const g = useGame.getState();
    const t = this.playerBody?.translation();
    return { game: { ...g.snapshot(), hp: g.hp, time: g.time }, player: { x: t?.x ?? 0, y: t?.y ?? 0, z: t?.z ?? 0, yaw: this.yaw, pitch: this.pitch, stamina: this.stamina }, ws: ctx.ws, misc: { playTime: this.playTime } };
  }
  async save(slot: string) {
    if (!this.alive || !this.playerBody) return false;
    try {
      const g = useGame.getState();
      await writeSave(slot, this.snapshot(), { name: g.character.name, level: g.character.level, area: this.areaName || 'Пустоши', playMin: Math.round(this.playTime / 60) });
      if (slot !== 'auto') g.notify('Игра сохранена', 'good');
      return true;
    } catch (e) { console.error(e); g_notify('Не удалось сохранить игру'); return false; }
  }

  async begin(load: any | null) {
    const G = useGame.getState();
    this.running = false; cancelAnimationFrame(this.raf);
    G.setPhase('loading'); G.setLoading('Инициализация физики Rapier3D…', 0.05);
    this.initScene();
    this.mgr.clear();
    ctx.companion?.dispose(); ctx.companion = null;
    this.combat?.reset();
    ctx.actors.clear(); ctx.props.clear(); ctx.doors.clear(); ctx.interactables.clear(); ctx.lamps.length = 0;
    for (const o of [...this.scene.children]) if ((o as any).userData?.temp) this.scene.remove(o);
    if (this.physics) { try { this.physics.world.free(); } catch { /* ignore */ } }
    this.physics = await Physics.create();
    ctx.physics = this.physics;
    if (!this.combat) this.combat = new Combat(this);
    ctx.ws = load ? load.ws : newWorldState();
    ctx.machinesDisabled = !!ctx.ws.misc.machinesDisabled; ctx.machinesFriendly = !!ctx.ws.misc.machinesFriendly; ctx.turretsOff = !!ctx.ws.misc.turretsOff;
    this.heldProp = null; ctx.heldProp = null; this.alive = true; ctx.player.alive = true;
    this.tact.on = false; this.tact.focus = false; this.tact.overwatch = false; this.reloadT = 0; this.fireT = 0; this.crouched = false; this.halfH = 0.45;
    this.yaw = load?.player.yaw ?? 0; this.pitch = load?.player.pitch ?? 0; this.stamina = load?.player.stamina ?? 100; this.playTime = load?.misc?.playTime ?? 0;
    const sx = load?.player.x ?? 0, sz = load?.player.z ?? -28;
    let sy = load?.player.y ?? heightAt(sx, sz) + 1.2;
    sy = Math.max(sy, heightAt(sx, sz) + 0.9);
    // загрузка мира
    G.setLoading('Генерация бесконечного мира…', 0.1);
    const R = this.mgr.R, RP = this.mgr.RP;
    for (let i = 0; i < 600; i++) {
      this.mgr.update(sx, sz, 4);
      const phys = [...this.mgr.chunks.values()].filter((c) => c.phys).length;
      const need = (2 * RP + 1) ** 2, vis = (2 * R + 1) ** 2;
      G.setLoading('Потоковая загрузка регионов…', 0.1 + 0.8 * Math.min(1, (this.mgr.chunks.size / vis) * 0.7 + (phys / need) * 0.3));
      if (phys >= need && this.mgr.chunks.size >= vis) break;
      await new Promise((r) => setTimeout(r, 0));
    }
    // игрок
    this.playerBody = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(sx, sy, sz).enabledRotations(false, false, false).setCanSleep(false));
    this.playerCol = this.physics.world.createCollider(RAPIER.ColliderDesc.capsule(0.45, 0.35).setMass(80).setFriction(0).setRestitution(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), this.playerBody);
    this.physics.reg(this.playerCol, { type: 'player' });
    this.curP.set(sx, sy, sz); this.prevP.copy(this.curP);
    if (useGame.getState().companion.recruited) this.recruitMira(true);
    G.setLoading('Готово', 1);
    this.buildViewModel(true);
    ctx.hour = (useGame.getState().time / 60) % 24;
    this.audio.init();
    G.setPhase('playing');
    this.running = true; this.last = performance.now(); this.acc = 0;
    this.raf = requestAnimationFrame((t) => this.frame(t));
    this.relock();
    if (!load) setTimeout(() => G.notify('Добро пожаловать в ARCHON. Тихий Шлюз — впереди. Нажмите T в бою для тактического режима.'), 800);
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf); if (document.pointerLockElement) document.exitPointerLock(); }

  // ======================= ВВОД =======================
  action(code: string): string | undefined {
    const b = useGame.getState().settings.bindings;
    return Object.keys(b).find((k) => b[k] === code);
  }
  held(a: string) { return this.keys.has(useGame.getState().settings.bindings[a]) || (a === 'crouch' && this.keys.has('KeyX')); }
  relock() { if (this.canvas && useGame.getState().phase === 'playing' && !isUiOpen()) { try { (this.canvas.requestPointerLock() as any)?.catch?.(() => undefined); } catch { /* ignore */ } } }
  onLockChange() {
    this.locked = document.pointerLockElement === this.canvas;
    useHud.setState({ locked: this.locked });
    const G = useGame.getState();
    if (!this.locked && G.phase === 'playing' && !isUiOpen() && this.alive) G.setUi({ panel: 'pause' });
  }
  onKey(e: KeyboardEvent, down: boolean) {
    const G = useGame.getState();
    if (G.phase !== 'playing') return;
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (!down) { this.keys.delete(e.code); return; }
    if (e.code === 'Tab' || e.code === 'Space' || e.code === 'ControlLeft') e.preventDefault();
    if (isUiOpen()) {
      if (G.ui.dead) return;
      if (e.code === 'Escape') { if (G.ui.panel === 'pause' || G.ui.panel === 'settings' || !G.ui.panel) { G.closeUi(); } else G.closeUi(); return; }
      const a = this.action(e.code);
      const map: Record<string, any> = { inventory: 'inventory', character: 'character', map: 'map', journal: 'quests', menu: 'character' };
      if (a && map[a] && G.ui.panel === map[a] && !G.ui.dialogue && !G.ui.terminal) G.closeUi();
      return;
    }
    this.keys.add(e.code);
    if (e.repeat) return;
    const a = this.action(e.code);
    if (e.code === 'Escape') { G.setUi({ panel: 'pause' }); return; }
    if (e.code.startsWith('Digit')) { const n = parseInt(e.code.slice(5)); if (n >= 1 && n <= 8) this.hotbar(n - 1); return; }
    switch (a) {
      case 'jump': this.jumpBuf = 0.15; break;
      case 'interact': this.interact(); break;
      case 'reload': this.reload(); break;
      case 'grab': this.toggleGrab(); break;
      case 'inventory': G.setUi({ panel: 'inventory' }); break;
      case 'character': G.setUi({ panel: 'character' }); break;
      case 'map': G.setUi({ panel: 'map' }); break;
      case 'journal': G.setUi({ panel: 'quests' }); break;
      case 'menu': G.setUi({ panel: 'character' }); break;
      case 'tactical': this.toggleTactical(); break;
      case 'endTurn': if (this.tact.on) this.endTurn(); break;
      case 'focus': if (e.type === 'keydown') this.tactFocus(); break;
      case 'overwatch': if (e.type === 'keydown') this.tactOverwatch(); break;
      case 'flashlight': this.flashOn = !this.flashOn; this.audio.click(); break;
    }
  }
  onMouse(e: MouseEvent, down: boolean) {
    const G = useGame.getState();
    if (G.phase !== 'playing') return;
    if (down && !this.locked && !isUiOpen() && this.alive) { this.audio.init(); this.relock(); return; }
    if (!this.locked) return;
    if (e.button === 0) { this.fireHeld = down; if (down) this.fireClick = true; }
    if (e.button === 2) this.aim = down;
  }
  onMove(e: MouseEvent) {
    if (!this.locked) return;
    const s = useGame.getState().settings;
    const k = 0.0022 * s.sens * (this.aim ? s.adsSens : 1) * (this.camera.fov / 75);
    this.yaw -= e.movementX * k;
    this.pitch -= e.movementY * k * (s.invertY ? -1 : 1);
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));
  }
  onWheel(e: WheelEvent) {
    if (!this.locked || isUiOpen()) return;
    const hb = useGame.getState().hotbar; const cur = hb.indexOf(useGame.getState().equipped.weapon);
    for (let k = 1; k <= 8; k++) { const i = (((cur + (e.deltaY > 0 ? k : -k)) % 8) + 8) % 8; const id = hb[i]; if (id && ITEMS[id]?.weapon) { this.hotbar(i); break; } }
  }
  hotbar(i: number) {
    const G = useGame.getState(); const id = G.hotbar[i];
    if (!id || G.count(id) < 1) return;
    const d = ITEMS[id];
    if (d.weapon) { if (G.equipped.weapon !== id) { G.equip(id); this.swapT = 0.35; this.reloadT = 0; this.buildViewModel(); this.audio.click(); } }
    else G.useItem(id);
  }
  pollPad(dt: number) {
    const pads = navigator.getGamepads?.(); const p = pads && pads[0];
    if (!p) return { mx: 0, mz: 0 };
    const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
    this.yaw -= dz(p.axes[2]) * 2.6 * dt * useGame.getState().settings.sens; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - dz(p.axes[3]) * 2.2 * dt));
    const b = p.buttons.map((x) => x.pressed);
    const edge = (i: number) => b[i] && !this.padPrev[i];
    if (edge(0)) this.jumpBuf = 0.15; if (edge(2)) this.interact(); if (edge(3)) this.reload(); if (edge(4)) this.toggleGrab(); if (edge(9)) useGame.getState().setUi({ panel: 'pause' }); if (edge(5)) this.toggleTactical();
    if (edge(7)) this.fireClick = true;
    this.fireHeld = this.fireHeld || b[7]; if (!b[7] && this.padPrev[7]) this.fireHeld = false;
    this.aim = this.aim || b[6];
    this.padPrev = b;
    return { mx: dz(p.axes[0]), mz: -dz(p.axes[1]) };
  }

  // ======================= ГЛАВНЫЙ ЦИКЛ =======================
  timeScale(): number {
    if (isUiOpen() || !this.alive) return 0;
    // хитстоп: короткое почти-замирание, чтобы попадание «читалось» телом, а не только цифрой
    if (this.hitStop > 0) return 0.12;
    if (!this.tact.on) return 1;
    if (this.tact.phase === 'enemy') return 1;
    return this.tact.act > 0 || !this.grounded || (this.moveIntent && this.tact.ap > 0) ? 1 : 0;
  }
  moveIntent = false;

  frame(now: number) {
    if (!this.running) return;
    this.raf = requestAnimationFrame((t) => this.frame(t));
    const real = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (this.contextLost) return;
    try { this.tick(real); } catch (e) { console.error('frame error', e); }
  }

  tick(real: number) {
    const G = useGame.getState();
    this.fpsAcc += real; this.fpsN++;
    if (this.fpsAcc > 0.5) { this.fpsShown = Math.round(this.fpsN / this.fpsAcc); this.fpsAcc = 0; this.fpsN = 0; }
    const pad = this.pollPad(real);
    const ts = this.timeScale();
    const dt = real * ts;
    if (this.hitStop > 0) this.hitStop = Math.max(0, this.hitStop - real);
    // тактика: таймеры реального времени
    if (this.tact.on) {
      if (this.tact.act > 0) this.tact.act -= real;
      if (this.tact.phase === 'enemy') { this.tact.enemyT -= real; if (this.tact.overwatch && this.tact.enemyT < 1.8 && this.tact.enemyT > 1.6) this.tryOverwatchShot(); if (this.tact.enemyT <= 0) { this.tact.phase = 'player'; this.tact.ap = this.tact.maxAp; this.tact.overwatch = false; G.notify('Ваш ход', 'good'); } }
      else if (this.tact.ap <= 0.01 && this.tact.act <= 0 && this.grounded) this.endTurn();
    }
    this.pad = pad;
    if (this.alive && !isUiOpen()) this.handleActions(real);
    this.acc += dt;
    let guard = 0;
    while (this.acc >= STEP && guard++ < 6) { this.fixedStep(STEP); this.acc -= STEP; }
    if (guard >= 6) this.acc = 0;
    this.alpha = this.acc / STEP;
    if (dt > 0) this.simFrame(dt);
    this.visual(real, dt);
    this.renderer.render(this.scene, this.camera);
  }
  pad = { mx: 0, mz: 0 };

  simFrame(dt: number) {
    const G = useGame.getState();
    // время
    this.clock += dt; this.playTime += dt;
    const minutes = (G.time + dt * 1) % 1440;
    ctx.hour = (minutes / 60) % 24;
    this.hudT += dt;
    // акторы
    const now = performance.now() / 1000;
    for (const a of ctx.actors as Set<Actor>) a.update(dt, now);
    // пропы: debris/дальние
    this.safetyT += dt;
    if (this.safetyT > 1) {
      this.safetyT = 0;
      for (const p of [...ctx.props.values()] as Prop[]) {
        const gy = heightAt(p.curP.x, p.curP.z);
        if (p.curP.y < gy - 3) { p.body.setTranslation({ x: p.curP.x, y: gy + 1.5, z: p.curP.z }, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
        if (p.life > 0) { p.life -= 1; if (p.life <= 0) ctx.removeProp(p, false); }
        else if (!p.home && p.curP.distanceTo(this.curP) > 150) ctx.removeProp(p, false);
      }
      const py = this.playerBody.translation();
      const ph = heightAt(py.x, py.z);
      if (py.y < ph - 4) { this.playerBody.setTranslation({ x: py.x, y: ph + 2, z: py.z }, true); this.playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true); }
      for (const a of ctx.actors as Set<Actor>) {
        const t = a.body.translation(); const gh = heightAt(t.x, t.z);
        if (a.type !== 'turret' && t.y < gh - 4) a.body.setTranslation({ x: t.x, y: gh + 2, z: t.z }, true);
      }
      for (const it of [...ctx.interactables]) if (it.kind === 'pickup' && it.prop && !ctx.props.has(it.prop.id)) ctx.interactables.delete(it);
    }
    // выживание
    this.survT += dt;
    if (this.survT >= 1) {
      this.survT = 0;
      const s = G.settings.survival, rate = s === 'off' ? 0 : s === 'light' ? 0.04 : 0.08;
      const mult = (G.hasPerk('survivor') ? 0.5 : 1) * (1 - G.skill('survival') / 400);
      let hunger = G.hunger + rate * mult, thirst = G.thirst + rate * 1.3 * mult;
      hunger = Math.min(100, hunger); thirst = Math.min(100, thirst);
      let hp = G.hp;
      if ((hunger >= 100 || thirst >= 100) && s !== 'off') hp -= 0.3;
      else if (hp < G.maxHp() && hunger < 70 && thirst < 70) hp = Math.min(G.maxHp(), hp + 0.03);
      useGame.setState({ time: (G.time + 1 / 3) % 1440, hunger, thirst, hp });
      if (hp <= 0 && this.alive) this.die();
      // ---- радиация: дозиметр, заражение, лучевая болезнь ----
      const suitOn = G.equipped.armor === 'techsuit';
      const radRate = exposurePerSecond(this.curP.x, this.curP.z, { hasTechsuit: suitOn, survival: G.skill('survival') });
      useHud.setState({ radRate });
      if (radRate > 0.004) {
        G.addRad(radRate); // тик ровно 1 Гц — прирост в рентгенах в секунду
        if (Math.random() < 0.3 + radRate * 0.4) this.audio.geiger(Math.min(1, 0.4 + radRate * 0.2));
      }
      // свежий снапшот: G выше — срез на начало кадра, после addRad устарел
      const G2 = useGame.getState();
      if (radRate > 0.004 && !G2.flag('radWarned')) {
        G2.setFlag('radWarned', true);
        const zn = nearestZone(this.curP.x, this.curP.z);
        G2.notify(suitOn
          ? `Фон держит технокостюм (${zn?.name ?? 'неизвестная зона'}).`
          : `Счётчик Гейгера трещит! Источник: ${zn?.name ?? 'неизвестно'}. Нужен технокостюм или быстрый уход.`, 'bad');
      }
      const radNow = G2.rad;
      if (radNow >= RAD_SICK_AT) {
        this.radHurtT -= 1;
        if (this.radHurtT <= 0) { this.damagePlayer(sicknessDamage(radNow), 'radiation'); this.radHurtT = 3; }
        if (!G2.flag('radStage55')) { G2.setFlag('radStage55', true); G2.notify('Горечь во рту, тремор пальцев. Нужен антирад или медик.', 'bad'); }
        if (radNow >= RAD_CRITICAL_AT && !G2.flag('radStage85')) { G2.setFlag('radStage85', true); G2.notify('Вас лихорадит и бросает в жар. Это лучевая болезнь — срочно к медицине.', 'bad'); }
      } else this.radHurtT = 0;
      this.autosaveT += 1;
      if (this.autosaveT > 240 && G.settings.autosave && !this.tact.on && this.threat < 1) { this.autosaveT = 0; this.save('auto'); }
      this.dustT += 1;
      if (this.dustT > 9 && !this.tact.on) {
        this.dustT = 0;
        const wild = !this.curArea || this.curArea.kind !== 'settlement';
        if (wild && Math.random() < 0.7) {
          const r = 18 + Math.random() * 22, a = Math.random() * Math.PI * 2;
          const p = { x: this.curP.x + Math.cos(a) * r, y: this.curP.y + 4 + Math.random() * 6, z: this.curP.z + Math.sin(a) * r };
          this.fx.emit(p, wild ? 0x8a8a78 : 0x9a9a82, 1, 0.15 + Math.random() * 0.4, 8 + Math.random() * 6, -0.04 + Math.random() * 0.08);
        }
      }
    }
  }

  fixedStep(h: number) {
    for (const p of ctx.props.values() as Iterable<Prop>) p.snap();
    for (const a of ctx.actors as Set<Actor>) a.snap();
    ctx.companion?.snap();
    this.prevP.copy(this.curP);
    this.playerStep(h);
    this.holdStep(h);
    for (const d of ctx.doors.values() as Iterable<Door>) d.step(h);
    this.physics.step();
    const t = this.playerBody.translation(); this.curP.set(t.x, t.y, t.z);
    for (const p of ctx.props.values() as Iterable<Prop>) {
      p.read();
      if (p.fuse > 0) { p.fuse -= h; if (p.fuse <= 0) { p.exploded = true; ctx.scheduleExplosion(p, p.thrownBy || 'player'); } }
    }
    for (const a of ctx.actors as Set<Actor>) a.read();
    this.combat.step(h); this.combat.step2(h);
  }

  playerStep(h: number) {
    const G = useGame.getState();
    const b = this.playerBody, v = b.linvel(), t = b.translation();
    const feetOff = this.halfH + 0.35;
    const down = this.physics.cast(V(t.x, t.y, t.z), V(0, -1, 0), feetOff + 0.16, this.playerCol);
    const was = this.grounded;
    this.grounded = !!down && down.normal.y > 0.5 && v.y < 2.5;
    if (!this.grounded) { this.airVy = Math.min(this.airVy, v.y); }
    if (this.grounded && !was) {
      const impact = -this.airVy;
      this.landT = 0; this.landVy = Math.max(0, impact);
      if (impact > 9) {
        const dmg = (impact - 9) * 7 * (G.hasPerk('survivor') ? 0.5 : 1) * (1 - G.character.special.END * 0.03);
        this.damagePlayer(dmg, 'fall');
        this.audio.thud(this.camera.position, 1.5);
      } else if (impact > 3) this.audio.thud(this.camera.position, 0.4);
      this.airVy = 0;
    }
    if (this.grounded) { this.coyote = 0.12; this.airVy = 0; } else this.coyote -= h;
    this.jumpBuf -= h;
    // приседание
    const wantCrouch = this.held('crouch');
    if (wantCrouch && !this.crouched) { this.playerCol.setHalfHeight(0.2); b.setTranslation({ x: t.x, y: t.y - 0.25, z: t.z }, true); this.halfH = 0.2; this.crouched = true; }
    else if (!wantCrouch && this.crouched) {
      const up = this.physics.cast(V(t.x, t.y, t.z), V(0, 1, 0), 0.9, this.playerCol);
      if (!up) { this.playerCol.setHalfHeight(0.45); b.setTranslation({ x: t.x, y: t.y + 0.25, z: t.z }, true); this.halfH = 0.45; this.crouched = false; }
    }
    // желаемое движение
    let ix = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0) + this.pad.mx;
    let iz = (this.held('forward') ? 1 : 0) - (this.held('back') ? 1 : 0) + this.pad.mz;
    if (!this.alive || isUiOpen()) { ix = 0; iz = 0; }
    const tactBlock = this.tact.on && (this.tact.phase !== 'player' || this.tact.ap <= 0);
    if (tactBlock) { ix = 0; iz = 0; }
    this.moveIntent = ix !== 0 || iz !== 0;
    this.strafeT = smoothTo(this.strafeT, ix, 8, h);
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    const wx = -sinY * iz + cosY * ix, wz = -cosY * iz - sinY * ix;
    const wantSprint = this.held('sprint') && iz > 0.1 && !this.crouched && this.stamina > 4 && !this.heldProp && !this.aim && !this.tact.on;
    this.sprinting = wantSprint && this.moveIntent;
    const agi = 1 + (G.character.special.AGI - 5) * 0.025;
    const over = G.weight() > G.carryCap() ? 0.55 : 1;
    let spd = (this.crouched ? 1.9 : this.sprinting ? 6.4 : 3.8) * agi * over * (this.aim ? 0.7 : 1);
    if (this.grounded) {
      const dx = wx * spd - v.x, dz = wz * spd - v.z, dl = Math.hypot(dx, dz), md = 34 * h;
      const k = dl > md ? md / dl : 1;
      v.x += dx * k; v.z += dz * k;
    } else {
      v.x += wx * 3.2 * h; v.z += wz * 3.2 * h;
      const hs = Math.hypot(v.x, v.z); const lim = Math.max(spd, 6.5);
      if (hs > lim && this.moveIntent) { v.x *= lim / hs; v.z *= lim / hs; }
    }
    if (this.jumpBuf > 0 && this.coyote > 0 && !tactBlock) {
      if (this.tact.on) { this.tact.ap -= 1; this.tact.act = 0.9; }
      v.y = 4.9; this.jumpBuf = 0; this.coyote = 0; this.grounded = false;
    }
    b.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
    const hs = Math.hypot(v.x, v.z);
    this.speedNow = hs;
    if (this.tact.on && this.tact.phase === 'player' && this.grounded) this.tact.ap = Math.max(0, this.tact.ap - hs * h * 0.5);
    if (this.sprinting) this.stamina = Math.max(0, this.stamina - 15 * h); else this.stamina = Math.min(100, this.stamina + (12 + G.character.special.END) * h * (hs < 0.5 ? 1.4 : 1));
    if (this.grounded && hs > 1) {
      this.stepDist += hs * h; this.bobDist += hs * h;
      if (this.stepDist > (this.sprinting ? 2.2 : 1.7)) {
        this.stepDist = 0;
        this.audio.step(hs, this.crouched, this.surface());
        ctx.noise?.(this.curP, this.sprinting ? 22 : this.crouched ? 3 : 9);
      }
    }
    // публичный прокси для ИИ
    const p = ctx.player;
    p.alive = this.alive; p.crouch = this.crouched; p.sprint = this.sprinting; p.speed = hs; p.stealth = G.skill('stealth'); p.flashlight = this.flashOn; p.pos = this.curP;
  }

  holdStep(h: number) {
    const p = this.heldProp;
    if (!p) return;
    const target = this.camera.position.clone().addScaledVector(this.lookDir(), this.holdDist);
    const pos = p.body.translation();
    const d = V(target.x - pos.x, target.y - pos.y, target.z - pos.z);
    if (d.length() > 3.2 || !ctx.props.has(p.id)) { this.dropHeld(); return; }
    const sp = Math.min(14, d.length() * 12);
    d.normalize().multiplyScalar(sp);
    const pv = this.playerBody.linvel();
    p.body.setLinvel({ x: d.x + pv.x * 0.3, y: d.y + pv.y * 0.3, z: d.z + pv.z * 0.3 }, true);
    const av = p.body.angvel(); p.body.setAngvel({ x: av.x * 0.8, y: av.y * 0.8, z: av.z * 0.8 }, true);
    void h;
  }
  lookDir() { return V(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }
  playerEye() { return this.eye; }

  // ======================= ДЕЙСТВИЯ ИГРОКА =======================
  weapon(): { id: string | null; w: WeaponStats } {
    const id = useGame.getState().equipped.weapon;
    return { id, w: id && ITEMS[id]?.weapon ? ITEMS[id].weapon! : UNARMED };
  }
  handleActions(real: number) {
    const G = useGame.getState();
    this.fireT -= real; this.swapT -= real; this.meleeT -= real;
    this.aimT += ((this.aim && this.reloadT <= 0 ? 1 : 0) - this.aimT) * Math.min(1, real * 10);
    this.bloom = Math.max(0, this.bloom - real * 3);
    this.kick = Math.max(0, this.kick - real * 6);
    this.vmKick = Math.max(0, this.vmKick - real * 8);
    if (this.reloadT > 0) {
      this.reloadT -= real;
      if (this.reloadT <= 0) this.finishReload();
    }
    const { id, w } = this.weapon();
    const wantFire = (w.auto ? this.fireHeld : this.fireClick) && this.alive;
    this.fireClick = false;
    if (this.heldProp && (this.fireHeld === true) && wantFire) { this.throwHeld(); this.fireHeld = false; return; }
    if (wantFire && this.fireT <= 0 && this.swapT <= 0 && this.reloadT <= 0 && !(this.tact.on && this.tact.phase !== 'player')) {
      if (w.kind === 'gun') {
        const mag = id ? G.mags[id] ?? 0 : 0;
        const wear = id ? G.durability[id] ?? 100 : 100;
        if (wear <= 0) { this.audio.click(); G.notify('Оружие сломано — нужен ремонт на верстаке', 'bad'); this.fireT = 0.5; }
        else if (wear <= 20 && Math.random() < jamChance(wear)) { this.audio.click(); G.notify('Осечка! Оружие просит ремонта.', 'bad'); this.fireT = 0.8; }
        else if (mag <= 0) { this.audio.click(); this.fireT = 0.25; if (G.count(w.ammo) > 0) this.reload(); else if (this.fireClick || !w.auto) G.notify('Нет патронов', 'bad'); }
        else if (this.tactCost(w.ap)) this.shootGun(id!, w);
      } else if (w.kind === 'melee') { if (this.tactCost(w.ap)) this.melee(id!, w); }
      else if (w.kind === 'thrown' && id && G.count(id) > 0) { if (this.tactCost(w.ap)) this.throwGrenade(id, w); }
    }
    // фонарик / FOV
    const s = G.settings;
    const baseFov = s.fov, zoom = w.spread < 0.2 && w.kind === 'gun' ? 0.35 : 0.72;
    const fov = baseFov * (1 - this.aimT * (1 - zoom));
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }

  tactCost(cost: number): boolean {
    if (!this.tact.on) return true;
    if (this.tact.phase !== 'player') return false;
    const need = apCostFor(cost, useGame.getState().hasPerk('fast_reflex'));
    if (this.tact.ap < need) { useGame.getState().notify('Недостаточно очков действий', 'bad'); this.fireT = 0.3; return false; }
    this.tact.ap -= need; this.tact.act = 0.55;
    return true;
  }
  toggleTactical() {
    const G = useGame.getState();
    if (this.tact.on) { this.tact.on = false; G.notify('Реальное время'); return; }
    this.tact.on = true; this.tact.phase = 'player';
    this.tact.maxAp = tacticalAp(G.character.special.AGI, G.hasPerk('fast_reflex')); this.tact.ap = this.tact.maxAp; this.tact.act = 0; this.tact.focus = false; this.tact.overwatch = false;
    G.notify('Тактический режим: время идёт, пока вы действуете. Enter — закончить ход. Q — прицел (1 ОД), V — овервотч (3 ОД).', 'good');
  }
  endTurn() { if (!this.tact.on || this.tact.phase !== 'player') return; this.tact.phase = 'enemy'; this.tact.enemyT = 2.6; this.tact.act = 0; this.tact.focus = false; useGame.getState().notify(this.tact.overwatch ? 'Овервотч — ждём движения врага…' : 'Ход противников…'); }
  tactFocus() {
    if (!this.tact.on || this.tact.phase !== 'player') return;
    if (this.tact.focus) { useGame.getState().notify('Уже целитесь — следующий выстрел усилен', 'good'); return; }
    if (!this.tactCost(FOCUS_COST)) return;
    this.tact.focus = true; useGame.getState().notify('Прицеливание: следующий выстрел ×0.5 разброс, ×1.5 урон (1 ОД)', 'good');
  }
  tactOverwatch() {
    if (!this.tact.on || this.tact.phase !== 'player') return;
    if (this.tact.overwatch) { useGame.getState().notify('Овервотч уже активен', 'good'); return; }
    if (!this.tactCost(OVERWATCH_COST)) return;
    this.tact.overwatch = true; useGame.getState().notify('Овервотч: авто-выстрел в ход врага (3 ОД)', 'good');
  }
  tryOverwatchShot() {
    if (!this.tact.on || !this.tact.overwatch || this.tact.phase !== 'enemy') return;
    const G = useGame.getState(); const { id, w } = this.weapon();
    if (!id || !w || w.kind !== 'gun') return;
    if ((G.mags[id] ?? 0) <= 0) return;
    // ищем ближайшего видимого врага
    let best: Actor | null = null; let bestD = Infinity;
    for (const a of (ctx.actors as Set<Actor>)) { if (a.dead || a.faction !== 'hostile') continue; const d = a.chestPos().distanceTo(this.camera.position); if (d > 55) continue; const dir = a.chestPos().sub(this.camera.position).normalize(); const hit = this.physics.cast(this.camera.position, dir, d + 1, this.playerCol); if (hit?.ref?.type === 'actor' && (hit.ref.obj as Actor) === a && d < bestD) { best = a; bestD = d; } }
    if (!best) return;
    this.tact.overwatch = false;
    // авто-прицел на цель
    const o = this.camera.position.clone(); const dir0 = best.chestPos().sub(o).normalize();
    const spread = this.effectiveSpread(w) * OVERWATCH_SPREAD * Math.PI / 180; const wearMul = dmgFactor(G.durability[id] ?? 100) * OVERWATCH_DMG;
    const right = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), up = V().crossVectors(right, dir0).normalize();
    for (let i = 0; i < w.pellets; i++) { const r = Math.sqrt(Math.random()) * spread, a = Math.random() * 6.283; const d = dir0.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize(); this.combat.fire({ origin: o.clone().addScaledVector(d, 0.4), dir: d, w, owner: 'player', dmgMul: wearMul }); }
    G.setMag(id, Math.max(0, (G.mags[id] ?? 0) - 1)); G.wearWeapon(id, wearPerShot(w));
    this.fireT = 0.4; this.audio.shot(undefined, w.snd, !!w.energy); this.kick += w.recoil * 0.9; this.bloom += 1.2 * w.recoil; addRecoil(this.recoil, w.recoil, false);
    G.notify('Овервотч — огонь!', 'good');
  }

  effectiveSpread(w: WeaponStats): number {
    const G = useGame.getState();
    const skill = G.skill(w.skill) / 100;
    let s = w.spread * (1.55 - skill) * (1 - (G.character.special.PER - 5) * 0.02);
    if (this.aim) s *= G.hasPerk('sniper') ? 0.25 : 0.5;
    if (this.tact.focus) s *= FOCUS_SPREAD;
    if (this.crouched) s *= 0.8;
    s *= movementSpreadFactor(this.speedNow, this.aim, this.tact.on);
    if (!this.grounded) s *= 2.5;
    return s + this.bloom * 0.35;
  }

  shootGun(id: string, w: WeaponStats) {
    const G = useGame.getState();
    G.setMag(id, Math.max(0, (G.mags[id] ?? 0) - 1));
    const wear = G.durability[id] ?? 100;
    G.wearWeapon(id, wearPerShot(w));
    this.fireT = 60 / w.rpm;
    const o = this.camera.position.clone();
    const dir0 = this.lookDir();
    const spread = this.effectiveSpread(w) * Math.PI / 180;
    let dmgMul0 = dmgFactor(wear);
    if (this.tact.focus) { dmgMul0 *= FOCUS_DMG; this.tact.focus = false; }
    const wearMul = dmgMul0;
    const right = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), up = V().crossVectors(right, dir0).normalize();
    for (let i = 0; i < w.pellets; i++) {
      const r = Math.sqrt(Math.random()) * spread, a = Math.random() * 6.283;
      const d = dir0.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      const origin = o.clone().addScaledVector(d, 0.5).addScaledVector(right, 0.12).addScaledVector(up, -0.1);
      // выстрел от прицела, но трассер из дула
      this.combat.fire({ origin: o.clone().addScaledVector(d, 0.4), dir: d, w, owner: 'player', dmgMul: wearMul });
      void origin;
    }
    this.audio.shot(undefined, w.snd, !!w.energy);
    this.kick += w.recoil * 0.9 * (this.aim ? 0.6 : 1); this.vmKick = 1; this.bloom += 1.2 * w.recoil;
    addRecoil(this.recoil, w.recoil, this.aim);
    this.sinceShot = 0;
    this.fx.emit(o.clone().addScaledVector(dir0, 0.9), w.energy ? (w.color ?? 0x66ffcc) : 0xffc060, 6, 3, 0.12, 0, dir0);
    this.combat.light.position.copy(o).addScaledVector(dir0, 1.2); this.combat.light.intensity = Math.max(this.combat.light.intensity, 6); this.combat.light.color.set(w.energy ? 0x66ffcc : 0xffa050);
    if ((G.mags[id] ?? 1) - 0 <= 0 && G.count(w.ammo) > 0) setTimeout(() => this.reload(), 150);
  }

  melee(id: string, w: WeaponStats) {
    const G = useGame.getState();
    if (this.meleeT > 0) return;
    this.meleeT = 60 / w.rpm; this.fireT = 60 / w.rpm; this.vmKick = 1.5;
    const o = this.camera.position.clone(), d = this.lookDir();
    const hit = this.physics.cast(o, d, w.range ?? 2.2, this.playerCol);
    const skill = G.skill(w.skill) / 100;
    this.audio.click();
    if (!hit) return;
    const wear = G.durability[id] ?? 100;
    G.wearWeapon(id, wearPerShot(w)); // изнашивается только попадание, не взмахи в воздух
    const dmg = w.dmg * (1 + G.character.special.STR * 0.06) * (0.6 + skill * 0.7) * dmgFactor(wear);
    const ref = hit.ref;
    const imp = d.clone().multiplyScalar(w.bm * 9 * (0.7 + G.character.special.STR * 0.07));
    if (ref?.type === 'actor') { const a = ref.obj as Actor; a.damage(dmg, a.partAt(hit.point), 'player', d); if (!a.dead) a.push(imp, 0.5); }
    else if (ref?.type === 'prop') { const p = ref.obj as Prop; p.body.applyImpulseAtPoint({ x: imp.x, y: imp.y, z: imp.z }, { x: hit.point.x, y: hit.point.y, z: hit.point.z }, true); p.damage(dmg * 0.5, 'player'); }
    else if (ref?.type === 'door') ref.obj.damage(dmg * (ref.obj.kind === 'weak' ? 0.5 : 0.04));
    this.fx.emit(hit.point, 0xddccaa, 6, 2.5, 0.4, 9, hit.normal);
    this.audio.thud(hit.point, 0.6);
    ctx.noise?.(hit.point, 14);
  }

  throwGrenade(id: string, w: WeaponStats) {
    const G = useGame.getState();
    if (!G.removeItem(id, 1)) return;
    this.fireT = 0.8; this.vmKick = 1.2;
    const d = this.lookDir();
    const p = new Prop('loose_' + this.loose++, 'grenade', this.camera.position.x + d.x * 0.6, this.camera.position.y + d.y * 0.6, this.camera.position.z + d.z * 0.6, 0);
    const pv = this.playerBody.linvel();
    const speed = 12 + G.character.special.STR * 0.9;
    p.body.setLinvel({ x: d.x * speed + pv.x, y: d.y * speed + 2 + pv.y, z: d.z * speed + pv.z }, true);
    p.fuse = 3.0; p.thrownBy = 'player'; ctx.props.set(p.id, p);
    this.audio.click();
    if (G.count(id) < 1) this.buildViewModel();
    void w;
  }

  reload() {
    const G = useGame.getState(); const { id, w } = this.weapon();
    if (!id || w.kind !== 'gun' || this.reloadT > 0) return;
    clearRecoil(this.recoil);
    const cur = G.mags[id] ?? 0;
    if (cur >= w.mag) return;
    if (G.count(w.ammo) < 1) { G.notify('Нет патронов', 'bad'); return; }
    if (!this.tactCost(2)) return;
    this.reloadWpn = id;
    this.reloadDur = w.reload * (G.hasPerk('fast_reflex') ? 0.7 : 1) * (1.2 - G.character.special.AGI * 0.02);
    this.reloadT = this.reloadDur;
    this.audio.reload();
  }
  finishReload() {
    const G = useGame.getState(); const id = this.reloadWpn;
    if (!id || G.equipped.weapon !== id) return;
    const w = ITEMS[id].weapon!;
    const cur = G.mags[id] ?? 0;
    const n = Math.min(w.mag - cur, G.count(w.ammo));
    if (n > 0) { G.removeItem(w.ammo, n); G.setMag(id, cur + n); }
  }

  toggleGrab() {
    if (this.heldProp) { this.dropHeld(); return; }
    const G = useGame.getState();
    const o = this.camera.position, d = this.lookDir();
    const hit = this.physics.cast(o, d, 3.4, this.playerCol);
    if (!hit || hit.ref?.type !== 'prop') return;
    const p = hit.ref.obj as Prop;
    if (p.kind === 'grenade' || p.itemId) return;
    const cap = 25 + G.character.special.STR * 8;
    if (p.mass > cap) { G.notify(`Слишком тяжело: ${Math.round(p.mass)} кг (вы поднимете до ${cap} кг). Можно толкать.`, 'bad'); return; }
    this.heldProp = p; ctx.heldProp = p; p.held = true; p.body.setGravityScale(0, true);
    this.holdDist = Math.max(1.4, Math.min(2.4, hit.toi + 0.2));
  }
  dropHeld() {
    const p = this.heldProp; if (!p) return;
    p.held = false; try { p.body.setGravityScale(1, true); } catch { /* removed */ }
    this.heldProp = null; ctx.heldProp = null;
  }
  throwHeld() {
    const p = this.heldProp; if (!p) return;
    const G = useGame.getState(); const d = this.lookDir();
    const cap = 90 + G.character.special.STR * 18;
    const v = Math.min(18, cap / p.mass);
    this.dropHeld();
    const pv = this.playerBody.linvel();
    p.body.setLinvel({ x: d.x * v + pv.x, y: d.y * v + pv.y + 0.5, z: d.z * v + pv.z }, true);
    this.vmKick = 1;
  }

  // ======================= ВЗАИМОДЕЙСТВИЕ =======================
  findTarget() {
    const o = this.camera.position, d = this.lookDir();
    const wall = this.physics.cast(o, d, 4.2, this.playerCol);
    const wallT = wall ? wall.toi : 4.2;
    const G = useGame.getState();
    const seeHidden = G.hasPerk('observer');
    let best: any = null, bs = 1e9;
    for (const it of ctx.interactables as Set<any>) {
      if (it.hidden?.()) continue;
      const pos: THREE.Vector3 = it.pos();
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
    this.propHint = null;
    if (!best && wall && wall.ref?.type === 'prop' && wall.toi < 3.4 && !this.heldProp) this.propHint = wall.ref.obj as Prop;
    return best;
  }
  interact() {
    if (this.heldProp) { this.dropHeld(); return; }
    const t = this.target ?? this.findTarget();
    if (t) { this.audio.click(); t.use(); }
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
    this.audio.ui('tick');
    void G;
  }
  openContainer(id: string, name: string, lock: number) {
    const G = useGame.getState(); const st = ctx.ws.containers[id];
    if (!st) return;
    if (!st.unlocked) {
      const r = G.check('lockpicking', lock);
      if (r === 'fail') { G.notify('Замок не поддаётся. Попробуйте ещё раз.', 'bad'); this.audio.ui('bad'); return; }
      st.unlocked = true;
      if (r === 'partial') {
        if (G.count('lockpicks') > 0) { G.removeItem('lockpicks', 1); G.notify('Замок вскрыт, но отмычка сломалась', 'info'); }
        else G.notify('Замок вскрыт — грубо и шумно', 'info');
        ctx.noise?.(this.curP, 25);
      } else { G.notify('Замок вскрыт', 'good'); G.giveXp(15, 'взлом замка'); }
      this.audio.ui('good');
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
      this.damagePlayer(6, 'shock'); return 'Панель ударила током. Взлом не удался (-6 здоровья).';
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
    for (const a of ctx.actors as Set<Actor>) if (a.faction === 'hostile' && !a.dead && a.curP.distanceTo(this.curP) < 80 && a.state !== 'combat') { a.state = 'investigate'; a.noisePos.copy(this.curP); a.stateT = 0; }
    this.audio.alert(this.curP);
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
    const G = useGame.getState();
    if (this.threat >= 1) { G.notify('Слишком опасно, чтобы спать.', 'bad'); return; }
    useGame.setState({ time: (G.time + 480) % 1440, hunger: Math.min(100, G.hunger + 12), thirst: Math.min(100, G.thirst + 15), hp: G.maxHp() });
    ctx.hour = ((G.time + 480) / 60) % 24;
    this.stamina = 100;
    G.notify('Вы проспали 8 часов. Здоровье восстановлено.', 'good');
    this.save('auto');
  }
  travelTo(x: number, z: number, dist: number) {
    const G = useGame.getState();
    if (this.threat > 0) { G.notify('Нельзя уходить в разгар опасности', 'bad'); return; }
    this.dropHeld();
    for (let i = 0; i < 6; i++) this.mgr.update(x, z, 40);
    const y = heightAt(x, z) + 1.4;
    this.playerBody.setTranslation({ x, y, z }, true); this.playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.curP.set(x, y, z); this.prevP.copy(this.curP);
    const mins = Math.max(2, dist / 60);
    useGame.setState({ time: (G.time + mins) % 1440, hunger: Math.min(100, G.hunger + dist * 0.006), thirst: Math.min(100, G.thirst + dist * 0.008) });
    G.closeUi(); G.notify(`Вы добрались пешим маршрутом (${Math.round(mins)} мин.)`, 'info');
  }
  toggleTurrets() {
    const G = useGame.getState();
    ctx.turretsOff = !ctx.turretsOff; ctx.ws.misc.turretsOff = ctx.turretsOff;
    G.notify(ctx.turretsOff ? 'Турели обесточены' : 'Турели снова активны', ctx.turretsOff ? 'good' : 'bad');
    if (ctx.turretsOff && !G.flag('breakerUsed')) { G.setFlag('breakerUsed', true); G.giveXp(60, 'тихое отключение турелей'); }
    this.audio.door(this.curP);
  }
  recruitMira(silent = false) {
    for (const a of ctx.actors as Set<Actor>) if (a.id === 'npc_mira') { a.dead = true; a.dispose(); ctx.actors.delete(a); }
    ctx.companion?.dispose();
    const x = this.curP.x - 2, z = this.curP.z - 2;
    const c = new Actor({ id: 'companion_mira', name: 'Мира', type: 'companion', x, z });
    ctx.companion = c; ctx.actors.add(c); c.chunk = '';
    useGame.setState({ companionPresent: true });
    if (!silent) this.audio.ui('good');
  }
  dismissMira() {
    if (ctx.companion) { ctx.companion.dispose(); ctx.actors.delete(ctx.companion); ctx.companion = null; }
    this.mgr.refreshAt(0, -68);
  }
  dropItem(id: string, qty: number) {
    const G = useGame.getState();
    if (!G.removeItem(id, qty)) return;
    const d = this.lookDir();
    const p = new Prop('loose_' + this.loose++, 'pickup', this.camera.position.x + d.x * 1.2, this.camera.position.y - 0.3, this.camera.position.z + d.z * 1.2, this.yaw);
    p.itemId = id; p.qty = qty; ctx.props.set(p.id, p);
    ctx.interactables.add({ id: p.id, kind: 'pickup', prop: p, chunk: '', pos: () => p.curP, radius: 0.6, hidden: () => !ctx.props.has(p.id), label: () => `Подобрать: ${ITEMS[id].name}${qty > 1 ? ' ×' + qty : ''}`, use: () => { G.addItem(id, qty); ctx.removeProp(p, false); this.audio.ui('tick'); } });
    if (G.equipped.weapon === id && G.count(id) < 1) this.buildViewModel();
  }
  removeProp(p: Prop, rec: boolean) {
    ctx.props.delete(p.id);
    const ch = this.mgr.chunks.get(p.home);
    if (ch) ch.props = ch.props.filter((x) => x !== p);
    if (rec && p.home) ctx.ws.props[p.id] = { x: 0, y: 0, z: 0, removed: true };
    if (this.heldProp === p) this.dropHeld();
    p.dispose();
  }
  spawnDebris(pos: THREE.Vector3) {
    const p = new Prop('loose_' + this.loose++, 'debris', pos.x + (Math.random() - 0.5), pos.y + 0.4, pos.z + (Math.random() - 0.5), Math.random() * 3);
    p.life = 10 + Math.random() * 6; p.body.setLinvel({ x: (Math.random() - 0.5) * 5, y: 2 + Math.random() * 3, z: (Math.random() - 0.5) * 5 }, true);
    ctx.props.set(p.id, p);
  }

  /**
   * Хитстоп на попадании. Замедление пропорционально значимости события:
   * обычное попадание почти не заметно, попадание в голову и убийство — заметно.
   * В тактическом режиме хитстоп выключен: он ломает пошаговый ритм.
   */
  /** Системная настройка «уменьшить движение»: уважаем её без дополнительных вопросов. */
  reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Множитель покачивания: настройка игрока × системное ограничение. */
  bobScale(): number {
    const v = useGame.getState().settings.bob;
    return this.reducedMotion ? Math.min(0.25, v) : Math.max(0, v ?? 1);
  }
  /** Множитель тряски: 0 полностью выключает, reduced-motion режет вдвое. */
  shakeScale(): number {
    const v = useGame.getState().settings.shake;
    return this.reducedMotion ? Math.min(0.4, v) : Math.max(0, v ?? 1);
  }

  /** Материал пола кэшируется по клетке 2 м: surfaceAt дешевле считать не каждый шаг. */
  surfaceCacheKey = ''; surfaceCacheVal: Surface = 'dirt';
  surface(): Surface {
    const key = (Math.round(this.curP.x / 2) | 0) + ':' + (Math.round(this.curP.z / 2) | 0);
    if (key !== this.surfaceCacheKey) { this.surfaceCacheKey = key; this.surfaceCacheVal = surfaceAt(this.curP.x, this.curP.z); }
    return this.surfaceCacheVal;
  }

  hitStopFor(kind: 'body' | 'head' | 'kill' | 'explosion') {
    if (this.tact.on) return;
    const dur = kind === 'kill' ? 0.09 : kind === 'head' ? 0.06 : kind === 'explosion' ? 0.12 : 0.028;
    this.hitStop = Math.max(this.hitStop, dur);
  }

  damagePlayer(amount: number, src: string, from?: THREE.Vector3) {
    if (!this.alive || amount <= 0) return;
    const G = useGame.getState();
    const armor = G.equipped.armor ? ITEMS[G.equipped.armor]?.armor ?? 0 : 0;
    const dmg = src === 'fall' || src === 'shock' || src === 'radiation' ? amount : amount * (1 - armor); // радиация — внутренние повреждения, броня не помогает
    G.setHp(G.hp - dmg);
    this.hurtT = 1; this.shakeV.set((Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04, 0);
    // направление урона в системе координат взгляда: 0° — спереди, 90° — справа, ±180° — сзади
    let dmgDir: number | null = null;
    if (from) {
      const dx = from.x - this.camera.position.x, dz = from.z - this.camera.position.z;
      const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
      dmgDir = (Math.atan2(dx * rightX + dz * rightZ, dx * fwdX + dz * fwdZ) * 180) / Math.PI;
    }
    useHud.setState({ hurt: Math.min(1, dmg / 30 + 0.3), hurtDir: dmgDir });
    this.audio.hurt();
    if (useGame.getState().hp <= 0) this.die();
  }
  die() {
    if (!this.alive) return;
    this.alive = false; ctx.player.alive = false;
    this.dropHeld(); this.tact.on = false;
    useGame.getState().setUi({ dead: true });
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // ======================= ВИЗУАЛ =======================
  buildViewModel(force = false) {
    const { id, w } = this.weapon();
    const key = id ?? 'unarmed';
    if (!force && key === this.vmId) return;
    this.vmId = key;
    clearRecoil(this.recoil);
    while (this.vm.children.length) this.vm.remove(this.vm.children[0]);
    const dark = mats.black, acc = mats.amber, metal = mats.metal;
    const add = (m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); this.vm.add(b); return b; };
    if (w.kind === 'gun') {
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
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), mats.green); s.position.set(0, 0, -0.25); this.vm.add(s); add(mats.skin, 0.08, 0.08, 0.1, 0, -0.04, -0.15);
    } else { add(mats.skin, 0.09, 0.09, 0.14, 0, -0.05, -0.2); add(mats.skin, 0.09, 0.09, 0.14, -0.4, -0.08, -0.25); }
  }

  visual(real: number, dt: number) {
    const G = useGame.getState();
    const a = this.alpha;
    // игрок -> камера
    const px = this.prevP.x + (this.curP.x - this.prevP.x) * a, py = this.prevP.y + (this.curP.y - this.prevP.y) * a, pz = this.prevP.z + (this.curP.z - this.prevP.z) * a;
    const feet = py - (this.halfH + 0.35);
    // --- высота глаз: сглаживание по времени, а не по кадрам ---
    const target = this.crouched ? 1.08 : 1.58;
    this.eyeH = smoothTo(this.eyeH, target, 12, real);
    // --- покачивание: фаза от пройденного пути, шаг совпадает со звуком ---
    const bobAmp = (this.grounded ? Math.min(1, this.speedNow / 4) : 0) * this.bobScale();
    const bob = bobOffset(this.bobDist, this.sprinting ? 2.2 : 1.7, bobAmp);
    // --- приземление: короткий провал камеры, сила зависит от скорости падения ---
    this.landT += real;
    const landDipV = landDip(this.landVy, this.landT);
    // --- поворот: крен от угловой скорости, как в HL2 ---
    const yawRate = real > 0 ? (this.yaw - this.prevYaw) / real : 0;
    this.prevYaw = this.yaw;
    this.yawVel = smoothTo(this.yawVel, yawRate, 18, real);
    this.roll = smoothTo(this.roll, leanRoll(this.yawVel, this.strafeT, this.grounded), 10, real);
    const cam = this.camera;
    cam.position.set(px + bob.x, feet + this.eyeH + bob.y + landDipV, pz);
    if (this.combat.shake > 0 || this.hurtT > 0) { const s = (this.combat.shake * 0.12 + this.hurtT * 0.02) * this.shakeScale(); cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; }
    this.hurtT = Math.max(0, this.hurtT - real * 2);
    // --- отдача: возврат и «дыхание» прицела ---
    this.sinceShot += real;
    stepRecoil(this.recoil, real, this.sinceShot);
    const breath = breathSway(this.playTime, 1 - this.stamina / 100, this.aimT);
    const hud = useHud.getState();
    if (hud.hurt > 0) useHud.setState({ hurt: Math.max(0, hud.hurt - real * 1.5) });
    cam.rotation.order = 'YXZ';
    const aimPitch = this.pitch + this.kick * 0.01 + this.recoil.pitch + breath.pitch;
    const aimYaw = this.yaw + this.recoil.yaw + breath.yaw;
    cam.rotation.y = aimYaw; cam.rotation.x = aimPitch; cam.rotation.z = bob.roll + this.roll + this.shakeV.x * this.hurtT;
    this.eye.copy(cam.position);
    this.fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    // viewmodel — фазовая перезарядка + увод к стене (проверяем каждые 4 кадра)
    if ((this.clock * 15 | 0) % 4 === 0) {
      const dir = this.lookDir();
      const hit = ctx.physics.cast(this.eye, dir, 0.7, this.playerCol);
      const target = hit && hit.toi < 0.6 ? 1 - hit.toi / 0.6 : 0;
      this.vmWall += (target - this.vmWall) * Math.min(1, real * 10);
    }
    const sway = this.speedNow * 0.002;
    let dip = 0, tilt = 0, side = 0;
    if (this.reloadT > 0 && this.reloadDur > 0) {
      const p = 1 - this.reloadT / this.reloadDur;
      if (p < 0.22) { const k = p / 0.22; dip = k * 0.32; tilt = k * 0.85; side = -k * 0.14; }
      else if (p < 0.48) { const k = (p - 0.22) / 0.26; dip = 0.32; tilt = 0.85 - k * 0.28; side = -0.14 + k * 0.3; }
      else if (p < 0.78) { const k = (p - 0.48) / 0.30; dip = 0.32 * (1 - k * 0.45); tilt = 0.57 + Math.sin(k * Math.PI) * 0.18; side = 0.16 - k * 0.16; }
      else { const k = (p - 0.78) / 0.22; dip = 0.176 * (1 - k); tilt = 0.57 * (1 - k); side = 0; }
    }
    // idle sway — микро-покачивание оружия от дыхания даже стоя
    const idleSway = Math.sin(this.playTime * 0.7) * 0.003 * (1 - this.aimT * 0.7) + Math.sin(this.playTime * 1.3) * 0.0015;
    const sprintOff = this.sprinting ? 0.06 : 0;
    const landVmDip = Math.max(0, -landDipV * 0.35);
    const wallBack = this.vmWall * 0.18, wallDown = this.vmWall * 0.12;
    this.vm.position.set(0.2 - this.aimT * 0.2 + bob.x * 0.55 + Math.sin(this.bob * 1.2) * sway + side + idleSway + sprintOff * 0.3, -0.2 + this.aimT * 0.04 - dip - wallDown + Math.sin(this.bob * 2.4) * sway * 0.55 - (this.swapT > 0 ? 0.2 : 0) + idleSway * 0.6 - landVmDip, -0.42 + this.vmKick * 0.06 - wallBack - sprintOff * 0.08);
    this.vm.rotation.set(this.vmKick * 0.08 + tilt + landVmDip * 0.6, -this.vmWall * 0.25 + side * 0.5, -this.roll * 1.6 - bob.roll * 0.5 - this.vmWall * 0.4 + idleSway * 1.2);
    // interpolate dynamics
    for (const p of ctx.props.values() as Iterable<Prop>) p.render(a);
    for (const ac of ctx.actors as Set<Actor>) ac.render(a);
    this.combat.updateVisual(); this.combat.update(real);
    this.fx.update(real);
    // аномалии пульс (только glow, без света — дешево)
    for (const ch of (this.mgr as any).chunks?.values?.() ?? []) for (const e of (ch as any).ents ?? []) if (e.userData?.pod) { const p = e.userData.pod; const ph = p.ph + this.clock * 1.2; p.glow.material.opacity = 0.16 + Math.sin(ph) * 0.07; p.glow.scale.setScalar(p.s * (2.7 + Math.sin(ph * 1.1) * 0.3)); }
    // свет и небо
    this.skyT -= real;
    if (this.skyT <= 0) { this.skyT = 0.4; this.applySky(G); }
    this.sky.position.copy(cam.position);
    this.sun.position.copy(cam.position).addScaledVector(this.sunDirV, 120); this.sun.target.position.copy(cam.position);
    this.flash.intensity = this.flashOn ? 55 : 0;
    this.updateLamps(real);
    // чанки
    this.mgr.update(cam.position.x, cam.position.z, 1);
    // HUD, сенсоры
    this.senseT -= real;
    if (this.senseT <= 0) {
      this.senseT = 0.12; this.target = this.findTarget(); this.updateThreatAndArea(G);
      // индикатор скрытности: если никто рядом не публиковал осведомлённость — плавно гасим
      const aw = ctx.awareness ?? 0;
      ctx.awareness = aw > 0.02 ? aw * 0.75 : 0;
    }
    this.hudT2 += real;
    if (this.hudT2 > 0.1) { this.hudT2 = 0; this.publishHud(G); }
    // процедурка: автозавершение по приближению к маркеру (1 Гц достаточно)
    this.procT = (this.procT ?? 0) + real; if (this.procT > 1) { this.procT = 0; (G as any).tickProcQuests?.(this.curP.x, this.curP.z); }
    const isBun = this.curArea?.kind === 'bunker' && this.curArea && Math.hypot(this.curArea.x - px, this.curArea.z - pz) < 12;
    const area = isBun ? 'bunker' : this.curArea?.kind === 'settlement' ? 'settlement' : this.curArea?.kind === 'ruin' ? 'ruin' : 'wild';
    const arch = (this.curArea as any)?.archetype as string | undefined;
    this.audio.update(real, cam, { threat: this.threat, area, archetype: arch, night: ctx.night, speed: this.speedNow });
    this.audio.tickAmbient(real, arch, !!isBun);
    if (this.skyT <= 0) {
      const zone = isBun ? 'bunker' : area === 'ruin' ? 'ruin' : this.curArea?.kind === 'settlement' ? 'street' : 'none';
      this.audio.setReverb(zone as any, zone === 'bunker' ? 0.22 : zone === 'ruin' ? 0.14 : 0.09);
    }
    void dt;
  }
  hudT2 = 0; sunDirV = V(0.5, 0.7, 0.3);

  applySky(G: ReturnType<typeof useGame.getState>) {
    const hour = ((G.time / 60) % 24 + 24) % 24;
    ctx.hour = hour;
    const s = skyAt(hour);
    ctx.night = s.night;
    shared.fogColor.copy(s.hor); shared.sunDir.copy(s.sunDir);
    (this.scene.fog as THREE.Fog).color.copy(s.hor);
    const m = (this.sky.material as THREE.ShaderMaterial).uniforms;
    m.uTop.value.copy(s.top); m.uHor.value.copy(s.hor); m.uSun.value.copy(s.sunDir); m.uSunCol.value.copy(s.sun); m.uNight.value = s.night;
    this.sun.color.copy(s.sun); this.sun.intensity = s.sunI;
    this.sunDirV.copy(s.lightDir);
    this.hemi.color.copy(s.hs); this.hemi.groundColor.copy(s.hg); this.hemi.intensity = s.hi * (s.night > 0.5 ? 1.35 : 1.0);
    this.scene.environmentIntensity = 0.12 + (1 - s.night) * 0.28;
    this.renderer.toneMappingExposure = 0.98 + s.night * 0.22;
    const base = (this.scene.fog as THREE.Fog);
    const q2 = Q[useGame.getState().settings.quality];
    base.near = q2.R * 12; base.far = q2.R * 64 * 0.92 * (1 - s.night * 0.14);
  }

  lampMode(areaId: string): 'on' | 'emerg' | 'off' {
    const G = useGame.getState();
    const power = (G.flags.power ?? 'dark') as string;
    if (areaId === 'tihiy_shlyuz') return power === 'restored' || power === 'shared' || power === 'cut' ? 'on' : 'emerg';
    if (areaId === 'omega3') return power === 'cut' ? 'off' : 'on';
    if (areaId === 'ruin_depot' || areaId === 'vault_echo') return 'off';
    const a = areasNear(this.curP.x, this.curP.z, 2).find((x) => x.id === areaId);
    return a ? (a.powered ? 'on' : 'emerg') : 'off';
  }
  updateLamps(real: number) {
    this.lampT -= real;
    shared.flicker = 0.9 + Math.sin(this.clock * 3.7) * 0.07 + Math.sin(this.clock * 7.3 + 1.1) * 0.04 + (Math.random() - 0.5) * 0.02;
    const cam = this.camera.position;
    if (this.lampT <= 0) {
      this.lampT = 0.35;
      const cands: { l: any; d: number; mode: string }[] = [];
      const cache = new Map<string, string>();
      for (const l of ctx.lamps) {
        let mode = cache.get(l.area); if (!mode) { mode = this.lampMode(l.area); cache.set(l.area, mode); }
        l.bulb.material = mode === 'on' ? mats.lampOn : mode === 'emerg' ? mats.lampEmerg : mats.lampOff;
        if (l.glow) { l.glow.visible = mode !== 'off'; if (mode !== 'off') l.glow.material = glowMaterial(mode === 'on' ? 'on' : 'emerg'); }
        if (mode === 'off') continue;
        const d = l.pos.distanceToSquared(cam);
        if (d < 55 * 55) cands.push({ l, d, mode });
      }
      cands.sort((a, b) => a.d - b.d);
      this.lampLights.forEach((pl, i) => {
        const c = cands[i];
        if (!c) { pl.intensity = 0; pl.userData.mode = 'off'; pl.castShadow = false; return; }
        pl.position.copy(c.l.pos); pl.color.set(c.mode === 'on' ? 0xffd9a0 : 0xff2a18); pl.userData.mode = c.mode; pl.userData.base = c.mode === 'on' ? 22 : 7; pl.distance = c.l.kind === 'ceil' ? 16 : 24; pl.castShadow = i < 4 && this.renderer.shadowMap.enabled;
      });
    }
    for (const pl of this.lampLights) {
      if (pl.userData.mode === 'off' || !pl.userData.base) { pl.intensity = 0; continue; }
      const f = pl.userData.mode === 'emerg' ? 0.5 + 0.5 * Math.abs(Math.sin(this.clock * 2.5)) : (useGame.getState().flags.power === 'dark' ? shared.flicker : 1);
      pl.intensity = pl.userData.base * f;
    }
  }

  updateThreatAndArea(G: ReturnType<typeof useGame.getState>) {
    let th = 0;
    for (const a of ctx.actors as Set<Actor>) {
      if (a.dead || a.faction !== 'hostile' || a.disabled) continue;
      const d = a.curP.distanceTo(this.curP);
      if (a.state === 'combat' && d < 70) th = 2;
      else if ((a.state === 'investigate' || a.state === 'search') && d < 50) th = Math.max(th, 1);
    }
    this.threat = th;
    // район
    const areas = areasNear(this.curP.x, this.curP.z, 1);
    let best: Area | null = null, bd = 1e9;
    for (const a of areas) { const d = Math.hypot(a.x - this.curP.x, a.z - this.curP.z); if (d < a.radius && d < bd) { bd = d; best = a; } }
    for (const a of areas) { if (Math.hypot(a.x - this.curP.x, a.z - this.curP.z) < a.radius * 1.2 && !G.discovered.includes(a.id)) { G.discover(a.id); G.notify(`Открыто новое место: ${a.name}`, 'good'); G.giveXp(25, 'исследование'); } }
    if (best?.id !== this.curArea?.id) { this.curArea = best; this.areaName = best?.name ?? ''; if (best) G.notify(best.name); }
    // репутация Эйдос ≥ 50: дроны Ω-3 признают вас «обслуживающим персоналом» (как перепрошивка, но заслуженно)
    if (best?.id === 'omega3' && !G.flag('eidosTrusted') && useGame.getState().rep.eidos >= 50) {
      G.setFlag('eidosTrusted', true);
      ctx.machinesFriendly = true; ctx.ws.misc.machinesFriendly = true;
      G.notify('Ω-3: машины сверяют вас со списком. Вы… в списке.', 'good');
    }
    // событие: вход в подстанцию
    if (G.quests.darkgrid && !G.flag('enteredOmega') && best?.id === 'omega3' && this.curP.distanceTo(V(best.x, this.curP.y, best.z)) < 5) { G.setFlag('enteredOmega', true); G.giveXp(80, 'проникновение на Ω-3'); }
  }

  publishHud(G: ReturnType<typeof useGame.getState>) {
    const { id, w } = this.weapon();
    const mag = id && w.kind === 'gun' ? G.mags[id] ?? 0 : 0;
    const reserve = w.kind === 'gun' ? G.count(w.ammo) : id ? G.count(id) : 0;
    let label: string | null = null, locked = false;
    if (this.heldProp) label = 'ЛКМ — бросить · G — отпустить';
    else if (this.target) { const l = this.target.label(); label = l ? `[E] ${l}` : null; locked = !!this.target.locked?.(); }
    else if (this.propHint) label = `[G] Схватить (${Math.round(this.propHint.mass)} кг)${this.propHint.def.explosive ? ' — ВЗРЫВООПАСНО' : ''}`;
    // тактические цели
    const targets: any[] = [];
    if (this.tact.on) {
      const spread = this.effectiveSpread(w) * Math.PI / 180;
      for (const a of ctx.actors as Set<Actor>) {
        if (a.dead || a.faction !== 'hostile') continue;
        const c = a.chestPos(); const d = c.distanceTo(this.camera.position); if (d > 70) continue;
        const p = c.clone().project(this.camera); if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) continue;
        // цель пересчитывается 10 раз/с — переиспользуем объект, чтобы не мусорить в GC
        const hitChance = Math.round(100 * Math.min(1, 0.32 / (d * Math.tan(spread) + 0.12)));
        targets.push({ x: (p.x * 0.5 + 0.5) * 100, y: (-p.y * 0.5 + 0.5) * 100, name: a.name, hp: a.hp / a.maxHp, chance: Math.max(2, Math.min(98, hitChance)) });
      }
    }
    const markers: any[] = [];
    if (G.settings.markers) {
      for (const [id, def] of Object.entries(QUESTS)) if ((def as any).markers) markers.push(...(def as any).markers(G.quests[id], (k: string) => G.flag(k)));
      // процедурные поручения — метки из store.procQuests
      for (const [id, q] of Object.entries(G.quests)) if (id.startsWith('proc_') && q.status === 'active') { const pd = (G as any).procQuests?.[id]; if (pd) markers.push({ ...pd.target }); }
    }
    const enemies: { x: number; z: number }[] = [];
    if (G.hasPerk('observer') || this.threat > 0) for (const a of ctx.actors as Set<Actor>) if (!a.dead && a.faction === 'hostile' && a.curP.distanceTo(this.curP) < 60 && (G.hasPerk('observer') || a.state === 'combat')) enemies.push({ x: a.curP.x, z: a.curP.z });
    // подсветка укрытий в тактике: ближайший проп/стена между игроком и врагом
    let covers: { x: number; z: number }[] = [];
    if (this.tact.on) {
      // лёгкая эвристика: пропы в радиусе 12м, которые перекрывают LOS к любому врагу — считаем укрытием
      const hostiles = [...(ctx.actors as Set<Actor>)].filter(a => !a.dead && a.faction === 'hostile');
      for (const pr of (ctx.props.values() as any as Iterable<Prop>)) {
        const d0 = pr.curP.distanceTo(this.curP); if (d0 > 12 || d0 < 1.5) continue;
        // проверяем, что проп между игроком и хотя бы одним врагом по XZ
        let isCover = false;
        for (const a of hostiles) { const de = a.curP.distanceTo(this.curP); if (de < 8) continue; const mid = pr.curP; const toA = a.curP.clone().sub(this.curP); const toP = mid.clone().sub(this.curP); const proj = toP.dot(toA) / Math.max(1, toA.lengthSq()); if (proj < 0.05 || proj > 0.95) continue; const perp = toP.clone().sub(toA.clone().multiplyScalar(proj)); if (perp.length() < 2.5) { isCover = true; break; } }
        if (isCover) covers.push({ x: pr.curP.x, z: pr.curP.z });
        if (covers.length >= 6) break;
      }
    }
    useHud.setState({
      mag, reserve, weapon: id ? ITEMS[id].name : 'Кулаки', interact: label, interactLocked: locked, threat: this.threat, aim: this.aim, yaw: this.yaw,
      px: this.curP.x, pz: this.curP.z, py: this.curP.y, tactical: this.tact.on, ap: Math.round(this.tact.ap * 10) / 10, maxAp: this.tact.maxAp, phase: this.tact.phase,
      targets, locked: this.locked, reloading: this.reloadT > 0, flash: this.flashOn, area: this.areaName, markers, enemies, fps: this.fpsShown, chunks: this.mgr.count,
      bodies: this.physics.world.bodies.len(), held: this.heldProp ? 'объект' : null, speed: this.speedNow,
      stamina: this.stamina, awareness: ctx.awareness ?? 0, focus: this.tact.focus, overwatch: this.tact.overwatch, covers,
      hitMark: Math.max(0, useHud.getState().hitMark - 1),
    });
  }
}

function g_notify(t: string) { useGame.getState().notify(t, 'bad'); }

export const engine = new Engine();
export { RADIO_LINES };

if (typeof window !== 'undefined') (window as any).__archon = { engine, ctx, useGame, useHud };
