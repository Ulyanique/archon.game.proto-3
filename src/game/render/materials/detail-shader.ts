import * as THREE from 'three';
import { detail } from '../textures/detail';
import { detailColor } from '../textures/detail-color';

type DetailParams = [number, number, number, number];
const detailParams = new WeakMap<THREE.Material, DetailParams>();
const localDetailMaterials = new WeakMap<THREE.Material, THREE.Material>();

/** Мировая проекция для окружения; локальная — для движущихся объектов. */
export function applyDetail(mat: THREE.MeshStandardMaterial, scale = 0.25, strength = 0.9, panel = 0, streak = 0, local = false) {
  detailParams.set(mat, [scale, strength, panel, streak]);
  // Разные шейдеры не должны разделять один и тот же WebGL program cache key.
  mat.customProgramCacheKey = () => `archon-detail-${local ? 'local' : 'world'}`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: detail() };
    sh.uniforms.uDetailCol = { value: detailColor() };
    sh.uniforms.uScale = { value: scale };
    sh.uniforms.uStr = { value: strength };
    sh.uniforms.uPanel = { value: panel };
    sh.uniforms.uStreak = { value: streak };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNor; varying float vHeight;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${local ? `
        // Масштаб берём из модели, но перенос и поворот исключаем: рисунок следует за мешем.
        vec3 objectScale_ = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
        vWPos = position * objectScale_;
        vWNor = normalize(normal / max(objectScale_, vec3(0.0001)));
        vHeight = vWPos.y;
        ` : `
        vec4 wp_ = vec4(position, 1.0);
        vec3 wn_ = normal;
        #ifdef USE_INSTANCING
          wp_ = instanceMatrix * wp_; wn_ = mat3(instanceMatrix) * wn_;
        #endif
        wp_ = modelMatrix * wp_; vWPos = wp_.xyz; vWNor = normalize(mat3(modelMatrix) * wn_); vHeight = wp_.y;
        `}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNor; varying float vHeight; uniform sampler2D uDetail; uniform sampler2D uDetailCol; uniform float uScale; uniform float uStr; uniform float uPanel; uniform float uStreak;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 bn_ = abs(vWNor); bn_ /= (bn_.x + bn_.y + bn_.z + 1e-4);
        float d1_ = texture2D(uDetail, vWPos.yz * uScale).r * bn_.x + texture2D(uDetail, vWPos.xz * uScale).r * bn_.y + texture2D(uDetail, vWPos.xy * uScale).r * bn_.z;
        float d2_ = texture2D(uDetail, vWPos.yz * uScale * 0.23).r * bn_.x + texture2D(uDetail, vWPos.xz * uScale * 0.23).r * bn_.y + texture2D(uDetail, vWPos.xy * uScale * 0.23).r * bn_.z;
        vec3 colNoise_ = texture2D(uDetailCol, vWPos.xz * uScale * 0.5).rgb;
        float dtl_ = 1.0 + ((d1_ - 0.5) * 0.30 + (d2_ - 0.5) * 0.16) * uStr;
        diffuseColor.rgb *= dtl_;
        // цветовой шум — лёгкая вариация тона (тёплый/холодный бетон)
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.88 + colNoise_ * 0.22), uStr * 0.18);
        if (uPanel > 0.001) {
          vec2 uvX_ = vWPos.yz * uPanel; vec2 uvY_ = vWPos.xz * uPanel; vec2 uvZ_ = vWPos.xy * uPanel;
          float jX_ = max(step(0.965, fract(uvX_.x)), step(0.965, fract(uvX_.y)));
          float jY_ = max(step(0.965, fract(uvY_.x)), step(0.965, fract(uvY_.y)));
          float jZ_ = max(step(0.965, fract(uvZ_.x)), step(0.965, fract(uvZ_.y)));
          float joint_ = jX_ * bn_.x + jY_ * bn_.y + jZ_ * bn_.z;
          // AAA: швы темнее + скос краски на рёбрах (edge wear — светлее)
          diffuseColor.rgb *= 1.0 - joint_ * 0.52;
          float edgeWear_ = smoothstep(0.965, 0.985, fract(uvX_.x)) * bn_.x + smoothstep(0.965, 0.985, fract(uvY_.x)) * bn_.y + smoothstep(0.965, 0.985, fract(uvZ_.x)) * bn_.z;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.18, edgeWear_ * 0.35);
        }
        // потёки ржавчины — вертикальные тёмные полосы, только если uStreak>0
        if (uStreak > 0.001) {
          float vStreak_ = texture2D(uDetail, vec2(vWPos.x * 0.18 + vWPos.z * 0.07, vWPos.y * 0.12)).r;
          float hVar_ = fract(vWPos.x * 0.33) * 0.5 + fract(vWPos.z * 0.37) * 0.5;
          float streakMask_ = smoothstep(0.58, 0.82, vStreak_) * smoothstep(0.3, 0.7, hVar_) * uStreak;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.48, 0.30, 0.20), streakMask_ * 0.62);
          // высолы на стыках — светлые полосы вниз
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92,0.90,0.84), streakMask_ * 0.08 * step(0.5, fract(vWPos.y * 0.5)));
        }
        // микрозатенение + цоколь — AO снизу здания как в HL2 (тёмный низ 1.2м)
        float ao_ = 0.90 + d2_ * 0.10;
        float dust_ = smoothstep(8.0, 0.5, vHeight) * 0.12 * (0.5 + d1_ * 0.5);
        float plinth_ = smoothstep(1.45, 0.15, vHeight) * 0.18; // цоколь темнее
        diffuseColor.rgb *= ao_;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78,0.74,0.68), dust_ + plinth_*0.6);
        diffuseColor.rgb *= 1.0 - plinth_*0.22;
        `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor * (0.68 + 0.55 * dtl_ + colNoise_.r * 0.08), 0.0, 1.0);\n if (uPanel > 0.001) roughnessFactor = min(1.0, roughnessFactor + 0.20 * (max(step(0.965, fract(vWPos.yz * uPanel).x), step(0.965, fract(vWPos.yz * uPanel).y)) * bn_.x + max(step(0.965, fract(vWPos.xz * uPanel).x), step(0.965, fract(vWPos.xz * uPanel).y)) * bn_.y + max(step(0.965, fract(vWPos.xy * uPanel).x), step(0.965, fract(vWPos.xy * uPanel).y)) * bn_.z));\n // пыль внизу — шероховатее\n roughnessFactor = mix(roughnessFactor, min(1.0, roughnessFactor + 0.12), smoothstep(6.0, 0.2, vHeight));');
  };
  return mat;
}


/** Переключает только наши процедурные материалы, не меняя общие материалы окружения. */
export function anchorDetailToObject(root: THREE.Object3D): void {
  const localMaterial = (material: THREE.Material): THREE.Material => {
    const params = detailParams.get(material);
    if (!params) return material;
    let local = localDetailMaterials.get(material);
    if (!local) {
      local = applyDetail((material as THREE.MeshStandardMaterial).clone(), ...params, true);
      localDetailMaterials.set(material, local);
    }
    return local;
  };
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.material = Array.isArray(object.material) ? object.material.map(localMaterial) : localMaterial(object.material);
  });
}

