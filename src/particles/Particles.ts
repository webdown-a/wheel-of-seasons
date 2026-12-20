import { Group, Vector2 } from 'three';
import { CONFIG, QUALITY, type QualityTier } from '../config/config';
import type { SeasonParams } from '../seasons/SeasonPresets';
import { Snow } from './Snow';
import { Petals } from './Petals';
import { Leaves } from './Leaves';
import { Fireflies } from './Fireflies';
import type { ParticleCtx } from './types';

/** 所有天气粒子的统一入口；按季节发射率渐变 */
export class Particles {
  readonly group = new Group();
  readonly snow: Snow;
  readonly petals: Petals;
  readonly leaves: Leaves;
  readonly fireflies: Fireflies;
  private ctx: ParticleCtx;
  scale: number;

  constructor(tier: QualityTier) {
    this.scale = QUALITY[tier].particleScale;
    this.snow = new Snow(CONFIG.snowPool.high);
    this.petals = new Petals(420);
    this.leaves = new Leaves(520);
    this.fireflies = new Fireflies(1);
    this.group.add(
      this.snow.pool.points,
      this.petals.pool.mesh,
      this.leaves.pool.mesh,
      this.fireflies.flies.points,
      this.fireflies.dust.points,
    );
    this.group.name = 'Particles';
    this.ctx = { dt: 0, time: 0, params: null as unknown as SeasonParams, windX: 0, windZ: 0, scale: this.scale };
  }

  setTier(tier: QualityTier) {
    this.scale = QUALITY[tier].particleScale;
  }

  setPixelRatio(pr: number) {
    this.snow.pool.setPixelRatio(pr);
    this.fireflies.flies.setPixelRatio(pr);
    this.fireflies.dust.setPixelRatio(pr);
  }

  findLeaf(near: Vector2) {
    const l = this.leaves.pool.findNear(near.x, near.y, 5);
    return l ? new Vector2(l.x, l.z) : null;
  }

  update(dt: number, time: number, p: SeasonParams, windDir: Vector2, light: number) {
    if (dt <= 0) return;
    const c = this.ctx;
    c.dt = dt;
    c.time = time;
    c.params = p;
    c.scale = this.scale;
    c.windX = windDir.x * p.windStrength;
    c.windZ = windDir.y * p.windStrength;
    this.snow.update(c);
    this.petals.update(c);
    this.leaves.update(c);
    this.fireflies.update(c);
    this.snow.pool.points.material.uniforms.uLight.value = light;
  }
}
