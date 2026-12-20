import { TAU, mod, smoothstep } from './math.ts';

export interface TimeState {
  elapsed: number;
  totalTurns: number;
  totalAngle: number; // 弧度，累计（可为负）
  turnIndex: number; // 累计圈序号
  cycleIndex: number; // 第几个四季周期（从 0 开始）
  seasonIndex: number; // 0 春 1 夏 2 秋 3 冬
  nextSeasonIndex: number;
  progress: number; // 当前季节内 [0,1)
  blend: number; // 向下一季的过渡权重
  cycleAngleDeg: number; // 单周期内累计角度 [0,1440)
}

type Listener = (s: TimeState) => void;

/**
 * 唯一时间源。指针、季节、粒子、猫咪、UI 都从这里读取状态，
 * 不各自维护定时器。
 */
export class TimeManager {
  elapsed = 0;
  playing = true;
  speed = 1;
  dragging = false;
  private jumped = false;
  private listeners = new Set<Listener>();
  readonly state: TimeState = {
    elapsed: 0,
    totalTurns: 0,
    totalAngle: 0,
    turnIndex: 0,
    cycleIndex: 0,
    seasonIndex: 0,
    nextSeasonIndex: 1,
    progress: 0,
    blend: 0,
    cycleAngleDeg: 0,
  };

  seasonDuration: number;
  transitionRatio: number;
  seasonsPerCycle: number;

  constructor(seasonDuration: number, transitionRatio: number, seasonsPerCycle = 4) {
    this.seasonDuration = seasonDuration;
    this.transitionRatio = transitionRatio;
    this.seasonsPerCycle = seasonsPerCycle;
    this.compute();
  }

  /** 每帧调用一次。dt 已在外部限制上限，后台恢复时不会突然跳跃 */
  update(dt: number) {
    if (this.playing && !this.dragging) this.elapsed += dt * this.speed;
    this.compute();
  }

  /** 跳转（季节定位、URL 参数）。会通知角色与粒子重新同步 */
  setElapsed(t: number) {
    this.elapsed = t;
    this.jumped = true;
    this.compute();
    this.emit();
  }

  /** 连续调整（拖动指针），不视为跳变 */
  nudge(dt: number) {
    this.elapsed += dt;
    this.compute();
  }

  jumpToSeason(index: number) {
    const D = this.seasonDuration;
    const cycle = Math.floor(this.elapsed / (D * this.seasonsPerCycle));
    this.setElapsed((cycle * this.seasonsPerCycle + index) * D);
  }

  setPlaying(p: boolean) {
    this.playing = p;
    this.emit();
  }
  setSpeed(s: number) {
    this.speed = s;
    this.emit();
  }

  consumeJump() {
    const j = this.jumped;
    this.jumped = false;
    return j;
  }

  onChange(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((l) => l(this.state));
  }

  /** 纯函数式计算，供测试直接调用 */
  static evaluate(elapsed: number, D: number, tr: number, n = 4, out?: TimeState): TimeState {
    const s = out ?? ({} as TimeState);
    const totalTurns = elapsed / D;
    const turnIndex = Math.floor(totalTurns);
    s.elapsed = elapsed;
    s.totalTurns = totalTurns;
    s.totalAngle = totalTurns * TAU;
    s.turnIndex = turnIndex;
    s.cycleIndex = Math.floor(turnIndex / n);
    s.seasonIndex = mod(turnIndex, n);
    s.nextSeasonIndex = (s.seasonIndex + 1) % n;
    s.progress = mod(totalTurns, 1);
    s.blend = smoothstep(1 - tr, 1, s.progress);
    s.cycleAngleDeg = mod(totalTurns * 360, 360 * n);
    return s;
  }

  private compute() {
    TimeManager.evaluate(this.elapsed, this.seasonDuration, this.transitionRatio, this.seasonsPerCycle, this.state);
  }
}
