/**
 * 用户导入的音乐（本地 MP3 等）：只在本机浏览器内播放，不上传任何地方。
 * 使用 HTMLAudioElement + Object URL，循环播放，带淡入淡出。
 */
export type MusicState = 'empty' | 'loading' | 'playing' | 'paused' | 'error';

export class MusicPlayer {
  readonly audio: HTMLAudioElement;
  state: MusicState = 'empty';
  name = '';
  error = '';
  /** 临时提示（不改变当前播放状态），到期后自动消失 */
  notice = '';
  private noticeTimer = 0;
  private url: string | null = null;
  private targetVolume = 0.85;
  private fadeRaf = 0;
  onChange?: () => void;

  constructor() {
    this.audio = new Audio();
    this.audio.loop = true;
    this.audio.preload = 'auto';
    this.audio.volume = 0;
    this.audio.addEventListener('ended', () => this.set('paused'));
    this.audio.addEventListener('error', () => {
      if (this.state === 'empty') return;
      this.error = '无法播放这个文件，请确认是有效的 MP3 / 音频文件。';
      this.set('error');
    });
  }

  get hasTrack() {
    return this.state === 'playing' || this.state === 'paused';
  }

  private set(s: MusicState) {
    this.state = s;
    this.onChange?.();
  }

  static isAudioFile(f: File) {
    return f.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|oga|flac|opus)$/i.test(f.name);
  }

  /** 载入并立即播放（需在用户手势后调用） */
  async load(file: File) {
    if (!MusicPlayer.isAudioFile(file)) {
      const msg = `“${file.name}” 不是音频文件，请选择 MP3`;
      if (this.hasTrack) {
        // 已有曲目在播：保持原状态，只短暂提示
        this.flash(msg);
      } else {
        this.error = msg;
        this.set('error');
      }
      return;
    }
    this.notice = '';
    this.fadeTo(0, 0.25);
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(file);
    this.name = file.name.replace(/\.[^.]+$/, '');
    this.error = '';
    this.set('loading');
    this.audio.src = this.url;
    this.audio.currentTime = 0;
    try {
      await new Promise<void>((resolve, reject) => {
        const ok = () => {
          cleanup();
          resolve();
        };
        const bad = () => {
          cleanup();
          reject(new Error('decode'));
        };
        const cleanup = () => {
          this.audio.removeEventListener('canplay', ok);
          this.audio.removeEventListener('error', bad);
        };
        this.audio.addEventListener('canplay', ok, { once: true });
        this.audio.addEventListener('error', bad, { once: true });
        this.audio.load();
      });
      await this.play();
    } catch {
      this.error = '无法解码这个文件，请换一个 MP3 试试。';
      this.set('error');
    }
  }

  private flash(msg: string) {
    this.notice = msg;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      this.notice = '';
      this.onChange?.();
    }, 3000);
    this.onChange?.();
  }

  async play() {
    if (!this.url) return;
    try {
      this.audio.volume = 0;
      await this.audio.play();
      this.fadeTo(this.targetVolume, 1.2);
      this.set('playing');
    } catch {
      // 浏览器自动播放限制：保持暂停态，等待用户再次点击
      this.set('paused');
    }
  }

  pause() {
    if (this.state !== 'playing') return;
    this.fadeTo(0, 0.4, () => this.audio.pause());
    this.set('paused');
  }

  toggle() {
    if (this.state === 'playing') this.pause();
    else if (this.state === 'paused') this.play();
  }

  remove() {
    this.fadeTo(0, 0.3, () => {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
      if (this.url) URL.revokeObjectURL(this.url);
      this.url = null;
    });
    this.name = '';
    this.error = '';
    this.set('empty');
  }

  setVolume(v: number) {
    this.targetVolume = Math.max(0, Math.min(1, v));
    if (this.state === 'playing') this.fadeTo(this.targetVolume, 0.2);
  }

  private fadeTo(v: number, seconds: number, done?: () => void) {
    cancelAnimationFrame(this.fadeRaf);
    const from = this.audio.volume;
    const t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / (seconds * 1000));
      this.audio.volume = from + (v - from) * k;
      if (k < 1) this.fadeRaf = requestAnimationFrame(step);
      else done?.();
    };
    // 页面在后台时 rAF 暂停，直接设置
    if (document.hidden) {
      this.audio.volume = v;
      done?.();
    } else step();
  }

  dispose() {
    this.audio.pause();
    if (this.url) URL.revokeObjectURL(this.url);
  }
}
