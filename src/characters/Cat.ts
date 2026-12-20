import { Group, Matrix4, Vector2, Vector3 } from 'three';
import { BI, buildCatRig, type CatLook, type CatRig } from './CatRig';
import {
  Pose,
  poseCurl,
  poseGait,
  poseGroom,
  poseIdle,
  posePounce,
  poseSit,
  poseStretch,
  type PoseCtx,
} from './CatPoses';
import { CONFIG } from '../config/config';
import { TAU, clamp, damp, lerp, wrapAngle } from '../core/math';

export type CatAct = 'idle' | 'walk' | 'run' | 'sit' | 'sleep' | 'stretch' | 'play' | 'groom' | 'cuddle';

export const STRETCH_DUR = 2.8;
export const POUNCE_DUR = 1.1;
const WALK_SPEED = 0.48;
const RUN_SPEED = 1.7;

export const CAT_LOOKS: Record<'white' | 'black', CatLook> = {
  white: { fur: '#d8d2c6', sheen: '#8a8a88', earInner: '#e3a5a2', nose: '#d98f92', eye: '#7cb8e0', roughness: 0.82 },
  black: { fur: '#141416', sheen: '#6c7282', earInner: '#3a2c2c', nose: '#2a2224', eye: '#d6c64a', roughness: 0.88 },
};

/**
 * 单只猫：骨骼、姿态混合、运动积分（平滑转向 / 加减速 / 边界约束）、
 * 头部注视、眨眼与耳朵抖动。行为决策由 CatBehavior 负责。
 */
export class Cat {
  readonly root = new Group();
  readonly rig: CatRig;
  readonly pos = new Vector2();
  readonly vel = new Vector2();
  heading = 0;
  speed = 0;
  desiredSpeed = 0;
  target: Vector2 | null = null;
  faceHeading: number | null = null; // 静止时希望朝向
  act: CatAct = 'idle';
  actTime = 0;
  pounceT = -1;
  lookTarget: Vector3 | null = null;
  side = 1;
  /** 冬季聚集 / 依偎时允许贴近同伴 */
  allowClose = false;
  readonly seed: number;
  turnRate = 0;

  private gaitPhase = 0;
  private prevPhase = 0;
  private pose = new Pose();
  private target_ = new Pose();
  private tmp = new Pose();
  private from = new Pose();
  private fade = 1;
  private fadeDur = 0.45;
  private lookYaw = 0;
  private lookPitch = 0;
  private blinkT = 2;
  private blink = 0;
  private earT = 3;
  private earTwitch = 0;
  private earSide = 0;
  private ctx: PoseCtx;
  private time = 0;
  private yOffset = 0;
  /** 足迹事件：每次落爪记录世界坐标 */
  readonly footfalls: Vector3[] = [];
  private tmpV = new Vector3();
  private tmpM = new Matrix4();

  constructor(
    readonly name: 'white' | 'black',
    seed: number,
  ) {
    this.seed = seed;
    this.rig = buildCatRig(CAT_LOOKS[name]);
    this.root.add(this.rig.group);
    this.root.scale.setScalar(CONFIG.catScale);
    this.root.name = name === 'white' ? 'WhiteCat' : 'BlackCat';
    this.ctx = {
      time: 0,
      stateTime: 0,
      gaitPhase: 0,
      run: 0,
      moving: 0,
      turn: 0,
      seed,
      side: 1,
      tailMood: 0,
    };
  }

  get isLying() {
    return this.act === 'sleep' || this.act === 'cuddle';
  }
  get isStationary() {
    return this.act === 'sit' || this.act === 'idle' || this.act === 'groom' || this.isLying || this.act === 'stretch';
  }

  setAct(a: CatAct, fade = 0.45) {
    if (a === this.act) return;
    this.act = a;
    this.actTime = 0;
    this.from.copy(this.pose);
    this.fade = 0;
    this.fadeDur = fade;
    if (a !== 'play') this.pounceT = -1;
  }

  /** 立即进入某状态（跳转同步时使用，无过渡） */
  snapAct(a: CatAct) {
    this.act = a;
    this.actTime = 0;
    this.fade = 1;
    this.pounceT = -1;
    this.speed = 0;
    this.desiredSpeed = 0;
    this.target = null;
  }

  startPounce() {
    this.pounceT = 0;
    this.from.copy(this.pose);
    this.fade = 0;
    this.fadeDur = 0.2;
  }

  place(x: number, z: number, heading: number) {
    this.pos.set(x, z);
    this.heading = heading;
    this.speed = 0;
    this.vel.set(0, 0);
  }

  /** 运动积分：转向、加减速、避开轴心 / 边界 / 同伴 */
  private move(dt: number, partner: Cat) {
    const p = this.pos;
    let desiredHeading = this.heading;
    let want = this.desiredSpeed;

    if (this.target) {
      const dx = this.target.x - p.x;
      const dz = this.target.y - p.y;
      const dist = Math.hypot(dx, dz);
      let sx = dx / (dist || 1);
      let sz = dz / (dist || 1);
      // 轴心避让：靠近时加入切向分量绕行
      const r = p.length();
      const avoid = CONFIG.catHubAvoid + 0.9;
      if (r < avoid) {
        const k = (avoid - r) / 0.9;
        const rx = p.x / (r || 1);
        const rz = p.y / (r || 1);
        const cross = rx * sz - rz * sx;
        const tx = cross >= 0 ? -rz : rz;
        const tz = cross >= 0 ? rx : -rx;
        sx += (rx * 0.8 + tx) * k;
        sz += (rz * 0.8 + tz) * k;
      }
      // 边界
      const edge = CONFIG.catSafeRadius - 0.6;
      if (r > edge) {
        const k = (r - edge) / 0.6;
        sx -= (p.x / r) * k * 1.5;
        sz -= (p.y / r) * k * 1.5;
      }
      // 同伴分离（非依偎）
      if (this.act !== 'cuddle' && !this.allowClose) {
        const ox = p.x - partner.pos.x;
        const oz = p.y - partner.pos.y;
        const od = Math.hypot(ox, oz);
        const S = CONFIG.catScale;
        const min = (this.act === 'play' ? 0.6 : 0.85) * S;
        if (od < min && od > 1e-4) {
          sx += (ox / od) * (min - od) * 3;
          sz += (oz / od) * (min - od) * 3;
        }
      }
      desiredHeading = Math.atan2(sx, sz);
      // 到达减速
      const brake = this.act === 'play' ? 0.4 : 0.9;
      want = Math.min(want, Math.max(0.08, dist / brake) * (want > 1 ? 1.2 : 0.6));
      if (dist < 0.12) want = 0;
    } else if (this.faceHeading !== null && this.speed < 0.05) {
      desiredHeading = this.faceHeading;
    }

    const diff = wrapAngle(desiredHeading - this.heading);
    const maxTurn = lerp(2.6, 3.8, clamp(this.speed / RUN_SPEED, 0, 1)) * dt;
    const turn = clamp(diff, -maxTurn, maxTurn);
    // 大角度时先减速转身
    if (Math.abs(diff) > 1.3 && this.target) want *= 0.35;
    this.heading = wrapAngle(this.heading + turn);
    this.turnRate = damp(this.turnRate, turn / Math.max(dt, 1e-4), 6, dt);

    const accel = want > this.speed ? (want > 1 ? 2.6 : 1.4) : 2.4;
    this.speed = damp(this.speed, want, accel, dt);
    if (this.speed < 0.004 && want === 0) this.speed = 0;

    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    this.vel.set(fx * this.speed, fz * this.speed);
    p.x += this.vel.x * dt;
    p.y += this.vel.y * dt;

    // 硬约束：永不越界 / 不进入轴心
    const r = p.length();
    const maxR = CONFIG.catSafeRadius;
    const minR = CONFIG.catHubAvoid;
    if (r > maxR) p.multiplyScalar(maxR / r);
    else if (r < minR && r > 1e-4) p.multiplyScalar(minR / r);
    // 同伴最小间距（防穿模）
    const ox = p.x - partner.pos.x;
    const oz = p.y - partner.pos.y;
    const od = Math.hypot(ox, oz);
    const close = this.allowClose || (this.act === 'cuddle' && partner.act === 'cuddle');
    const hard = (close ? 0.2 : this.act === 'play' || partner.act === 'play' ? 0.42 : 0.5) * CONFIG.catScale;
    if (od < hard && od > 1e-4) {
      const push = (hard - od) * 0.5;
      p.x += (ox / od) * push;
      p.y += (oz / od) * push;
    }
  }

  update(dt: number, partner: Cat, snow: number) {
    this.time += dt;
    this.actTime += dt;
    this.move(dt, partner);

    // 步态相位按实际位移推进，避免滑步
    const runK = clamp((this.speed - WALK_SPEED * 1.1) / (RUN_SPEED * 0.75 - WALK_SPEED * 1.1), 0, 1);
    const stride = lerp(0.36, 0.95, runK) * CONFIG.catScale;
    this.prevPhase = this.gaitPhase;
    this.gaitPhase += (this.speed / stride) * dt;

    const c = this.ctx;
    c.time = this.time;
    c.stateTime = this.actTime;
    c.gaitPhase = this.gaitPhase;
    c.run = runK;
    c.moving = clamp(this.speed / 0.15, 0, 1);
    c.turn = this.turnRate;
    c.side = this.side;

    const tp = this.target_;
    if (this.pounceT >= 0) {
      this.pounceT += dt / POUNCE_DUR;
      posePounce(tp, c, Math.min(1, this.pounceT));
      if (this.pounceT >= 1) {
        this.pounceT = -1;
        this.from.copy(this.pose);
        this.fade = 0;
        this.fadeDur = 0.3;
      }
    } else {
      switch (this.act) {
        case 'walk':
        case 'run':
        case 'play':
          if (c.moving > 0.01) {
            poseGait(tp, c, this.tmp);
            if (c.moving < 1) {
              poseIdle(this.tmp, c);
              tp.lerp(this.tmp, 1 - c.moving);
            }
          } else poseIdle(tp, c);
          break;
        case 'sit':
          poseSit(tp, c);
          break;
        case 'groom':
          poseGroom(tp, c);
          break;
        case 'sleep':
          poseCurl(tp, c, 0.85);
          break;
        case 'cuddle':
          poseCurl(tp, c, 1);
          break;
        case 'stretch':
          poseStretch(tp, c, STRETCH_DUR);
          break;
        default:
          if (c.moving > 0.01) {
            poseGait(tp, c, this.tmp);
            poseIdle(this.tmp, c);
            tp.lerp(this.tmp, 1 - c.moving);
          } else poseIdle(tp, c);
      }
    }

    // 状态交叉淡入
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt / this.fadeDur);
      const e = this.fade * this.fade * (3 - 2 * this.fade);
      this.pose.copy(this.from).lerp(tp, e);
    } else this.pose.copy(tp);

    this.updateLook(dt);
    this.updateFace(dt);
    this.applyPose(snow, dt);
    this.collectFootfalls();
  }

  private updateLook(dt: number) {
    let yaw = 0;
    let pitch = 0;
    if (this.lookTarget && !this.isLying) {
      // 转到猫局部坐标
      const s = CONFIG.catScale;
      const dx = this.lookTarget.x - this.pos.x;
      const dz = this.lookTarget.z - this.pos.y;
      const ch = Math.cos(this.heading);
      const sh = Math.sin(this.heading);
      const lx = (dx * ch - dz * sh) / s;
      const lz = (dx * sh + dz * ch) / s - 0.3;
      const ly = this.lookTarget.y / s - 0.45;
      yaw = clamp(Math.atan2(lx, lz), -1.2, 1.2);
      pitch = clamp(-Math.atan2(ly, Math.hypot(lx, lz)), -0.75, 0.5);
      if (Math.abs(Math.atan2(lx, lz)) > 2.2) yaw *= 0.3;
    }
    this.lookYaw = damp(this.lookYaw, yaw, 4, dt);
    this.lookPitch = damp(this.lookPitch, pitch, 4, dt);
    const r = this.pose.r;
    r[BI.neck * 3 + 1] += this.lookYaw * 0.45;
    r[BI.head * 3 + 1] += this.lookYaw * 0.55;
    r[BI.neck * 3] += this.lookPitch * 0.4;
    r[BI.head * 3] += this.lookPitch * 0.6;
  }

  private updateFace(dt: number) {
    this.blinkT -= dt;
    if (this.blinkT < 0) {
      this.blink = 1;
      this.blinkT = 2.5 + Math.random() * 4;
    }
    this.blink = Math.max(0, this.blink - dt * 7);
    this.earT -= dt;
    if (this.earT < 0) {
      this.earTwitch = 1;
      this.earSide = Math.random() < 0.5 ? 0 : 1;
      this.earT = 3 + Math.random() * 6;
    }
    this.earTwitch = Math.max(0, this.earTwitch - dt * 5);
    const tw = Math.sin(this.earTwitch * Math.PI * 3) * this.earTwitch * 0.35;
    const r = this.pose.r;
    if (this.earSide === 0) r[BI.earL * 3 + 2] += tw;
    else r[BI.earR * 3 + 2] -= tw;
    // 奔跑时耳朵后压
    r[BI.earL * 3] -= this.ctx.run * 0.35;
    r[BI.earR * 3] -= this.ctx.run * 0.35;
  }

  private applyPose(snow: number, dt: number) {
    const bones = this.rig.bones;
    const r = this.pose.r;
    for (let i = 1; i < bones.length; i++) {
      bones[i].rotation.set(r[i * 3], r[i * 3 + 1], r[i * 3 + 2]);
    }
    const rootBone = bones[0];
    rootBone.position.set(0, this.pose.rootY, this.pose.rootZ);
    rootBone.rotation.set(0, 0, this.pose.rootRoll);
    const eo = this.pose.eyeOpen * (1 - this.blink * 0.95);
    for (const e of this.rig.eyes) e.scale.set(1, Math.max(0.06, eo), 1);
    // 站在积雪上
    this.yOffset = damp(this.yOffset, snow * 0.07, 3, dt);
    this.root.position.set(this.pos.x, this.yOffset, this.pos.y);
    this.root.rotation.y = this.heading;
  }

  /** 每只脚进入支撑相时记录一次足迹 */
  private collectFootfalls() {
    if (this.speed < 0.05) return;
    const legs: [number, number][] = [
      [BI.fL2, 0.25],
      [BI.fR2, 0.75],
      [BI.hL2, 0],
      [BI.hR2, 0.5],
    ];
    for (const [b, off] of legs) {
      const a = Math.floor(this.prevPhase + off);
      const c = Math.floor(this.gaitPhase + off);
      if (c !== a) {
        const bone = this.rig.bones[b];
        bone.updateWorldMatrix(true, false);
        this.tmpM.copy(bone.matrixWorld);
        const v = this.tmpV.setFromMatrixPosition(this.tmpM);
        this.footfalls.push(new Vector3(v.x, v.y, v.z));
      }
    }
    if (this.footfalls.length > 32) this.footfalls.splice(0, this.footfalls.length - 32);
  }

  /** 供草地/阴影 uniform 使用的身体参数 */
  shadowShape(out: { len: number; wid: number; h: number; press: number }) {
    const s = CONFIG.catScale;
    const lying = this.isLying ? 1 : this.act === 'sit' || this.act === 'groom' ? 0.5 : 0;
    out.len = lerp(0.36, 0.27, lying) * s;
    out.wid = lerp(0.12, 0.2, lying) * s;
    out.h = lerp(0.3, 0.12, lying) * s;
    out.press = lerp(0.42, 0.5, lying) * s;
    return out;
  }

  get headingVec() {
    return new Vector2(Math.sin(this.heading), Math.cos(this.heading));
  }

  static randomHeading() {
    return Math.random() * TAU;
  }
}

export { WALK_SPEED, RUN_SPEED };
