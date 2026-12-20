import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
  Vector2,
} from 'three';
import { CONFIG } from '../config/config';
import { COMMON_GLSL, type WorldUniforms } from '../shaders/common';
import type { SeasonParams } from '../seasons/SeasonPresets';

const GROUND_VERT = /* glsl */ `
${COMMON_GLSL}
uniform float uIslandR;
varying vec3 vWorldPos;
varying float vFoot;
varying float vSnowH;
void main(){
  vec3 p = position;
  vec2 muv = mapUV(p.xz);
  float foot = texture2D(uFootMap, muv).r;
  float r = length(p.xz);
  float edge = smoothstep(uIslandR + 0.05, uIslandR - 0.5, r) * smoothstep(uHubRadius - 0.02, uHubRadius + 0.4, r);
  float drift = 0.6 + 0.4*fbm(p.xz*0.35) + 0.15*vnoise(p.xz*2.5);
  float sh = uSnow * 0.1 * drift * edge * (1.0 - foot*0.85);
  sh += uSnow * 0.03 * (vnoise(p.xz*1.7) - 0.5) * edge;
  p.y += sh;
  vSnowH = sh;
  vFoot = foot;
  vWorldPos = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const GROUND_FRAG = /* glsl */ `
${COMMON_GLSL}
uniform vec3 uGroundA;
uniform vec3 uGroundB;
uniform float uIslandR;
varying vec3 vWorldPos;
varying float vFoot;
varying float vSnowH;
void main(){
  vec2 p = vWorldPos.xz;
  float n = fbm(p*0.6);
  float n2 = vnoise(p*7.0);
  vec3 col = mix(uGroundA, uGroundB, smoothstep(0.3, 0.75, n)) * (0.9 + 0.2*n2) * 1.35;
  float snowMask = smoothstep(0.0, 0.25, uSnow*(0.7 + 0.6*fbm(p*0.8)) - vFoot*0.25);
  vec3 snowCol = vec3(0.84, 0.88, 0.94) * (0.92 + 0.08*n2);
  col = mix(col, snowCol, snowMask);
  // 脚印凹陷：更暗、偏蓝
  col *= 1.0 - vFoot * 0.35 * snowMask;

  // 近似法线：积雪起伏
  vec3 N = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
  if (N.y < 0.0) N = -N;
  N = normalize(mix(vec3(0.0,1.0,0.0), N, 0.85));
  vec3 L = normalize(uSunDir);
  float diff = max(dot(N, L), 0.0);
  // 雪面低洼处偏蓝的环境遮蔽
  col *= mix(1.0, mix(0.82, 1.0, smoothstep(0.0, 0.09, vSnowH)), snowMask);
  col = mix(col, col*vec3(0.88, 0.93, 1.05), snowMask*(1.0 - smoothstep(0.02, 0.08, vSnowH)));
  float sh = worldShadow(vWorldPos);
  vec3 hemi = mix(uHemiGround, uHemiSky, 0.85) * uHemiIntensity;
  vec3 lit = col * (hemi*0.8 + uSunColor*uSunIntensity*diff*sh*0.5);
  // 雪面细碎闪光
  float glint = step(0.985, hash12(floor(p*60.0))) * snowMask * sh;
  lit += uSunColor * glint * 0.6;
  float r = length(p);
  lit *= mix(1.0, 0.55, smoothstep(uIslandR - 0.4, uIslandR + 0.05, r));
  gl_FragColor = vec4(lit, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function polarGrid(r0: number, r1: number, rings: number, segs: number) {
  const verts = new Float32Array((rings + 1) * (segs + 1) * 3);
  const idx: number[] = [];
  let k = 0;
  for (let i = 0; i <= rings; i++) {
    const r = r0 + (r1 - r0) * Math.pow(i / rings, 0.9);
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      verts[k++] = Math.cos(a) * r;
      verts[k++] = 0;
      verts[k++] = Math.sin(a) * r;
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * (segs + 1) + j;
      const b = a + segs + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export class Island {
  readonly group = new Group();
  private groundMat: ShaderMaterial;

  constructor(world: WorldUniforms) {
    const R = CONFIG.islandRadius;
    const T = CONFIG.islandThickness;
    this.group.name = 'Island';

    this.groundMat = new ShaderMaterial({
      uniforms: {
        ...world,
        uGroundA: { value: new Color() },
        uGroundB: { value: new Color() },
        uIslandR: { value: R },
      },
      vertexShader: GROUND_VERT,
      fragmentShader: GROUND_FRAG,
    });
    const ground = new Mesh(polarGrid(CONFIG.hubRadius - 0.05, R + 0.06, 110, 320), this.groundMat);
    ground.name = 'Ground';
    this.group.add(ground);

    // 侧壁 + 底部：直接从草地边缘向下，土壤质感（已去掉黑色刻度环）
    const edgeR = R + 0.06;
    const sideMat = new MeshStandardMaterial({ color: new Color('#2a1d12'), roughness: 0.95, metalness: 0, envMapIntensity: 0.2 });
    const side = new Mesh(new CylinderGeometry(edgeR, edgeR - 0.08, T * 0.4, 256, 1, true), sideMat);
    side.position.y = -T * 0.2;
    this.group.add(side);

    const pts: Vector2[] = [];
    const top = -T * 0.4;
    const n = 24;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const r = (edgeR - 0.08) * Math.cos((u * Math.PI) / 2) ** 0.55;
      const y = top - (T * 0.6) * Math.sin((u * Math.PI) / 2) ** 1.6 - u * u * 0.6;
      pts.push(new Vector2(Math.max(r, 0.001), y));
    }
    pts.reverse();
    const underMat = new MeshStandardMaterial({ color: new Color('#160f0a'), roughness: 0.95, metalness: 0, envMapIntensity: 0.2 });
    const under = new Mesh(new LatheGeometry(pts, 128), underMat);
    this.group.add(under);
  }

  update(p: SeasonParams) {
    (this.groundMat.uniforms.uGroundA.value as Color).copy(p.groundA);
    (this.groundMat.uniforms.uGroundB.value as Color).copy(p.groundB);
  }
}
