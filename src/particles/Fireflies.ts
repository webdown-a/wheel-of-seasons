import { Color } from 'three';
import { PointPool } from './PointPool';
import { CONFIG } from '../config/config';
import type { ParticleCtx } from './types';

/** 夏夜萤火虫（克制数量，缓慢闪烁漂游）+ 全年浮尘 */
export class Fireflies {
  readonly flies: PointPool;
  readonly dust: PointPool;

  constructor(scale: number) {
    this.flies = new PointPool(Math.round(90 * scale) + 10, new Color(1.0, 0.92, 0.45), true, 0.22, 1.2);
    this.dust = new PointPool(Math.round(260 * scale) + 20, new Color(1.0, 0.95, 0.82), true, 0.05, 0.3);
  }

  update(c: ParticleCtx) {
    const R = CONFIG.islandRadius - 0.8;
    const F = this.flies;
    F.emit(c.params.fireflyRate * c.scale, c.dt, (i) => {
      const r = Math.sqrt(Math.random()) * R;
      const a = Math.random() * Math.PI * 2;
      F.pos.set([Math.cos(a) * r, 0.25 + Math.random() * 0.6, Math.sin(a) * r], i * 3);
      F.vel.set([0, 0, 0], i * 3);
      F.life[i] = F.maxLife[i] = 8 + Math.random() * 8;
      F.size[i] = 0.8 + Math.random() * 0.6;
    });
    const t = c.time;
    for (let i = 0; i < F.max; i++) {
      if (F.life[i] < 0) continue;
      const s = F.seed[i] * 100;
      const k = i * 3;
      F.vel[k] += Math.sin(t * 0.9 + s) * 0.25 * c.dt;
      F.vel[k + 1] += Math.cos(t * 1.3 + s * 1.7) * 0.18 * c.dt;
      F.vel[k + 2] += Math.cos(t * 0.8 + s * 2.3) * 0.25 * c.dt;
      F.vel[k] *= 0.985;
      F.vel[k + 1] *= 0.985;
      F.vel[k + 2] *= 0.985;
      F.pos[k] += F.vel[k] * c.dt;
      F.pos[k + 1] = Math.min(2.2, Math.max(0.2, F.pos[k + 1] + F.vel[k + 1] * c.dt));
      F.pos[k + 2] += F.vel[k + 2] * c.dt;
      F.life[i] -= c.dt;
      const env = Math.min(1, (F.maxLife[i] - F.life[i]) / 2) * Math.min(1, F.life[i] / 2);
      const blink = Math.pow(Math.max(0, Math.sin(t * (1.2 + F.seed[i]) + s)), 3);
      F.alpha[i] = Math.max(0, env) * (0.15 + 0.85 * blink);
    }
    F.commit();

    const D = this.dust;
    D.emit(c.params.dustRate * c.scale, c.dt, (i) => {
      const r = Math.sqrt(Math.random()) * (R + 1);
      const a = Math.random() * Math.PI * 2;
      D.pos.set([Math.cos(a) * r, 0.3 + Math.random() * 3.5, Math.sin(a) * r], i * 3);
      D.vel.set([(Math.random() - 0.5) * 0.1, 0.02 + Math.random() * 0.05, (Math.random() - 0.5) * 0.1], i * 3);
      D.life[i] = D.maxLife[i] = 10 + Math.random() * 10;
      D.size[i] = 0.6 + Math.random() * 1.0;
    });
    for (let i = 0; i < D.max; i++) {
      if (D.life[i] < 0) continue;
      const k = i * 3;
      D.pos[k] += (D.vel[k] + c.windX * 0.15) * c.dt;
      D.pos[k + 1] += D.vel[k + 1] * c.dt;
      D.pos[k + 2] += (D.vel[k + 2] + c.windZ * 0.15) * c.dt;
      D.life[i] -= c.dt;
      const env = Math.min(1, (D.maxLife[i] - D.life[i]) / 3) * Math.min(1, D.life[i] / 3);
      const tw = 0.5 + 0.5 * Math.sin(c.time * 2 + D.seed[i] * 50);
      D.alpha[i] = Math.max(0, env) * (0.25 + 0.5 * tw);
    }
    D.commit();
  }
}
