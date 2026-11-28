import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Кинематографичная постобработка ARCHON.
 *
 * Конвейер (всё в HDR до тонмаппинга, кроме плёночного зерна):
 *   RenderPass → UnrealBloom → Grade (CA, радиальный блюр скорости, цветокор, виньетка)
 *   → OutputPass (ACES + sRGB) → Film (зерно, дизеринг, лёгкая резкость).
 *
 * Параметры «состояния» (урон, радиация, тактика, ночь, скорость) подаются в Grade
 * каждый кадр — картинка реагирует на происходящее, а не просто «красиво выглядит».
 */

export interface PostState {
  /** 0..1 — свежий урон */
  hurt: number;
  /** 0..1 — доля потерянного здоровья (0 = здоров) */
  lowHp: number;
  /** 0..1 — облучение */
  rad: number;
  /** 0..1 — ночь */
  night: number;
  /** 0..1 — скорость бега/спринта */
  speed: number;
  /** 0..1 — прицеливание */
  aim: number;
  /** тактический режим */
  tact: boolean;
  /** импульс «удара» (хитстоп, взрыв, выстрел) 0..1 */
  punch: number;
  /** подвал/бункер — холоднее и контрастнее */
  indoor: boolean;
}

export interface PostOptions {
  bloom: number; // 0..1
  grain: number; // 0..1
  aberration: number; // 0..1
  /** MSAA-сэмплы render target */
  samples: number;
}

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const GradeShader = {
  name: 'ArchonGrade',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uAberration: { value: 0.35 },
    uHurt: { value: 0 },
    uLowHp: { value: 0 },
    uRad: { value: 0 },
    uNight: { value: 0 },
    uSpeed: { value: 0 },
    uAim: { value: 0 },
    uTact: { value: 0 },
    uPunch: { value: 0 },
    uIndoor: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime, uAberration, uHurt, uLowHp, uRad, uNight, uSpeed, uAim, uTact, uPunch, uIndoor, uAspect;
    varying vec2 vUv;

    vec3 lumaSat(vec3 c, float s) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return mix(vec3(l), c, s); }

    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      vec2 ca2 = c * vec2(uAspect, 1.0);
      float r2 = dot(ca2, ca2);

      // хроматическая аберрация: растёт к краям, всплеск на ударах/уроне
      float ca = uAberration * (0.0009 + r2 * 0.0042) + uPunch * 0.0035 + uHurt * 0.003 + uSpeed * 0.0012 * r2;
      // радиальный блюр скорости (спринт)
      float zoom = uSpeed * 0.035 * (0.25 + r2 * 2.2);
      vec3 col;
      if (zoom < 0.0004) {
        col = vec3(texture2D(tDiffuse, uv + c * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - c * ca).b);
      } else {
        col = vec3(0.0);
        float wsum = 0.0;
        for (int i = 0; i < 5; i++) {
          float k = float(i) / 4.0;
          vec2 suv = uv - c * zoom * k;
          float w = 1.0 - k * 0.55;
          vec2 off = c * ca * (1.0 + k);
          col.r += texture2D(tDiffuse, suv + off).r * w;
          col.g += texture2D(tDiffuse, suv).g * w;
          col.b += texture2D(tDiffuse, suv - off).b * w;
          wsum += w;
        }
        col /= wsum;
      }

      // сплит-тонинг: тени холодные, света тёплые; ночью — глубже в синий
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = mix(vec3(0.94, 1.0, 1.04), vec3(0.78, 0.92, 1.14), uNight);
      vec3 highTint = mix(vec3(1.06, 1.0, 0.92), vec3(0.96, 1.0, 1.08), uNight);
      col *= mix(shadowTint, highTint, smoothstep(0.05, 1.2, luma));
      float sat = 1.06 - uLowHp * 0.55 - uNight * 0.08 - uIndoor * 0.06;
      col = lumaSat(col, sat);
      // контраст вокруг серого 0.18
      float contrast = 1.07 + uIndoor * 0.05 + uAim * 0.03;
      col = max((col - 0.18) * contrast + 0.18, 0.0);

      // радиация: ядовито-зелёный сдвиг и пульсация
      float pulse = 0.5 + 0.5 * sin(uTime * 3.2);
      col = mix(col, col * vec3(0.78, 1.14, 0.7), uRad * (0.5 + 0.2 * pulse));
      // тактический режим: холодная «приборная» палитра
      col = mix(col, lumaSat(col, 0.55) * vec3(0.8, 0.95, 1.2), uTact * 0.5);
      // ранение: красная вспышка по краям; при критическом HP — пульс «сердца»
      float edge = smoothstep(0.08, 0.55, r2);
      col += vec3(0.55, 0.02, 0.0) * uHurt * (0.15 + edge * 0.9);
      col *= 1.0 - uLowHp * 0.18 * (0.6 + 0.4 * sin(uTime * (2.0 + uLowHp * 3.0)));

      // виньетка: сильнее при прицеливании, ранении и в тактике
      float vig = smoothstep(0.12, 0.78, r2);
      col *= 1.0 - vig * (0.28 + uAim * 0.22 + uLowHp * 0.2 + uTact * 0.1);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

const FilmShader = {
  name: 'ArchonFilm',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uGrain: { value: 0.5 },
    uSharp: { value: 0.3 },
    uTexel: { value: new THREE.Vector2(1 / 1920, 1 / 1080) },
    uNight: { value: 0 },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime, uGrain, uSharp, uNight;
    uniform vec2 uTexel;
    varying vec2 vUv;
    float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // лёгкая резкость (unsharp по 4 соседям) — компенсирует мягкость MSAA/блума
      vec3 n = texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb
             + texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb;
      c += (c - n * 0.25) * uSharp;
      // зерно: сильнее в тенях и ночью, 24 «кадра» в секунду, как у плёнки
      float t = floor(uTime * 24.0);
      float g = hash(gl_FragCoord.xy + t * 17.0) - 0.5;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c += g * uGrain * (0.010 + uNight * 0.006) * (1.15 - l);
      // дизеринг против бандинга в градиентах неба
      c += (hash(gl_FragCoord.xy + 91.7) - 0.5) / 255.0;
      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }
  `,
};

export class PostFX {
  composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private film: ShaderPass;
  private out: OutputPass;
  private renderPass: RenderPass;
  opts: PostOptions = { bloom: 0.5, grain: 0.5, aberration: 0.5, samples: 4 };
  private w = 1; private h = 1; private pr = 1;
  private t = 0;
  private smooth = { hurt: 0, lowHp: 0, rad: 0, night: 0, speed: 0, aim: 0, tact: 0, punch: 0, indoor: 0 };

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.composer = this.makeComposer(4);
    this.renderPass = new RenderPass(scene, camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.7, 1.0);
    this.grade = new ShaderPass(GradeShader);
    this.out = new OutputPass();
    this.film = new ShaderPass(FilmShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.grade);
    this.composer.addPass(this.out);
    this.composer.addPass(this.film);
  }

  private makeComposer(samples: number) {
    const rt = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, samples });
    return new EffectComposer(this.renderer, rt);
  }

  /** Пересоздаём цепочку только при смене числа MSAA-сэмплов. */
  private rebuild(samples: number) {
    const old = this.composer;
    this.composer = this.makeComposer(samples);
    for (const p of [this.renderPass, this.bloom, this.grade, this.out, this.film]) this.composer.addPass(p);
    this.composer.setPixelRatio(this.pr);
    this.composer.setSize(this.w, this.h);
    old.renderTarget1.dispose(); old.renderTarget2.dispose();
  }

  configure(o: Partial<PostOptions>) {
    const prevSamples = this.opts.samples;
    Object.assign(this.opts, o);
    if (this.opts.samples !== prevSamples) this.rebuild(this.opts.samples);
    this.bloom.enabled = this.opts.bloom > 0.01;
    this.bloom.strength = 0.08 + this.opts.bloom * 0.55;
    this.bloom.radius = 0.55 + this.opts.bloom * 0.25;
    this.bloom.threshold = 0.95;
    this.film.uniforms.uGrain.value = this.opts.grain;
    this.grade.uniforms.uAberration.value = this.opts.aberration;
  }

  setPixelRatio(pr: number) {
    this.pr = pr; this.composer.setPixelRatio(pr);
    this.film.uniforms.uTexel.value.set(1 / (this.w * pr), 1 / (this.h * pr));
  }

  setSize(w: number, h: number) {
    this.w = w; this.h = h;
    this.composer.setSize(w, h);
    this.grade.uniforms.uAspect.value = w / Math.max(1, h);
    this.film.uniforms.uTexel.value.set(1 / (w * this.pr), 1 / (h * this.pr));
  }

  render(real: number, s: PostState) {
    this.t += real;
    const k = 1 - Math.exp(-real * 8);
    const m = this.smooth;
    m.hurt += (s.hurt - m.hurt) * Math.min(1, k * 2);
    m.lowHp += (s.lowHp - m.lowHp) * k * 0.5;
    m.rad += (s.rad - m.rad) * k * 0.4;
    m.night += (s.night - m.night) * k * 0.3;
    m.speed += (s.speed - m.speed) * k;
    m.aim += (s.aim - m.aim) * k;
    m.tact += ((s.tact ? 1 : 0) - m.tact) * k * 0.6;
    m.indoor += ((s.indoor ? 1 : 0) - m.indoor) * k * 0.4;
    m.punch = Math.max(s.punch, m.punch - real * 5);
    const u = this.grade.uniforms;
    u.uTime.value = this.t; u.uHurt.value = m.hurt; u.uLowHp.value = m.lowHp; u.uRad.value = m.rad;
    u.uNight.value = m.night; u.uSpeed.value = m.speed; u.uAim.value = m.aim; u.uTact.value = m.tact;
    u.uPunch.value = m.punch; u.uIndoor.value = m.indoor;
    this.film.uniforms.uTime.value = this.t; this.film.uniforms.uNight.value = m.night;
    this.composer.render(real);
  }

  dispose() {
    this.composer.dispose();
    this.bloom.dispose();
  }
}
