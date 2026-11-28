import * as THREE from 'three';
import { makeCable } from '../cable-kit';
import { CHUNK,heightAt } from '../terrain';

import type { Chunk } from './chunk';

export function buildChunkCables(chunk: Chunk) {
    if (!chunk.areas.some(a => a.id === 'tihiy_shlyuz')) return;
    // Провода от генератора к Мастерской и Лапке — провис 0.8м, без физики
    const pts: [number, number, number][] = [[0, -92, 3.2], [1, -62, 3.4], [22, -102, 3.2], [-21, -99, 3.2]];
    for (let i = 1; i < pts.length; i++) {
      const [x1, z1, h1] = pts[i - 1], [x2, z2, h2] = pts[i];
      const y1 = heightAt(x1, z1) + h1, y2 = heightAt(x2, z2) + h2;
      const cab = makeCable(new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x2, y2, z2), 0.9);
      cab.position.set(-chunk.cx * CHUNK, 0, -chunk.cz * CHUNK);
      chunk.group.add(cab); chunk.decals.push(cab as any);
    }
  }
