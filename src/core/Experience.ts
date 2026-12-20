import { Scene } from 'three';
import { CONFIG, QUALITY, type QualityTier, type RuntimeOptions } from '../config/config';
import { TimeManager } from './TimeManager';
import { Renderer } from './Renderer';
import { Camera } from './Camera';
import { SeasonController } from '../seasons/SeasonController';
import { createWorldUniforms } from '../shaders/common';
import { Grass } from '../world/Grass';
import { Island } from '../world/Island';
import { ClockHand } from '../world/ClockHand';
import { Lighting } from '../world/Lighting';
import { Environment } from '../world/Environment';
import { Flowers } from '../world/Flowers';
import { GroundLeaves } from '../world/GroundLeaves';
import { TrailMap } from '../world/TrailMap';
import { repairSceneNormals } from './geometryGuard';
import { CatInteraction } from '../characters/CatInteraction';
import { Particles } from '../particles/Particles';
import { Vector2 } from 'three';

export type ProgressFn = (p: number, label: string) => void;

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

export class Experience {
  readonly scene = new Scene();
  readonly time: TimeManager;
  readonly seasons = new SeasonController();
  readonly world = createWorldUniforms();
  renderer!: Renderer;
  camera!: Camera;
  grass!: Grass;
  flowers!: Flowers;
  groundLeaves!: GroundLeaves;
  island!: Island;
  hand!: ClockHand;
  lighting!: Lighting;
  env!: Environment;
  press!: TrailMap;
  foot!: TrailMap;
  cats!: CatInteraction;
  particles!: Particles;
  findLeaf: (near: Vector2) => Vector2 | null = () => null;
  tier: QualityTier;

  lifeTime = 0;
  private windPhase = 0;
  private last = 0;
  private running = false;
  private disposers: (() => void)[] = [];
  private frameHooks: ((dt: number, lifeDt: number) => void)[] = [];

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly opts: RuntimeOptions,
  ) {
    this.tier = opts.quality;
    this.time = new TimeManager(CONFIG.seasonDuration, CONFIG.transitionRatio, CONFIG.seasonsPerCycle);
    this.time.elapsed = opts.startTime;
    this.time.nudge(0); // 重新计算时间状态（不视为跳变）
    this.time.speed = opts.speed;
    this.time.playing = !opts.startPaused;
  }

  async init(progress: ProgressFn) {
    progress(0.05, '初始化渲染器');
    this.camera = new Camera(this.canvas);
    this.renderer = new Renderer(this.canvas, this.scene, this.camera.camera, this.tier);
    await nextFrame();

    progress(0.15, '构建岛屿与指针');
    this.lighting = new Lighting(this.world);
    this.scene.add(this.lighting.group);
    this.env = new Environment(QUALITY[this.tier].stars, CONFIG.seed);
    this.env.setPixelRatio(this.renderer.pixelRatio);
    this.scene.add(this.env.group);
    this.island = new Island(this.world);
    this.scene.add(this.island.group);
    this.hand = new ClockHand();
    this.scene.add(this.hand.group);

    this.press = new TrailMap(256, CONFIG.islandRadius + 1, 0.09, 1 / 30);
    this.foot = new TrailMap(512, CONFIG.islandRadius + 1, 0.05, 0.5);
    this.world.uPressMap.value = this.press.texture;
    this.world.uFootMap.value = this.foot.texture;
    this.world.uMapExtent.value = CONFIG.islandRadius + 1;
    this.world.uHandHeight.value = CONFIG.handHeight;
    this.world.uHandLength.value = CONFIG.handLength;
    this.world.uHubRadius.value = CONFIG.hubRadius;
    this.world.uHubHeight.value = CONFIG.hubHeight;
    this.world.uReducedMotion.value = this.opts.reducedMotion ? 1 : 0;
    await nextFrame();

    progress(0.3, '生长草地');
    this.grass = new Grass(this.world, CONFIG.grassCount.high);
    this.grass.setCount(CONFIG.grassCount[this.tier]);
    this.scene.add(this.grass.mesh);
    this.flowers = new Flowers(this.world, CONFIG.flowerCount.high);
    this.flowers.setCount(CONFIG.flowerCount[this.tier]);
    this.scene.add(this.flowers.mesh);
    this.groundLeaves = new GroundLeaves(this.world, CONFIG.groundLeafCount.high);
    this.groundLeaves.setCount(CONFIG.groundLeafCount[this.tier]);
    this.scene.add(this.groundLeaves.mesh);
    await nextFrame();

    progress(0.55, '唤醒双猫');
    this.cats = new CatInteraction(this.world, this.press, this.foot, (n) => this.findLeaf(n));
    this.scene.add(this.cats.group);
    this.seasons.update(this.time.state);
    this.cats.resync(this.time.state, this.seasons.params);
    this.particles = new Particles(this.tier);
    this.particles.setPixelRatio(this.renderer.pixelRatio);
    this.scene.add(this.particles.group);
    this.findLeaf = (n) => this.particles.findLeaf(n);
    await nextFrame();

    this.onResize = this.onResize.bind(this);
    window.addEventListener('resize', this.onResize);
    this.disposers.push(() => window.removeEventListener('resize', this.onResize));
  }

  addFrameHook(fn: (dt: number, lifeDt: number) => void) {
    this.frameHooks.push(fn);
  }
  addDisposer(fn: () => void) {
    this.disposers.push(fn);
  }

  async compile(progress: ProgressFn) {
    progress(0.85, '编译着色器');
    const fixed = repairSceneNormals(this.scene);
    if (fixed) console.info(`[geometry] 修复 ${fixed} 个零长度法线`);
    this.step(0);
    try {
      await this.renderer.renderer.compileAsync(this.scene, this.camera.camera);
    } catch {
      /* 某些驱动不支持并行编译，忽略 */
    }
    this.renderer.render(0);
    progress(1, '完成');
  }

  setTier(tier: QualityTier) {
    if (tier === this.tier) return;
    this.tier = tier;
    this.renderer.applyTier(tier);
    this.env.setPixelRatio(this.renderer.pixelRatio);
    this.particles.setPixelRatio(this.renderer.pixelRatio);
    this.particles.setTier(tier);
    this.grass.setCount(CONFIG.grassCount[tier]);
    this.flowers.setCount(CONFIG.flowerCount[tier]);
    this.groundLeaves.setCount(CONFIG.groundLeafCount[tier]);
  }

  private onResize() {
    this.camera.resize();
    this.renderer.resize();
    this.env.setPixelRatio(this.renderer.pixelRatio);
    this.particles.setPixelRatio(this.renderer.pixelRatio);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.renderer.renderer.setAnimationLoop(() => this.tick());
  }

  stop() {
    this.running = false;
    this.renderer.renderer.setAnimationLoop(null);
  }

  /** 从后台恢复：重置计时基准，避免时间突然跳跃 */
  resume() {
    this.last = performance.now();
    this.start();
  }

  private tick() {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.step(dt);
  }

  /** 单帧更新：所有模块都从同一个 TimeManager 状态读取 */
  step(dt: number) {
    this.time.update(dt);
    const ts = this.time.state;
    this.seasons.update(ts);
    const p = this.seasons.params;

    const lifeActive = this.time.playing || this.time.dragging;
    const lifeDt = lifeActive ? dt : 0;
    this.lifeTime += lifeDt;
    const windScale = this.opts.reducedMotion ? 0.45 : 1;
    this.windPhase += lifeDt * p.windSpeed;

    const w = this.world;
    w.uTime.value = this.lifeTime;
    w.uWindPhase.value = this.windPhase;
    w.uWind.value = p.windStrength * windScale;
    w.uWindSpeed.value = p.windSpeed;
    w.uHandAngle.value = ts.totalAngle;
    w.uSnow.value = p.snow;
    this.grass.setViewportHeight(this.renderer.renderer.getContext().drawingBufferHeight);

    this.lighting.update(p);
    this.env.update(p, this.lifeTime);
    this.island.update(p);
    this.grass.update(p);
    this.flowers.update(p);
    this.groundLeaves.update(p);
    this.hand.setAngle(ts.totalAngle);
    this.hand.setEnvIntensity(p.envIntensity);
    this.scene.environmentIntensity = p.envIntensity;
    this.renderer.setExposure(p.exposure);

    if (this.time.consumeJump()) this.cats.resync(ts, p);
    // 顺序：先衰减 → 猫盖印 → 上传，保证猫身下压痕每帧稳定
    this.press.fade(lifeDt);
    this.foot.fade(lifeDt);
    this.cats.update(lifeDt, ts, p);
    this.particles.update(lifeDt, this.lifeTime, p, w.uWindDir.value, 1);
    for (const h of this.frameHooks) h(dt, lifeDt);

    this.press.commit();
    this.foot.commit();
    this.camera.update(dt);
    this.renderer.render(this.lifeTime);
  }

  dispose() {
    this.stop();
    this.disposers.forEach((d) => d());
    this.grass.dispose();
    this.press.dispose();
    this.foot.dispose();
    this.camera.dispose();
    this.scene.traverse((o) => {
      const m = o as unknown as { geometry?: { dispose(): void }; material?: { dispose(): void } | { dispose(): void }[] };
      m.geometry?.dispose();
      if (Array.isArray(m.material)) m.material.forEach((x) => x.dispose());
      else m.material?.dispose();
    });
    this.renderer.dispose();
  }
}
