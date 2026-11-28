import * as THREE from 'three';
import { Actor } from '../actor';
import { ctx } from '../ctx';
import { Door,Prop,type Interactable } from '../entities';
import { type WindowSpec } from '../facade';
import { geo } from '../gfx';
import { RAPIER } from '../physics';
import { areasNear,CHUNK,chunkSpec,type Area,type BuildingSpec,type ChunkSpec,type ExtraSpec } from '../terrain';
import { buildChunkBuildings,finalizeChunkWindows } from './chunk-buildings';
import { buildChunkCables } from './chunk-cables';
import { buildChunkDecor } from './chunk-decor';
import { spawnChunkEntities } from './chunk-entities';
import { spawnChunkExtra } from './chunk-extras';
import { applyChunkProcMarkers } from './chunk-markers';
import { buildChunkPaths } from './chunk-paths';
import { disableChunkPhysics,enableChunkPhysics } from './chunk-physics';
import { buildChunkTerrain } from './chunk-terrain';

export interface Lamp { area: string; pos: THREE.Vector3; bulb: THREE.Object3D; kind: 'post' | 'ceil'; chunk: string; glow?: THREE.Mesh }
interface SBox { x: number; y: number; z: number; sx: number; sy: number; sz: number; mat: THREE.Material }

export class Chunk {
  key: string; spec: ChunkSpec; group = new THREE.Group();
  boxes: SBox[] = []; terrainVerts!: Float32Array; terrainIdx!: Uint32Array;
  phys: { body: RAPIER.RigidBody } | null = null;
  props: Prop[] = []; actors: Actor[] = []; doors: Door[] = []; inter: Interactable[] = []; ents: THREE.Object3D[] = []; lamps: Lamp[] = [];
  areas: Area[]; winDark: WindowSpec[] = []; winLit: WindowSpec[] = []; winFrames: WindowSpec[] = []; winMeshes: THREE.InstancedMesh[] = [];
  foliage: THREE.InstancedMesh[] = []; treeGroups: THREE.Group[] = []; decals: THREE.Object3D[] = []; terrainMesh!: THREE.Mesh; lod = 0;
  constructor(public cx: number, public cz: number) {
    this.key = cx + ',' + cz;
    this.spec = chunkSpec(cx, cz);
    this.areas = areasNear(cx * CHUNK + 32, cz * CHUNK + 32, 1);
    this.group.position.set(cx * CHUNK, 0, cz * CHUNK);
    this.buildTerrain();
    this.buildPaths();
    this.buildCables();
    this.buildDecor();
    this.buildBuildings();
    ctx.scene.add(this.group);
  }

  buildTerrain() { buildChunkTerrain(this); }

  buildDecor() { buildChunkDecor(this); }

  areaOf(b: BuildingSpec): Area | undefined { return this.areas.find((a) => a.buildings.includes(b)); }

  buildPaths() { buildChunkPaths(this); }

  buildCables() { buildChunkCables(this); }

  buildBuildings() { buildChunkBuildings(this); }

  finalizeWindows() { finalizeChunkWindows(this); }

  setLOD(level: number) {
    if (this.lod === level) return; this.lod = level;
    const far = level >= 2, mid = level === 1;
    // foliage/окна — только вблизи; на среднем LOD уже прячем траву и деколи
    for (const im of this.foliage) im.visible = !far && !mid;
    for (const im of this.winMeshes) im.visible = !far;
    for (const d of this.decals) d.visible = !far && !mid;
    for (const t of this.treeGroups) t.visible = !far; // деревья видны на mid, но без теней
    // тени — только в радиусе 1 чанка; остальное — дешёвые приёмы
    this.group.traverse((o: any) => { if (o.isMesh && o !== this.terrainMesh) { const sh = !far && !mid; if (o.castShadow !== sh) o.castShadow = sh; } });
  }

  // ---------- ФИЗИЧЕСКАЯ СТАДИЯ ----------
  enablePhysics() { enableChunkPhysics(this); }

  addInter(i: Omit<Interactable, 'chunk'>) { const it = { ...i, chunk: this.key } as Interactable; this.inter.push(it); ctx.interactables.add(it); return it; }
  addEnt(o: THREE.Object3D) { ctx.scene.add(o); this.ents.push(o); }
  staticBox(body: RAPIER.RigidBody, x: number, y: number, z: number, hx: number, hy: number, hz: number, ry = 0) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    ctx.physics.reg(ctx.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x - this.cx * CHUNK, y, z - this.cz * CHUNK).setRotation(q).setFriction(0.8), body), { type: 'static' });
  }

  spawnEntities(body: RAPIER.RigidBody) { spawnChunkEntities(this, body); }

  addActor(a: Actor) {
    a.chunk = this.key;
    this.actors.push(a); ctx.actors.add(a);
    if (ctx.ws.dead[a.id]) { a.die(undefined, 'load'); }
  }

  spawnExtra(e: ExtraSpec, body: RAPIER.RigidBody) { spawnChunkExtra(this, e, body); }

  applyProcMarkers() { applyChunkProcMarkers(this); }

  disablePhysics() { disableChunkPhysics(this); }

  dispose() {
    this.disablePhysics();
    ctx.scene.remove(this.group);
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry && m.geometry !== geo.box && !Object.values(geo).includes(m.geometry as any)) m.geometry.dispose(); });
    for (const m of this.foliage) { m.dispose(); (m.material as THREE.Material).dispose(); }
    for (const m of this.winMeshes) m.dispose();
    this.winMeshes = [];
    for (const l of this.lamps) { const i = ctx.lamps.indexOf(l); if (i >= 0) ctx.lamps.splice(i, 1); }
  }
}

