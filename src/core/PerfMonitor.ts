import type { QualityTier } from '../config/config';

/**
 * 运行时帧率监测：持续低于阈值时自动降一档画质（未强制指定画质时）。
 * 同时记录统计，便于测试报告（window.__wos.perf）。
 */
export class PerfMonitor {
  fps = 0;
  avgFrameMs = 0;
  samples: { t: number; fps: number; tier: QualityTier }[] = [];
  private frames = 0;
  private acc = 0;
  private lowStreak = 0;
  private warmup = 2.5;

  constructor(
    private getTier: () => QualityTier,
    private setTier: (t: QualityTier) => void,
    private auto: boolean,
  ) {}

  reset() {
    this.frames = 0;
    this.acc = 0;
    this.warmup = 1.5;
  }

  tick(dt: number) {
    if (dt <= 0) return;
    if (this.warmup > 0) {
      this.warmup -= dt;
      return;
    }
    this.frames++;
    this.acc += dt;
    if (this.acc < 2) return;
    this.fps = this.frames / this.acc;
    this.avgFrameMs = (this.acc / this.frames) * 1000;
    const tier = this.getTier();
    this.samples.push({ t: performance.now() / 1000, fps: Math.round(this.fps), tier });
    if (this.samples.length > 120) this.samples.shift();
    this.frames = 0;
    this.acc = 0;
    if (!this.auto) return;
    if (this.fps < 40) this.lowStreak++;
    else this.lowStreak = 0;
    if (this.lowStreak >= 2) {
      this.lowStreak = 0;
      const next: QualityTier | null = tier === 'high' ? 'medium' : tier === 'medium' ? 'low' : null;
      if (next) {
        console.info(`[perf] ${this.fps.toFixed(1)} fps，自动降级画质：${tier} → ${next}`);
        this.setTier(next);
        this.warmup = 2;
      }
    }
  }
}
