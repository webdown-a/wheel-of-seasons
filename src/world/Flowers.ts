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
attribute vec3 aLocal;     // 花冠局部坐标（单位半径）
attribute float aCenter;   // 1 = 花心
attribute vec4 aOffset;    // x z yaw size
attribute vec4 aParams;    // 高度系数 开放阈值 颜色随机 相位
uniform float uHeight;
uniform float uBladeHeight;
uniform float uAmount;
uniform float uYellow;
varying float vCenter;
varying float vYellow;
varying vec3 vWorldPos;
varying float vOpen;
void main(){
  float open = smoothstep(aParams.y, aParams.y + 0.1, uAmount);
  vOpen = open;
  vec2 base = aOffset.xy;
  float press = texture2D(uPressMap, mapUV(base)).r;
  float h = uBladeHeight * uHeight * aParams.x * (1.0 - 0.7*press) * mix(0.4, 1.0, open);
  vec2 w = windAt(base, aParams.w) * h * 1.1;
  vec3 p = aLocal * aOffset.w * open;
  // 朝向随机 + 随风轻微倾斜
  float c = cos(aOffset.z), s = sin(aOffset.z);
  p.xz = mat2(c, -s, s, c) * p.xz;
  p.xz += p.y * w * 2.0;
  vec3 pos = vec3(base.x + w.x, h - dot(w,w)*0.3, base.y + w.y) + p;
  vCenter = aCenter;
  vYellow = step(aParams.z, uYellow);
  vWorldPos = pos;
  gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
}`;

const FRAG = /* glsl */ `
${COMMON_GLSL}
varying float vCenter;
varying float vYellow;
varying vec3 vWorldPos;
varying float vOpen;
void main(){
  if (vOpen < 0.01) discard;
  vec3 petal = mix(vec3(0.92, 0.92, 0.88), vec3(0.98, 0.78, 0.16), vYellow);
  vec3 heart = mix(vec3(0.95, 0.72, 0.12), vec3(0.85, 0.5, 0.08), vYellow);
  vec3 col = mix(petal, heart, smoothstep(0.4, 0.9, vCenter));
  float sh = worldShadow(vWorldPos);
  vec3 hemi = mix(uHemiGround, uHemiSky, 0.8) * uHemiIntensity;
  vec3 lit = col * (hemi + uSunColor * uSunIntensity * 0.42 * sh) + col * 0.05;
  gl_FragColor = vec4(lit, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** 春季白色与淡黄色小花；夏季残留零星白花 */
export class Flowers {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly maxCount: number;

  constructor(world: WorldUniforms, maxCount: number) {
    this.maxCount = maxCount;
    const geo = new InstancedBufferGeometry();
    const RIM = 30;
    const local = new Float32Array((RIM + 1) * 3);
    const center = new Float32Array(RIM + 1);
    local.set([0, 0.06, 0], 0);
    center[0] = 1;
    for (let i = 0; i < RIM; i++) {
      const a = (i / RIM) * Math.PI * 2;
      const lobe = Math.pow(Math.abs(Math.cos(a * 2.5)), 0.7);
      const r = 0.45 + 0.55 * lobe;
      local.set([Math.cos(a) * r, 0.12 * r * r, Math.sin(a) * r], (i + 1) * 3);
      center[i + 1] = 0;
    }
    const idx: number[] = [];
    for (let i = 0; i < RIM; i++) idx.push(0, 1 + i, 1 + ((i + 1) % RIM));
    geo.setAttribute('position', new BufferAttribute(new Float32Array((RIM + 1) * 3), 3));
    geo.setAttribute('aLocal', new BufferAttribute(local, 3));
    geo.setAttribute('aCenter', new BufferAttribute(center, 1));
    geo.setIndex(idx);

    const rand = rng(CONFIG.seed + 7);
    const R = CONFIG.islandRadius - 0.35;
    const off = new Float32Array(maxCount * 4);
    const par = new Float32Array(maxCount * 4);
    let n = 0;
    while (n < maxCount) {
      const r = Math.sqrt(rand()) * R;
      if (r < CONFIG.hubRadius + 0.3) continue;
      const a = rand() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      // 花成片分布
      const patch = valueNoise2(x * 0.5 + 3, z * 0.5 - 8);
      if (rand() > patch * 1.4 - 0.15) continue;
      off.set([x, z, rand() * Math.PI * 2, 0.026 + 0.026 * rand()], n * 4);
      par.set([0.75 + 0.45 * rand(), rand() * 0.9, rand(), rand()], n * 4);
      n++;
    }
    geo.setAttribute('aOffset', new InstancedBufferAttribute(off, 4));
    geo.setAttribute('aParams', new InstancedBufferAttribute(par, 4));
    geo.instanceCount = maxCount;

    const mat = new ShaderMaterial({
      uniforms: {
        ...world,
        uHeight: { value: 1 },
        uBladeHeight: { value: CONFIG.grassMaxHeight },
        uAmount: { value: 0 },
        uYellow: { value: 0.4 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: DoubleSide,
    });
    this.mesh = new Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'Flowers';
  }

  setCount(c: number) {
    this.mesh.geometry.instanceCount = Math.min(c, this.maxCount);
  }

  update(p: SeasonParams) {
    const u = this.mesh.material.uniforms;
    u.uHeight.value = p.grassHeight;
    u.uAmount.value = p.flowerAmount;
    u.uYellow.value = p.flowerYellow;
    this.mesh.visible = p.flowerAmount > 0.005;
  }
}
