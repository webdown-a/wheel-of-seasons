import {
  BufferAttribute,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
} from 'three';
import { CONFIG } from '../config/config';
import { rng } from '../core/math';
import { COMMON_GLSL, type WorldUniforms } from '../shaders/common';
import type { SeasonParams } from '../seasons/SeasonPresets';
import { valueNoise2 } from './noise';

const VERT = /* glsl */ `
${COMMON_GLSL}
attribute vec3 aLocal;
attribute vec4 aOffset; // x z yaw size
attribute vec4 aParams; // 出现阈值 颜色 倾斜 抬高
uniform float uCover;
varying vec3 vWorldPos;
varying float vColor;
varying float vShade;
void main(){
  float show = smoothstep(aParams.x, aParams.x + 0.08, uCover);
  vec3 p = aLocal * aOffset.w * show;
  // 叶片微卷 + 倾斜
  float ct = cos(aParams.z), st = sin(aParams.z);
  p.yz = mat2(ct, -st, st, ct) * p.yz;
  float c = cos(aOffset.z), s = sin(aOffset.z);
  p.xz = mat2(c, -s, s, c) * p.xz;
  float lift = aParams.w * 0.09;
  // 积雪覆盖：随雪量下沉到雪层以下
  float y = 0.012 + lift - uSnow * 0.16;
  vec3 pos = vec3(aOffset.x, y, aOffset.y) + p;
  vWorldPos = pos;
  vColor = aParams.y;
  vShade = 0.75 + aLocal.y * 6.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
}`;

const FRAG = /* glsl */ `
${COMMON_GLSL}
varying vec3 vWorldPos;
varying float vColor;
varying float vShade;
void main(){
  vec3 c1 = vec3(0.78, 0.30, 0.07);
  vec3 c2 = vec3(0.62, 0.15, 0.06);
  vec3 c3 = vec3(0.88, 0.58, 0.12);
  vec3 c4 = vec3(0.40, 0.22, 0.09);
  vec3 col = vColor < 0.3 ? c1 : vColor < 0.5 ? c2 : vColor < 0.8 ? c3 : c4;
  float sh = worldShadow(vWorldPos);
  vec3 hemi = mix(uHemiGround, uHemiSky, 0.8) * uHemiIntensity;
  vec3 lit = col * vShade * (hemi + uSunColor * uSunIntensity * 0.5 * sh);
  gl_FragColor = vec4(lit, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** 秋季地面落叶（稳定阈值逐片增加，冬季被积雪掩埋，春季消融） */
export class GroundLeaves {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly maxCount: number;

  constructor(world: WorldUniforms, maxCount: number) {
    this.maxCount = maxCount;
    const geo = new InstancedBufferGeometry();
    // 尖椭圆叶片，中脉微隆
    const ring = 10;
    const local: number[] = [0, 0.012, 0];
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2;
      const x = Math.sin(a) * 0.42 * (1 - 0.25 * Math.abs(Math.cos(a)));
      const z = Math.cos(a) * 1.0;
      local.push(x, 0, z);
    }
    const idx: number[] = [];
    for (let i = 0; i < ring; i++) idx.push(0, 1 + i, 1 + ((i + 1) % ring));
    geo.setAttribute('position', new BufferAttribute(new Float32Array(local.length), 3));
    geo.setAttribute('aLocal', new BufferAttribute(new Float32Array(local), 3));
    geo.setIndex(idx);

    const rand = rng(CONFIG.seed + 13);
    const off = new Float32Array(maxCount * 4);
    const par = new Float32Array(maxCount * 4);
    const R = CONFIG.islandRadius - 0.2;
    let n = 0;
    while (n < maxCount) {
      const r = Math.sqrt(rand()) * R;
      if (r < CONFIG.hubRadius + 0.1) continue;
      const a = rand() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const drift = valueNoise2(x * 0.4 - 5, z * 0.4 + 2);
      off.set([x, z, rand() * Math.PI * 2, 0.05 + 0.05 * rand()], n * 4);
      par.set([0.85 * (0.6 * rand() + 0.4 * (1 - drift)), rand(), (rand() - 0.5) * 0.8, rand()], n * 4);
      n++;
    }
    geo.setAttribute('aOffset', new InstancedBufferAttribute(off, 4));
    geo.setAttribute('aParams', new InstancedBufferAttribute(par, 4));
    geo.instanceCount = maxCount;

    const mat = new ShaderMaterial({
      uniforms: { ...world, uCover: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: DoubleSide,
    });
    this.mesh = new Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'GroundLeaves';
  }

  setCount(c: number) {
    this.mesh.geometry.instanceCount = Math.min(c, this.maxCount);
  }

  update(p: SeasonParams) {
    this.mesh.material.uniforms.uCover.value = p.leafCover;
    this.mesh.visible = p.leafCover > 0.003 && p.snow < 0.98;
  }
}
