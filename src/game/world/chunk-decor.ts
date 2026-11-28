import * as THREE from 'three';
import { geo,mats } from '../gfx';
import { hash2 } from '../noise';
import { makeTree } from '../prefabs';
import { CHUNK } from '../terrain';

import type { Chunk } from './chunk';

const _c = new THREE.Color();

export function buildChunkDecor(chunk: Chunk) {
    const by: Record<string, typeof chunk.spec.decor> = {};
    for (const d of chunk.spec.decor) (by[d.t] ||= []).push(d);
    const mk = (t: string, geom: THREE.BufferGeometry, mat: THREE.Material, shadow = true) => {
      const arr = by[t]; if (!arr?.length) return;
      const im = new THREE.InstancedMesh(geom, mat, arr.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      arr.forEach((d, i) => {
        e.set(t === 'rock' ? 0.2 * Math.sin(d.x) : 0, d.ry, t === 'rock' ? 0.2 * Math.cos(d.z) : 0);
        q.setFromEuler(e);
        const py = t === 'pylon' ? d.y + d.sy / 2 : t === 'slab' ? d.y + d.sy / 2 - 0.2 : d.y;
        m4.compose(new THREE.Vector3(d.x - chunk.cx * CHUNK, py, d.z - chunk.cz * CHUNK), q, new THREE.Vector3(d.sx, d.sy, d.sz));
        im.setMatrixAt(i, m4);
        if (t === 'rock') im.setColorAt(i, _c.setHSL(0.08, 0.06, 0.2 + hash2(Math.round(d.x), Math.round(d.z), 1) * 0.12));
      });
      im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = true;
      chunk.group.add(im);
    };
    mk('rock', geo.ico, mats.concreteDark); mk('pylon', geo.box, mats.metal); mk('slab', geo.box, mats.concrete); mk('pipe', geo.box, mats.rust); mk('debris', geo.ico, mats.concreteDark, false);
    // деревья/кусты — отдельные группы (не инстансы, чтобы была крона)
    if (by['tree']?.length || by['bush']?.length) {
      for (const d of [...(by['tree'] ?? []), ...(by['bush'] ?? [])]) {
        const kind = d.t === 'tree' ? (hash2(d.x, d.z, 9) < 0.5 ? 'pine' : 'birch') : 'bush';
        const tree = makeTree(kind as any, d.sx);
        tree.position.set(d.x - chunk.cx * CHUNK, d.y, d.z - chunk.cz * CHUNK);
        tree.rotation.y = d.ry; chunk.group.add(tree); chunk.ents.push(tree); chunk.treeGroups.push(tree);
      }
    }
    // pod — аномалия: ядро + мягкое свечение без PointLight (не жрёт FPS)
    if (by['pod']?.length) {
      for (const d of by['pod']) {
        const g = new THREE.Group(); g.position.set(d.x - chunk.cx * CHUNK, d.y, d.z - chunk.cz * CHUNK);
        const s = d.sx;
        const core = new THREE.Mesh(geo.sph, mats.bio); core.scale.set(s * 0.55, s * 0.75, s * 0.55); core.position.y = s * 0.32; g.add(core);
        const glow = new THREE.Mesh(geo.glowPlane, new THREE.MeshBasicMaterial({ color: 0x3dffa8, transparent: true, opacity: 0.22, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        glow.scale.setScalar(s * 3.0); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.06; g.add(glow);
        g.userData.pod = { glow, s, ph: d.x * 0.7 + d.z * 0.5 };
        chunk.group.add(g); chunk.ents.push(g);
      }
    } else { mk('pod', geo.sph, mats.bio, false); }
  }
