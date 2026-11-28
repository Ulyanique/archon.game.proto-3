import * as THREE from 'three';
import { RAPIER, type Physics } from './physics';
import { ctx } from './ctx';
import { useGame, useHud, type Character } from './store';
import { type WeaponStats } from './data';
import { ChunkManager } from './world';
import { Actor } from './actor';
import { Prop } from './entities';
import { Combat } from './combat';
import { AudioManager } from './audio';
import { Particles } from './gfx';
import { type Area, type Surface } from './terrain';
import { newRecoil } from './recoil';
import { Weapons } from './weapons';
import { Interaction } from './interaction';
import { Movement } from './movement';
import { WorldBridge } from './world-bridge';
import { Visual } from './visual';
import type { PostFX } from './postfx';
import { Bootstrap } from './bootstrap';
import { Input } from './input';
import { Loop } from './loop';
import { Player } from './player';
import { bus } from './bus';
import { RADIO_LINES } from './content';
import type { Door } from './entities';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Engine {
  renderer!: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(75, 1, 0.1, 7000);
  container!: HTMLElement; canvas!: HTMLCanvasElement;
  physics!: Physics; mgr = new ChunkManager(); combat!: Combat; audio = new AudioManager(); fx!: Particles; weapons!: Weapons; interaction!: Interaction; movement!: Movement; world!: WorldBridge; vis!: Visual; bootstrap!: Bootstrap; input!: Input; loop!: Loop; player!: Player;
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
  /** постобработка (null на «Низком» качестве или пока не создана) */
  post: PostFX | null = null; usePost = false;
  /** динамическое разрешение: множитель pixelRatio и счётчики гистерезиса */
  dynScale = 1; dynT = 0; dynGood = 0;
  /** запрос снимка экрана: сохраняется сразу после следующего кадра */
  shotReq = false;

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
    this.bootstrap = new Bootstrap(this as any);
    this.input = new Input(this as any);
    this.loop = new Loop(this as any);
    this.player = new Player(this as any);
  }

  // ======================= ИНИЦИАЛИЗАЦИЯ / ЗАГРУЗКА (делегировано в Bootstrap) =======================
  mount(container: HTMLElement) { return this.bootstrap.mount(container); }
  initScene() { return this.bootstrap.initScene(); }
  applySettings() { return this.bootstrap.applySettings(); }
  resize() { return this.bootstrap.resize(); }
  async startNew(c: Character) { return this.bootstrap.startNew(c); }
  async startLoad(slot: string) { return this.bootstrap.startLoad(slot); }
  snapshot() { return this.bootstrap.snapshot(); }
  async save(slot: string) { return this.bootstrap.save(slot); }
  async begin(load: any | null) { return this.bootstrap.begin(load); }
  stop() { return this.bootstrap.stop(); }

  // ======================= ВВОД (делегировано в Input) =======================
  action(code: string): string | undefined { return this.input.action(code); }
  held(a: string) { return this.input.held(a); }
  relock() { return this.input.relock(); }
  onLockChange() { return this.input.onLockChange(); }
  onKey(e: KeyboardEvent, down: boolean) { return this.input.onKey(e, down); }
  onMouse(e: MouseEvent, down: boolean) { return this.input.onMouse(e, down); }
  onMove(e: MouseEvent) { return this.input.onMove(e); }
  onWheel(e: WheelEvent) { return this.input.onWheel(e); }
  hotbar(i: number) { return this.input.hotbar(i); }
  pollPad(dt: number) { return this.input.pollPad(dt); }

  // ======================= ГЛАВНЫЙ ЦИКЛ (делегировано в Loop) =======================
  timeScale(): number { return this.loop.timeScale(); }
  moveIntent = false;
  frame(now: number) { return this.loop.frame(now); }
  tick(real: number) { return this.loop.tick(real); }
  pad = { mx: 0, mz: 0 };
  simFrame(dt: number) { return this.loop.simFrame(dt); }
  fixedStep(h: number) { return this.loop.fixedStep(h); }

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

  // ======================= ИГРОК (делегировано в Player) =======================
  get reducedMotion() { return (this.player as any)?.reducedMotion ?? false; }
  bobScale(): number { return this.player.bobScale(); }
  shakeScale(): number { return this.player.shakeScale(); }
  surface(): Surface { return this.player.surface(); }
  hitStopFor(kind: 'body' | 'head' | 'kill' | 'explosion') { return this.player.hitStopFor(kind); }
  damagePlayer(amount: number, src: string, from?: THREE.Vector3) { return this.player.damagePlayer(amount, src, from); }
  die() { return this.player.die(); }

  /** Фоторежим: скрывает HUD (F10), снимок экрана — F9. */
  photoMode() { const h = useHud.getState(); if (!h.photo) useGame.getState().closeUi(); useHud.setState({ photo: !h.photo }); }
  screenshot() { this.shotReq = true; useGame.getState().notify('Снимок сохранён', 'good'); }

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

export const engine = new Engine();
export { RADIO_LINES };

if (typeof window !== 'undefined') (window as any).__archon = { engine, ctx, useGame, useHud };
