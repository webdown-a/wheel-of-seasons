import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { FlakePool } from './FlakePool';
import type { ParticleCtx } from './types';

function leafGeometry() {
  // 尖椭圆叶片 + 中脉折角
  const pos: number[] = [0, 0, -1];
  const seg = 10;
  for (let i = 1; i < seg; i++) {
    const v = -1 + (2 * i) / seg;
    const w = Math.sin((Math.PI * i) / seg) ** 0.8 * 0.5 * (1 - 0.2 * v);
    pos.push(-w, w * 0.35, v, 0, 0, v, w, w * 0.35, v);
  }
  pos.push(0, 0, 1);
  const idx: number[] = [];
  idx.push(0, 1, 2, 0, 2, 3);
  for (let i = 0; i < seg - 2; i++) {
    const a = 1 + i * 3;
    const b = a + 3;
    idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
  }
  const last = 1 + (seg - 2) * 3;
  const tip = pos.length / 3 - 1;
  idx.push(last, tip, last + 1, last + 1, tip, last + 2);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 秋季旋转飘落的树叶 */
export class Leaves {
  readonly pool: FlakePool;
  constructor(max: number) {
    const g = leafGeometry();
    g.scale(0.09, 0.09, 0.12);
    this.pool = new FlakePool(
      g,
      max,
      [new Color('#c8521a'), new Color('#a23218'), new Color('#e0a032'), new Color('#7a4a1e'), new Color('#d9782a')],
      { fall: 0.55, flutter: 0.7, rest: 7, size: [0.8, 1.4] },
    );
  }
  update(c: ParticleCtx) {
    this.pool.update(c, c.params.leafRate);
  }
}
