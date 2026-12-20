import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  Points,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import { rng } from '../core/math';
import type { SeasonParams } from '../seasons/SeasonPresets';

/** 深黑宇宙背景：克制的星尘 + 极暗银河带 */
export class Environment {
  readonly group = new Group();
  private starMat: ShaderMaterial;
  private skyMat: ShaderMaterial;

  constructor(starCount: number, seed: number) {
    const rand = rng(seed + 99);
    const pos = new Float32Array(starCount * 3);
    const attr = new Float32Array(starCount * 2);
    for (let i = 0; i < starCount; i++) {
      // 偏向银河带分布
      let x = rand() * 2 - 1;
      let y = rand() * 2 - 1;
      let z = rand() * 2 - 1;
      const l = Math.hypot(x, y, z) || 1;
      x /= l;
      y /= l;
      z /= l;
      if (rand() < 0.45) {
        const band = (y - x * 0.45) * 0.35;
        y = y * 0.25 + band;
        const l2 = Math.hypot(x, y, z) || 1;
        x /= l2;
        y /= l2;
        z /= l2;
      }
      const r = 160 + rand() * 40;
      pos.set([x * r, y * r, z * r], i * 3);
      attr[i * 2] = Math.pow(rand(), 3.2); // 亮度
      attr[i * 2 + 1] = rand(); // 闪烁相位
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aStar', new BufferAttribute(attr, 2));
    this.starMat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uIntensity: { value: 1 }, uPixelRatio: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec2 aStar;
        uniform float uTime; uniform float uIntensity; uniform float uPixelRatio;
        varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.75 + 0.25*sin(uTime*(0.6 + aStar.y*1.7) + aStar.y*40.0);
          vA = (0.12 + aStar.x*0.88) * tw * uIntensity;
          gl_PointSize = (0.9 + aStar.x*2.4) * uPixelRatio;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * vA * a, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const stars = new Points(g, this.starMat);
    stars.frustumCulled = false;
    this.group.add(stars);

    this.skyMat = new ShaderMaterial({
      uniforms: { uTint: { value: new Color('#8fa6c8') }, uIntensity: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTint; uniform float uIntensity;
        varying vec3 vDir;
        float h(vec3 p){ p = fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
          return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float fbm(vec3 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*n3(p); p*=2.1; a*=0.5;} return s; }
        void main(){
          vec3 d = normalize(vDir);
          float bx = (d.y - d.x*0.45)*3.2;
          float band = exp(-bx*bx);
          float cloud = fbm(d*4.0 + 3.0);
          float dust = smoothstep(0.35, 0.8, cloud) * band;
          float lane = smoothstep(0.55, 0.7, fbm(d*7.0 + 11.0)) * band;
          vec3 col = uTint * (dust*0.05 + band*0.012) - lane*0.02;
          gl_FragColor = vec4(max(col, 0.0) * uIntensity, 1.0);
        }`,
      side: BackSide,
      depthWrite: false,
    });
    const sky = new Mesh(new SphereGeometry(240, 48, 24), this.skyMat);
    sky.renderOrder = -10;
    this.group.add(sky);
  }

  setPixelRatio(pr: number) {
    this.starMat.uniforms.uPixelRatio.value = pr;
  }

  update(p: SeasonParams, time: number) {
    this.starMat.uniforms.uTime.value = time;
    this.starMat.uniforms.uIntensity.value = p.starIntensity;
    (this.skyMat.uniforms.uTint.value as Color).copy(p.nebulaTint);
    this.skyMat.uniforms.uIntensity.value = p.starIntensity;
  }
}
