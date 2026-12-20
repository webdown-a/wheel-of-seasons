import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  NormalBlending,
  Points,
  ShaderMaterial,
} from 'three';

/**
 * CPU 维护的点粒子池：发射率渐变 + 生命周期自然消亡，
 * 季节边界不会瞬间清空。几何与材质只创建一次，每帧复用。
 */
export class PointPool {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  readonly max: number;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly life: Float32Array; // 剩余寿命 <0 表示空闲
  readonly maxLife: Float32Array;
  readonly seed: Float32Array;
  readonly size: Float32Array;
  readonly alpha: Float32Array;
  private acc = 0;
  private cursor = 0;
  alive = 0;

  constructor(max: number, color: Color, additive: boolean, sizeScale: number, glow = 0) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max).fill(-1);
    this.maxLife = new Float32Array(max).fill(1);
    this.seed = new Float32Array(max);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    for (let i = 0; i < max; i++) this.seed[i] = Math.random();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('aSize', new BufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new BufferAttribute(this.alpha, 1));
    const mat = new ShaderMaterial({
      uniforms: {
        uColor: { value: color },
        uScale: { value: sizeScale },
        uPixelRatio: { value: 1 },
        uGlow: { value: glow },
        uLight: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute float aSize; attribute float aAlpha;
        uniform float uScale; uniform float uPixelRatio;
        varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uScale * uPixelRatio * (300.0 / -mv.z);
          vA = aAlpha;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uGlow; uniform float uLight;
        varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float core = smoothstep(1.0, 0.35, d);
          float halo = exp(-d*d*3.0) * uGlow;
          float a = (core + halo) * vA;
          if (a < 0.003) discard;
          gl_FragColor = vec4(uColor * uLight * (1.0 + uGlow*2.0*core), a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
    });
    this.points = new Points(g, mat);
    this.points.frustumCulled = false;
  }

  setPixelRatio(pr: number) {
    this.points.material.uniforms.uPixelRatio.value = pr;
  }

  /** 按速率发射，返回本帧新粒子的索引 */
  emit(rate: number, dt: number, init: (i: number) => void) {
    this.acc += rate * dt;
    let n = Math.floor(this.acc);
    this.acc -= n;
    while (n-- > 0) {
      // 寻找空槽
      let found = -1;
      for (let k = 0; k < this.max; k++) {
        const i = (this.cursor + k) % this.max;
        if (this.life[i] < 0) {
          found = i;
          break;
        }
      }
      if (found < 0) return;
      this.cursor = (found + 1) % this.max;
      init(found);
    }
  }

  commit() {
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
  }

  clear() {
    this.life.fill(-1);
    this.alpha.fill(0);
    this.commit();
  }
}
