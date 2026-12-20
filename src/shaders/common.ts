import { Color, Texture, Vector2, Vector3, Vector4 } from 'three';

/**
 * 所有自定义材质共享同一组 uniform 对象：每帧只写一次，
 * 草地 / 地面 / 花 / 落叶同时生效。
 */
export function createWorldUniforms() {
  return {
    uTime: { value: 0 },
    uSunDir: { value: new Vector3(0, 1, 0) },
    uSunColor: { value: new Color(1, 1, 1) },
    uSunIntensity: { value: 3 },
    uHemiSky: { value: new Color() },
    uHemiGround: { value: new Color() },
    uHemiIntensity: { value: 0.6 },
    uWindDir: { value: new Vector2(0.8, 0.6).normalize() },
    uWind: { value: 0.5 },
    uWindSpeed: { value: 1 },
    uWindPhase: { value: 0 },
    uJitter: { value: 1 },
    uNormalSway: { value: 1 },
    uHandAngle: { value: 0 },
    uHandHeight: { value: 0.8 },
    uHandLength: { value: 9.5 },
    uHandBlur: { value: 0 },
    uHubRadius: { value: 1 },
    uHubHeight: { value: 0.7 },
    uCatA: { value: new Vector4(100, 100, 0, 0.25) }, // x z heading bodyHeight
    uCatB: { value: new Vector4(100, 100, 0, 0.25) },
    uCatShapeA: { value: new Vector4(0.34, 0.12, 0.5, 0) }, // halfLen halfWid strength pressRadius
    uCatShapeB: { value: new Vector4(0.34, 0.12, 0.5, 0) },
    uPressMap: { value: null as Texture | null },
    uFootMap: { value: null as Texture | null },
    uMapExtent: { value: 11 },
    uSnow: { value: 0 },
    uReducedMotion: { value: 0 },
  };
}
export type WorldUniforms = ReturnType<typeof createWorldUniforms>;

export const COMMON_GLSL = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uHemiSky;
uniform vec3 uHemiGround;
uniform float uHemiIntensity;
uniform vec2 uWindDir;
uniform float uWind;
uniform float uWindSpeed;
uniform float uWindPhase;
uniform float uJitter;
uniform float uNormalSway;
uniform float uHandAngle;
uniform float uHandHeight;
uniform float uHandLength;
uniform float uHubRadius;
uniform float uHubHeight;
uniform vec4 uCatA;
uniform vec4 uCatB;
uniform vec4 uCatShapeA;
uniform vec4 uCatShapeB;
uniform sampler2D uPressMap;
uniform sampler2D uFootMap;
uniform float uMapExtent;
uniform float uSnow;

float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p){
  float a = 0.5, s = 0.0;
  for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= 0.5; }
  return s;
}
vec2 mapUV(vec2 xz){ return xz / (2.0*uMapExtent) + 0.5; }

// 多尺度风场：返回草尖水平位移（世界单位，未乘高度）
vec2 windAt(vec2 p, float phase){
  float t = uWindPhase;
  vec2 d = uWindDir;
  vec2 perp = vec2(-d.y, d.x);
  float along = dot(p, d);
  // 大尺度草浪：沿风向推进的阵风带
  float wave = sin(along*0.32 - t*1.1 + vnoise(p*0.08)*3.0)*0.5 + 0.5;
  float gust = fbm(p*0.11 - d*t*0.35);
  float big = mix(0.35, 1.0, wave) * (0.45 + 0.75*gust);
  // 中小尺度抖动：以空间连续为主（相邻草叶同向摆动），个体随机相位只占小部分，
  // 避免细草叶在像素级上来回跳动造成闪烁
  float mid = sin(dot(p, perp)*0.9 + t*1.6 + phase*0.8)*0.5;
  float small = sin(t*2.2 + phase*6.2831 + p.x*1.3)*0.5;
  vec2 disp = d * big * uWind + perp * (mid*0.22 + small*0.05) * uJitter * uWind * (0.4 + 0.6*gust);
  return disp;
}

float handHalfWidth(float s){
  float L = uHandLength;
  float leafStart = L*0.735;
  if (s < leafStart) return 0.03 + 0.008*(s/leafStart);
  float u = clamp((s-leafStart)/(L-leafStart), 0.0, 1.0);
  return 0.038*(1.0-u) + 0.15*sin(3.14159265*pow(u, 0.72));
}

float segDist(vec2 p, vec2 a, vec2 b){
  vec2 pa = p-a, ba = b-a;
  float h = clamp(dot(pa,ba)/max(dot(ba,ba),1e-5), 0.0, 1.0);
  return length(pa - ba*h);
}

float catShadow(vec3 p, vec4 cat, vec4 shape, vec2 toSun){
  vec2 q = p.xz + toSun * max(cat.w - p.y, 0.0) - cat.xy;
  vec2 f = vec2(sin(cat.z), cos(cat.z));
  vec2 r = vec2(dot(q, f), dot(q, vec2(-f.y, f.x)));
  float e = length(r / shape.xy);
  float sh = (1.0 - smoothstep(0.55, 1.35, e)) * shape.z;
  // 贴地接触阴影
  vec2 q2 = p.xz - cat.xy;
  vec2 r2 = vec2(dot(q2, f), dot(q2, vec2(-f.y, f.x)));
  float e2 = length(r2 / (shape.xy*vec2(0.9, 1.15)));
  sh = max(sh, (1.0 - smoothstep(0.3, 1.1, e2)) * 0.45 * (1.0 - smoothstep(0.0, 0.35, p.y)));
  return sh;
}

// 解析软阴影：指针、轴心、双猫。返回受光比例 [0,1]
float worldShadow(vec3 p){
  vec2 toSun = uSunDir.xz / max(uSunDir.y, 0.18);
  float lit = 1.0;
  // 指针
  float dh = uHandHeight - p.y;
  if (dh > 0.0){
    vec2 q = p.xz + toSun * dh;
    vec2 d = vec2(sin(uHandAngle), -cos(uHandAngle));
    float s = dot(q, d);
    float l = abs(q.x*d.y - q.y*d.x);
    float w = handHalfWidth(s);
    float soft = 0.012 + 0.05*dh;
    float inside = (1.0 - smoothstep(w - soft, w + soft, l))
                 * smoothstep(-0.05, 0.25, s) * (1.0 - smoothstep(uHandLength - 0.15, uHandLength + 0.05, s));
    lit *= 1.0 - inside * 0.62;
  }
  // 轴心圆柱
  float hh = uHubHeight - p.y;
  if (hh > 0.0){
    float d = segDist(vec2(0.0), p.xz, p.xz + toSun * hh);
    lit *= 1.0 - (1.0 - smoothstep(uHubRadius - 0.05, uHubRadius + 0.12 + 0.05*hh, d)) * 0.7;
  }
  lit *= 1.0 - catShadow(p, uCatA, uCatShapeA, toSun);
  lit *= 1.0 - catShadow(p, uCatB, uCatShapeB, toSun);
  return lit;
}
`;
