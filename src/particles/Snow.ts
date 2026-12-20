import { Color } from 'three';
import { PointPool } from './PointPool';
import { CONFIG } from '../config/config';
import type { ParticleCtx } from './types';

/** 冬季缓慢降雪：轻微漂移，落地后淡出 */
export class Snow {
  readonly pool: PointPool;
  constructor(max: number) {
    this.pool = new PointPool(max, new Color(0.92, 0.95, 1.0), false, 0.17);
  }

  update(c: ParticleCtx) {
    const P = this.pool;
    const R = CONFIG.islandRadius + 2;
    P.emit(c.params.snowRate * c.scale, c.dt, (i) => {
      const r = Math.sqrt(Math.random()) * R;
      const a = Math.random() * Math.PI * 2;
      P.pos[i * 3] = Math.cos(a) * r;
      P.pos[i * 3 + 1] = 5 + Math.random() * 6;
      P.pos[i * 3 + 2] = Math.sin(a) * r;
      P.vel[i * 3 + 1] = -(0.35 + Math.random() * 0.35);
      P.life[i] = 30;
      P.maxLife[i] = 30;
      P.size[i] = 0.6 + Math.random() * 0.9;
      P.alpha[i] = 0;
    });
    const t = c.time;
    const wx = c.windX * 0.5;
    const wz = c.windZ * 0.5;
    let alive = 0;
    for (let i = 0; i < P.max; i++) {
      if (P.life[i] < 0) continue;
      alive++;
      const s = P.seed[i];
      const k = i * 3;
      P.pos[k] += (wx + Math.sin(t * 0.7 + s * 30) * 0.18) * c.dt;
      P.pos[k + 1] += P.vel[k + 1] * c.dt;
      P.pos[k + 2] += (wz + Math.cos(t * 0.6 + s * 20) * 0.18) * c.dt;
      const ground = Math.hypot(P.pos[k], P.pos[k + 2]) < CONFIG.islandRadius + 0.6 ? 0.06 + c.params.snow * 0.08 : -6;
      if (P.pos[k + 1] <= ground) {
        P.pos[k + 1] = ground;
        P.vel[k + 1] = 0;
        if (P.life[i] > 1.6) P.life[i] = 1.6;
      }
      P.life[i] -= c.dt;
      const fadeIn = Math.min(1, (P.maxLife[i] - P.life[i]) / 1.5);
      const fadeOut = Math.min(1, P.life[i] / 1.5);
      P.alpha[i] = 0.85 * fadeIn * Math.max(0, fadeOut);
    }
    P.alive = alive;
    P.commit();
  }
}
