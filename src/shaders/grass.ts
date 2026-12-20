import { COMMON_GLSL } from './common';

export const GRASS_VERT = /* glsl */ `
${COMMON_GLSL}
attribute vec2 aBlade;      // x: t(0 根 → 1 尖) y: side(-1..1)
attribute vec3 aOffset;     // x z yaw
attribute vec4 aShape;      // 高度系数 宽度系数 自然弯曲 边缘系数
attribute vec4 aRand;       // 色差 相位 密度阈值 枯黄阈值

uniform float uHeight;
uniform float uDensity;
uniform float uDry;
uniform float uFlatten;
uniform float uBladeHeight;
uniform float uBladeWidth;
uniform float uViewportH;
uniform float uMinPx;
varying float vCover;

varying float vT;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec4 vRand;
varying float vDry;
varying float vPress;
varying float vFoot;

void main(){
  float t = aBlade.x;
  float side = aBlade.y;
  vec2 base = aOffset.xy;

  // 稳定阈值控制生长 / 枯萎，季节切换不重排草叶
  float grow = smoothstep(aRand.z - 0.14, aRand.z + 0.02, uDensity);
  float dry = smoothstep(aRand.w - 0.1, aRand.w + 0.02, uDry);

  vec2 muv = mapUV(base);
  float press = smoothstep(0.05, 0.9, texture2D(uPressMap, muv).r);
  vFoot = texture2D(uFootMap, muv).r;
  vPress = press;

  float h = uBladeHeight * aShape.x * uHeight * grow * mix(1.0, 0.8, dry) * (1.0 - 0.62*press) * aShape.w;
  float width = uBladeWidth * aShape.y * (1.0 - pow(t, 1.5)*0.92) * mix(0.35, 1.0, grow);
  // 最小像素宽度：草叶在屏幕上过细时加宽，并按覆盖率降低反差（抑制细碎闪烁）
  vec4 baseClip = projectionMatrix * viewMatrix * vec4(base.x, 0.0, base.y, 1.0);
  float pxPerUnit = projectionMatrix[1][1] * 0.5 * uViewportH / max(baseClip.w, 0.001);
  float bladePx = uBladeWidth * aShape.y * mix(0.35, 1.0, grow) * pxPerUnit;
  float widen = max(1.0, uMinPx / max(bladePx, 0.01));
  width *= widen;
  vCover = 1.0 / widen;

  // 自然弯曲（随枯萎、积雪、被压程度增加）
  float bend = aShape.z + uFlatten*0.9 + dry*0.18 + press*1.15;
  float a = bend * t * t * 1.2;
  vec3 local = vec3(side * width * 0.5, t*h*cos(a), t*h*sin(a));
  vec3 nrm = normalize(vec3(side*0.55, -sin(a), cos(a)));

  float cy = cos(aOffset.z), sy = sin(aOffset.z);
  mat2 rot = mat2(cy, -sy, sy, cy);
  local.xz = rot * local.xz;
  nrm.xz = rot * nrm.xz;

  vec3 pos = vec3(base.x, 0.0, base.y) + local;

  // 风
  float tt = t*t;
  vec2 w = windAt(base, aRand.y) * (1.0 - dry*0.3);
  vec2 disp = w * tt * h * 1.25;

  // 猫咪实时推开
  vec2 dA = base - uCatA.xy;
  float rA = max(uCatShapeA.w, 0.02);
  float fA = (1.0 - smoothstep(rA*0.35, rA, length(dA))) * step(0.03, uCatShapeA.w);
  vec2 dB = base - uCatB.xy;
  float rB = max(uCatShapeB.w, 0.02);
  float fB = (1.0 - smoothstep(rB*0.35, rB, length(dB))) * step(0.03, uCatShapeB.w);
  disp += (normalize(dA + 1e-4) * fA + normalize(dB + 1e-4) * fB) * t * h * 0.9;

  // 指针掠过：草尖轻微扰动（仅在刚扫过的一侧衰减振荡）
  vec2 hd = vec2(sin(uHandAngle), -cos(uHandAngle));
  float hs = dot(base, hd);
  float hl = base.x*hd.y - base.y*hd.x;  // >0 表示已被扫过一侧
  float behind = clamp(hl, 0.0, 3.0);
  float near = exp(-abs(hl)*2.2) * step(0.8, hs) * step(hs, uHandLength + 0.2);
  float reach = smoothstep(0.35, 0.8, h / max(uHandHeight, 0.01));
  float rustle = near * (0.35 + reach) * exp(-behind*1.5) * sin(uTime*6.0 + aRand.y*2.0 - behind*5.0);
  disp += vec2(-hd.y, hd.x) * rustle * 0.045 * tt;

  pos.xz += disp;
  pos.y -= dot(disp, disp) * 0.35 * t;
  nrm.xz += disp * 1.3 * t * uNormalSway;
  nrm = normalize(mix(nrm, vec3(0.0,1.0,0.0), 0.18));

  vT = t;
  vNormal = nrm;
  vWorldPos = pos;
  vRand = aRand;
  vDry = dry;
  gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
}
`;

export const GRASS_FRAG = /* glsl */ `
${COMMON_GLSL}
uniform vec3 uBaseColor;
uniform vec3 uTipColor;
uniform vec3 uVarColor;
uniform vec3 uDryBase;
uniform vec3 uDryTip;
uniform float uTranslucency;

varying float vT;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec4 vRand;
varying float vDry;
varying float vPress;
varying float vFoot;
varying float vCover;
uniform float uColorVar;

void main(){
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  float g = pow(clamp(vT, 0.0, 1.0), 1.15);
  vec3 col = mix(uBaseColor, uTipColor, g);
  col = mix(col, uVarColor * mix(0.85, 1.08, vRand.y), vRand.x * 0.45 * uColorVar);
  col *= 1.0 + (vRand.x - 0.5) * 0.22 * uColorVar;
  vec3 dryCol = mix(uDryBase, uDryTip, g) * (1.0 + (vRand.y - 0.5) * 0.18 * uColorVar);
  col = mix(col, dryCol, vDry);
  // 被加宽的细草叶：向该处整片草的平均色靠拢，保持整体亮度、去掉像素级反差
  vec3 meanCol = mix(mix(uBaseColor, uTipColor, 0.55), mix(uDryBase, uDryTip, 0.55), vDry);
  col = mix(meanCol, col, clamp(vCover, 0.35, 1.0));

  // 积雪：叶尖与朝上的面先变白，脚印处少雪
  float snowN = vnoise(vWorldPos.xz*3.0)*0.5 + 0.5*vRand.z;
  float snowAmt = uSnow * smoothstep(0.15, 0.85, vT*0.7 + N.y*0.4 + snowN*0.3) * (1.0 - vFoot*0.8);
  snowAmt = clamp(snowAmt*1.15, 0.0, 1.0);
  col = mix(col, vec3(0.86, 0.9, 0.96), snowAmt);

  float sh = worldShadow(vWorldPos);
  float ao = mix(mix(0.75, 0.42, vCover), 1.0, smoothstep(0.0, 0.8, vT)) * (1.0 - vPress*0.2);

  float ndl = dot(N, L);
  float diff = clamp(ndl*0.6 + 0.4, 0.0, 1.0);
  float back = pow(clamp(dot(-V, L)*0.5 + 0.5, 0.0, 1.0), 4.0);
  float trans = back * (0.35 + 0.65*vT) * uTranslucency * (1.0 - snowAmt*0.7);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 16.0) * 0.05 * vT;

  vec3 hemi = mix(uHemiGround, uHemiSky, N.y*0.5 + 0.5) * uHemiIntensity;
  vec3 sun = uSunColor * uSunIntensity;
  vec3 transCol = mix(col, col*vec3(1.15,1.25,0.7), 0.5);
  vec3 lit = col * hemi * ao
           + col * sun * diff * ao * sh * 0.55
           + transCol * sun * trans * sh * 0.5
           + sun * spec * sh;
  gl_FragColor = vec4(lit, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
