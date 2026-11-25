import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Physics, RAPIER } from './physics';
import { ctx, newWorldState } from './ctx';
import { exposurePerSecond, sicknessDamage, nearestZone, RAD_SICK_AT, RAD_CRITICAL_AT } from './radiation';
import { useGame, useHud, isUiOpen, type Character } from './store';
import { ITEMS, type WeaponStats } from './data';
import { ChunkManager } from './world';
import { Actor } from './actor';
import { Prop } from './entities';
import { Combat } from './combat';
import { AudioManager } from './audio';
import { makeSky, Particles } from './gfx';
import { heightAt, surfaceAt, type Area, type Surface } from './terrain';
import { newRecoil } from './recoil';
import { Weapons } from './weapons';
import { Interaction } from './interaction';
import { Movement } from './movement';
import { WorldBridge } from './world-bridge';
import { Visual } from './visual';
import { bus } from './bus';
import { writeSave, readSave } from './save';
import { RADIO_LINES } from './content';
import type { Door } from './entities';

const Q = {
  low: { pr: 1, shadow: 0, R: 3 }, medium: { pr: 1.25, shadow: 1024, R: 4 }, high: { pr: 1.5, shadow: 2048, R: 5 }, ultra: { pr: 2, shadow: 4096, R: 6 },
};
const STEP = 1 / 60;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Engine {
  renderer!: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(75, 1, 0.1, 7000);
  container!: HTMLElement; canvas!: HTMLCanvasElement;
  physics!: Physics; mgr = new ChunkManager(); combat!: Combat; audio = new AudioManager(); fx!: Particles; weapons!: Weapons; interaction!: Interaction; movement!: Movement; world!: WorldBridge; vis!: Visual;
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
    this.weapons = new Weapons(this as any);
    this.interaction = new Interaction(this as any);
    this.movement = new Movement(this as any);
    this.world = new WorldBridge(this as any);
    this.vis = new Visual(this as any);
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
    this.vis.visual(real, dt);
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
    this.movement.playerStep(h);
    this.movement.holdStep(h);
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

  // ======================= ДВИЖЕНИЕ (делегировано в Movement) =======================
  playerStep(h: number) { return this.movement.playerStep(h); }
  holdStep(h: number) { return this.movement.holdStep(h); }
  lookDir() { return V(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }
  playerEye() { return this.eye; }

  // ======================= ДЕЙСТВИЯ ИГРОКА (делегировано в Weapons) =======================
  weapon() { return this.weapons.weapon(); }
  handleActions(real: number) { this.weapons.handleActions(real); }
  tactCost(cost: number) { return this.weapons.tactCost(cost); }
  toggleTactical() { this.weapons.toggleTactical(); }
  endTurn() { this.weapons.endTurn(); }
  tactFocus() { this.weapons.tactFocus(); }
  tactOverwatch() { this.weapons.tactOverwatch(); }
  tryOverwatchShot() { this.weapons.tryOverwatchShot(); }
  effectiveSpread(w: WeaponStats) { return this.weapons.effectiveSpread(w); }
  shootGun(id: string, w: WeaponStats) { this.weapons.shootGun(id, w); }
  melee(id: string, w: WeaponStats) { this.weapons.melee(id, w); }
  throwGrenade(id: string, w: WeaponStats) { this.weapons.throwGrenade(id, w); }
  reload() { this.weapons.reload(); }
  finishReload() { this.weapons.finishReload(); }

  toggleGrab() { return this.movement.toggleGrab(); }
  dropHeld() { return this.movement.dropHeld(); }
  throwHeld() { return this.movement.throwHeld(); }

  // ======================= ВЗАИМОДЕЙСТВИЕ (делегировано в Interaction) =======================
  findTarget() { return this.interaction.findTarget(); }
  interact() { return this.interaction.interact(); }
  talkTo(a: Actor) { return this.interaction.talkTo(a); }
  openTerminal(id: string, content: string) { return this.interaction.openTerminal(id, content); }
  openContainer(id: string, name: string, lock: number) { return this.interaction.openContainer(id, name, lock); }
  useDoor(d: Door) { return this.interaction.useDoor(d); }
  lockMethods(doorId: string) { return this.interaction.lockMethods(doorId); }
  useLock(doorId: string, method: string) { return this.interaction.useLock(doorId, method); }
  alarm() { return this.interaction.alarm(); }
  inspectGenerator(id: string) { return this.interaction.inspectGenerator(id); }
  sleep() { return this.interaction.sleep(); }
  travelTo(x: number, z: number, dist: number) { return this.interaction.travelTo(x, z, dist); }
  toggleTurrets() { return this.interaction.toggleTurrets(); }
  recruitMira(silent?: boolean) { return this.interaction.recruitMira(silent); }
  dismissMira() { return this.interaction.dismissMira(); }
  dropItem(id: string, qty: number) { return this.interaction.dropItem(id, qty); }
  removeProp(p: Prop, rec: boolean) { return this.interaction.removeProp(p, rec); }
  spawnDebris(pos: THREE.Vector3) { return this.interaction.spawnDebris(pos); }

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

  hudT2 = 0; sunDirV = V(0.5, 0.7, 0.3);

  // ======================= ВИЗУАЛ / МИР (делегировано) =======================
  buildViewModel(force = false) { return this.vis.buildViewModel(force); }
  visual(real: number, dt: number) { return this.vis.visual(real, dt); }
  applySky(G: ReturnType<typeof useGame.getState>) { return this.vis.applySky(G); }
  lampMode(areaId: string) { return this.vis.lampMode(areaId); }
  updateLamps(real: number) { return this.vis.updateLamps(real); }
  updateThreatAndArea(G: ReturnType<typeof useGame.getState>) { return this.world.updateThreatAndArea(G); }
  publishHud(G: ReturnType<typeof useGame.getState>) { return this.world.publishHud(G); }
}

function g_notify(t: string) { useGame.getState().notify(t, 'bad'); }

export const engine = new Engine();
export { RADIO_LINES };

if (typeof window !== 'undefined') (window as any).__archon = { engine, ctx, useGame, useHud };
