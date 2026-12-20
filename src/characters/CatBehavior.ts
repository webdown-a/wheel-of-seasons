import { Vector2 } from 'three';
import { Cat, type CatAct, RUN_SPEED, STRETCH_DUR, WALK_SPEED } from './Cat';
import { CONFIG } from '../config/config';
import type { SeasonParams } from '../seasons/SeasonPresets';
import { TAU, clamp } from '../core/math';

export type Role = 'chase' | 'flee' | 'leaf' | null;
export type Mode = 'free' | 'gather' | 'cuddle';

export interface BehaviorEnv {
  params: SeasonParams;
  /** 寻找一片附近的落叶（秋季追逐用） */
  findLeaf: (near: Vector2) => Vector2 | null;
  /** 指针是否在该点上方附近（避免扑跳穿模） */
  handNear: (p: Vector2, margin: number) => boolean;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** 在可行走圆环内随机取目标点；避免太近导致原地打转 */
export function randomPoint(from: Vector2, minDist = 2.2, maxR = CONFIG.catSafeRadius - 0.5) {
  const minR = CONFIG.catHubAvoid + 0.5;
  const out = new Vector2();
  for (let i = 0; i < 20; i++) {
    const r = Math.sqrt(rand(minR * minR, maxR * maxR));
    const a = Math.random() * TAU;
    out.set(Math.cos(a) * r, Math.sin(a) * r);
    if (out.distanceTo(from) >= minDist) return out;
  }
  return out;
}

/**
 * 单只猫的轻量有限状态机。根据季节行为权重与同伴状态决定下一步，
 * 并为每个动作设定目标点、速度和持续时间。
 */
export class CatBrain {
  mode: Mode = 'free';
  role: Role = null;
  dur = 3;
  thenSitNear = false;
  private lastActs: CatAct[] = [];
  private roleSwaps = 0;
  partnerBrain!: CatBrain;

  constructor(
    readonly cat: Cat,
    readonly partner: Cat,
  ) {}

  private begin(a: CatAct, dur: number) {
    this.cat.setAct(a);
    this.dur = dur;
    this.lastActs.push(a);
    if (this.lastActs.length > 4) this.lastActs.shift();
  }

  /** 自由模式下选择下一个动作 */
  decide(env: BehaviorEnv) {
    const p = env.params;
    const c = this.cat;
    const prev = c.act;
    const w: [CatAct, number][] = [
      ['idle', p.wIdle],
      ['walk', p.wWalk],
      ['run', p.wRun],
      ['play', p.wPlay],
      ['sit', p.wSit],
      ['sleep', p.wSleep],
      ['groom', p.wGroom],
      ['stretch', p.wStretch],
    ];
    for (const e of w) {
      // 刚剧烈运动后更想休息
      if ((prev === 'run' || prev === 'play') && (e[0] === 'run' || e[0] === 'play')) e[1] *= 0.25;
      if ((prev === 'run' || prev === 'play') && (e[0] === 'sit' || e[0] === 'groom' || e[0] === 'idle')) e[1] *= 1.8;
      if (prev === 'sleep' && e[0] === 'stretch') e[1] *= 6;
      if (prev === 'stretch' && e[0] === 'stretch') e[1] = 0;
      if (prev === e[0] && e[0] !== 'walk') e[1] *= 0.35;
      // 同伴睡着或在伸展时不发起游戏
      if (e[0] === 'play' && (this.partner.isLying || this.partner.act === 'stretch' || this.partner.pounceT >= 0)) e[1] *= 0.1;
    }
    // 靠近同伴的倾向
    const dist = c.pos.distanceTo(this.partner.pos);
    const together = p.wTogether * (dist > 2 ? 1 : 0.2);
    w.push(['walk', together]);
    const total = w.reduce((s, e) => s + e[1], 0);
    let r = Math.random() * total;
    let pick: CatAct = 'idle';
    let towardPartner = false;
    for (let i = 0; i < w.length; i++) {
      r -= w[i][1];
      if (r <= 0) {
        pick = w[i][0];
        towardPartner = i === w.length - 1;
        break;
      }
    }
    this.start(pick, env, towardPartner);
  }

  start(a: CatAct, env: BehaviorEnv, towardPartner = false) {
    const c = this.cat;
    c.faceHeading = null;
    c.lookTarget = null;
    this.role = null;
    this.thenSitNear = false;
    switch (a) {
      case 'walk': {
        if (towardPartner) {
          // 走到同伴身旁坐下
          const side = new Vector2(Math.cos(this.partner.heading), -Math.sin(this.partner.heading));
          const t = this.partner.pos.clone().addScaledVector(side, (Math.random() < 0.5 ? 0.6 : -0.6) * CONFIG.catScale);
          clampToWalkable(t);
          c.target = t;
          this.thenSitNear = true;
        } else c.target = randomPoint(c.pos, 2.4);
        c.desiredSpeed = WALK_SPEED * rand(0.85, 1.1);
        this.begin('walk', 30);
        break;
      }
      case 'run':
        c.target = randomPoint(c.pos, 4.5);
        c.desiredSpeed = RUN_SPEED * rand(0.85, 1.05);
        this.begin('run', 20);
        break;
      case 'play': {
        const leaf = env.params.leafRate > 4 && Math.random() < 0.6 ? env.findLeaf(c.pos) : null;
        if (leaf) {
          this.role = 'leaf';
          c.target = leaf;
          c.desiredSpeed = RUN_SPEED * 0.9;
          this.begin('play', 9);
        } else {
          this.role = 'chase';
          this.roleSwaps = 0;
          c.target = this.partner.pos.clone();
          c.desiredSpeed = RUN_SPEED * 1.05;
          this.begin('play', rand(6, 10));
          this.partnerBrain.joinPlay(this.dur);
        }
        break;
      }
      case 'sit':
        c.target = null;
        c.desiredSpeed = 0;
        c.faceHeading = this.facePartnerOrView();
        this.begin('sit', rand(4, 9));
        break;
      case 'groom':
        c.target = null;
        c.desiredSpeed = 0;
        this.begin('groom', rand(4, 7));
        break;
      case 'sleep':
        c.target = null;
        c.desiredSpeed = 0;
        this.begin('sleep', rand(7, 13));
        break;
      case 'stretch':
        c.target = null;
        c.desiredSpeed = 0;
        this.begin('stretch', STRETCH_DUR);
        break;
      default:
        c.target = null;
        c.desiredSpeed = 0;
        this.begin('idle', rand(2, 5));
    }
  }

  /** 被同伴邀请：逃跑方 */
  joinPlay(dur: number) {
    const c = this.cat;
    if (this.mode !== 'free' || c.isLying) return;
    this.role = 'flee';
    c.faceHeading = null;
    c.target = this.fleePoint();
    c.desiredSpeed = RUN_SPEED * 0.92;
    this.begin('play', dur);
  }

  private fleePoint() {
    const c = this.cat;
    const away = c.pos.clone().sub(this.partner.pos);
    if (away.lengthSq() < 1e-3) away.set(1, 0);
    away.normalize().rotateAround(new Vector2(), rand(-0.9, 0.9)).multiplyScalar(rand(2.5, 4));
    const t = c.pos.clone().add(away);
    clampToWalkable(t);
    // 被逼到边缘时转向内侧
    if (t.distanceTo(c.pos) < 1.2) return randomPoint(c.pos, 3);
    return t;
  }

  private facePartnerOrView() {
    const c = this.cat;
    if (Math.random() < 0.5) {
      const d = this.partner.pos.clone().sub(c.pos);
      return Math.atan2(d.x, d.y) + rand(-0.6, 0.6);
    }
    // 面向镜头方向（+Z）略偏
    return rand(-0.9, 0.9);
  }

  /** 每帧：维护当前动作，结束时重新决策 */
  update(dt: number, env: BehaviorEnv) {
    const c = this.cat;
    if (this.mode !== 'free') return;
    const t = c.actTime;

    switch (c.act) {
      case 'walk':
      case 'run':
        if (!c.target || c.pos.distanceTo(c.target) < 0.3 || t > this.dur) {
          if (this.thenSitNear) {
            this.start('sit', env);
            c.faceHeading = this.partner.heading + rand(-0.4, 0.4);
          } else this.decide(env);
        }
        break;
      case 'play':
        this.updatePlay(dt, env);
        break;
      default:
        if (t > this.dur) this.decide(env);
    }
  }

  private updatePlay(_dt: number, env: BehaviorEnv) {
    const c = this.cat;
    if (c.pounceT >= 0) return;
    const t = c.actTime;
    if (this.role === 'chase') {
      const lead = this.partner.pos.clone().addScaledVector(this.partner.vel, 0.35);
      c.target = lead;
      const d = c.pos.distanceTo(this.partner.pos);
      if (d < 0.8 * CONFIG.catScale && !env.handNear(c.pos, 1.0)) {
        c.startPounce();
        c.desiredSpeed = RUN_SPEED * 0.4;
        // 扑到后交换角色
        if (this.roleSwaps < 2 && t < this.dur - 2) {
          this.roleSwaps++;
          this.role = 'flee';
          c.target = this.fleePoint();
          c.desiredSpeed = RUN_SPEED * 0.92;
          const pb = this.partnerBrain;
          pb.role = 'chase';
          pb.roleSwaps = this.roleSwaps;
          pb.cat.desiredSpeed = RUN_SPEED * 1.05;
        }
      }
    } else if (this.role === 'flee') {
      if (!c.target || c.pos.distanceTo(c.target) < 0.5) c.target = this.fleePoint();
      c.desiredSpeed = RUN_SPEED * 0.92;
    } else if (this.role === 'leaf') {
      if (c.target && c.pos.distanceTo(c.target) < 0.55) {
        if (!env.handNear(c.pos, 0.9)) c.startPounce();
        this.role = null;
        c.target = null;
        c.desiredSpeed = 0;
        this.dur = c.actTime + 1.4;
      }
    }
    if (t > this.dur) {
      // 玩累了：坐下或舔毛
      this.start(Math.random() < 0.6 ? 'sit' : 'groom', env);
      if (this.partnerBrain.cat.act === 'play' && this.partnerBrain.mode === 'free') {
        this.partnerBrain.start(Math.random() < 0.5 ? 'sit' : 'idle', env);
      }
    }
  }
}

export function clampToWalkable(v: Vector2) {
  const r = v.length();
  const maxR = CONFIG.catSafeRadius - 0.4;
  const minR = CONFIG.catHubAvoid + 0.4;
  if (r > maxR) v.multiplyScalar(maxR / r);
  else if (r < minR) {
    if (r < 1e-3) v.set(minR, 0);
    else v.multiplyScalar(minR / r);
  }
  return v;
}

export const clampN = clamp;
