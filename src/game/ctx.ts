// Глобальный контекст движка (заполняется Engine при старте). Модули получают доступ без циклических импортов.
import type * as THREE from 'three';
import type { Physics } from './physics';
import type { Particles } from './gfx';
import type { Prop } from './entities';
import type { Actor } from './actor';
import type { Door } from './entities';
import type { AudioManager } from './audio';
import type { Engine } from './engine';
import type { FireOpts } from './combat';

export interface WorldState {
  props: Record<string, { x: number; y: number; z: number; removed?: boolean }>;
  containers: Record<string, { items: { id: string; qty: number }[]; unlocked: boolean }>;
  dead: Record<string, boolean>;
  doors: Record<string, { open?: boolean; broken?: boolean; unlocked?: boolean }>;
  misc: Record<string, any>;
}
export const newWorldState = (): WorldState => ({ props: {}, containers: {}, dead: {}, doors: {}, misc: {} });

export interface PlayerCtx {
  pos: THREE.Vector3;
  eye: THREE.Vector3;
  fwd: THREE.Vector3;
  alive: boolean;
  crouch: boolean;
  sprint: boolean;
  speed: number;
  stealth: number;
  flashlight: boolean;
}

export interface Ctx {
  physics: Physics;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  fx: Particles;
  ws: WorldState;
  player: PlayerCtx;
  engine: Engine;
  audio: AudioManager;
  doors: Map<string, Door>;
  props: Map<string, Prop>;
  actors: Set<Actor>;
  interactables: Set<import('./entities').Interactable>;
  lamps: import('./world').Lamp[];
  // состояние мира
  hour: number;
  night: number;
  awareness: number;
  talkingTo: string | null;
  companion: Actor | null;
  turretsOff: boolean;
  machinesDisabled: boolean;
  machinesFriendly: boolean;
  heldProp: Prop | null;
  // колбэки движка
  hasPerk: (id: string) => boolean;
  critChance: () => number;
  notify: (t: string, k?: string) => void;
  hitMark: (big: boolean, kind?: 'hit' | 'head' | 'kill' | 'armor', critical?: boolean) => void;
  spawnDebris: (pos: THREE.Vector3) => void;
  removeProp: (p: Prop, broken: boolean) => void;
  fireProjectile: (o: FireOpts) => void;
  scheduleExplosion: (p: Prop, src: string) => void;
  onActorDeath: (a: Actor, src: string) => void;
  onCrime: (a: Actor, killed: boolean) => void;
  noise: (p: THREE.Vector3, r: number) => void;
  alertAllies: (a: Actor) => void;
}
export const ctx = { ws: newWorldState() } as unknown as Ctx;
