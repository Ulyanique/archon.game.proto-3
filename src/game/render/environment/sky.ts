import * as THREE from 'three';
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x335566) }, uHor: { value: new THREE.Color(0x889088) },
      uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 0.8, 0.5) }, uNight: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 vDir; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uNight; uniform float uTime;
      float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); }
      void main(){
        float t = clamp(vDir.y, 0.0, 1.0);
        vec3 c = mix(uHor, uTop, pow(t, 0.55));
        // высотный туман — горизонт светлее, лёгкий градиент
        c = mix(c, uHor * 1.15, smoothstep(0.0, 0.18, t) * 0.35);
        if (vDir.y < 0.0) c = mix(uHor, uHor * 0.55, clamp(-vDir.y * 4.0, 0.0, 1.0));
        // солнце AAA — диск + корона + рассеяние
        vec3 sDir = normalize(uSun);
        float s = max(dot(normalize(vDir), sDir), 0.0);
        float sunDisk = step(0.9995, s) * (1.0 - uNight * 0.95);
        float corona = pow(s, 120.0) * 0.85 + pow(s, 14.0) * 0.45 + pow(s, 3.5) * 0.18;
        c += uSunCol * (sunDisk * 1.2 + corona) * (1.0 - uNight * 0.7);
        // лёгкая облачность — procedural (только днём, полупрозрачно)
        float cloud = 0.0;
        if (uNight < 0.5) {
          vec2 cu = vDir.xz / max(0.35, abs(vDir.y));
          float n = noise(cu * 0.08 + uTime * 0.005) * 0.5 + noise(cu * 0.16) * 0.3 + noise(cu * 0.32) * 0.2;
          cloud = smoothstep(0.55, 0.78, n) * smoothstep(0.05, 0.35, vDir.y) * (1.0 - uNight) * 0.18;
          c = mix(c, vec3(1.08,1.06,1.02), cloud);
        }
        // звёзды — мерцание по времени
        vec3 sp = floor(normalize(vDir) * 260.0);
        float hs = h(sp);
        float tw = 0.85 + 0.15 * sin(uTime * 1.7 + hs * 6.28);
        float st = step(0.9965, hs) * uNight * smoothstep(0.02, 0.30, vDir.y) * tw;
        // млечный путь — слабая полоса
        float milky = pow(max(0.0, dot(normalize(vDir), vec3(0.3,0.6,0.2))), 18.0) * uNight * 0.08;
        c += vec3(st) + vec3(milky * 0.6, milky * 0.7, milky);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 20), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return mesh;
}


interface SkyKey { h: number; top: number; hor: number; sun: number; sunI: number; hs: number; hg: number; hi: number; night: number }
const KEYS: SkyKey[] = [
  // Fallout-пустыня: тёплый день — голубой верх, песочный горизонт, жёсткое солнце
  { h: 0, top: 0x0a0f1a, hor: 0x1a1e28, sun: 0x8a9ab8, sunI: 0.35, hs: 0x3a4a68, hg: 0x161a1e, hi: 0.9, night: 1 },
  { h: 5, top: 0x10182a, hor: 0x253040, sun: 0x8a9ab8, sunI: 0.35, hs: 0x3a4a68, hg: 0x161a1e, hi: 0.9, night: 1 },
  { h: 6.8, top: 0x5a6a82, hor: 0xd9a86a, sun: 0xffb86a, sunI: 1.6, hs: 0x7a8a9a, hg: 0x3a3020, hi: 0.75, night: 0.25 },
  { h: 9, top: 0x7ba0c0, hor: 0xe8d5a8, sun: 0xfff2d0, sunI: 3.2, hs: 0xb8c8d8, hg: 0x8a7a58, hi: 1.0, night: 0 },
  { h: 15, top: 0x7ba0c0, hor: 0xe8d5a8, sun: 0xfff2d0, sunI: 3.2, hs: 0xb8c8d8, hg: 0x8a7a58, hi: 1.0, night: 0 },
  { h: 18.2, top: 0x5a6a82, hor: 0xe8a86a, sun: 0xffb070, sunI: 2.4, hs: 0x8a7a6a, hg: 0x4a3a28, hi: 0.88, night: 0.08 },
  { h: 20, top: 0x1a1e3a, hor: 0x6a3a32, sun: 0x904848, sunI: 0.7, hs: 0x403a50, hg: 0x1a1612, hi: 0.8, night: 0.72 },
  { h: 22, top: 0x0a0f1a, hor: 0x1a1e28, sun: 0x8a9ab8, sunI: 0.35, hs: 0x3a4a68, hg: 0x161a1e, hi: 0.9, night: 1 },
  { h: 24, top: 0x0a0f1a, hor: 0x1a1e28, sun: 0x8a9ab8, sunI: 0.35, hs: 0x3a4a68, hg: 0x161a1e, hi: 0.9, night: 1 },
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
