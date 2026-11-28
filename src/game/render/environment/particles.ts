import * as THREE from 'three';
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

