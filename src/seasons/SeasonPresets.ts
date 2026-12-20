import { Color } from 'three';

/** 所有可被季节插值的参数（数值线性插值，颜色在线性色彩空间插值） */
export interface SeasonParams {
  // 草地
  grassHeight: number;
  grassDensity: number;
  grassDry: number; // 枯黄草叶比例
  grassFlatten: number; // 倒伏 / 弯曲
  grassBase: Color;
  grassTip: Color;
  grassVar: Color;
  dryBase: Color;
  dryTip: Color;
  translucency: number;
  // 地面
  groundA: Color;
  groundB: Color;
  snow: number;
  leafCover: number;
  flowerAmount: number;
  flowerYellow: number; // 黄色花比例
  // 风
  windStrength: number;
  windSpeed: number;
  // 光
  sunColor: Color;
  sunIntensity: number;
  sunElevation: number; // 度
  sunAzimuth: number; // 度，0 = +Z（镜头方向），180 = 岛屿背后
  hemiSky: Color;
  hemiGround: Color;
  hemiIntensity: number;
  fillIntensity: number;
  exposure: number;
  envIntensity: number;
  starIntensity: number;
  nebulaTint: Color;
  // 粒子（个 / 秒）
  petalRate: number;
  leafRate: number;
  snowRate: number;
  fireflyRate: number;
  dustRate: number;
  // 猫咪行为权重
  wIdle: number;
  wWalk: number;
  wRun: number;
  wPlay: number;
  wSit: number;
  wSleep: number;
  wGroom: number;
  wStretch: number;
  wTogether: number; // 倾向靠近同伴
  // 环境音
  aBirds: number;
  aInsects: number;
  aRustle: number;
  aWind: number;
  aCold: number;
}

export interface SeasonPreset {
  id: string;
  en: string;
  zh: string;
  motto: string;
  accent: string; // UI 色
  /** 季节内演变：在 [0, evolveEnd] 内从 base 渐变到 late */
  evolveEnd: number;
  base: SeasonParams;
  late: Partial<SeasonParams>;
}

const c = (hex: string) => new Color(hex);

const SPRING: SeasonPreset = {
  id: 'spring',
  en: 'SPRING',
  zh: '春',
  motto: '万物复苏',
  accent: '#9ccc65',
  evolveEnd: 0.6,
  base: {
    grassHeight: 0.42,
    grassDensity: 0.62,
    grassDry: 0.18,
    grassFlatten: 0.32,
    grassBase: c('#2c4d16'),
    grassTip: c('#9fd255'),
    grassVar: c('#6aa634'),
    dryBase: c('#6b6236'),
    dryTip: c('#b9ac78'),
    translucency: 0.9,
    groundA: c('#2a2614'),
    groundB: c('#3d4a1c'),
    snow: 0.42,
    leafCover: 0.3,
    flowerAmount: 0.0,
    flowerYellow: 0.45,
    windStrength: 0.32,
    windSpeed: 0.9,
    sunColor: c('#ffe6c4'),
    sunIntensity: 2.7,
    sunElevation: 36,
    sunAzimuth: 208,
    hemiSky: c('#aac4df'),
    hemiGround: c('#384426'),
    hemiIntensity: 0.75,
    fillIntensity: 0.55,
    exposure: 1.0,
    envIntensity: 0.55,
    starIntensity: 1.0,
    nebulaTint: c('#8fa6c8'),
    petalRate: 0,
    leafRate: 0,
    snowRate: 8,
    fireflyRate: 0,
    dustRate: 5,
    wIdle: 1.4,
    wWalk: 3,
    wRun: 1.4,
    wPlay: 2.6,
    wSit: 1.2,
    wSleep: 0.2,
    wGroom: 0.8,
    wStretch: 1.0,
    wTogether: 0.6,
    aBirds: 1,
    aInsects: 0,
    aRustle: 0,
    aWind: 0.45,
    aCold: 0.15,
  },
  late: {
    grassHeight: 0.92,
    grassDensity: 1.0,
    grassDry: 0.0,
    grassFlatten: 0.12,
    grassBase: c('#2f5a17'),
    grassTip: c('#a6dc5c'),
    snow: 0,
    leafCover: 0,
    flowerAmount: 0.92,
    petalRate: 14,
    snowRate: 0,
    dustRate: 8,
    aCold: 0,
  },
};

const SUMMER: SeasonPreset = {
  id: 'summer',
  en: 'SUMMER',
  zh: '夏',
  motto: '生机盎然',
  accent: '#4caf50',
  evolveEnd: 0.7,
  base: {
    grassHeight: 1.08,
    grassDensity: 1.0,
    grassDry: 0.02,
    grassFlatten: 0.1,
    grassBase: c('#173f10'),
    grassTip: c('#6fb23c'),
    grassVar: c('#3b7a22'),
    dryBase: c('#6b6236'),
    dryTip: c('#c9b56a'),
    translucency: 1.15,
    groundA: c('#1b2a10'),
    groundB: c('#2a3c16'),
    snow: 0,
    leafCover: 0,
    flowerAmount: 0.5,
    flowerYellow: 0.15,
    windStrength: 0.55,
    windSpeed: 1.05,
    sunColor: c('#fff3dc'),
    sunIntensity: 3.4,
    sunElevation: 50,
    sunAzimuth: 196,
    hemiSky: c('#9dbde6'),
    hemiGround: c('#2a3c18'),
    hemiIntensity: 0.62,
    fillIntensity: 0.5,
    exposure: 1.0,
    envIntensity: 0.6,
    starIntensity: 0.9,
    nebulaTint: c('#90a8d0'),
    petalRate: 3,
    leafRate: 0,
    snowRate: 0,
    fireflyRate: 3,
    dustRate: 12,
    wIdle: 1,
    wWalk: 1.8,
    wRun: 2.6,
    wPlay: 3,
    wSit: 1,
    wSleep: 1.5,
    wGroom: 1.5,
    wStretch: 0.6,
    wTogether: 0.5,
    aBirds: 0.25,
    aInsects: 1,
    aRustle: 0,
    aWind: 0.6,
    aCold: 0,
  },
  late: {
    grassHeight: 1.18,
    grassDry: 0.14,
    grassTip: c('#8db640'),
    flowerAmount: 0.38,
    flowerYellow: 0.35,
    petalRate: 0,
    fireflyRate: 9,
    sunColor: c('#ffe9c4'),
  },
};

const AUTUMN: SeasonPreset = {
  id: 'autumn',
  en: 'AUTUMN',
  zh: '秋',
  motto: '落叶知时',
  accent: '#d6a23a',
  evolveEnd: 0.75,
  base: {
    grassHeight: 1.08,
    grassDensity: 1.0,
    grassDry: 0.3,
    grassFlatten: 0.16,
    grassBase: c('#3f4a17'),
    grassTip: c('#b2a43c'),
    grassVar: c('#8a6c22'),
    dryBase: c('#584324'),
    dryTip: c('#c9a866'),
    translucency: 1.35,
    groundA: c('#2e2010'),
    groundB: c('#4a3214'),
    snow: 0,
    leafCover: 0.15,
    flowerAmount: 0.12,
    flowerYellow: 0.8,
    windStrength: 0.5,
    windSpeed: 0.95,
    sunColor: c('#ffcf98'),
    sunIntensity: 2.8,
    sunElevation: 30,
    sunAzimuth: 228,
    hemiSky: c('#c9a67a'),
    hemiGround: c('#3a2610'),
    hemiIntensity: 0.6,
    fillIntensity: 0.5,
    exposure: 1.04,
    envIntensity: 0.6,
    starIntensity: 0.95,
    nebulaTint: c('#c0a080'),
    petalRate: 0,
    leafRate: 7,
    snowRate: 0,
    fireflyRate: 2,
    dustRate: 7,
    wIdle: 1.4,
    wWalk: 3,
    wRun: 0.8,
    wPlay: 2.2,
    wSit: 2.4,
    wSleep: 0.8,
    wGroom: 1,
    wStretch: 0.5,
    wTogether: 1.6,
    aBirds: 0.1,
    aInsects: 0.25,
    aRustle: 1,
    aWind: 0.7,
    aCold: 0.1,
  },
  late: {
    grassHeight: 0.85,
    grassDensity: 0.9,
    grassDry: 0.78,
    grassFlatten: 0.3,
    grassBase: c('#4a4a1c'),
    grassTip: c('#b8a454'),
    leafCover: 1.0,
    flowerAmount: 0,
    leafRate: 16,
    fireflyRate: 0,
    sunColor: c('#ffc283'),
    aInsects: 0,
  },
};

const WINTER: SeasonPreset = {
  id: 'winter',
  en: 'WINTER',
  zh: '冬',
  motto: '相依相伴',
  accent: '#dfe8f2',
  evolveEnd: 0.5,
  base: {
    grassHeight: 0.62,
    grassDensity: 0.78,
    grassDry: 0.9,
    grassFlatten: 0.65,
    grassBase: c('#3d3f2a'),
    grassTip: c('#9c9670'),
    grassVar: c('#6f6a48'),
    dryBase: c('#544632'),
    dryTip: c('#a89c80'),
    translucency: 0.45,
    groundA: c('#2c2620'),
    groundB: c('#3a342a'),
    snow: 0.3,
    leafCover: 0.9,
    flowerAmount: 0,
    flowerYellow: 0.5,
    windStrength: 0.26,
    windSpeed: 0.7,
    sunColor: c('#dbe7ff'),
    sunIntensity: 2.1,
    sunElevation: 30,
    sunAzimuth: 168,
    hemiSky: c('#c2d4ee'),
    hemiGround: c('#7d8aa0'),
    hemiIntensity: 0.95,
    fillIntensity: 0.6,
    exposure: 0.9,
    envIntensity: 0.7,
    starIntensity: 1.3,
    nebulaTint: c('#a8c0e8'),
    petalRate: 0,
    leafRate: 3,
    snowRate: 70,
    fireflyRate: 0,
    dustRate: 2,
    wIdle: 1.4,
    wWalk: 1.2,
    wRun: 0.2,
    wPlay: 0.3,
    wSit: 2,
    wSleep: 2,
    wGroom: 0.8,
    wStretch: 0.3,
    wTogether: 2.4,
    aBirds: 0,
    aInsects: 0,
    aRustle: 0.2,
    aWind: 0.5,
    aCold: 1,
  },
  late: {
    grassHeight: 0.5,
    grassDensity: 0.55,
    grassFlatten: 0.7,
    snow: 0.92,
    leafCover: 0.9,
    leafRate: 0,
    snowRate: 170,
    aRustle: 0,
  },
};

export const SEASON_PRESETS: SeasonPreset[] = [SPRING, SUMMER, AUTUMN, WINTER];
