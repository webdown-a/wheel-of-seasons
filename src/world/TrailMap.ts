import { CanvasTexture, LinearFilter } from 'three';

/**
 * 2D 轨迹贴图（世界 XZ → 贴图 UV）。
 * press：草被压弯，快速恢复；foot：雪地足迹，缓慢消退。
 */
export class TrailMap {
  readonly canvas: HTMLCanvasElement;
  readonly texture: CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private acc = 0;

  constructor(
    readonly size: number,
    readonly extent: number,
    private fadeAlpha: number,
    private fadeInterval: number,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: false })!;
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, size, size);
    this.texture = new CanvasTexture(this.canvas);
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.flipY = false;
  }

  private toPx(x: number, z: number): [number, number] {
    const s = this.size / (2 * this.extent);
    return [(x + this.extent) * s, (z + this.extent) * s];
  }

  /** 画一个柔和的椭圆印记 */
  stamp(x: number, z: number, radius: number, strength: number, heading = 0, stretch = 1) {
    const [px, py] = this.toPx(x, z);
    const r = Math.max(0.8, (radius * this.size) / (2 * this.extent));
    const c = this.ctx;
    c.save();
    c.translate(px, py);
    // 贴图 y 对应世界 z；heading 以 +Z 为 0，向 +X 为正
    c.rotate(-heading);
    c.scale(1, stretch);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    const v = Math.round(255 * Math.min(1, strength));
    g.addColorStop(0, `rgba(${v},${v},${v},1)`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    c.globalCompositeOperation = 'lighten';
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  /**
   * 衰减：必须在本帧盖印之前调用。
   * fadeInterval ≤ 1/30 时每帧按实际 dt 连续衰减（避免隔帧跳变造成闪烁）；
   * 较长间隔（足迹）按步进衰减，避免 8 位精度下极小衰减量被舍入为 0。
   */
  fade(dt: number) {
    if (dt <= 0) return;
    let alpha = 0;
    if (this.fadeInterval <= 1 / 30 + 1e-6) {
      alpha = 1 - Math.pow(1 - this.fadeAlpha, dt / this.fadeInterval);
    } else {
      this.acc += dt;
      if (this.acc < this.fadeInterval) return;
      const steps = Math.min(4, Math.floor(this.acc / this.fadeInterval));
      this.acc -= steps * this.fadeInterval;
      alpha = 1 - Math.pow(1 - this.fadeAlpha, steps);
    }
    const c = this.ctx;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = `rgba(0,0,0,${alpha})`;
    c.fillRect(0, 0, this.size, this.size);
  }

  /** 盖印完成后上传到 GPU */
  commit() {
    this.texture.needsUpdate = true;
  }

  clear() {
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, this.size, this.size);
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}
