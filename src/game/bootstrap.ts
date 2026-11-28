import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Physics, RAPIER } from './physics';
import { ctx, newWorldState } from './ctx';
import { useGame, useHud } from './store';
import { heightAt } from './terrain';
import { makeSky, Particles } from './gfx';
import { Combat } from './combat';
import { PostFX } from './postfx';
import { onHit, resetRun, run } from './runstats';
import type { Engine } from './engine';
import type { Character } from './store';

const Q: Record<string, { pr: number; shadow: number; R: number }> = {
  low: { pr: 1, shadow: 0, R: 2 }, medium: { pr: 1, shadow: 1024, R: 3 }, high: { pr: 1.25, shadow: 2048, R: 4 }, ultra: { pr: 1.5, shadow: 2048, R: 5 },
};

function g_notify(t: string) { useGame.getState().notify(t, 'bad'); }

export class Bootstrap {
  constructor(private e: Engine) {}

  mount(container: HTMLElement) {
    const e = this.e;
    if (e.container === container) return;
    e.container = container;
    const q = useGame.getState().settings.quality;
    e.renderer = new THREE.WebGLRenderer({ antialias: q !== 'low', powerPreference: 'high-performance' });
    e.canvas = e.renderer.domElement;
    e.canvas.style.cssText = 'width:100%;height:100%;display:block';
    container.appendChild(e.canvas);
    e.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    e.renderer.toneMappingExposure = 1.18;
    e.renderer.outputColorSpace = THREE.SRGBColorSpace;
    e.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    (e.renderer as any).physicallyCorrectLights = true;
    try { e.post = new PostFX(e.renderer, e.scene, e.camera); } catch (err) { console.warn('PostFX недоступен', err); e.post = null; }
    e.canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); e.contextLost = true; useHud.setState({ contextLost: true }); });
    e.canvas.addEventListener('webglcontextrestored', () => { e.contextLost = false; useHud.setState({ contextLost: false }); });
    window.addEventListener('resize', () => e.resize());
    window.addEventListener('keydown', (ev) => e.onKey(ev, true));
    window.addEventListener('keyup', (ev) => e.onKey(ev, false));
    window.addEventListener('mousedown', (ev) => e.onMouse(ev, true));
    window.addEventListener('mouseup', (ev) => e.onMouse(ev, false));
    window.addEventListener('mousemove', (ev) => e.onMove(ev));
    window.addEventListener('wheel', (ev) => e.onWheel(ev), { passive: true });
    window.addEventListener('contextmenu', (ev) => { if (useGame.getState().phase === 'playing') ev.preventDefault(); });
    window.addEventListener('beforeunload', (ev) => {
      const st = useGame.getState();
      if (st.phase === 'playing' && e.alive && st.settings.autosave && e.playTime > 60) { ev.preventDefault(); ev.returnValue = ''; }
    });
    window.addEventListener('blur', () => { e.keys.clear(); e.fireHeld = false; e.aim = false; });
    document.addEventListener('pointerlockchange', () => e.onLockChange());
    document.addEventListener('visibilitychange', () => { if (document.hidden && useGame.getState().phase === 'playing' && e.alive && useGame.getState().settings.autosave) e.save('auto'); });
    useGame.subscribe((s, p) => {
      const o = (u: typeof s.ui) => !!(u.panel || u.dialogue || u.terminal || u.loot || u.trade || u.lock || u.craft || u.dead);
      if (s.phase !== 'playing') return;
      if (o(s.ui) && !o(p.ui)) { e.keys.clear(); e.fireHeld = false; e.aim = false; if (document.pointerLockElement) document.exitPointerLock(); }
      if (!o(s.ui) && o(p.ui)) { ctx.talkingTo = null; e.relock(); }
      if (s.settings !== p.settings) { e.applySettings(); }
    });
    e.resize();
  }

  initScene() {
    const e = this.e;
    if (e.inited) return;
    e.inited = true;
    const scene = e.scene;
    scene.add(e.camera);
    try {
      const pm = new THREE.PMREMGenerator(e.renderer);
      scene.environment = pm.fromScene(new RoomEnvironment(), 0.06).texture;
      scene.environmentIntensity = 0.95;
    } catch (err) { console.warn('Environment map unavailable', err); }
    scene.fog = new THREE.Fog(0xd8c8a8, 180, 780);
    e.sky = makeSky(); scene.add(e.sky);
    e.sun = new THREE.DirectionalLight(0xfff0d0, 3.0);
    e.sun.castShadow = true; e.sun.shadow.camera.near = 0.5; e.sun.shadow.camera.far = 320;
    const sc = e.sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70;
    e.sun.shadow.bias = -0.00035; e.sun.shadow.normalBias = 0.035; e.sun.shadow.radius = 3.5; (e.sun.shadow as any).blurSamples = 8;
    scene.add(e.sun, e.sun.target);
    e.hemi = new THREE.HemisphereLight(0xc8d8e8, 0x6a5a3a, 0.95);
    scene.add(e.hemi);
    // AAA: дополнительный заполняющий свет — имитация отскока от земли
    const bounce = new THREE.HemisphereLight(0xffe8c8, 0x202830, 0.22); (bounce as any).isBounce = true; scene.add(bounce); (e as any)._bounce = bounce;
    e.flash = new THREE.SpotLight(0xfff2d0, 0, 45, 0.45, 0.4, 1.8);
    e.camera.add(e.flash, e.flash.target); e.flash.target.position.set(0, 0, -5);
    for (let i = 0; i < 24; i++) { const l = new THREE.PointLight(0xffd9a0, 0, 22, 1.8); l.castShadow = false; l.shadow.mapSize.set(512, 512); l.shadow.radius = 4; scene.add(l); e.lampLights.push(l); }
    e.fx = new Particles(scene);
    e.camera.add(e.vm); e.vm.position.set(0.22, -0.2, -0.45);
    ctx.scene = scene; ctx.camera = e.camera; ctx.fx = e.fx; ctx.audio = e.audio; ctx.engine = e as any;
    ctx.actors = new Set(); ctx.props = new Map(); ctx.doors = new Map(); ctx.interactables = new Set(); ctx.lamps = [];
    ctx.hasPerk = (id: string) => useGame.getState().hasPerk(id);
    ctx.critChance = () => 0.03 + useGame.getState().character.special.LCK * 0.012;
    ctx.notify = (t: string, k?: any) => useGame.getState().notify(t, k);
    ctx.hitMark = (big: boolean, kind?: 'hit' | 'head' | 'kill' | 'armor', critical?: boolean) => {
      onHit(kind);
      useHud.setState({ hitMark: big ? 2 : 1, hitKind: kind ?? 'hit', critical: !!critical });
    };
    ctx.removeProp = (p: any, rec: boolean) => e.removeProp(p, rec);
    ctx.spawnDebris = (pos: THREE.Vector3) => e.spawnDebris(pos);
    ctx.player = { pos: e.curP, eye: e.eye, fwd: e.fwd, alive: true, crouch: false, sprint: false, speed: 0, stealth: 0, flashlight: false };
    ctx.hour = 17.5; ctx.night = 0; ctx.talkingTo = null; ctx.companion = null;
    e.audio.occluded = (p: THREE.Vector3) => { const o = e.camera.position; const d = p.clone().sub(o); const L = d.length(); if (L < 3) return false; const h = ctx.physics.cast(o, d.normalize(), L - 0.5, e.playerCol); return !!h && (h.ref as any)?.type !== 'prop'; };
    e.applySettings();
  }

  applySettings() {
    const e = this.e;
    const s = useGame.getState().settings, q = (Q as any)[s.quality];
    if (!e.renderer) return;
    this.applyPixelRatio();
    // постобработка: на «Низком» выключена; MSAA и блум растут с качеством
    e.usePost = !!e.post && s.postfx && s.quality !== 'low';
    if (e.post) e.post.configure({
      samples: s.quality === 'medium' ? 2 : 4,
      bloom: s.quality === 'medium' ? 0 : s.bloom,
      grain: s.grain, aberration: s.aberration,
    });
    e.renderer.shadowMap.enabled = q.shadow > 0;
    // AAA: мягкие тени — радиус зависит от качества
    if (e.sun) {
      e.sun.castShadow = q.shadow > 0;
      const rad = q.shadow >= 4096 ? 4.5 : q.shadow >= 2048 ? 3.5 : 2.0;
      e.sun.shadow.radius = rad;
      if (e.sun.shadow.mapSize.x !== q.shadow && q.shadow > 0) { e.sun.shadow.mapSize.set(q.shadow, q.shadow); e.sun.shadow.map?.dispose(); e.sun.shadow.map = null as any; }
    }
    e.mgr.R = q.R; e.mgr.RP = Math.min(2, q.R - 1);
    if (e.scene.fog) { (e.scene.fog as THREE.Fog).near = q.R * 20; (e.scene.fog as THREE.Fog).far = q.R * 92; }
    // AAA: качество теней ламп
    // Кубическая карта тени point light требует шесть проходов на лампу.
    // Оставляем одну такую лампу только на ультра; солнечные тени сохраняются.
    for (let i = 0; i < e.lampLights.length; i++) e.lampLights[i].castShadow = s.quality === 'ultra' && i === 0;
    e.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx, ambient: s.ambient });
    e.resize();
    useHud.setState({ backend: (navigator as any).gpu ? 'WebGL2 (WebGPU доступен — резервный режим)' : 'WebGL2' });
  }

  /** Базовый pixelRatio качества × множитель динамического разрешения. */
  applyPixelRatio() {
    const e = this.e;
    const q = (Q as any)[useGame.getState().settings.quality] ?? Q.medium;
    const pr = Math.min(window.devicePixelRatio || 1, q.pr) * e.dynScale;
    e.renderer.setPixelRatio(pr);
    e.post?.setPixelRatio(pr);
  }

  resize() {
    const e = this.e;
    if (!e.renderer || !e.container) return;
    const w = e.container.clientWidth || window.innerWidth, h = e.container.clientHeight || window.innerHeight;
    e.renderer.setSize(w, h, false);
    e.post?.setSize(w, h);
    e.camera.aspect = w / h; e.camera.updateProjectionMatrix();
  }

  snapshot() {
    const e = this.e;
    const g = useGame.getState();
    const t = e.playerBody?.translation();
    return { game: { ...g.snapshot(), hp: g.hp, time: g.time }, player: { x: t?.x ?? 0, y: t?.y ?? 0, z: t?.z ?? 0, yaw: e.yaw, pitch: e.pitch, stamina: e.stamina }, ws: ctx.ws, misc: { playTime: e.playTime, run: { ...run } } };
  }

  async save(slot: string) {
    const e = this.e;
    if (!e.alive || !e.playerBody) return false;
    try {
      const g = useGame.getState();
      const { writeSave } = await import('./save');
      await writeSave(slot, e.snapshot(), { name: g.character.name, level: g.character.level, area: e.areaName || 'Пустоши', playMin: Math.round(e.playTime / 60) });
      if (slot !== 'auto') g.notify('Игра сохранена', 'good');
      return true;
    } catch (err) { console.error(err); g_notify('Не удалось сохранить игру'); return false; }
  }

  async startNew(c: Character) { useGame.getState().newGame(c); await this.begin(null); }

  async startLoad(slot: string) {
    useGame.getState().setPhase('loading'); useGame.getState().setLoading('Чтение сохранения…', 0.02);
    const { readSave } = await import('./save');
    const data = await readSave(slot);
    if (!data) { useGame.getState().notify('Сохранение повреждено или не найдено', 'bad'); useGame.getState().setPhase('menu'); return; }
    useGame.getState().restore((data as any).game);
    await this.begin(data);
  }

  async begin(load: any | null) {
    const e = this.e;
    const G = useGame.getState();
    e.running = false; cancelAnimationFrame(e.raf);
    G.setPhase('loading'); G.setLoading('Инициализация физики Rapier3D…', 0.05);
    e.initScene();
    e.mgr.clear();
    ctx.companion?.dispose(); ctx.companion = null;
    e.combat?.reset();
    ctx.actors.clear(); ctx.props.clear(); ctx.doors.clear(); ctx.interactables.clear(); ctx.lamps.length = 0;
    for (const o of [...e.scene.children]) if ((o as any).userData?.temp) e.scene.remove(o);
    if (e.physics) { try { e.physics.world.free(); } catch { /* ignore */ } }
    e.physics = await Physics.create();
    ctx.physics = e.physics;
    if (!e.combat) e.combat = new Combat(e as any);
    ctx.ws = load ? load.ws : newWorldState();
    ctx.machinesDisabled = !!ctx.ws.misc.machinesDisabled; ctx.machinesFriendly = !!ctx.ws.misc.machinesFriendly; ctx.turretsOff = !!ctx.ws.misc.turretsOff;
    e.heldProp = null; ctx.heldProp = null; e.alive = true; ctx.player.alive = true;
    e.tact.on = false; e.tact.focus = false; e.tact.overwatch = false; e.reloadT = 0; e.fireT = 0; e.crouched = false; e.halfH = 0.45;
    e.yaw = load?.player.yaw ?? 0; e.pitch = load?.player.pitch ?? 0; e.stamina = load?.player.stamina ?? 100; e.playTime = load?.misc?.playTime ?? 0; resetRun(load?.misc?.run);
    const sx = load?.player.x ?? 0, sz = load?.player.z ?? -28;
    let sy = load?.player.y ?? heightAt(sx, sz) + 1.2;
    sy = Math.max(sy, heightAt(sx, sz) + 0.9);
    G.setLoading('Генерация бесконечного мира…', 0.1);
    const R = e.mgr.R, RP = e.mgr.RP;
    for (let i = 0; i < 600; i++) {
      e.mgr.update(sx, sz, 4);
      const phys = [...e.mgr.chunks.values()].filter((c) => (c as any).phys).length;
      const need = (2 * RP + 1) ** 2, vis = (2 * R + 1) ** 2;
      G.setLoading('Потоковая загрузка регионов…', 0.1 + 0.8 * Math.min(1, (e.mgr.chunks.size / vis) * 0.7 + (phys / need) * 0.3));
      if (phys >= need && e.mgr.chunks.size >= vis) break;
      await new Promise((r) => setTimeout(r, 0));
    }
    e.playerBody = e.physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(sx, sy, sz).enabledRotations(false, false, false).setCanSleep(false));
    e.playerCol = e.physics.world.createCollider(RAPIER.ColliderDesc.capsule(0.45, 0.35).setMass(80).setFriction(0).setRestitution(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), e.playerBody);
    e.physics.reg(e.playerCol, { type: 'player' });
    e.curP.set(sx, sy, sz); e.prevP.copy(e.curP);
    if (useGame.getState().companion.recruited) e.recruitMira(true);
    G.setLoading('Готово', 1);
    e.buildViewModel(true);
    ctx.hour = (useGame.getState().time / 60) % 24;
    e.audio.init();
    G.setPhase('playing');
    e.running = true; e.last = performance.now(); e.acc = 0;
    e.raf = requestAnimationFrame((t) => e.frame(t));
    e.relock();
    if (!load) setTimeout(() => G.notify('Добро пожаловать в ARCHON. Тихий Шлюз — впереди. Нажмите T в бою для тактического режима.'), 800);
  }

  stop() { const e = this.e; e.running = false; cancelAnimationFrame(e.raf); if (document.pointerLockElement) document.exitPointerLock(); }
}
