import { Group, Vector2, Vector3 } from 'three';
import { Cat } from './Cat';
import { CatBrain, randomPoint, type BehaviorEnv } from './CatBehavior';
import { CONFIG } from '../config/config';
import { wrapAngle } from '../core/math';
import type { TimeState } from '../core/TimeManager';
import type { SeasonParams } from '../seasons/SeasonPresets';
import type { WorldUniforms } from '../shaders/common';
import type { TrailMap } from '../world/TrailMap';

type Narrative = 'free' | 'gather' | 'wake';

/**
 * 双猫导演：负责四季叙事（冬季依偎、春季苏醒）、跳转后的重新同步、
 * 对指针的反应，以及把猫的位置写入草地压弯 / 足迹 / 阴影。
 */
export class CatInteraction {
  readonly group = new Group();
  readonly cats: [Cat, Cat];
  readonly brains: [CatBrain, CatBrain];
  narrative: Narrative = 'free';
  private slots: { pos: Vector2; heading: number }[];
  private wakeAt = [0.035, 0.075];
  private lookTimer = [0, 1.5];
  private env: BehaviorEnv;
  private shape = { len: 0, wid: 0, h: 0, press: 0 };
  private handDir = new Vector2();
  private handLook = new Vector3();

  constructor(
    private world: WorldUniforms,
    private press: TrailMap,
    private foot: TrailMap,
    findLeaf: (near: Vector2) => Vector2 | null,
  ) {
    const black = new Cat('black', 1.7);
    const white = new Cat('white', 4.3);
    this.cats = [black, white];
    this.brains = [new CatBrain(black, white), new CatBrain(white, black)];
    this.brains[0].partnerBrain = this.brains[1];
    this.brains[1].partnerBrain = this.brains[0];
    this.group.add(black.root, white.root);
    this.group.name = 'Cats';

    const s = CONFIG.cuddleSpot;
    const gap = 0.2 * CONFIG.catScale;
    this.slots = [
      { pos: new Vector2(s.x - 0.06, s.z + gap), heading: Math.PI / 2 + 0.25 },
      { pos: new Vector2(s.x + 0.06, s.z - gap), heading: -Math.PI / 2 + 0.25 },
    ];
    this.env = {
      params: null as unknown as SeasonParams,
      findLeaf,
      handNear: (p, m) => this.handNear(p, m),
    };
  }

  private narrativeFor(t: TimeState): Narrative {
    if (t.seasonIndex === 3 && t.progress >= 0.3) return 'gather';
    if (t.seasonIndex === 0 && t.progress < 0.1) return 'wake';
    return 'free';
  }

  private snapCuddle() {
    this.cats.forEach((c, i) => {
      const sl = this.slots[i];
      c.place(sl.pos.x, sl.pos.y, sl.heading);
      c.side = 1;
      c.snapAct('cuddle');
      c.allowClose = true;
      c.faceHeading = sl.heading;
      this.brains[i].mode = 'cuddle';
    });
  }

  /** 初始化或时间跳转后，把角色同步到合理状态（不逐帧重放历史） */
  resync(t: TimeState, params: SeasonParams) {
    this.env.params = params;
    const n = this.narrativeFor(t);
    this.narrative = n;
    const deepWinter = t.seasonIndex === 3 && t.progress >= 0.45;
    const earlySpring = t.seasonIndex === 0 && t.progress < this.wakeAt[0];
    if (deepWinter || earlySpring) {
      this.snapCuddle();
      return;
    }
    this.cats.forEach((c, i) => {
      const b = this.brains[i];
      if (c.isLying || b.mode !== 'free') {
        b.mode = 'free';
        c.allowClose = false;
        c.snapAct('idle');
        b.dur = 0.5 + i * 0.6;
      }
      if (c.pos.lengthSq() < 0.01) {
        const p = randomPoint(new Vector2(), 0, CONFIG.catSafeRadius - 2);
        c.place(p.x, p.y, Math.random() * Math.PI * 2);
      }
    });
  }

  handNear(p: Vector2, margin: number) {
    const d = this.handDir;
    const s = p.x * d.x + p.y * d.y;
    if (s < 0 || s > CONFIG.handLength + 0.3) return false;
    return Math.abs(p.x * d.y - p.y * d.x) < margin;
  }

  update(dt: number, t: TimeState, params: SeasonParams) {
    this.env.params = params;
    const ha = t.totalAngle;
    this.handDir.set(Math.sin(ha), -Math.cos(ha));

    const n = this.narrativeFor(t);
    this.narrative = n;

    this.cats.forEach((c, i) => {
      const b = this.brains[i];
      if (dt <= 0) return;
      if (n === 'gather') {
        this.updateGather(i);
      } else if (b.mode !== 'free') {
        // 苏醒：两只猫先后醒来，伸懒腰后重新活动
        const wakeNow = n === 'free' || t.progress >= this.wakeAt[i];
        if (wakeNow) {
          b.mode = 'free';
          c.allowClose = false;
          c.faceHeading = null;
          b.start('stretch', this.env);
        }
      }
      b.update(dt, this.env);
      this.updateLook(i, dt, t);
    });

    // 先更新姿态，再写入草地 / 阴影
    this.cats[0].update(dt, this.cats[1], params.snow);
    this.cats[1].update(dt, this.cats[0], params.snow);
    this.writeWorld(dt, params);
  }

  private updateGather(i: number) {
    const c = this.cats[i];
    const b = this.brains[i];
    const sl = this.slots[i];
    c.allowClose = true;
    if (b.mode === 'cuddle') return;
    if (b.mode !== 'gather') {
      b.mode = 'gather';
      c.lookTarget = null;
      c.setAct('walk');
      c.target = sl.pos.clone();
      c.desiredSpeed = 0.42;
      c.faceHeading = sl.heading;
    }
    const d = c.pos.distanceTo(sl.pos);
    // 距离远时小跑，接近后放慢
    if (c.target) c.desiredSpeed = d > 2.5 ? 1.15 : 0.45;
    if (d < 0.14 && c.target) {
      c.target = null;
      c.desiredSpeed = 0;
      c.faceHeading = sl.heading;
      c.setAct('idle');
    }
    if (!c.target && Math.abs(wrapAngle(c.heading - sl.heading)) < 0.25 && c.speed < 0.03) {
      c.side = 1;
      c.setAct('cuddle', 1.4);
      b.mode = 'cuddle';
    } else if (!c.target && d > 0.5) {
      c.target = sl.pos.clone();
      c.desiredSpeed = 0.42;
      c.setAct('walk');
    }
  }

  /** 注视：指针临近时抬头看指针；否则偶尔看向同伴 */
  private updateLook(i: number, dt: number, t: TimeState) {
    const c = this.cats[i];
    const other = this.cats[1 - i];
    const r = c.pos.length();
    const catAngle = Math.atan2(c.pos.x, -c.pos.y);
    const dA = wrapAngle(catAngle - t.totalAngle);
    if (c.isStationary && !c.isLying && r < CONFIG.handLength && dA > -0.3 && dA < 0.6) {
      const a = t.totalAngle;
      this.handLook.set(Math.sin(a) * r, CONFIG.handHeight, -Math.cos(a) * r);
      c.lookTarget = (c.lookTarget ?? new Vector3()).copy(this.handLook);
      return;
    }
    this.lookTimer[i] -= dt;
    if (this.lookTimer[i] < 0) {
      this.lookTimer[i] = 2 + Math.random() * 4;
      const near = c.pos.distanceTo(other.pos) < 4;
      if (near && Math.random() < 0.65) c.lookTarget = new Vector3(other.pos.x, 0.4, other.pos.y);
      else if (c.isStationary && Math.random() < 0.5) {
        const a = c.heading + (Math.random() - 0.5) * 2.2;
        c.lookTarget = new Vector3(c.pos.x + Math.sin(a) * 3, 0.3 + Math.random() * 0.8, c.pos.y + Math.cos(a) * 3);
      } else c.lookTarget = null;
    }
    if (c.lookTarget && c.act === 'play') c.lookTarget = null;
  }

  private writeWorld(dt: number, params: SeasonParams) {
    const w = this.world;
    const uc = [w.uCatA.value, w.uCatB.value];
    const us = [w.uCatShapeA.value, w.uCatShapeB.value];
    this.cats.forEach((c, i) => {
      const sh = c.shadowShape(this.shape);
      uc[i].set(c.pos.x, c.pos.y, c.heading, sh.h);
      us[i].set(sh.len, sh.wid, 0.5, sh.press);
      if (dt > 0) {
        this.press.stamp(c.pos.x, c.pos.y, sh.press * 1.15, 1, c.heading, c.isLying ? 1 : 1.5);
        if (params.snow > 0.12) {
          for (const f of c.footfalls) this.foot.stamp(f.x, f.z, 0.05, 0.95);
          if (c.isLying) this.foot.stamp(c.pos.x, c.pos.y, 0.32, 0.7);
        }
      }
      c.footfalls.length = 0;
    });
  }
}
