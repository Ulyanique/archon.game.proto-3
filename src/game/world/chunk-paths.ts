import * as THREE from 'three';
import { makeLitterCluster } from '../cable-kit';
import { hash2 } from '../noise';
import { makeOilStain,makeRuts,makeTirePile } from '../road-kit';
import { CHUNK,heightAt } from '../terrain';

import type { Chunk } from './chunk';

export function buildChunkPaths(chunk: Chunk) {
    if (!chunk.areas.some(a => a.id === 'tihiy_shlyuz')) return;
    const center = { x: 0, z: -85 };
    for (const b of chunk.spec.buildings) {
      const y = heightAt(b.x, b.z);
      const y2 = heightAt(center.x, center.z);
      const mx = (b.x + center.x) / 2, mz = (b.z + center.z) / 2;
      const my = (y + y2) / 2;
      const len = Math.hypot(b.x - center.x, b.z - center.z);
      const ruts = makeRuts(len, 1.55);
      ruts.position.set(mx - chunk.cx * CHUNK, my + 0.03, mz - chunk.cz * CHUNK);
      ruts.rotation.y = Math.atan2(b.x - center.x, b.z - center.z);
      chunk.group.add(ruts);
      if (hash2(b.x * 3, b.z * 7, 22) > 0.7) {
        const pud = new THREE.Mesh(new THREE.CircleGeometry(0.7 + Math.random(), 8), new THREE.MeshStandardMaterial({ color: 0x2a3a4a, roughness: 0.2, metalness: 0.1 }));
        pud.rotation.x = -Math.PI / 2; pud.position.set(mx - chunk.cx * CHUNK, my + 0.06, mz - chunk.cz * CHUNK); chunk.group.add(pud);
      }
      if (b.kind === 'workshop' && hash2(b.x, b.z, 99) > 0.2) {
        const oil = makeOilStain(0.9); oil.position.set(b.x + 2 - chunk.cx * CHUNK, y + 0.04, b.z - 2 - chunk.cz * CHUNK); chunk.group.add(oil);
        const tires = makeTirePile(); tires.position.set(b.x - 3 - chunk.cx * CHUNK, y + 0.02, b.z + 1 - chunk.cz * CHUNK); chunk.group.add(tires);
      }
      // мелкий мусор вдоль троп — разброс бутылок/тряпок
      if (hash2(b.x * 11, b.z * 13, 77) > 0.55) {
        const litter = makeLitterCluster(); litter.position.set(mx + (Math.random() - 0.5) * 1.2 - chunk.cx * CHUNK, my + 0.03, mz + (Math.random() - 0.5) * 1.0 - chunk.cz * CHUNK); chunk.group.add(litter); chunk.decals.push(litter as any);
      }
    }
  }
