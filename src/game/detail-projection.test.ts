import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { anchorDetailToObject, mats } from './gfx';

describe('procedural detail projection', () => {
  it('uses shared object-space variants only for detailed materials', () => {
    const root = new THREE.Group();
    const a = new THREE.Mesh(new THREE.BoxGeometry(), mats.rust);
    const b = new THREE.Mesh(new THREE.BoxGeometry(), mats.rust);
    const plain = new THREE.Mesh(new THREE.BoxGeometry(), mats.black);
    root.add(a, b, plain);
    anchorDetailToObject(root);
    expect(a.material).not.toBe(mats.rust);
    expect(a.material).toBe(b.material);
    expect(plain.material).toBe(mats.black);
    expect(a.material.customProgramCacheKey()).not.toBe(mats.rust.customProgramCacheKey());
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>' };
    a.material.onBeforeCompile(shader as never, {} as never);
    expect(shader.vertexShader).toContain('vWPos = position * objectScale_');
    expect(shader.vertexShader).not.toContain('vWPos = wp_.xyz');
    const worldShader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>' };
    mats.rust.onBeforeCompile(worldShader as never, {} as never);
    expect(worldShader.vertexShader).toContain('vWPos = wp_.xyz');
  });
});

it('terrain has no repeated concrete normal-map seams or triplanar detail', () => {
  expect(mats.terrain.normalMap).toBeNull();
  expect(mats.terrain.map).not.toBeNull();
  expect(mats.terrain.customProgramCacheKey()).not.toContain('archon-detail');
});
