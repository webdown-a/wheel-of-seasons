import { BI, BONES } from './CatRig';
import { clamp, lerp, smoothstep } from '../core/math';

/** 姿态 = 每根骨骼的局部欧拉角 + 根节点偏移。所有绑定姿态旋转均为零。 */
export class Pose {
  readonly r = new Float32Array(BONES.length * 3);
  rootY = 0;
  rootZ = 0;
  rootRoll = 0;
  eyeOpen = 1;

  reset() {
    this.r.fill(0);
    this.rootY = 0;
    this.rootZ = 0;
    this.rootRoll = 0;
    this.eyeOpen = 1;
    return this;
  }
  set(b: number, x: number, y = 0, z = 0) {
    this.r[b * 3] = x;
    this.r[b * 3 + 1] = y;
    this.r[b * 3 + 2] = z;
  }
  add(b: number, x: number, y = 0, z = 0) {
    this.r[b * 3] += x;
    this.r[b * 3 + 1] += y;
    this.r[b * 3 + 2] += z;
  }
  copy(o: Pose) {
    this.r.set(o.r);
    this.rootY = o.rootY;
    this.rootZ = o.rootZ;
    this.rootRoll = o.rootRoll;
    this.eyeOpen = o.eyeOpen;
    return this;
  }
  lerp(o: Pose, t: number) {
    for (let i = 0; i < this.r.length; i++) this.r[i] += (o.r[i] - this.r[i]) * t;
    this.rootY = lerp(this.rootY, o.rootY, t);
    this.rootZ = lerp(this.rootZ, o.rootZ, t);
    this.rootRoll = lerp(this.rootRoll, o.rootRoll, t);
    this.eyeOpen = lerp(this.eyeOpen, o.eyeOpen, t);
    return this;
  }
}

export interface PoseCtx {
  time: number;
  stateTime: number;
  gaitPhase: number;
  run: number; // 0 走 → 1 跑
  moving: number; // 0 静止 → 1 运动
  turn: number; // 转向角速度（rad/s）
  seed: number;
  side: number; // 蜷缩方向 ±1
  tailMood: number; // 0 放松 → 1 兴奋
}

const T = [BI.t0, BI.t1, BI.t2, BI.t3, BI.t4, BI.t5];

/** 单腿步态：返回 [摆角, 抬腿量] */
function legCycle(p: number, duty: number, amp: number): [number, number] {
  p = p - Math.floor(p);
  if (p < duty) {
    const u = p / duty;
    return [lerp(-amp, amp, u), 0];
  }
  const u = (p - duty) / (1 - duty);
  const e = 0.5 - 0.5 * Math.cos(Math.PI * u);
  return [lerp(amp, -amp, e), Math.sin(Math.PI * u)];
}

function frontLeg(pose: Pose, b0: number, a: number, lift: number, pitch: number) {
  const a0 = a - pitch;
  const a1 = lift * 1.1;
  pose.set(b0, a0);
  pose.set(b0 + 1, a1);
  pose.set(b0 + 2, -(a0 + a1) * 0.85 + lift * 0.9 - pitch * 0.15);
}

function rearLeg(pose: Pose, b0: number, a: number, lift: number, pitch: number) {
  const a0 = a * 0.9 - pitch;
  const a1 = lift * 0.75;
  pose.set(b0, a0);
  pose.set(b0 + 1, a1);
  pose.set(b0 + 2, -(a0 + a1) * 0.8 - lift * 0.7 - pitch * 0.1);
}

function tailSway(pose: Pose, base: number[], amp: number, freq: number, time: number, lift = 0) {
  for (let i = 0; i < 6; i++) {
    const w = Math.sin(time * freq - i * 0.55) * amp * (0.4 + i * 0.16);
    pose.set(T[i], base[i] + (i === 0 ? lift : 0), w);
  }
}

const TAIL_UP = [0.62, 0.3, 0.12, 0.1, 0.24, 0.34];
const TAIL_WALK = [0.5, 0.2, 0.06, 0.05, 0.16, 0.26];
const TAIL_RUN = [0.28, -0.02, -0.04, -0.02, 0.02, 0.06];

/** 站立 / 观察 */
export function poseIdle(pose: Pose, c: PoseCtx) {
  pose.reset();
  const br = Math.sin(c.time * 2.1 + c.seed) * 0.5 + 0.5;
  pose.rootY = -0.004 * br;
  pose.set(BI.chest, -0.012 * br);
  const shift = Math.sin(c.time * 0.35 + c.seed * 3) * 0.03;
  pose.set(BI.hips, 0, shift);
  pose.set(BI.chest, -0.012 * br, -shift);
  tailSway(pose, TAIL_UP, 0.16, 1.3, c.time + c.seed);
}

/** 行走 + 奔跑（按 run 混合） */
export function poseGait(pose: Pose, c: PoseCtx, tmp: Pose) {
  const ph = c.gaitPhase;
  // 走：侧对步序
  pose.reset();
  {
    const A = 0.38;
    const duty = 0.62;
    const [a1, l1] = legCycle(ph + 0.25, duty, A);
    const [a2, l2] = legCycle(ph + 0.75, duty, A);
    const [a3, l3] = legCycle(ph, duty, A);
    const [a4, l4] = legCycle(ph + 0.5, duty, A);
    frontLeg(pose, BI.fL0, a1, l1 * 0.75, 0);
    frontLeg(pose, BI.fR0, a2, l2 * 0.75, 0);
    rearLeg(pose, BI.hL0, a3, l3 * 0.8, 0);
    rearLeg(pose, BI.hR0, a4, l4 * 0.8, 0);
    const s = Math.sin(ph * Math.PI * 2);
    pose.rootY = -0.006 + 0.005 * Math.cos(ph * Math.PI * 4);
    pose.set(BI.hips, 0, 0.05 * s);
    pose.set(BI.chest, 0, -0.06 * s);
    pose.set(BI.neck, 0.04 + 0.02 * Math.cos(ph * Math.PI * 4), 0.04 * s);
    tailSway(pose, TAIL_WALK, 0.2, 2.2, c.time + c.seed);
  }
  if (c.run > 0.001) {
    // 跑：半跳跃步态，脊柱屈伸
    tmp.reset();
    const A = 0.78;
    const duty = 0.36;
    const s = Math.sin(ph * Math.PI * 2);
    const flex = 0.16 * s;
    tmp.set(BI.hips, -flex * 0.6);
    tmp.set(BI.spine, flex);
    tmp.set(BI.chest, -flex * 0.9);
    const pitchFront = -flex * 0.6 + flex - flex * 0.9;
    const [a1, l1] = legCycle(ph + 0.5, duty, A);
    const [a2, l2] = legCycle(ph + 0.58, duty, A);
    const [a3, l3] = legCycle(ph, duty, A);
    const [a4, l4] = legCycle(ph + 0.07, duty, A);
    frontLeg(tmp, BI.fL0, a1, l1, pitchFront);
    frontLeg(tmp, BI.fR0, a2, l2, pitchFront);
    rearLeg(tmp, BI.hL0, a3, l3, -flex * 0.6);
    rearLeg(tmp, BI.hR0, a4, l4, -flex * 0.6);
    tmp.rootY = -0.02 + 0.045 * Math.max(0, Math.sin(ph * Math.PI * 2 + 0.6));
    tmp.set(BI.neck, 0.18 - 0.1 * s);
    tmp.set(BI.head, -0.1 + 0.06 * s);
    tailSway(tmp, TAIL_RUN, 0.12, 6, c.time + c.seed, -0.12 * s);
    pose.lerp(tmp, c.run);
  }
  // 转向时身体与头部弯向内侧
  const tb = clamp(c.turn, -2.5, 2.5);
  pose.add(BI.spine, 0, tb * 0.06);
  pose.add(BI.chest, 0, tb * 0.08);
  pose.add(BI.neck, 0, tb * 0.1);
  pose.add(BI.hips, 0, 0, -tb * 0.03);
}

/** 坐下 */
export function poseSit(pose: Pose, c: PoseCtx) {
  pose.reset();
  pose.rootY = -0.11;
  pose.rootZ = -0.02;
  const P = -0.62;
  pose.set(BI.hips, P);
  pose.set(BI.spine, 0.1);
  pose.set(BI.chest, 0.1);
  const up = P + 0.2;
  const br = Math.sin(c.time * 1.9 + c.seed) * 0.5 + 0.5;
  pose.set(BI.neck, 0.18 - 0.01 * br);
  pose.set(BI.head, 0.18);
  pose.set(BI.fL0, -up - 0.1);
  pose.set(BI.fR0, -up - 0.1);
  pose.set(BI.fL2, 0.1);
  pose.set(BI.fR2, 0.1);
  pose.set(BI.hL0, -0.55, 0, 0.12);
  pose.set(BI.hR0, -0.55, 0, -0.12);
  pose.set(BI.hL1, 1.75);
  pose.set(BI.hR1, 1.75);
  pose.set(BI.hL2, -1.15);
  pose.set(BI.hR2, -1.15);
  // 尾巴绕到前爪边
  const s = c.side;
  const flick = Math.sin(c.time * 1.4 + c.seed) * 0.12;
  pose.set(BI.t0, 0.2, -s * 0.45);
  pose.set(BI.t1, -0.28, -s * 0.42);
  pose.set(BI.t2, -0.08, -s * 0.42);
  pose.set(BI.t3, 0, -s * 0.45);
  pose.set(BI.t4, 0.04, -s * 0.45 + flick * 0.5);
  pose.set(BI.t5, 0.08, -s * 0.4 + flick);
}

/** 趴卧蜷缩（睡觉 / 依偎） */
export function poseCurl(pose: Pose, c: PoseCtx, depth = 1) {
  pose.reset();
  const s = c.side;
  const br = Math.sin(c.time * 1.5 + c.seed) * 0.5 + 0.5;
  pose.rootY = -0.2 + 0.004 * br;
  pose.rootRoll = -s * 0.12;
  pose.set(BI.hips, 0.02, -s * 0.55 * depth);
  pose.set(BI.spine, -0.01 * br, s * 0.78 * depth);
  pose.set(BI.chest, 0.02, s * 0.85 * depth);
  pose.set(BI.neck, 0.4, s * 0.75 * depth);
  pose.set(BI.head, 0.35, s * 0.5 * depth, s * 0.3);
  // 前腿收于胸下
  pose.set(BI.fL0, 1.35);
  pose.set(BI.fR0, 1.35);
  pose.set(BI.fL1, -2.55);
  pose.set(BI.fR1, -2.55);
  pose.set(BI.fL2, -0.2);
  pose.set(BI.fR2, -0.2);
  // 后腿折叠
  pose.set(BI.hL0, -1.25, 0, 0.18);
  pose.set(BI.hR0, -1.25, 0, -0.18);
  pose.set(BI.hL1, 2.1);
  pose.set(BI.hR1, 2.1);
  pose.set(BI.hL2, -0.95);
  pose.set(BI.hR2, -0.95);
  // 尾巴绕身
  pose.set(BI.t0, -0.45, -s * 0.6);
  for (let i = 1; i < 6; i++) pose.set(T[i], -0.04, -s * 0.52);
  pose.eyeOpen = 0;
}

/** 伸懒腰：先前伸（下沉前身、后臀抬高），再后腿后伸 */
export function poseStretch(pose: Pose, c: PoseCtx, dur: number) {
  pose.reset();
  const u = c.stateTime / dur;
  const k = smoothstep(0, 0.14, u) * (1 - smoothstep(0.42, 0.56, u));
  const k2 = smoothstep(0.55, 0.66, u) * (1 - smoothstep(0.86, 1, u));
  const P = 0.42 * k - 0.1 * k2;
  pose.rootY = -0.05 * k;
  pose.rootZ = 0.03 * k;
  pose.set(BI.hips, P);
  pose.set(BI.spine, -0.08 * k);
  pose.set(BI.chest, 0.06 * k);
  const pitch = P - 0.02 * k;
  pose.set(BI.fL0, -pitch - 1.05 * k, 0, 0.05 * k);
  pose.set(BI.fR0, -pitch - 1.05 * k, 0, -0.05 * k);
  pose.set(BI.fL1, -0.15 * k);
  pose.set(BI.fR1, -0.15 * k);
  pose.set(BI.fL2, pitch + 1.2 * k);
  pose.set(BI.fR2, pitch + 1.2 * k);
  pose.set(BI.hL0, -P + 0.1 * k2);
  pose.set(BI.hR0, -P + 0.75 * k2);
  pose.set(BI.hR1, -0.35 * k2);
  pose.set(BI.hR2, 0.5 * k2);
  pose.set(BI.hL2, P);
  pose.set(BI.hR2, P + 0.5 * k2);
  pose.set(BI.neck, -0.45 * k + 0.12 * k2);
  pose.set(BI.head, -0.25 * k);
  pose.eyeOpen = 1 - 0.85 * k;
  tailSway(pose, TAIL_UP, 0.05, 1, c.time, 0.25 * k);
}

/** 舔毛：坐姿抬起前爪，头部有节奏地低下 */
export function poseGroom(pose: Pose, c: PoseCtx) {
  poseSit(pose, c);
  const lick = Math.sin(c.time * 8.5) * 0.5 + 0.5;
  const phase = Math.sin(c.stateTime * 0.6 + c.seed) > -0.2; // 交替舔爪 / 洗脸
  const s = c.side;
  const paw = s > 0 ? BI.fL0 : BI.fR0;
  pose.add(paw, -0.75);
  pose.set(paw + 1, 1.7);
  pose.set(paw + 2, 0.7);
  if (phase) {
    pose.add(BI.neck, 0.3 + 0.08 * lick, s * 0.18);
    pose.add(BI.head, 0.25 + 0.12 * lick, s * 0.22, -s * 0.1);
  } else {
    pose.add(BI.neck, 0.1, s * 0.3);
    pose.add(BI.head, 0.05 + 0.1 * lick, s * 0.15, s * 0.35);
  }
  pose.eyeOpen = 0.25;
}

/** 扑击：蓄力伏低 → 跃起 */
export function posePounce(pose: Pose, c: PoseCtx, u: number) {
  pose.reset();
  const crouch = smoothstep(0, 0.35, u) * (1 - smoothstep(0.45, 0.55, u));
  const air = smoothstep(0.45, 0.6, u) * (1 - smoothstep(0.82, 1, u));
  const wiggle = Math.sin(c.time * 22) * 0.05 * crouch;
  pose.rootY = -0.07 * crouch + Math.sin(clamp((u - 0.45) / 0.45, 0, 1) * Math.PI) * 0.16;
  pose.set(BI.hips, -0.08 * crouch - 0.18 * air, wiggle);
  pose.set(BI.chest, 0.05 * crouch);
  pose.set(BI.neck, -0.15 * crouch, 0);
  pose.set(BI.fL0, 0.35 * crouch - 1.0 * air);
  pose.set(BI.fR0, 0.35 * crouch - 1.0 * air);
  pose.set(BI.fL1, -0.6 * crouch);
  pose.set(BI.fR1, -0.6 * crouch);
  pose.set(BI.hL0, -0.6 * crouch + 0.9 * air);
  pose.set(BI.hR0, -0.6 * crouch + 0.9 * air);
  pose.set(BI.hL1, 0.9 * crouch - 0.2 * air);
  pose.set(BI.hR1, 0.9 * crouch - 0.2 * air);
  pose.set(BI.hL2, -0.5 * crouch + 0.4 * air);
  pose.set(BI.hR2, -0.5 * crouch + 0.4 * air);
  tailSway(pose, TAIL_RUN, 0.4 * crouch + 0.05, 9, c.time);
}
