import { PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CONFIG } from '../config/config';
import { smoothstep } from './math.ts';

const DEG = Math.PI / 180;

/** 斜俯视镜头：阻尼、俯仰与距离限制、双击复位、按屏幕比例自适应取景 */
export class Camera {
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  private homeDistance = 25;
  private readonly target = new Vector3(0, -0.2, 1.1);
  private resetT = -1;
  private resetFrom = new Vector3();
  private resetTo = new Vector3();

  constructor(dom: HTMLElement) {
    const c = CONFIG.camera;
    this.camera = new PerspectiveCamera(c.fov, window.innerWidth / window.innerHeight, 0.1, 600);
    this.controls = new OrbitControls(this.camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.7;
    this.controls.minPolarAngle = c.minPolarDeg * DEG;
    this.controls.maxPolarAngle = c.maxPolarDeg * DEG;
    this.controls.target.copy(this.target);
    this.resize(true);
  }

  /** 让整个圆盘（含草叶外缘）按设定比例落在画面内：投影边缘点二分求解距离 */
  private fitDistance() {
    const c = CONFIG.camera;
    const R = CONFIG.islandRadius + 0.25 + CONFIG.rimWidth;
    const portrait = smoothstep(1.1, 0.6, this.camera.aspect);
    const wf = c.widthFill + portrait * 0.04;
    const hf = c.heightFill - portrait * 0.25;
    const cam = this.camera;
    const p = new Vector3();
    const fits = (d: number) => {
      this.homeDistance = d;
      this.homePosition(cam.position);
      cam.lookAt(this.target);
      cam.updateMatrixWorld(true);
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        for (const y of [0.3, -CONFIG.islandThickness]) {
          p.set(Math.cos(a) * R, y, Math.sin(a) * R).project(cam);
          if (Math.abs(p.x) > wf || Math.abs(p.y) > hf) return false;
        }
      }
      return true;
    };
    let lo = 5;
    let hi = 400;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  /** 竖屏时提高俯角，让圆盘在窄屏中更饱满 */
  private elevation() {
    const portrait = smoothstep(1.1, 0.55, this.camera.aspect);
    return (CONFIG.camera.elevationDeg + portrait * 18) * DEG;
  }

  homePosition(out: Vector3) {
    const el = this.elevation();
    return out.set(0, Math.sin(el), Math.cos(el)).multiplyScalar(this.homeDistance).add(this.target);
  }

  resize(snap = false) {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    const prev = this.homeDistance;
    const savedPos = this.camera.position.clone();
    const savedQuat = this.camera.quaternion.clone();
    this.homeDistance = this.fitDistance();
    this.camera.position.copy(savedPos);
    this.camera.quaternion.copy(savedQuat);
    const c = CONFIG.camera;
    this.controls.minDistance = this.homeDistance * c.minDistanceFactor;
    this.controls.maxDistance = this.homeDistance * c.maxDistanceFactor;
    if (snap) {
      this.homePosition(this.camera.position);
      this.camera.lookAt(this.target);
    } else {
      // 保持当前方向，按比例调整距离
      const off = this.camera.position.clone().sub(this.controls.target);
      off.multiplyScalar(this.homeDistance / prev);
      this.camera.position.copy(this.controls.target).add(off);
    }
    this.controls.update();
  }

  reset() {
    this.resetT = 0;
    this.resetFrom.copy(this.camera.position);
    this.homePosition(this.resetTo);
  }

  update(dt: number) {
    if (this.resetT >= 0) {
      this.resetT = Math.min(1, this.resetT + dt / 1.1);
      const k = smoothstep(0, 1, this.resetT);
      // 球面插值：保持在目标周围的距离平滑过渡
      const a = this.resetFrom.clone().sub(this.target);
      const b = this.resetTo.clone().sub(this.target);
      const len = a.length() + (b.length() - a.length()) * k;
      const dir = a.normalize().lerp(b.normalize(), k).normalize();
      this.camera.position.copy(this.target).addScaledVector(dir, len);
      this.controls.target.lerp(this.target, k);
      if (this.resetT >= 1) this.resetT = -1;
    }
    this.controls.update(dt);
  }

  dispose() {
    this.controls.dispose();
  }
}
