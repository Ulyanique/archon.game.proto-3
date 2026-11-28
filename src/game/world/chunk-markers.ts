import { hash2,mulberry32 } from '../noise';
import { useGame } from '../store';
import { CHUNK,heightAt } from '../terrain';

import type { Chunk } from './chunk';

export function applyChunkProcMarkers(chunk: Chunk) {
    const G = useGame.getState();
    for (const [id, q] of Object.entries(G.quests)) {
      if (!id.startsWith('proc_') || q.status !== 'active') continue;
      const def = (G as any).procQuests?.[id]; if (!def) continue;
      const already = [...chunk.spec.props, ...chunk.spec.decor].some((x: any) => x.id === `pm_${id}`);
      if (already) continue; const tx = def.target.x, tz = def.target.z;
      if (Math.abs(tx - (chunk.cx * CHUNK + 32)) > 48 || Math.abs(tz - (chunk.cz * CHUNK + 32)) > 48) continue;
      const y = heightAt(tx, tz) + 0.1;
      const kind: string = def.template;
      if (kind === 'fetch') chunk.spec.containers.push({ id: `pm_${id}`, name: 'Ящик с припасами', x: tx, z: tz, ry: 0, lock: 0, loot: def.reward.map((r: any) => ({ ...r })) });
      if (kind === 'clear') {
        for (let k = 0; k < 2; k++) chunk.spec.props.push({ id: `pm_${id}_${k}`, kind: 'barrelExp', x: tx + (k ? 1.2 : -1.2), z: tz, y, ry: 0 });
        const rng = mulberry32(hash2(tx, tz, 9) * 1e9);
        chunk.spec.enemies.push({ id: `pm_${id}_e`, type: rng() < 0.5 ? 'raider' : 'drone', x: tx + 1, z: tz + 1, patrol: 6 });
      }
      if (kind === 'hack') chunk.spec.terminals.push({ id: `pm_${id}`, x: tx, z: tz, ry: 0, content: `proc:${hash2(tx, tz, 11) % 1000}` });
    }
  }
