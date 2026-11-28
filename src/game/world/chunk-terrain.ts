import * as THREE from 'three';
import { mats } from '../gfx';
import { fbm,hash2,mulberry32,noise2,smoothstep } from '../noise';
import { CHUNK,SEG,chunkHeightGrid,heightAt } from '../terrain';
import type { Chunk } from './chunk';

const PALETTE = { dust: new THREE.Color(0xc8b898), dark: new THREE.Color(0x5a5048), moss: new THREE.Color(0x6b7a4a), rust: new THREE.Color(0x8e5a38), plate: new THREE.Color(0xb8b8b2) };
const _c = new THREE.Color();

export function buildChunkTerrain(chunk: Chunk) {
    const n = SEG + 3, step = CHUNK / SEG, m = SEG + 1;
    const H = chunkHeightGrid(chunk.cx, chunk.cz);
    const pos = new Float32Array(m * m * 3), nor = new Float32Array(m * m * 3), col = new Float32Array(m * m * 3), uv = new Float32Array(m * m * 2);
    const nearAreas = chunk.areas.filter((a) => Math.hypot(a.x - (chunk.cx * CHUNK + 32), a.z - (chunk.cz * CHUNK + 32)) < a.fade + 60);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const gi = (j + 1) * n + (i + 1), vi = j * m + i;
      const h = H[gi];
      pos[vi * 3] = i * step; pos[vi * 3 + 1] = h; pos[vi * 3 + 2] = j * step;
      const nx = (H[gi - 1] - H[gi + 1]) / (2 * step), nz = (H[gi - n] - H[gi + n]) / (2 * step);
      const l = Math.hypot(nx, 1, nz);
      nor[vi * 3] = nx / l; nor[vi * 3 + 1] = 1 / l; nor[vi * 3 + 2] = nz / l;
      const wx = chunk.cx * CHUNK + i * step, wz = chunk.cz * CHUNK + j * step;
      // Мировые UV обеспечивают одинаковый масштаб и совпадение на границах чанков.
      uv[vi * 2] = wx / 8; uv[vi * 2 + 1] = wz / 8;
      const slope = 1 - 1 / l;
      // Fallout-пустыня: крупные песчаные вариации + редкая сухая трава, меньше грязи
      const nv = noise2(wx * 0.012, wz * 0.012) * 0.5 + 0.5;
      const largeNoise = fbm(wx * 0.008 + 10, wz * 0.008, 2) * 0.5 + 0.5;
      _c.copy(PALETTE.dust).lerp(PALETTE.moss, smoothstep(0.42, 0.78, nv) * 0.35 * largeNoise * (1 - smoothstep(6, 32, h)));
      _c.lerp(PALETTE.dark, smoothstep(0.12, 0.38, slope) * 0.85);
      _c.lerp(PALETTE.rust, smoothstep(0.55, 0.82, fbm(wx * 0.009 + 3, wz * 0.009, 2) * 0.5 + 0.5) * 0.28);
      for (const a of nearAreas) {
        const d = Math.hypot(wx - a.x, wz - a.z);
        const w = 1 - smoothstep(a.flat * 0.85, a.flat * 1.15, d);
        if (w > 0) _c.lerp(PALETTE.plate, w * 0.55);
      }
      const v = 0.88 + hash2(Math.round(wx), Math.round(wz), 4) * 0.18;
      const micro = (Math.sin(wx * 0.35) + Math.cos(wz * 0.42)) * 0.03;
      _c.offsetHSL(0, 0, micro);
      col[vi * 3] = _c.r * v; col[vi * 3 + 1] = _c.g * v; col[vi * 3 + 2] = _c.b * v;
    }
    const idx = new Uint32Array(SEG * SEG * 6);
    let k = 0;
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
      const a = j * m + i, b = (j + 1) * m + i, c = j * m + i + 1, d = (j + 1) * m + i + 1;
      idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = c; idx[k++] = b; idx[k++] = d;
    }
    chunk.terrainVerts = pos; chunk.terrainIdx = idx;
    {
      // Пучок из узких заострённых листьев вместо непрозрачных прямоугольников.
      // Все пучки чанка используют один материал и один instanced draw call.
      const positions: number[] = [];
      for (let blade = 0; blade < 5; blade++) {
        const angle = blade * Math.PI * 2 / 5;
        const dx = Math.cos(angle), dz = Math.sin(angle);
        const width = 0.035 + (blade % 2) * 0.012;
        const lean = 0.09 + (blade % 3) * 0.025;
        const height = 0.35 + (blade % 3) * 0.065;
        positions.push(-dz * width, 0, dx * width, dz * width, 0, -dx * width, dx * lean, height, dz * lean);
      }
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g2.computeVertexNormals();
      const material = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 1 });
      const N = 120;
      const grass = new THREE.InstancedMesh(g2, material, N);
      const m4 = new THREE.Matrix4(), scale = new THREE.Vector3(), color = new THREE.Color();
      const rng = mulberry32(hash2(chunk.cx, chunk.cz, 7) * 1e9);
      let count = 0;
      for (let i = 0; i < N; i++) {
        const x = chunk.cx * CHUNK + rng() * CHUNK, z = chunk.cz * CHUNK + rng() * CHUNK;
        const y = heightAt(x, z);
        let inTown = false; for (const a of chunk.areas) if (Math.hypot(x - a.x, z - a.z) < a.flat * 0.9) { inTown = true; break; }
        if (inTown && rng() > 0.85) continue;
        if (!inTown && rng() > 0.92) continue;
        const ry = rng() * Math.PI * 2, s = 0.75 + rng() * 0.55, h = 0.65 + rng() * 0.45;
        m4.makeRotationY(ry); m4.scale(scale.set(s, h, s));
        m4.setPosition(x - chunk.cx * CHUNK, y - 0.02, z - chunk.cz * CHUNK);
        grass.setMatrixAt(count, m4);
        grass.setColorAt(count, color.set(i % 3 === 1 ? 0x8a7a5a : 0x7a7d5e).multiplyScalar(0.8 + rng() * 0.3));
        count++;
      }
      grass.count = count;
      grass.instanceMatrix.needsUpdate = true;
      if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
      grass.computeBoundingSphere();
      chunk.group.add(grass);
      chunk.foliage.push(grass);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mats.terrain);
    mesh.receiveShadow = true;
    chunk.group.add(mesh); chunk.terrainMesh = mesh;
  }
