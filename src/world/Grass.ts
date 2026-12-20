import {
  BufferAttribute,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
} from 'three';
import { CONFIG } from '../config/config';
import { rng, smoothstep } from '../core/math';
import type { SeasonParams } from '../seasons/SeasonPresets';
import { GRASS_FRAG, GRASS_VERT } from '../shaders/grass';
import type { WorldUniforms } from '../shaders/common';
import { valueNoise2 } from './noise';

const SEGMENTS = 6;

/**
 * GPU 实例化草地。几何只生成一次（按最高数量），
 * 画质档位通过 instanceCount 截取前 N 根——样本本身随机排列，截取后依旧均匀。
 */
export class Grass {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly maxCount: number;
  private uniforms: Record<string, { value: unknown }>;

  constructor(world: WorldUniforms, maxCount: number) {
    this.maxCount = maxCount;
    const geo = new InstancedBufferGeometry();

    // 单根草叶：SEGMENTS 段，两侧顶点 + 尖端
    const vCount = SEGMENTS * 2 + 1;
    const blade = new Float32Array(vCount * 2);
    const pos = new Float32Array(vCount * 3);
    for (let i = 0; i < SEGMENTS; i++) {
      const t = i / SEGMENTS;
      blade.set([t, -1, t, 1], i * 4);
    }
    blade.set([1, 0], SEGMENTS * 4);
    const idx: number[] = [];
    for (let i = 0; i < SEGMENTS - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const last = (SEGMENTS - 1) * 2;
    idx.push(last, last + 1, SEGMENTS * 2);
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('aBlade', new BufferAttribute(blade, 2));
    geo.setIndex(idx);

    const R = CONFIG.islandRadius;
    const rand = rng(CONFIG.seed);
    const offset = new Float32Array(maxCount * 3);
    const shape = new Float32Array(maxCount * 4);
    const rnd = new Float32Array(maxCount * 4);
    const inner = CONFIG.hubRadius + 0.03;
    let n = 0;
    while (n < maxCount) {
      const r = Math.sqrt(inner * inner + rand() * ((R + 0.22) ** 2 - inner * inner));
      const th = rand() * Math.PI * 2;
      const x = Math.cos(th) * r;
      const z = Math.sin(th) * r;
      // 局部密度变化：低噪声区域按概率剔除
      const dens = valueNoise2(x * 0.32 + 11, z * 0.32 - 7);
      if (rand() > 0.55 + 0.6 * dens) continue;
      const clump = valueNoise2(x * 0.9 - 3, z * 0.9 + 5);
      const edge = r > R ? 0.25 + 0.4 * smoothstep(R + 0.22, R, r) : 0.65 + 0.35 * smoothstep(R, R - 0.6, r);
      offset[n * 3] = x;
      offset[n * 3 + 1] = z;
      offset[n * 3 + 2] = rand() * Math.PI * 2;
      shape[n * 4] = (0.5 + 0.75 * Math.pow(rand(), 1.4)) * (0.75 + 0.5 * clump);
      shape[n * 4 + 1] = 0.7 + 0.6 * rand();
      shape[n * 4 + 2] = 0.05 + 0.45 * Math.pow(rand(), 2);
      shape[n * 4 + 3] = edge;
      rnd[n * 4] = rand();
      rnd[n * 4 + 1] = rand();
      rnd[n * 4 + 2] = 0.7 * rand() + 0.3 * valueNoise2(x * 0.45 + 40, z * 0.45);
      rnd[n * 4 + 3] = 0.65 * rand() + 0.35 * valueNoise2(x * 0.38 - 20, z * 0.38 + 9);
      n++;
    }
    geo.setAttribute('aOffset', new InstancedBufferAttribute(offset, 3));
    geo.setAttribute('aShape', new InstancedBufferAttribute(shape, 4));
    geo.setAttribute('aRand', new InstancedBufferAttribute(rnd, 4));
    geo.instanceCount = maxCount;
    geo.boundingSphere = null;
    geo.computeBoundingSphere();
    geo.boundingSphere!.radius = R + 2;

    this.uniforms = {
      ...world,
      uHeight: { value: 1 },
      uDensity: { value: 1 },
      uDry: { value: 0 },
      uFlatten: { value: 0 },
      uBladeHeight: { value: CONFIG.grassMaxHeight },
      uBladeWidth: { value: 0.034 },
      uViewportH: { value: 1000 },
      uMinPx: { value: 1.6 },
      uColorVar: { value: 1 },
      uBaseColor: { value: new Color() },
      uTipColor: { value: new Color() },
      uVarColor: { value: new Color() },
      uDryBase: { value: new Color() },
      uDryTip: { value: new Color() },
      uTranslucency: { value: 1 },
    };
    const mat = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: GRASS_VERT,
      fragmentShader: GRASS_FRAG,
      side: DoubleSide,
    });
    this.mesh = new Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'Grass';
  }

  setCount(count: number) {
    this.mesh.geometry.instanceCount = Math.min(count, this.maxCount);
    // 数量较少时加宽草叶以保持覆盖率
    const k = Math.sqrt(this.maxCount / Math.max(count, 1));
    this.uniforms.uBladeWidth.value = 0.034 * Math.min(1.8, 0.75 + 0.25 * k);
  }

  /** 绘制缓冲区高度（像素），用于最小像素宽度 */
  setViewportHeight(h: number) {
    this.uniforms.uViewportH.value = h;
  }

  update(p: SeasonParams) {
    const u = this.uniforms;
    u.uHeight.value = p.grassHeight;
    u.uDensity.value = p.grassDensity;
    u.uDry.value = p.grassDry;
    u.uFlatten.value = p.grassFlatten;
    (u.uBaseColor.value as Color).copy(p.grassBase);
    (u.uTipColor.value as Color).copy(p.grassTip);
    (u.uVarColor.value as Color).copy(p.grassVar);
    (u.uDryBase.value as Color).copy(p.dryBase);
    (u.uDryTip.value as Color).copy(p.dryTip);
    u.uTranslucency.value = p.translucency;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
