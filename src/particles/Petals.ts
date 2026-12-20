import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { FlakePool } from './FlakePool';
import type { ParticleCtx } from './types';

function petalGeometry() {
  // 微弯的椭圆花瓣
  const pos: number[] = [];
  const idx: number[] = [];
  const seg = 8;
  pos.push(0, 0, -1);
  for (let i = 1; i < seg; i++) {
    const v = -1 + (2 * i) / seg;
    const w = Math.sin((Math.PI * i) / seg) * 0.55;
    const bend = (1 - v * v) * 0.18;
    pos.push(-w, bend, v, w, bend, v);
  }
  pos.push(0, 0, 1);
  idx.push(0, 1, 2);
  for (let i = 0; i < seg - 2; i++) {
    const a = 1 + i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const last = 1 + (seg - 2) * 2;
  idx.push(last, pos.length / 3 - 1, last + 1);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 春季花瓣（白、淡粉、淡黄） */
export class Petals {
  readonly pool: FlakePool;
  constructor(max: number) {
    const g = petalGeometry();
    g.scale(0.035, 0.035, 0.05);
    this.pool = new FlakePool(
      g,
      max,
      [new Color('#fbf6f0'), new Color('#f6dde2'), new Color('#f7ecc4'), new Color('#ffffff')],
      { fall: 0.32, flutter: 0.45, rest: 5, size: [0.8, 1.3] },
    );
  }
  update(c: ParticleCtx) {
    this.pool.update(c, c.params.petalRate);
  }
}
