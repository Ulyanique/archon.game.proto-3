// Глобальный контекст движка (заполняется Engine при старте). Модули получают доступ без циклических импортов.
import type { Physics } from './physics';
import type { Particles } from './gfx';
import type * as THREE from 'three';

export interface WorldState {
  props: Record<string, { x: number; y: number; z: number; removed?: boolean }>;
  containers: Record<string, { items: { id: string; qty: number }[]; unlocked: boolean }>;
  dead: Record<string, boolean>;
  doors: Record<string, { open?: boolean; broken?: boolean; unlocked?: boolean }>;
  misc: Record<string, any>;
}
export const newWorldState = (): WorldState => ({ props: {}, containers: {}, dead: {}, doors: {}, misc: {} });

export interface Ctx {
  physics: Physics; scene: THREE.Scene; camera: THREE.PerspectiveCamera; fx: Particles;
  ws: WorldState;
  [k: string]: any;
}
export const ctx: Ctx = { ws: newWorldState() } as any;
