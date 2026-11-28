import * as THREE from 'three';
import { geo } from '../geometry';
import { shared } from './shared';
import { mulberry32 } from '../../noise';
import type { LandmarkSpec } from '../../terrain';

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

