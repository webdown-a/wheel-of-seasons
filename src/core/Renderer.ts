import {
  ACESFilmicToneMapping,
  HalfFloatType,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderTarget,
  WebGLRenderer,
  type Camera,
  PerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { QUALITY, type QualityTier } from '../config/config';
import { TemporalPass } from './TemporalPass';

const VignetteShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 q = vUv - 0.5;
      float v = smoothstep(0.9, 0.25, length(q*vec2(1.0, 1.1)));
      c.rgb *= mix(0.55, 1.0, v);
      gl_FragColor = c;
    }`,
};

export class Renderer {
  readonly renderer: WebGLRenderer;
  composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private vignette: ShaderPass | null = null;
  private renderPass: RenderPass | null = null;
  temporal: TemporalPass | null = null;
  tier: QualityTier;

  constructor(
    canvas: HTMLCanvasElement,
    private scene: Scene,
    private camera: Camera,
    tier: QualityTier,
  ) {
    this.tier = tier;
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = false; // 使用解析软阴影

    const pmrem = new PMREMGenerator(this.renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.applyTier(tier);
  }

  applyTier(tier: QualityTier) {
    this.tier = tier;
    const q = QUALITY[tier];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.maxDpr));
    this.composer?.renderTarget1.dispose();
    this.composer?.renderTarget2.dispose();
    this.composer = null;
    this.bloom?.dispose();
    this.bloom = null;
    this.temporal?.dispose();
    this.temporal = null;
    // 所有档位都走后期链：时间抗锯齿是抑制细草闪烁的关键；Bloom 仅中高档
    const size = this.renderer.getDrawingBufferSize(new Vector2());
    const rt = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: q.msaa });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.temporal = new TemporalPass(size.x, size.y);
    this.composer.addPass(this.temporal);
    if (q.bloom) {
      this.bloom = new UnrealBloomPass(new Vector2(size.x, size.y), 0.3, 0.45, 3.2);
      this.composer.addPass(this.bloom);
    }
    this.composer.addPass(new OutputPass());
    this.vignette = new ShaderPass(VignetteShader);
    this.composer.addPass(this.vignette);
    this.resize();
  }

  get pixelRatio() {
    return this.renderer.getPixelRatio();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
  }

  setExposure(e: number) {
    this.renderer.toneMappingExposure = e;
  }

  private prevCamPos = new Vector3();
  private prevCamQuat = new Quaternion();
  private camMotion = 0;

  /** 计算本帧镜头变化量，驱动时间抗锯齿的历史权重 */
  private updateCameraMotion() {
    const cam = this.camera as PerspectiveCamera;
    const dPos = cam.position.distanceTo(this.prevCamPos) / Math.max(cam.position.length(), 1);
    const dRot = 2 * Math.acos(Math.min(1, Math.abs(cam.quaternion.dot(this.prevCamQuat))));
    this.prevCamPos.copy(cam.position);
    this.prevCamQuat.copy(cam.quaternion);
    const m = dRot + dPos;
    // 立即响应运动，静止后约 0.3 秒平滑恢复
    const target = Math.min(1, Math.max(0, (m - 0.00015) / 0.0015));
    this.camMotion = target > this.camMotion ? target : this.camMotion * 0.88;
    if (this.temporal) this.temporal.motion = this.camMotion;
  }

  render(time: number) {
    this.updateCameraMotion();
    if (this.composer) {
      if (this.vignette) this.vignette.uniforms.uTime.value = time % 10;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this.composer?.renderTarget1.dispose();
    this.composer?.renderTarget2.dispose();
    this.bloom?.dispose();
    this.renderer.dispose();
  }
}
