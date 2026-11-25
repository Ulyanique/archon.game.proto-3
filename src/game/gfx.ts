import * as THREE from 'three';
import { mulberry32 } from './noise';
import type { LandmarkSpec } from './terrain';

// ---------- Общий разделяемый стейт освещения ----------
export const shared = {
  fogColor: new THREE.Color(0x889088),
  sunDir: new THREE.Vector3(0.5, 0.7, 0.3),
  flicker: 1,
};

// ---------- Процедурная детальная текстура (бесшовная) ----------
let detailTex: THREE.DataTexture | null = null;
export function detail(): THREE.DataTexture {
  if (detailTex) return detailTex;
  const N = 256, rnd = mulberry32(42);
  const data = new Uint8Array(N * N * 4);
  const waves = Array.from({ length: 16 }, (_, i) => ({
    fx: (1 + Math.floor(rnd() * 16)) * (rnd() < 0.5 ? -1 : 1), fy: 1 + Math.floor(rnd() * 16), ph: rnd() * 6.28, a: 1 / (1 + i * 0.35),
  }));
  const norm = waves.reduce((a, w) => a + w.a, 0);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin(6.2832 * (w.fx * x / N + w.fy * y / N) + w.ph);
    v = (v / norm) * 1.6 * 0.5 + 0.5;
    v += (rnd() - 0.5) * 0.22;
    const c = Math.max(0, Math.min(255, v * 255));
    const i = (y * N + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = c; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  detailTex = t;
  return t;
}

/** Трипланарная детализация по мировым координатам (работает и для InstancedMesh). */
export function applyDetail(mat: THREE.MeshStandardMaterial, scale = 0.25, strength = 0.9, panel = 0, streak = 0) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: detail() };
    sh.uniforms.uScale = { value: scale };
    sh.uniforms.uStr = { value: strength };
    sh.uniforms.uPanel = { value: panel };
    sh.uniforms.uStreak = { value: streak };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNor;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp_ = vec4(position, 1.0);
        vec3 wn_ = normal;
        #ifdef USE_INSTANCING
          wp_ = instanceMatrix * wp_; wn_ = mat3(instanceMatrix) * wn_;
        #endif
        wp_ = modelMatrix * wp_; vWPos = wp_.xyz; vWNor = normalize(mat3(modelMatrix) * wn_);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNor; uniform sampler2D uDetail; uniform float uScale; uniform float uStr; uniform float uPanel; uniform float uStreak;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 bn_ = abs(vWNor); bn_ /= (bn_.x + bn_.y + bn_.z + 1e-4);
        float d1_ = texture2D(uDetail, vWPos.yz * uScale).r * bn_.x + texture2D(uDetail, vWPos.xz * uScale).r * bn_.y + texture2D(uDetail, vWPos.xy * uScale).r * bn_.z;
        float d2_ = texture2D(uDetail, vWPos.yz * uScale * 0.23).r * bn_.x + texture2D(uDetail, vWPos.xz * uScale * 0.23).r * bn_.y + texture2D(uDetail, vWPos.xy * uScale * 0.23).r * bn_.z;
        float dtl_ = mix(1.0, (0.45 + d1_ * 0.9) * (0.6 + d2_ * 0.8), uStr);
        diffuseColor.rgb *= dtl_;
        // модульные швы — трипланарная сетка панелей 1–3м, темнит шов
        if (uPanel > 0.001) {
          vec2 uvX_ = vWPos.yz * uPanel; vec2 uvY_ = vWPos.xz * uPanel; vec2 uvZ_ = vWPos.xy * uPanel;
          float jX_ = max(step(0.965, fract(uvX_.x)), step(0.965, fract(uvX_.y)));
          float jY_ = max(step(0.965, fract(uvY_.x)), step(0.965, fract(uvY_.y)));
          float jZ_ = max(step(0.965, fract(uvZ_.x)), step(0.965, fract(uvZ_.y)));
          float joint_ = jX_ * bn_.x + jY_ * bn_.y + jZ_ * bn_.z;
          // фаска: чуть темнее + шероховатее
          diffuseColor.rgb *= 1.0 - joint_ * 0.32;
        }
        // потёки ржавчины — вертикальные тёмные полосы, только если uStreak>0
        if (uStreak > 0.001) {
          float vStreak_ = texture2D(uDetail, vec2(vWPos.x * 0.18 + vWPos.z * 0.07, vWPos.y * 0.12)).r;
          float streakMask_ = smoothstep(0.58, 0.82, vStreak_) * uStreak;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.45, 0.28, 0.18), streakMask_ * 0.55);
        }
        // микрозатенение на изломах — по детали как fake AO
        diffuseColor.rgb *= 0.92 + d2_ * 0.08;
        `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor * (0.75 + 0.5 * dtl_), 0.0, 1.0);\n if (uPanel > 0.001) roughnessFactor = min(1.0, roughnessFactor + 0.18 * (max(step(0.965, fract(vWPos.yz * uPanel).x), step(0.965, fract(vWPos.yz * uPanel).y)) * bn_.x + max(step(0.965, fract(vWPos.xz * uPanel).x), step(0.965, fract(vWPos.xz * uPanel).y)) * bn_.y + max(step(0.965, fract(vWPos.xy * uPanel).x), step(0.965, fract(vWPos.xy * uPanel).y)) * bn_.z));');
  };
  return mat;
}

const std = (color: number, rough = 0.85, metal = 0.1, scale = 0.25, str = 0.9, panel = 0, streak = 0) => applyDetail(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }), scale, str, panel, streak);
export function makeFoliageSpec(count: number, seeded: () => number) {
  const pos: number[] = [], scl: number[] = [], col: number[] = [];
  for (let i = 0; i < count; i++) { pos.push((seeded() - 0.5) * 38, 0, (seeded() - 0.5) * 38); scl.push(0.6 + seeded() * 0.6, 0.9 + seeded() * 0.5, 1); const c = seeded() < 0.5 ? 0x5a6a4a : 0x6a5a3a; col.push((c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255); }
  return { pos, scl, col };
}

export const mats = {
  terrain: applyDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }), 0.055, 0.75, 0, 0),
  concrete: std(0x8a8c88, 0.95, 0.02, 0.25, 1.2, 0.38),
  concreteDark: std(0x4d504f, 0.92, 0.04, 0.25, 1.2, 0.42),
  metal: std(0x3c4146, 0.5, 0.75, 0.4, 0.4, 0.85),
  rust: std(0x7a4a30, 0.9, 0.4, 0.3, 1.1, 0.28, 0.65),
  amber: std(0xb5762a, 0.7, 0.3, 0.3, 0.3, 0, 0),
  green: std(0x4a5c4c, 0.8, 0.2, 0.3, 0.3, 0.35),
  wood: std(0x6b5238, 0.9, 0, 0.5, 0.5, 0.6),
  plastic: std(0x55606a, 0.55, 0.05, 0.6, 0.5, 0, 0),
  black: new THREE.MeshStandardMaterial({ color: 0x0c0d0e, roughness: 0.35, metalness: 0.9 }),
  irid: new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.25, metalness: 1, envMapIntensity: 1.2 }),
  bio: new THREE.MeshStandardMaterial({ color: 0x1e4a2c, roughness: 0.4, metalness: 0.1, emissive: 0x22ff88, emissiveIntensity: 0.55 }),
  screen: new THREE.MeshBasicMaterial({ color: 0x3dffa8 }),
  screenOff: new THREE.MeshStandardMaterial({ color: 0x0a1410, roughness: 0.2 }),
  lampOn: new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
  lampOff: new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.6 }),
  lampEmerg: new THREE.MeshStandardMaterial({ color: 0x300808, emissive: 0xff2010, emissiveIntensity: 0.9 }),
  skin: new THREE.MeshStandardMaterial({ color: 0xc9a58a, roughness: 0.8 }),
  glow: new THREE.MeshBasicMaterial({ color: 0xff8a2a }),
  red: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
  explosive: std(0x9a2a1c, 0.6, 0.4, 0.5, 0.5, 0.5, 0.4),
  door: std(0x555a50, 0.6, 0.6, 0.35, 0.4, 0.6),
  panel: std(0x7f8280, 0.95, 0.02, 0.25, 0.8, 0.45),
};

// ---------- Световые пятна под лампами ----------
// Лениво: canvas недоступен при импорте в Node-тестах.
let glowTex: THREE.CanvasTexture | null = null;
function radialGlowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const g2d = c.getContext('2d')!;
  const grad = g2d.createRadialGradient(N / 2, N / 2, 2, N / 2, N / 2, N / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.32)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g2d.fillStyle = grad; g2d.fillRect(0, 0, N, N);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}
const glowMats: Partial<Record<'on' | 'emerg', THREE.MeshBasicMaterial>> = {};
export function glowMaterial(kind: 'on' | 'emerg'): THREE.MeshBasicMaterial {
  let m = glowMats[kind];
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      map: radialGlowTexture(),
      color: kind === 'on' ? 0xffc878 : 0xff3524,
      transparent: true,
      opacity: kind === 'on' ? 0.42 : 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    glowMats[kind] = m;
  }
  return m;
}

export const geo = {
  box: new THREE.BoxGeometry(1, 1, 1),
  winPlane: new THREE.PlaneGeometry(0.92, 1.12),
  glowPlane: new THREE.PlaneGeometry(1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  sph: new THREE.SphereGeometry(1, 14, 10),
  ico: new THREE.IcosahedronGeometry(1, 1),
  cone: new THREE.ConeGeometry(1, 1, 8),
};

export function box(mat: THREE.Material, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo.box, mat);
  m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ---------- Небо ----------
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color(0x335566) }, uHor: { value: new THREE.Color(0x889088) }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 0.8, 0.5) }, uNight: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 vDir; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uNight;
      float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){
        float t = clamp(vDir.y, 0.0, 1.0);
        vec3 c = mix(uHor, uTop, pow(t, 0.55));
        if (vDir.y < 0.0) c = mix(uHor, uHor * 0.6, clamp(-vDir.y * 4.0, 0.0, 1.0));
        float s = max(dot(normalize(vDir), normalize(uSun)), 0.0);
        c += uSunCol * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.35 + pow(s, 3.0) * 0.2);
        vec3 sp = floor(normalize(vDir) * 260.0);
        float st = step(0.9965, h(sp)) * uNight * smoothstep(0.02, 0.3, vDir.y);
        c += vec3(st);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 24, 16), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return mesh;
}

// ---------- Мегаструктуры на горизонте ----------
const lmMat = new THREE.ShaderMaterial({
  uniforms: { uFog: { value: shared.fogColor }, uSun: { value: shared.sunDir }, uBase: { value: new THREE.Color(0x1a1e22) } },
  vertexShader: `varying vec3 vN; varying float vY; varying float vD; varying vec3 vW;
    void main(){ vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vY = position.y; vec4 mv = viewMatrix * w; vD = length(mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying vec3 vN; varying float vY; varying float vD; varying vec3 vW; uniform vec3 uFog; uniform vec3 uSun; uniform vec3 uBase;
    void main(){
      float l = 0.25 + 0.75 * max(dot(normalize(vN), normalize(uSun)), 0.0);
      vec3 c = uBase * (0.6 + l);
      float band = step(0.82, abs(sin(vW.y * 0.35))) * step(0.45, abs(sin(vW.x * 0.11 + vW.z * 0.13)));
      c += vec3(1.0, 0.55, 0.15) * band * 0.7 * smoothstep(40.0, 120.0, vY);
      float fade = smoothstep(-5.0, 120.0, vY) * (1.0 - smoothstep(1800.0, 5200.0, vD) * 0.55);
      c = mix(uFog, c, fade);
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

export function buildLandmark(l: LandmarkSpec): THREE.Group {
  const g = new THREE.Group();
  const rnd = mulberry32(l.seed);
  const add = (geom: THREE.BufferGeometry, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geom, lmMat);
    m.scale.set(sx, sy, sz); m.position.set(x, y + sy / 2, z);
    g.add(m);
  };
  const r = l.r, h = l.h;
  if (l.type === 0) {
    let y = -30, rr = r * 1.6;
    for (let i = 0; i < 6; i++) { const hh = (h + 30) / 6; add(geo.cyl, rr, hh, rr, 0, y, 0); y += hh; rr *= 0.82; add(geo.cyl, rr * 1.25, 5, rr * 1.25, 0, y - 3, 0); }
  } else if (l.type === 1) {
    for (let i = 0; i < 3; i++) add(geo.cyl, r * 0.6, h * (0.8 + rnd() * 0.3), r * 0.6, (i - 1) * r * 1.8, -30, (rnd() - 0.5) * 10);
    add(geo.box, r * 5.5, 30, r * 2, 0, -30, 0);
  } else if (l.type === 2) {
    add(geo.box, r * 0.9, h, r * 0.9, -r * 3, -30, 0); add(geo.box, r * 0.9, h, r * 0.9, r * 3, -30, 0);
    add(geo.box, r * 7.5, r * 0.8, r * 1.0, 0, h - 30, 0);
  } else if (l.type === 3) {
    add(geo.box, r * 1.2, h * 1.2, r * 3, 0, -30, 0); add(geo.box, r * 0.5, h * 0.7, r * 3.4, r * 0.9, -30, 0);
  } else {
    add(geo.cyl8, r * 0.18, h * 1.1, r * 0.18, 0, -30, 0);
    const disk = new THREE.Mesh(geo.cyl, lmMat); disk.scale.set(r * 2.5, 6, r * 2.5); disk.position.set(0, h * 0.85, 0); disk.rotation.z = 0.5; g.add(disk);
    add(geo.box, r * 2, 22, r * 2, 0, -30, 0);
  }
  return g;
}

// ---------- Частицы ----------
export class Particles {
  max = 1200; n = 0;
  pos: Float32Array; col: Float32Array; vel: Float32Array; life: Float32Array; maxLife: Float32Array; base: Float32Array; grav: Float32Array;
  points: THREE.Points;
  constructor(scene: THREE.Scene) {
    const m = this.max;
    this.pos = new Float32Array(m * 3); this.col = new Float32Array(m * 3); this.vel = new Float32Array(m * 3);
    this.life = new Float32Array(m); this.maxLife = new Float32Array(m); this.base = new Float32Array(m * 3); this.grav = new Float32Array(m);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.22, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    for (let i = 0; i < m; i++) this.pos[i * 3 + 1] = -9999;
  }
  emit(p: { x: number; y: number; z: number }, color: number, count: number, speed: number, life: number, grav = 9.8, dir?: THREE.Vector3) {
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      const i = this.n; this.n = (this.n + 1) % this.max;
      const a = Math.random() * 6.283, b = Math.acos(2 * Math.random() - 1), s = speed * (0.3 + Math.random() * 0.7);
      let vx = Math.sin(b) * Math.cos(a) * s, vy = Math.cos(b) * s * 0.8 + speed * 0.2, vz = Math.sin(b) * Math.sin(a) * s;
      if (dir) { vx = dir.x * s + vx * 0.4; vy = dir.y * s + vy * 0.4; vz = dir.z * s + vz * 0.4; }
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
      this.base[i * 3] = c.r; this.base[i * 3 + 1] = c.g; this.base[i * 3 + 2] = c.b;
      this.life[i] = this.maxLife[i] = life * (0.6 + Math.random() * 0.6); this.grav[i] = grav;
    }
  }
  update(dt: number) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0; continue; }
      this.life[i] -= dt;
      const f = Math.max(0, this.life[i] / this.maxLife[i]);
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.vel[i * 3] *= 1 - dt * 0.8; this.vel[i * 3 + 2] *= 1 - dt * 0.8;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.col[i * 3] = this.base[i * 3] * f; this.col[i * 3 + 1] = this.base[i * 3 + 1] * f; this.col[i * 3 + 2] = this.base[i * 3 + 2] * f;
      if (this.life[i] <= 0) this.pos[i * 3 + 1] = -9999;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}

// ---------- Цикл дня и ночи ----------
interface SkyKey { h: number; top: number; hor: number; sun: number; sunI: number; hs: number; hg: number; hi: number; night: number }
const KEYS: SkyKey[] = [
  { h: 0, top: 0x04060a, hor: 0x0e1418, sun: 0x7a8ab0, sunI: 0.4, hs: 0x3a4a68, hg: 0x161a1e, hi: 0.95, night: 1 },
  { h: 5, top: 0x04060a, hor: 0x10181e, sun: 0x7a8ab0, sunI: 0.4, hs: 0x3a4a68, hg: 0x161a1e, hi: 0.95, night: 1 },
  { h: 6.8, top: 0x2a3a48, hor: 0xc08050, sun: 0xffb070, sunI: 1.4, hs: 0x607080, hg: 0x2a2018, hi: 0.7, night: 0.3 },
  { h: 9, top: 0x5a7880, hor: 0x9aa8a0, sun: 0xfff0d8, sunI: 2.6, hs: 0xa0b0b8, hg: 0x4a4a40, hi: 1.0, night: 0 },
  { h: 15, top: 0x5a7880, hor: 0x9aa8a0, sun: 0xfff0d8, sunI: 2.6, hs: 0xa0b0b8, hg: 0x4a4a40, hi: 1.0, night: 0 },
  { h: 18, top: 0x2a3440, hor: 0xd08a48, sun: 0xff9a50, sunI: 2.0, hs: 0x806858, hg: 0x2a2420, hi: 0.75, night: 0.1 },
  { h: 20, top: 0x10161e, hor: 0x5a4038, sun: 0x905848, sunI: 0.8, hs: 0x403a50, hg: 0x1a1612, hi: 0.8, night: 0.7 },
  { h: 22, top: 0x04060a, hor: 0x0e1418, sun: 0x7a8ab0, sunI: 0.4, hs: 0x3a4a68, hg: 0x161a1e, hi: 0.95, night: 1 },
  { h: 24, top: 0x04060a, hor: 0x0e1418, sun: 0x7a8ab0, sunI: 0.4, hs: 0x3a4a68, hg: 0x161a1e, hi: 0.95, night: 1 },
];
const _a = new THREE.Color(), _b = new THREE.Color();
export function skyAt(hour: number) {
  let i = 0;
  while (i < KEYS.length - 2 && hour >= KEYS[i + 1].h) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = (hour - a.h) / (b.h - a.h);
  const mix = (ca: number, cb: number) => new THREE.Color().copy(_a.set(ca)).lerp(_b.set(cb), t);
  const th = ((hour - 6) / 12) * Math.PI;
  const sunEl = Math.sin(th); // высота солнца: >0 днём, <0 ночью
  const sunDir = new THREE.Vector3(Math.cos(th) * 0.85, Math.sin(th), 0.45).normalize();
  // Звёзды включаем по реальной высоте солнца, а не по таблице KEYS:
  // сырая смесь давала uNight ≈ 0.05 в 16:00, и точки были видны днём.
  // Полумрак начинается только с уходом солнца за горизонт (elev < -0.02 рад).
  const night = Math.min(1, Math.max(0, (-0.02 - sunEl) / 0.14));
  const belowHorizon = sunEl < 0.02;
  return {
    top: mix(a.top, b.top), hor: mix(a.hor, b.hor), sun: mix(a.sun, b.sun), sunI: a.sunI + (b.sunI - a.sunI) * t,
    hs: mix(a.hs, b.hs), hg: mix(a.hg, b.hg), hi: a.hi + (b.hi - a.hi) * t, night,
    lightDir: belowHorizon ? sunDir.clone().multiplyScalar(-1).setY(Math.abs(sunDir.y) + 0.5).normalize() : sunDir, sunDir,
  };
}
