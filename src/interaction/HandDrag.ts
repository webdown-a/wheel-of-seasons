import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { Experience } from '../core/Experience';
import { CONFIG } from '../config/config';
import { TAU, wrapAngle } from '../core/math';

/**
 * 拖动巨大指针控制时间：
 * - 射线命中指针拾取体才进入拖动，否则交给镜头控制
 * - 角度连续展开（unwrap），可跨越 0°/360° 与反向拖动
 * - 拖动期间暂停自动推进，松开后恢复原播放状态
 */
export class HandDrag {
  private ray = new Raycaster();
  private ndc = new Vector2();
  private plane = new Plane(new Vector3(0, 1, 0), 0);
  private hit = new Vector3();
  private lastAngle = 0;
  private pointerId = -1;
  private hovering = false;
  private lastTap = 0;
  onDragStart?: () => void;

  constructor(private exp: Experience) {
    this.plane.constant = -CONFIG.handHeight;
    const c = exp.canvas;
    const opts = { capture: true } as const;
    c.addEventListener('pointerdown', this.down, opts);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.up);
    c.addEventListener('dblclick', this.dbl);
    exp.addDisposer(() => {
      c.removeEventListener('pointerdown', this.down, opts);
      window.removeEventListener('pointermove', this.move);
      window.removeEventListener('pointerup', this.up);
      window.removeEventListener('pointercancel', this.up);
      c.removeEventListener('dblclick', this.dbl);
    });
  }

  get dragging() {
    return this.pointerId !== -1;
  }

  private setNdc(e: PointerEvent | MouseEvent) {
    const r = this.exp.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.exp.camera.camera);
  }

  private hitsHand() {
    this.exp.hand.hand.updateMatrixWorld(true);
    return this.ray.intersectObject(this.exp.hand.capture, false).length > 0;
  }

  private angleAt(): number | null {
    if (!this.ray.ray.intersectPlane(this.plane, this.hit)) return null;
    if (Math.hypot(this.hit.x, this.hit.z) < 0.3) return null;
    // 顺时针（俯视）为正，12 点方向为 0
    return Math.atan2(this.hit.x, -this.hit.z);
  }

  private down = (e: PointerEvent) => {
    if (this.pointerId !== -1 || e.button > 0) return;
    this.setNdc(e);
    // 触屏双击复位
    if (e.pointerType === 'touch') {
      const now = performance.now();
      if (now - this.lastTap < 300) this.exp.camera.reset();
      this.lastTap = now;
    }
    if (!this.hitsHand()) return;
    const a = this.angleAt();
    if (a === null) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    this.exp.camera.controls.enabled = false;
    this.pointerId = e.pointerId;
    this.lastAngle = a;
    this.exp.time.dragging = true;
    this.exp.canvas.setPointerCapture?.(e.pointerId);
    this.exp.canvas.classList.add('grabbing');
    this.onDragStart?.();
  };

  private move = (e: PointerEvent) => {
    if (this.pointerId === -1) {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      this.setNdc(e);
      this.hovering = this.hitsHand();
      this.exp.canvas.classList.toggle('grab', this.hovering);
      return;
    }
    if (e.pointerId !== this.pointerId) return;
    this.setNdc(e);
    const a = this.angleAt();
    if (a === null) return;
    const d = wrapAngle(a - this.lastAngle);
    this.lastAngle = a;
    this.exp.time.nudge((d / TAU) * this.exp.time.seasonDuration);
  };

  private up = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = -1;
    this.exp.time.dragging = false;
    this.exp.camera.controls.enabled = true;
    this.exp.canvas.classList.remove('grabbing');
  };

  private dbl = () => {
    if (!this.dragging) this.exp.camera.reset();
  };

  update(dt: number) {
    this.exp.hand.setHover(this.hovering || this.dragging, dt);
  }
}
