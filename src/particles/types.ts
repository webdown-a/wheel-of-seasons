import type { SeasonParams } from '../seasons/SeasonPresets';

export interface ParticleCtx {
  dt: number;
  time: number;
  params: SeasonParams;
  windX: number;
  windZ: number;
  scale: number; // 画质系数
}
