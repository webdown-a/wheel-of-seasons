import {
  HalfFloatType,
  LinearFilter,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

/**
 * 轻量时间抗锯齿（无重投影 TAA）：
 * 当前帧与历史帧混合，历史帧颜色先夹取到当前帧 3×3 邻域的最小/最大范围内，
 * 既能抑制细草叶在风中的像素级亮暗交替，又能避免运动物体拖影。
 * 在 HDR 线性空间（Bloom 之前）工作。
 */
export class TemporalPass extends Pass {
  private history: WebGLRenderTarget;
  private blendMat: ShaderMaterial;
  private copyMat: ShaderMaterial;
  private quad: FullScreenQuad;
  private valid = false;
  feedback = 0.72;
  /** 0 = 镜头静止，1 = 镜头明显运动（由外部按相机变化量设置） */
  motion = 0;

  constructor(width: number, height: number) {
    super();
    this.history = new WebGLRenderTarget(width, height, {
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    });
    this.blendMat = new ShaderMaterial({
      uniforms: {
        tCurrent: { value: null },
        tHistory: { value: null },
        uTexel: { value: new Vector2(1 / width, 1 / height) },
        uFeedback: { value: this.feedback },
      },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tCurrent;
        uniform sampler2D tHistory;
        uniform vec2 uTexel;
        uniform float uFeedback;
        varying vec2 vUv;
        // 在近似感知空间里做邻域夹取，避免高亮像素主导
        vec3 toP(vec3 c){ return c / (1.0 + max(max(c.r, c.g), c.b)); }
        vec3 fromP(vec3 c){ return c / max(1.0 - max(max(c.r, c.g), c.b), 1e-4); }
        // 防护：任何 NaN / Inf 像素在进入 Bloom 前被替换，避免扩散成整帧黑屏
        vec3 safe(vec3 c){
          if (any(isnan(c)) || any(isinf(c))) return vec3(0.0);
          return min(c, vec3(64.0));
        }
        void main(){
          vec3 cur = safe(texture2D(tCurrent, vUv).rgb);
          vec3 c = toP(cur);
          vec3 mn = c, mx = c, m1 = c, m2 = c*c;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            if (x == 0 && y == 0) continue;
            vec3 s = toP(safe(texture2D(tCurrent, vUv + vec2(float(x), float(y)) * uTexel).rgb));
            mn = min(mn, s); mx = max(mx, s);
            m1 += s; m2 += s*s;
          }
          // 方差裁剪：比纯 min/max 更紧，进一步减少拖影
          m1 /= 9.0; m2 /= 9.0;
          vec3 sigma = sqrt(max(m2 - m1*m1, 0.0));
          vec3 lo = max(mn, m1 - 1.25*sigma);
          vec3 hi = min(mx, m1 + 1.25*sigma);
          vec3 h = clamp(toP(safe(texture2D(tHistory, vUv).rgb)), lo, hi);
          vec3 outc = mix(c, h, uFeedback);
          gl_FragColor = vec4(fromP(outc), 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.copyMat = new ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.blendMat);
  }

  /** 镜头跳变、季节跳转、尺寸变化时调用，丢弃历史 */
  reset() {
    this.valid = false;
  }

  setSize(width: number, height: number) {
    this.history.setSize(width, height);
    this.blendMat.uniforms.uTexel.value.set(1 / width, 1 / height);
    this.valid = false;
  }

  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
    const u = this.blendMat.uniforms;
    u.tCurrent.value = readBuffer.texture;
    u.tHistory.value = this.history.texture;
    // 镜头运动时没有重投影，历史帧会错位产生拖影：按运动量减弱乃至停用历史混合
    u.uFeedback.value = this.valid ? this.feedback * (1 - this.motion) : 0;
    this.quad.material = this.blendMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
    // 输出写回历史
    this.copyMat.uniforms.tDiffuse.value = writeBuffer.texture;
    this.quad.material = this.copyMat;
    renderer.setRenderTarget(this.history);
    this.quad.render(renderer);
    this.valid = true;
  }

  dispose() {
    this.history.dispose();
    this.blendMat.dispose();
    this.copyMat.dispose();
    this.quad.dispose();
  }
}
