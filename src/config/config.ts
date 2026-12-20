/**
 * 全局可调参数。标注为“默认值”的都可以在这里改，或用 URL 参数临时覆盖：
 *   ?duration=30    每圈（每季）秒数
 *   ?quality=high   画质档位 low | medium | high
 *   ?t=29.5         初始累计时间（秒）
 *   ?speed=2        初始播放速度
 *   ?paused=1       初始暂停
 */
export const CONFIG = {
  seasonDuration: 30, // 秒 / 圈
  seasonsPerCycle: 4,
  transitionRatio: 0.2, // 每季最后 20% 用于过渡
  initialSpeed: 1,
  playbackSpeeds: [0.5, 1, 2, 4],
  islandRadius: 10,
  islandThickness: 0.6,
  grassCount: { low: 20000, medium: 60000, high: 150000 },
  soundEnabled: false,

  // —— 以下为补充设定 ——
  seed: 20261207,
  rimWidth: 0, // 已移除黑色刻度环（仅用于取景留白）
  hubRadius: 1.05,
  hubHeight: 0.98,
  handHeight: 1.12, // 指针离地高度（高于夏季最高草叶与站立猫耳 ≈0.97）
  handLength: 9.5,
  grassMaxHeight: 0.34, // 单根草叶基准高度（再乘季节与个体系数）
  flowerCount: { low: 1400, medium: 3000, high: 5200 },
  groundLeafCount: { low: 900, medium: 1800, high: 3000 },
  snowPool: { low: 1500, medium: 3000, high: 5000 },
  catScale: 1.6,
  catSafeRadius: 8.6, // 猫可活动最大半径
  catHubAvoid: 1.85, // 轴心避让半径
  cuddleSpot: { x: 2.7, z: 3.6 }, // 冬季依偎地点（面向默认镜头）
  camera: {
    fov: 32,
    elevationDeg: 36, // 相对水平面俯角
    widthFill: 0.86, // 圆盘占画面宽度比例（NDC 半宽）
    heightFill: 0.86,
    minPolarDeg: 24,
    maxPolarDeg: 68,
    minDistanceFactor: 0.45,
    maxDistanceFactor: 1.8,
  },
};

export type QualityTier = 'low' | 'medium' | 'high';

export const QUALITY: Record<
  QualityTier,
  { maxDpr: number; bloom: boolean; msaa: number; particleScale: number; stars: number }
> = {
  low: { maxDpr: 1.25, bloom: false, msaa: 0, particleScale: 0.45, stars: 1200 },
  medium: { maxDpr: 1.5, bloom: true, msaa: 2, particleScale: 0.75, stars: 2200 },
  high: { maxDpr: 2, bloom: true, msaa: 4, particleScale: 1, stars: 3200 },
};

export interface RuntimeOptions {
  quality: QualityTier;
  qualityForced: boolean;
  startTime: number;
  startPaused: boolean;
  speed: number;
  reducedMotion: boolean;
  debug: boolean;
}

export function readRuntimeOptions(): RuntimeOptions {
  const q = new URLSearchParams(location.search);
  const dur = parseFloat(q.get('duration') ?? '');
  if (isFinite(dur) && dur > 1) CONFIG.seasonDuration = dur;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const forced = q.get('quality') as QualityTier | null;
  const quality: QualityTier = forced && forced in QUALITY ? forced : detectQuality();
  const t = parseFloat(q.get('t') ?? '');
  const sp = parseFloat(q.get('speed') ?? '');
  return {
    quality,
    qualityForced: !!(forced && forced in QUALITY),
    startTime: isFinite(t) ? t : 0,
    startPaused: q.get('paused') === '1' || reducedMotion,
    speed: isFinite(sp) && sp > 0 ? sp : CONFIG.initialSpeed,
    reducedMotion,
    debug: q.has('debug'),
  };
}

function detectQuality(): QualityTier {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  const cores = navigator.hardwareConcurrency || 4;
  if (coarse && small) return cores >= 8 ? 'medium' : 'low';
  if (cores <= 4) return 'medium';
  return 'high';
}
