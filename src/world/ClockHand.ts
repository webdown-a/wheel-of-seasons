import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Shape,
  TorusGeometry,
} from 'three';
import { CONFIG } from '../config/config';
import { handHalfWidth } from '../core/math';

/** 中央机械轴心 + 香槟金巨大指针 */
export class ClockHand {
  readonly group = new Group();
  readonly hub = new Group();
  readonly hand = new Group();
  /** 加宽的不可见拾取体，用于拖动 */
  readonly capture: Mesh;
  readonly gold: MeshPhysicalMaterial;
  private hoverLevel = 0;

  constructor() {
    const L = CONFIG.handLength;
    const H = CONFIG.handHeight;
    const hubR = CONFIG.hubRadius;
    const hubH = CONFIG.hubHeight;

    this.gold = new MeshPhysicalMaterial({
      color: new Color('#e9d6a6'),
      metalness: 0.9,
      roughness: 0.46,
      clearcoat: 0.15,
      clearcoatRoughness: 0.45,
      emissive: new Color('#2a2210'),
    });
    const black = new MeshPhysicalMaterial({
      color: new Color('#030304'),
      metalness: 0.3,
      roughness: 0.45,
      clearcoat: 0.5,
      clearcoatRoughness: 0.35,
      envMapIntensity: 0.25,
    });
    const blackInner = new MeshStandardMaterial({ color: new Color('#0d0d10'), metalness: 0.4, roughness: 0.55 });

    // —— 轴心 ——
    const body = new Mesh(new CylinderGeometry(hubR, hubR * 1.02, hubH, 128), black);
    body.position.y = hubH / 2;
    this.hub.add(body);
    const ring = new Mesh(new TorusGeometry(hubR - 0.035, 0.032, 16, 160), this.gold);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = hubH + 0.004;
    this.hub.add(ring);
    const inner = new Mesh(new CylinderGeometry(hubR * 0.8, hubR * 0.8, 0.02, 96), blackInner);
    inner.position.y = hubH - 0.004;
    this.hub.add(inner);
    const fine = new Mesh(new TorusGeometry(hubR * 0.52, 0.008, 8, 128), this.gold);
    fine.rotation.x = Math.PI / 2;
    fine.position.y = hubH + 0.008;
    this.hub.add(fine);
    const fine2 = new Mesh(new TorusGeometry(hubR * 0.8, 0.006, 8, 128), this.gold);
    fine2.rotation.x = Math.PI / 2;
    fine2.position.y = hubH + 0.004;
    this.hub.add(fine2);
    this.group.add(this.hub);

    // —— 指针 ——
    const shape = new Shape();
    // 轮廓点互不重复（重复点会生成退化三角形 → 零长度法线 → NaN）
    const N = 140;
    const s0 = -0.05;
    const tipInset = L - 0.004;
    shape.moveTo(s0, handHalfWidth(0, L));
    for (let i = 1; i < N; i++) {
      const s = (i / N) * L;
      shape.lineTo(s, handHalfWidth(s, L));
    }
    shape.lineTo(tipInset, 0);
    for (let i = N - 1; i >= 1; i--) {
      const s = (i / N) * L;
      shape.lineTo(s, -handHalfWidth(s, L));
    }
    shape.lineTo(s0, -handHalfWidth(0, L));
    shape.closePath();
    const geo = new ExtrudeGeometry(shape, {
      depth: 0.034,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 3,
      curveSegments: 4,
    });
    // 形状平面 XY → 平放到 XZ，长度方向指向 -Z（12 点钟）
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(Math.PI / 2);
    geo.computeVertexNormals();
    const blade = new Mesh(geo, this.gold);
    blade.position.y = H - 0.017;
    this.hand.add(blade);

    // 中脊线：细微的凸起，增加金属工艺感
    const ridge = new Mesh(new BoxGeometry(0.012, 0.012, L * 0.95), this.gold);
    ridge.position.set(0, H + 0.03, -L * 0.5);
    this.hand.add(ridge);

    // 枢轴帽
    const cap = new Mesh(new CylinderGeometry(0.2, 0.22, 0.07, 64), this.gold);
    cap.position.y = H + 0.015;
    this.hand.add(cap);
    const pin = new Mesh(new CylinderGeometry(0.07, 0.07, 0.05, 32), black);
    pin.position.y = H + 0.07;
    this.hand.add(pin);
    // 支柱（连接轴心与指针）
    const post = new Mesh(new CylinderGeometry(0.12, 0.14, H - hubH + 0.02, 32), black);
    post.position.y = (H + hubH) / 2 - 0.01;
    this.hand.add(post);

    // 拾取体
    const capMat = new MeshBasicMaterial();
    capMat.visible = false;
    this.capture = new Mesh(new BoxGeometry(0.9, 0.6, L - 0.6), capMat);
    this.capture.position.set(0, H, -(L + 0.6) / 2);
    this.capture.name = 'HandCapture';
    this.hand.add(this.capture);

    this.group.add(this.hand);
    this.group.name = 'ClockHand';
  }

  /** angle: 累计弧度，顺时针（俯视）为正 */
  setAngle(angle: number) {
    this.hand.rotation.y = -angle;
  }

  setHover(active: boolean, dt: number) {
    this.hoverLevel += ((active ? 1 : 0) - this.hoverLevel) * Math.min(1, dt * 10);
    this.gold.emissive.setRGB(0.165 + this.hoverLevel * 0.12, 0.133 + this.hoverLevel * 0.1, 0.063 + this.hoverLevel * 0.04);
  }

  setEnvIntensity(v: number) {
    this.gold.envMapIntensity = v * 1.6;
  }
}
