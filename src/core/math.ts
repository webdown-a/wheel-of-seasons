export const TAU = Math.PI * 2;

export const mod = (n: number, m: number) => ((n % m) + m) % m;
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
/** 把角度差折回 (-π, π] —— 用于指针拖动的 angle unwrapping */
export const wrapAngle = (a: number) => {
  let r = mod(a + Math.PI, TAU) - Math.PI;
  if (r <= -Math.PI) r += TAU;
  return r;
};
/** 帧率无关的指数趋近 */
export const damp = (a: number, b: number, lambda: number, dt: number) =>
  lerp(a, b, 1 - Math.exp(-lambda * dt));

/** 稳定随机数（mulberry32） */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 与 GLSL 中 handHalfWidth 完全一致的指针半宽轮廓（几何与解析阴影共用） */
export function handHalfWidth(s: number, length: number) {
  const leafStart = length * 0.735;
  if (s < leafStart) return 0.03 + 0.008 * (s / leafStart);
  const u = clamp((s - leafStart) / (length - leafStart), 0, 1);
  return 0.038 * (1 - u) + 0.15 * Math.sin(Math.PI * Math.pow(u, 0.72));
}
