import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { repairNormals } from '../core/geometryGuard';

/**
 * 程序化建模的四足猫：头、身体、四肢（三节）、耳朵、六节尾巴，
 * 单个 SkinnedMesh + 26 根骨骼，所有动作由 CatPoses 中的程序化骨骼动画驱动。
 * 坐标：猫朝 +Z，+Y 向上，+X 为猫的左侧；单位为“猫单位”（肩高约 0.3）。
 */
export const BONES = [
  'root', 'hips', 'spine', 'chest', 'neck', 'head', 'earL', 'earR',
  'fL0', 'fL1', 'fL2', 'fR0', 'fR1', 'fR2',
  'hL0', 'hL1', 'hL2', 'hR0', 'hR1', 'hR2',
  't0', 't1', 't2', 't3', 't4', 't5',
] as const;
export type BoneName = (typeof BONES)[number];
export const BI = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<BoneName, number>;

type V3 = [number, number, number];
const FX = 0.058;
const HX = 0.064;
const BIND: Record<BoneName, { p: V3; parent: BoneName | null }> = {
  root: { p: [0, 0, 0], parent: null },
  hips: { p: [0, 0.3, -0.17], parent: 'root' },
  spine: { p: [0, 0.302, 0.0], parent: 'hips' },
  chest: { p: [0, 0.31, 0.14], parent: 'spine' },
  neck: { p: [0, 0.35, 0.21], parent: 'chest' },
  head: { p: [0, 0.425, 0.29], parent: 'neck' },
  earL: { p: [0.05, 0.505, 0.3], parent: 'head' },
  earR: { p: [-0.05, 0.505, 0.3], parent: 'head' },
  fL0: { p: [FX, 0.27, 0.15], parent: 'chest' },
  fL1: { p: [FX, 0.145, 0.125], parent: 'fL0' },
  fL2: { p: [FX, 0.035, 0.15], parent: 'fL1' },
  fR0: { p: [-FX, 0.27, 0.15], parent: 'chest' },
  fR1: { p: [-FX, 0.145, 0.125], parent: 'fR0' },
  fR2: { p: [-FX, 0.035, 0.15], parent: 'fR1' },
  hL0: { p: [HX, 0.27, -0.2], parent: 'hips' },
  hL1: { p: [HX, 0.15, -0.125], parent: 'hL0' },
  hL2: { p: [HX, 0.075, -0.23], parent: 'hL1' },
  hR0: { p: [-HX, 0.27, -0.2], parent: 'hips' },
  hR1: { p: [-HX, 0.15, -0.125], parent: 'hR0' },
  hR2: { p: [-HX, 0.075, -0.23], parent: 'hR1' },
  t0: { p: [0, 0.31, -0.3], parent: 'hips' },
  t1: { p: [0, 0.322, -0.372], parent: 't0' },
  t2: { p: [0, 0.33, -0.444], parent: 't1' },
  t3: { p: [0, 0.334, -0.516], parent: 't2' },
  t4: { p: [0, 0.334, -0.588], parent: 't3' },
  t5: { p: [0, 0.33, -0.66], parent: 't4' },
};

interface Part {
  pos: number[];
  idx: number[];
  si: number[];
  sw: number[];
  col: number[];
}
const newPart = (): Part => ({ pos: [], idx: [], si: [], sw: [], col: [] });

function partToGeometry(p: Part) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p.pos, 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(p.si, 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(p.sw, 4));
  g.setAttribute('color', new Float32BufferAttribute(p.col, 3));
  g.setIndex(p.idx);
  g.computeVertexNormals();
  repairNormals(g);
  return g;
}

function pushVert(p: Part, v: Vector3, bones: [number, number], w: number, col: Color) {
  p.pos.push(v.x, v.y, v.z);
  p.si.push(bones[0], bones[1], 0, 0);
  p.sw.push(1 - w, w, 0, 0);
  p.col.push(col.r, col.g, col.b);
}

const WHITE = new Color(1, 1, 1);

/**
 * 沿骨链放样的圆管。segBones[k] 绑定 points[k]→points[k+1] 段；
 * 在关节附近按 blend 宽度平滑过渡权重。两端封口为半球。
 */
function tube(
  points: V3[],
  radii: number[],
  segBones: number[],
  opts: { rings?: number; sides?: number; blend?: number; ellipse?: number; color?: Color } = {},
) {
  const part = newPart();
  const rings = opts.rings ?? 18;
  const sides = opts.sides ?? 14;
  const blend = opts.blend ?? 0.22;
  const ell = opts.ellipse ?? 1;
  const col = opts.color ?? WHITE;
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)), false, 'centripetal');
  const n = points.length - 1;
  const frames = curve.computeFrenetFrames(rings, false);
  const capRings = 4;

  const radiusAt = (u: number) => {
    const s = u * n;
    const k = Math.min(n - 1, Math.floor(s));
    const f = s - k;
    const e = f * f * (3 - 2 * f);
    return radii[k] + (radii[k + 1] - radii[k]) * e;
  };
  const weightAt = (u: number): [[number, number], number] => {
    const s = u * n;
    const j = Math.round(s);
    const d = s - j;
    if (j > 0 && j < n && Math.abs(d) < blend) {
      const t = (d + blend) / (2 * blend);
      const e = t * t * (3 - 2 * t);
      return [[segBones[j - 1], segBones[j]], e];
    }
    const k = Math.min(n - 1, Math.max(0, Math.floor(s)));
    return [[segBones[k], segBones[k]], 0];
  };

  const ringList: { c: Vector3; t: Vector3; nn: Vector3; b: Vector3; r: number; u: number }[] = [];
  // 起始半球
  const c0 = curve.getPoint(0);
  const t0 = frames.tangents[0];
  for (let i = 0; i < capRings; i++) {
    const a = (i / capRings) * (Math.PI / 2);
    const r = radii[0] * Math.max(0.12, Math.sin(a));
    ringList.push({
      c: c0.clone().addScaledVector(t0, -radii[0] * Math.cos(a) * 0.9),
      t: t0,
      nn: frames.normals[0],
      b: frames.binormals[0],
      r,
      u: 0,
    });
  }
  for (let i = 0; i <= rings; i++) {
    const u = i / rings;
    ringList.push({
      c: curve.getPoint(u),
      t: frames.tangents[i],
      nn: frames.normals[i],
      b: frames.binormals[i],
      r: radiusAt(u),
      u,
    });
  }
  const c1 = curve.getPoint(1);
  const t1 = frames.tangents[rings];
  const rEnd = radii[radii.length - 1];
  for (let i = capRings - 1; i >= 0; i--) {
    const a = (i / capRings) * (Math.PI / 2);
    ringList.push({
      c: c1.clone().addScaledVector(t1, rEnd * Math.cos(a) * 0.9),
      t: t1,
      nn: frames.normals[rings],
      b: frames.binormals[rings],
      r: rEnd * Math.max(0.12, Math.sin(a)),
      u: 1,
    });
  }

  const v = new Vector3();
  for (const ring of ringList) {
    const [bones, w] = weightAt(ring.u);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      v.copy(ring.c)
        .addScaledVector(ring.nn, Math.cos(a) * ring.r)
        .addScaledVector(ring.b, Math.sin(a) * ring.r * ell);
      pushVert(part, v, bones, w, col);
    }
  }
  for (let r = 0; r < ringList.length - 1; r++) {
    for (let s = 0; s < sides; s++) {
      const a = r * sides + s;
      const b = r * sides + ((s + 1) % sides);
      const c = a + sides;
      const d = b + sides;
      part.idx.push(a, c, b, b, c, d);
    }
  }
  return partToGeometry(part);
}

/** 身体：椭圆截面放样，按 z 向在 hips/spine/chest 间混合权重 */
function body() {
  const part = newPart();
  // z, 中心 y, 半宽, 半高
  const prof: [number, number, number, number][] = [
    [-0.35, 0.3, 0.004, 0.004],
    [-0.338, 0.3, 0.05, 0.055],
    [-0.31, 0.302, 0.082, 0.092],
    [-0.26, 0.306, 0.102, 0.11],
    [-0.19, 0.3, 0.103, 0.104],
    [-0.1, 0.3, 0.088, 0.086],
    [-0.02, 0.3, 0.088, 0.09],
    [0.06, 0.302, 0.096, 0.112],
    [0.13, 0.31, 0.096, 0.134],
    [0.19, 0.326, 0.08, 0.112],
    [0.24, 0.344, 0.052, 0.074],
    [0.268, 0.352, 0.004, 0.004],
  ];
  const zs = prof.map((p) => p[0]);
  const sample = (z: number, k: number) => {
    let i = 0;
    while (i < prof.length - 2 && zs[i + 1] < z) i++;
    const f = (z - zs[i]) / (zs[i + 1] - zs[i]);
    const p0 = prof[Math.max(0, i - 1)][k];
    const p1 = prof[i][k];
    const p2 = prof[i + 1][k];
    const p3 = prof[Math.min(prof.length - 1, i + 2)][k];
    const f2 = f * f;
    const f3 = f2 * f;
    return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (-p0 + 3 * p1 - 3 * p2 + p3) * f3);
  };
  const RINGS = 40;
  const SIDES = 22;
  const v = new Vector3();
  const zA = zs[0];
  const zB = zs[zs.length - 1];
  for (let r = 0; r <= RINGS; r++) {
    const u = r / RINGS;
    // 两端加密
    const uu = 0.5 - 0.5 * Math.cos(u * Math.PI);
    const z = zA + (zB - zA) * (0.35 * u + 0.65 * uu);
    const cy = sample(z, 1);
    const rx = Math.max(0.003, sample(z, 2));
    const ry = Math.max(0.003, sample(z, 3));
    let bones: [number, number];
    let w: number;
    if (z < -0.17) {
      bones = [BI.hips, BI.hips];
      w = 0;
    } else if (z < 0.0) {
      bones = [BI.hips, BI.spine];
      w = (z + 0.17) / 0.17;
    } else if (z < 0.14) {
      bones = [BI.spine, BI.chest];
      w = z / 0.14;
    } else {
      bones = [BI.chest, BI.chest];
      w = 0;
    }
    w = w * w * (3 - 2 * w);
    for (let s = 0; s < SIDES; s++) {
      const a = (s / SIDES) * Math.PI * 2;
      const sy = Math.sin(a);
      const yr = sy < 0 ? ry * 0.9 : ry; // 腹部略平
      v.set(Math.cos(a) * rx, cy + sy * yr, z);
      pushVert(part, v, bones, w, WHITE);
    }
  }
  for (let r = 0; r < RINGS; r++) {
    for (let s = 0; s < SIDES; s++) {
      const a = r * SIDES + s;
      const b = r * SIDES + ((s + 1) % SIDES);
      part.idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
    }
  }
  return partToGeometry(part);
}

const HEAD_C = new Vector3(0, 0.446, 0.335);
const HEAD_R = 0.098;

function head(noseColor: Color) {
  const g = new SphereGeometry(HEAD_R, 30, 22);
  const pos = g.attributes.position as BufferAttribute;
  const muzzle = new Vector3(0, -0.4, 0.92).normalize();
  const d = new Vector3();
  const cols: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    d.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    let x = d.x * 1.1;
    let y = d.y * 0.88;
    let z = d.z * 0.94;
    const m = Math.exp(-d.distanceToSquared(muzzle) / 0.09);
    const cheek = Math.exp(-((d.y + 0.25) ** 2) / 0.06) * Math.abs(d.x);
    x += d.x * cheek * 0.12;
    z += m * 0.3;
    y -= m * 0.05;
    if (d.y < -0.5) y *= 0.9;
    // 额头略平
    if (d.y > 0.4 && d.z > 0) z -= (d.y - 0.4) * 0.12;
    pos.setXYZ(i, x * HEAD_R + HEAD_C.x, y * HEAD_R + HEAD_C.y, z * HEAD_R + HEAD_C.z);
    const nose = Math.exp(-d.distanceToSquared(new Vector3(0, -0.12, 1).normalize()) / 0.006);
    const c = WHITE.clone().lerp(noseColor, Math.min(1, nose * 1.5));
    cols.push(c.r, c.g, c.b);
  }
  g.deleteAttribute('uv');
  g.setAttribute('color', new Float32BufferAttribute(cols, 3));
  setRigid(g, BI.head);
  g.computeVertexNormals();
  return g;
}

function ear(side: 1 | -1, inner: Color) {
  const g = new ConeGeometry(0.044, 0.082, 12, 3, false);
  g.translate(0, 0.041, 0);
  const pos = g.attributes.position as BufferAttribute;
  const cols: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i) * 0.42;
    // 前侧内凹
    if (z > 0) z -= 0.012 * (1 - y / 0.082);
    pos.setXYZ(i, x, y, z);
    const c = z > -0.002 && y < 0.07 && Math.abs(x) < 0.03 ? inner : WHITE;
    cols.push(c.r, c.g, c.b);
  }
  g.rotateX(-0.22);
  g.rotateZ(-side * 0.32);
  g.rotateY(side * 0.25);
  g.translate(side * 0.05, 0.495, 0.3);
  g.deleteAttribute('uv');
  g.setAttribute('color', new Float32BufferAttribute(cols, 3));
  setRigid(g, side === 1 ? BI.earL : BI.earR);
  g.computeVertexNormals();
  return g;
}

function setRigid(g: BufferGeometry, bone: number) {
  const n = g.attributes.position.count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    si[i * 4] = bone;
    sw[i * 4] = 1;
  }
  g.setAttribute('skinIndex', new BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
}

export interface CatLook {
  fur: string;
  sheen: string;
  earInner: string;
  nose: string;
  eye: string;
  roughness: number;
}

export interface CatRig {
  group: Group;
  mesh: SkinnedMesh;
  bones: Bone[];
  eyes: Group[];
  furMaterial: MeshPhysicalMaterial;
}

export function buildCatRig(look: CatLook): CatRig {
  // 骨骼
  const bones: Bone[] = [];
  const byName = {} as Record<BoneName, Bone>;
  for (const name of BONES) {
    const b = new Bone();
    b.name = name;
    b.rotation.order = 'YXZ';
    const def = BIND[name];
    const pp = def.parent ? BIND[def.parent].p : [0, 0, 0];
    b.position.set(def.p[0] - pp[0], def.p[1] - pp[1], def.p[2] - pp[2]);
    if (def.parent) byName[def.parent].add(b);
    byName[name] = b;
    bones.push(b);
  }

  const P = (n: BoneName) => BIND[n].p;
  const parts: BufferGeometry[] = [];
  parts.push(body());
  parts.push(
    tube(
      [[0, 0.318, 0.13], P('neck'), P('head'), [0, 0.44, 0.33]],
      [0.072, 0.066, 0.06, 0.055],
      [BI.chest, BI.neck, BI.head],
      { rings: 14, sides: 16, blend: 0.35 },
    ),
  );
  parts.push(head(new Color(look.nose)));
  const inner = new Color(look.earInner);
  parts.push(ear(1, inner), ear(-1, inner));
  for (const side of [1, -1] as const) {
    const L = side === 1 ? 'L' : 'R';
    const f0 = `f${L}0` as BoneName;
    const f1 = `f${L}1` as BoneName;
    const f2 = `f${L}2` as BoneName;
    const x = side * FX;
    parts.push(
      tube(
        [[x * 0.85, 0.33, 0.15], P(f1), P(f2), [x, 0.016, 0.178]],
        [0.052, 0.034, 0.026, 0.029],
        [BI[f0], BI[f1], BI[f2]],
        { rings: 20, sides: 12, blend: 0.18 },
      ),
    );
    const h0 = `h${L}0` as BoneName;
    const h1 = `h${L}1` as BoneName;
    const h2 = `h${L}2` as BoneName;
    const hx = side * HX;
    parts.push(
      tube(
        [[hx * 0.8, 0.33, -0.19], P(h1), P(h2), [hx, 0.016, -0.178]],
        [0.082, 0.044, 0.026, 0.029],
        [BI[h0], BI[h1], BI[h2]],
        { rings: 20, sides: 12, blend: 0.2 },
      ),
    );
  }
  parts.push(
    tube(
      [[0, 0.305, -0.28], P('t1'), P('t2'), P('t3'), P('t4'), P('t5'), [0, 0.326, -0.73]],
      [0.036, 0.032, 0.03, 0.029, 0.028, 0.026, 0.023],
      [BI.t0, BI.t1, BI.t2, BI.t3, BI.t4, BI.t5],
      { rings: 36, sides: 10, blend: 0.4 },
    ),
  );

  const geo = mergeGeometries(parts, false)!;
  repairNormals(geo);
  parts.forEach((p) => p.dispose());

  const furMaterial = new MeshPhysicalMaterial({
    color: new Color(look.fur),
    roughness: look.roughness,
    metalness: 0,
    sheen: 0.7,
    sheenRoughness: 0.45,
    sheenColor: new Color(look.sheen),
    vertexColors: true,
  });
  const mesh = new SkinnedMesh(geo, furMaterial);
  mesh.frustumCulled = false;
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));

  // 眼睛（随头骨运动；可眨眼、闭眼）
  const eyes: Group[] = [];
  const eyeMat = new MeshStandardMaterial({
    color: new Color(look.eye),
    emissive: new Color(look.eye).multiplyScalar(0.35),
    roughness: 0.15,
    metalness: 0,
  });
  const pupilMat = new MeshStandardMaterial({ color: 0x050505, roughness: 0.1 });
  const eyeGeo = new SphereGeometry(0.0175, 14, 10);
  const pupilGeo = new SphereGeometry(0.0175, 10, 8);
  const headBone = byName.head;
  const hb = P('head');
  for (const side of [1, -1]) {
    const dir = new Vector3(side * 0.47, 0.16, 0.86).normalize();
    const p = new Vector3(dir.x * HEAD_R * 1.04, dir.y * HEAD_R * 0.86, dir.z * HEAD_R * 0.9).add(HEAD_C);
    const eg = new Group();
    eg.position.set(p.x - hb[0], p.y - hb[1], p.z - hb[2]);
    eg.lookAt(eg.position.clone().add(dir));
    const eye = new Mesh(eyeGeo, eyeMat);
    eye.scale.set(1, 1.05, 0.55);
    const pupil = new Mesh(pupilGeo, pupilMat);
    pupil.scale.set(0.32, 0.95, 0.4);
    pupil.position.z = 0.0062;
    eg.add(eye, pupil);
    headBone.add(eg);
    eyes.push(eg);
  }

  const group = new Group();
  group.add(mesh);
  return { group, mesh, bones, eyes, furMaterial };
}
