import { BufferAttribute, Vector3, type BufferGeometry, type Object3D, type Mesh } from 'three';

const _n = new Vector3();
const _c = new Vector3();
const _p = new Vector3();

/**
 * 修复零长度 / 非有限法线：退化三角形（重复点、半径为 0 的封口环）会产生长度为 0 的法线，
 * 在着色器中 normalize 后成为 NaN，经 Bloom 扩散会让整帧变黑。
 * 用“顶点相对几何中心的方向”作为后备法线。返回修复数量。
 */
export function repairNormals(g: BufferGeometry) {
  const n = g.attributes.normal as BufferAttribute | undefined;
  const pos = g.attributes.position as BufferAttribute | undefined;
  if (!n || !pos) return 0;
  g.computeBoundingBox();
  g.boundingBox!.getCenter(_c);
  let fixed = 0;
  for (let i = 0; i < n.count; i++) {
    _n.set(n.getX(i), n.getY(i), n.getZ(i));
    const l = _n.length();
    if (l > 1e-6 && isFinite(l)) continue;
    _p.set(pos.getX(i), pos.getY(i), pos.getZ(i)).sub(_c);
    if (_p.lengthSq() < 1e-12) _p.set(0, 1, 0);
    _p.normalize();
    n.setXYZ(i, _p.x, _p.y, _p.z);
    fixed++;
  }
  if (fixed) n.needsUpdate = true;
  return fixed;
}

/** 遍历场景中所有网格并修复法线 */
export function repairSceneNormals(root: Object3D) {
  let total = 0;
  const seen = new Set<BufferGeometry>();
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || !m.geometry || seen.has(m.geometry)) return;
    seen.add(m.geometry);
    total += repairNormals(m.geometry);
  });
  return total;
}
