import {
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { CONFIG } from '../config/config';
import type { ParticleCtx } from './types';

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();

/** 实例化的片状粒子（花瓣 / 落叶）：翻转飘落，落地静置后缩小消失 */
export class FlakePool {
  readonly mesh: InstancedMesh;
  readonly max: number;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly rot: Float32Array;
  readonly spin: Float32Array;
  readonly life: Float32Array;
  readonly maxLife: Float32Array;
  readonly scale: Float32Array;
  readonly landed: Uint8Array;
  readonly seed: Float32Array;
  private acc = 0;
  private cursor = 0;

  constructor(
    geo: BufferGeometry,
    max: number,
    private palette: Color[],
    private opts: { fall: number; flutter: number; rest: number; size: [number, number] },
  ) {
    this.max = max;
    const mat = new MeshStandardMaterial({ roughness: 0.7, metalness: 0, side: DoubleSide });
    this.mesh = new InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.rot = new Float32Array(max * 3);
    this.spin = new Float32Array(max * 3);
    this.life = new Float32Array(max).fill(-1);
    this.maxLife = new Float32Array(max);
    this.scale = new Float32Array(max);
    this.landed = new Uint8Array(max);
    this.seed = new Float32Array(max);
    const zero = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, palette[i % palette.length]);
      this.seed[i] = Math.random();
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(c: ParticleCtx, rate: number) {
    const R = CONFIG.islandRadius;
    this.acc += rate * c.scale * c.dt;
    let n = Math.floor(this.acc);
    this.acc -= n;
    while (n-- > 0) {
      let i = -1;
      for (let k = 0; k < this.max; k++) {
        const j = (this.cursor + k) % this.max;
        if (this.life[j] < 0) {
          i = j;
          break;
        }
      }
      if (i < 0) break;
      this.cursor = (i + 1) % this.max;
      const r = Math.sqrt(Math.random()) * (R - 0.5);
      const a = Math.random() * Math.PI * 2;
      this.pos.set([Math.cos(a) * r - c.windX * 2, 3.5 + Math.random() * 4, Math.sin(a) * r - c.windZ * 2], i * 3);
      this.vel.set([0, -this.opts.fall * (0.7 + Math.random() * 0.6), 0], i * 3);
      this.rot.set([Math.random() * 6, Math.random() * 6, Math.random() * 6], i * 3);
      this.spin.set([(Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4], i * 3);
      this.maxLife[i] = this.life[i] = 40;
      const [s0, s1] = this.opts.size;
      this.scale[i] = s0 + Math.random() * (s1 - s0);
      this.landed[i] = 0;
      this.mesh.setColorAt(i, this.palette[Math.floor(Math.random() * this.palette.length)]);
      this.mesh.instanceColor!.needsUpdate = true;
    }

    const t = c.time;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] < 0) continue;
      const k = i * 3;
      const s = this.seed[i] * 40;
      let sc = this.scale[i];
      if (!this.landed[i]) {
        const fl = this.opts.flutter;
        this.pos[k] += (c.windX * 0.9 + Math.sin(t * 1.7 + s) * fl) * c.dt;
        this.pos[k + 1] += (this.vel[k + 1] + Math.sin(t * 3.1 + s) * 0.12) * c.dt;
        this.pos[k + 2] += (c.windZ * 0.9 + Math.cos(t * 1.3 + s) * fl) * c.dt;
        this.rot[k] += this.spin[k] * c.dt;
        this.rot[k + 1] += this.spin[k + 1] * c.dt;
        this.rot[k + 2] += this.spin[k + 2] * c.dt;
        const rr = Math.hypot(this.pos[k], this.pos[k + 2]);
        const ground = rr < R + 0.3 ? 0.05 + c.params.snow * 0.1 : -8;
        if (this.pos[k + 1] <= ground) {
          this.pos[k + 1] = ground;
          this.landed[i] = 1;
          this.rot[k] = Math.PI / 2 + (Math.random() - 0.5) * 0.4;
          this.rot[k + 2] = (Math.random() - 0.5) * 0.4;
          this.life[i] = this.opts.rest * (0.6 + Math.random() * 0.8);
          this.maxLife[i] = this.life[i];
        }
        if (this.pos[k + 1] < -6) this.life[i] = 0;
      } else {
        this.life[i] -= c.dt;
        sc *= Math.min(1, this.life[i] / 1.5);
      }
      if (!this.landed[i]) this.life[i] -= c.dt * 0.01;
      if (this.life[i] < 0) sc = 0;
      _p.set(this.pos[k], this.pos[k + 1], this.pos[k + 2]);
      _q.setFromEuler(_e.set(this.rot[k], this.rot[k + 1], this.rot[k + 2]));
      _s.setScalar(Math.max(0, sc));
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** 找一片最近的已落地（或低空）叶子 */
  findNear(x: number, z: number, maxDist: number) {
    let best = -1;
    let bd = maxDist * maxDist;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] < 1.5) continue;
      const k = i * 3;
      if (this.pos[k + 1] > 1.2) continue;
      const r = Math.hypot(this.pos[k], this.pos[k + 2]);
      if (r > CONFIG.catSafeRadius - 0.3 || r < CONFIG.catHubAvoid + 0.3) continue;
      const d = (this.pos[k] - x) ** 2 + (this.pos[k + 2] - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best < 0 ? null : { x: this.pos[best * 3], z: this.pos[best * 3 + 2] };
  }
}
