import type { SeasonParams } from '../seasons/SeasonPresets';

/**
 * 全程序化环境音（Web Audio 合成，无外部音频文件，无版权问题）：
 * 微风 / 寒风 / 落叶沙沙 / 鸟鸣 / 虫鸣，按季节权重交叉渐变。
 * 默认关闭，只有用户主动开启后才创建 AudioContext。
 */
export class AmbientAudio {
  enabled = false;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private wind!: GainNode;
  private windFilter!: BiquadFilterNode;
  private cold!: GainNode;
  private coldFilter!: BiquadFilterNode;
  private rustle!: GainNode;
  private insects!: GainNode;
  private birdsLevel = 0;
  private rustleLevel = 0;
  private nextBird = 0;
  private nextRustle = 0;
  private t = 0;
  private duck = 1;

  private noiseBuffer(ctx: AudioContext, seconds = 3) {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = b.getChannelData(0);
    // 粉红噪声（Paul Kellet 近似）
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    }
    return b;
  }

  private build() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    const buf = this.noiseBuffer(ctx);

    const src = (rate = 1) => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.playbackRate.value = rate;
      s.start(0, Math.random() * 2);
      return s;
    };

    // 微风
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 500;
    this.wind = ctx.createGain();
    this.wind.gain.value = 0;
    src().connect(this.windFilter).connect(this.wind).connect(this.master);

    // 寒风呼啸
    this.coldFilter = ctx.createBiquadFilter();
    this.coldFilter.type = 'bandpass';
    this.coldFilter.Q.value = 9;
    this.coldFilter.frequency.value = 800;
    this.cold = ctx.createGain();
    this.cold.gain.value = 0;
    src(0.8).connect(this.coldFilter).connect(this.cold).connect(this.master);

    // 落叶沙沙
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2200;
    this.rustle = ctx.createGain();
    this.rustle.gain.value = 0;
    src(1.3).connect(hp).connect(this.rustle).connect(this.master);

    // 虫鸣：高频正弦 + 快速门控
    const osc = ctx.createOscillator();
    osc.frequency.value = 4400;
    const gate = ctx.createGain();
    gate.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 28;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.5;
    lfo.connect(lfoGain).connect(gate.gain);
    const slow = ctx.createOscillator();
    slow.frequency.value = 0.7;
    const slowGain = ctx.createGain();
    slowGain.gain.value = 0.5;
    slow.connect(slowGain).connect(gate.gain);
    this.insects = ctx.createGain();
    this.insects.gain.value = 0;
    osc.connect(gate).connect(this.insects).connect(this.master);
    osc.start();
    lfo.start();
    slow.start();
  }

  async setEnabled(on: boolean) {
    this.enabled = on;
    if (on && !this.ctx) this.build();
    if (!this.ctx) return;
    if (on && this.ctx.state === 'suspended') await this.ctx.resume();
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(on ? 0.9 * this.duck : 0, now, on ? 0.8 : 0.25);
  }

  /** 播放导入音乐时压低环境音（1 = 正常） */
  setDuck(k: number) {
    this.duck = k;
    if (!this.ctx || !this.enabled) return;
    this.master.gain.setTargetAtTime(0.9 * k, this.ctx.currentTime, 0.5);
  }

  /** 页面隐藏时挂起 */
  suspend(s: boolean) {
    if (!this.ctx) return;
    if (s) this.ctx.suspend();
    else if (this.enabled) this.ctx.resume();
  }

  private chirp(at: number) {
    const ctx = this.ctx!;
    const n = 2 + Math.floor(Math.random() * 4);
    const base = 2400 + Math.random() * 1600;
    for (let i = 0; i < n; i++) {
      const t0 = at + i * (0.09 + Math.random() * 0.05);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.setValueAtTime(base, t0);
      o.frequency.exponentialRampToValueAtTime(base * (1.3 + Math.random() * 0.4), t0 + 0.06);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.05 * this.birdsLevel, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
      o.connect(g).connect(this.master);
      o.start(t0);
      o.stop(t0 + 0.1);
    }
  }

  update(dt: number, p: SeasonParams, speed: number) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.t += dt;
    const k = 0.6; // 交叉渐变时间常数
    const gust = 0.6 + 0.4 * Math.sin(this.t * 0.37) * Math.sin(this.t * 0.11 + 1);
    this.wind.gain.setTargetAtTime(p.aWind * 0.32 * gust * p.windStrength * 1.6, now, k);
    this.windFilter.frequency.setTargetAtTime(300 + 500 * gust * p.windStrength, now, k);
    this.cold.gain.setTargetAtTime(p.aCold * 0.05 * (0.5 + 0.5 * gust), now, k);
    this.coldFilter.frequency.setTargetAtTime(650 + 400 * Math.sin(this.t * 0.23), now, 1.5);
    this.insects.gain.setTargetAtTime(p.aInsects * 0.012, now, k);
    this.birdsLevel = p.aBirds;
    this.rustleLevel = p.aRustle;
    if (this.birdsLevel > 0.05 && now > this.nextBird) {
      this.chirp(now + 0.05);
      this.nextBird = now + (1.5 + Math.random() * 4) / Math.max(0.3, this.birdsLevel);
    }
    if (this.rustleLevel > 0.05 && now > this.nextRustle) {
      const g = this.rustle.gain;
      g.cancelScheduledValues(now);
      g.setTargetAtTime(0.05 * this.rustleLevel, now, 0.08);
      g.setTargetAtTime(0, now + 0.3 + Math.random() * 0.4, 0.25);
      this.nextRustle = now + 0.8 + Math.random() * 2.5;
    }
    void speed;
  }

  dispose() {
    this.ctx?.close();
  }
}
