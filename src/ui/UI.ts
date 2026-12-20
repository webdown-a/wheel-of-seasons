import { CONFIG } from '../config/config';
import type { TimeManager, TimeState } from '../core/TimeManager';
import type { SeasonPreset } from '../seasons/SeasonPresets';

export interface UIHandlers {
  onTogglePlay: () => void;
  onSpeed: (s: number) => void;
  onSeason: (i: number) => void;
  onResetView: () => void;
  onToggleSound: () => void;
  onNudge: (turns: number) => void;
  onMusicToggle: () => void;
  onMusicFile: (file: File) => void;
  onMusicRemove: () => void;
}

export interface MusicView {
  state: 'empty' | 'loading' | 'playing' | 'paused' | 'error';
  name: string;
  error: string;
  notice?: string;
}

const icon = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
  pause:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="5.5" width="3.2" height="13" rx="1" fill="currentColor"/><rect x="13.8" y="5.5" width="3.2" height="13" rx="1" fill="currentColor"/></svg>',
  soundOn:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 8.8a4.6 4.6 0 0 1 0 6.4M18 6.5a8 8 0 0 1 0 11" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>',
  soundOff:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  music:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 17.5V6.2l9-1.9v11" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round"/><circle cx="7.4" cy="17.6" r="2.3" fill="currentColor"/><circle cx="16.4" cy="15.4" r="2.3" fill="currentColor"/></svg>',
  musicPause:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 17.5V6.2l9-1.9v11" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round"/><circle cx="7.4" cy="17.6" r="2.3" fill="currentColor"/><circle cx="16.4" cy="15.4" r="2.3" fill="currentColor"/><path d="M3 3l18 18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  reset:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12a6.5 6.5 0 1 0 2-4.7" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M5 4.5v4h4" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

/** 极简覆盖层 UI：标题、季节信息、底部控制条、加载与错误提示 */
export class UI {
  readonly root: HTMLElement;
  private els!: {
    seasonNum: HTMLElement;
    seasonEn: HTMLElement;
    seasonZh: HTMLElement;
    meta: HTMLElement;
    play: HTMLButtonElement;
    speeds: HTMLButtonElement[];
    sound: HTMLButtonElement;
    segs: HTMLButtonElement[];
    fills: HTMLElement[];
    live: HTMLElement;
    loader: HTMLElement;
    loaderBar: HTMLElement;
    loaderText: HTMLElement;
    error: HTMLElement;
    errorMsg: HTMLElement;
    hint: HTMLElement;
    music: HTMLButtonElement;
    musicFile: HTMLInputElement;
    track: HTMLElement;
    trackName: HTMLElement;
    drop: HTMLElement;
  };
  private lastSeason = -1;
  private lastMeta = '';
  private hideHintAt = 0;

  constructor(
    host: HTMLElement,
    private presets: SeasonPreset[],
  ) {
    this.root = host;
    host.innerHTML = `
      <header class="brand">
        <div class="brand-en">THE WHEEL OF SEASONS</div>
        <div class="brand-zh">四季之轮</div>
      </header>
      <section class="season" aria-label="当前季节">
        <div class="season-line"><span class="season-num">01</span><span class="slash">/</span><span class="season-en">SPRING</span></div>
        <div class="season-zh">春 · 万物复苏</div>
        <div class="season-meta">第 1 圈 · 0°</div>
      </section>
      <div class="sr-only" aria-live="polite" data-live></div>
      <div class="hint" data-hint>拖动金色指针可拨动时间 · 拖动画面旋转视角 · 双击复位</div>
      <nav class="dock" aria-label="时间控制">
        <button class="btn icon" data-play aria-label="暂停">${icon.pause}</button>
        <div class="speeds" role="group" aria-label="播放速度">
          ${CONFIG.playbackSpeeds.map((s) => `<button class="btn speed" data-speed="${s}" aria-pressed="false">${s}×</button>`).join('')}
        </div>
        <div class="segs" role="group" aria-label="四季进度：点击定位季节">
          ${this.presets
            .map(
              (p, i) =>
                `<button class="seg" data-seg="${i}" style="--accent:${p.accent}" aria-label="定位到第${i + 1}圈 · ${p.zh}">
                  <span class="seg-track"><span class="seg-fill"></span></span>
                  <span class="seg-label">${p.zh}<em>${p.en}</em></span>
                </button>`,
            )
            .join('')}
        </div>
        <button class="btn icon" data-music aria-label="导入音乐（MP3）" title="导入音乐">${icon.music}</button>
        <input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac" data-music-file hidden />
        <button class="btn icon" data-sound aria-label="开启环境音" aria-pressed="false">${icon.soundOff}</button>
        <button class="btn icon" data-reset aria-label="恢复初始视角">${icon.reset}</button>
      </nav>
      <div class="track" data-track hidden role="status" aria-live="polite">
        <span class="track-eq" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="track-name" data-track-name></span>
        <button class="track-btn" data-track-change>更换</button>
        <button class="track-btn track-x" data-track-remove aria-label="移除音乐">✕</button>
      </div>
      <div class="drop" data-drop hidden>松开以播放这首音乐</div>
      <div class="loader" data-loader role="status">
        <div class="loader-title">四季之轮</div>
        <div class="loader-track"><div class="loader-bar" data-loader-bar></div></div>
        <div class="loader-text" data-loader-text>准备中</div>
      </div>
      <div class="error" data-error role="alertdialog" aria-modal="true" hidden>
        <div class="error-title">世界暂时无法呈现</div>
        <div class="error-msg" data-error-msg></div>
        <button class="btn retry" data-retry>重新加载</button>
      </div>`;
    const q = <T extends HTMLElement>(s: string) => host.querySelector(s) as T;
    this.els = {
      seasonNum: q('.season-num'),
      seasonEn: q('.season-en'),
      seasonZh: q('.season-zh'),
      meta: q('.season-meta'),
      play: q('[data-play]'),
      speeds: [...host.querySelectorAll<HTMLButtonElement>('[data-speed]')],
      sound: q('[data-sound]'),
      segs: [...host.querySelectorAll<HTMLButtonElement>('[data-seg]')],
      fills: [...host.querySelectorAll<HTMLElement>('.seg-fill')],
      live: q('[data-live]'),
      loader: q('[data-loader]'),
      loaderBar: q('[data-loader-bar]'),
      loaderText: q('[data-loader-text]'),
      error: q('[data-error]'),
      errorMsg: q('[data-error-msg]'),
      hint: q('[data-hint]'),
      music: q('[data-music]'),
      musicFile: q('[data-music-file]'),
      track: q('[data-track]'),
      trackName: q('[data-track-name]'),
      drop: q('[data-drop]'),
    };
    q<HTMLButtonElement>('[data-retry]').addEventListener('click', () => location.reload());
  }

  bind(h: UIHandlers) {
    const e = this.els;
    e.play.addEventListener('click', h.onTogglePlay);
    e.speeds.forEach((b) => b.addEventListener('click', () => h.onSpeed(parseFloat(b.dataset.speed!))));
    e.segs.forEach((b) => b.addEventListener('click', () => h.onSeason(parseInt(b.dataset.seg!, 10))));
    e.sound.addEventListener('click', h.onToggleSound);
    this.root.querySelector('[data-reset]')!.addEventListener('click', h.onResetView);

    // —— 导入音乐 ——
    const pick = () => {
      e.musicFile.value = '';
      e.musicFile.click();
    };
    this.pickMusic = pick;
    e.music.addEventListener('click', () => h.onMusicToggle());
    e.musicFile.addEventListener('change', () => {
      const f = e.musicFile.files?.[0];
      if (f) h.onMusicFile(f);
    });
    this.root.querySelector('[data-track-change]')!.addEventListener('click', pick);
    this.root.querySelector('[data-track-remove]')!.addEventListener('click', h.onMusicRemove);
    // 拖拽音频文件到页面任意位置
    let dragDepth = 0;
    const hasFiles = (ev: DragEvent) => !!ev.dataTransfer && [...ev.dataTransfer.types].includes('Files');
    const onEnter = (ev: DragEvent) => {
      if (!hasFiles(ev)) return;
      ev.preventDefault();
      dragDepth++;
      e.drop.hidden = false;
    };
    const onOver = (ev: DragEvent) => {
      if (hasFiles(ev)) ev.preventDefault();
    };
    const onLeave = (ev: DragEvent) => {
      if (!hasFiles(ev)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) e.drop.hidden = true;
    };
    const onDrop = (ev: DragEvent) => {
      if (!hasFiles(ev)) return;
      ev.preventDefault();
      dragDepth = 0;
      e.drop.hidden = true;
      const f = ev.dataTransfer!.files[0];
      if (f) h.onMusicFile(f);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (ev.code === 'Space' && !(t instanceof HTMLButtonElement)) {
        ev.preventDefault();
        h.onTogglePlay();
      } else if (/^Digit[1-4]$/.test(ev.code)) h.onSeason(parseInt(ev.code.slice(5), 10) - 1);
      else if (ev.code === 'ArrowRight') h.onNudge(ev.shiftKey ? 0.25 : 1 / 24);
      else if (ev.code === 'ArrowLeft') h.onNudge(ev.shiftKey ? -0.25 : -1 / 24);
      else if (ev.code === 'KeyR') h.onResetView();
      else if (ev.code === 'KeyM') h.onToggleSound();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }

  /** 打开文件选择器（在 bind 中赋值） */
  pickMusic: () => void = () => {};

  setMusic(m: MusicView) {
    const e = this.els;
    const has = m.state === 'playing' || m.state === 'paused' || m.state === 'loading';
    e.music.innerHTML = m.state === 'paused' ? icon.musicPause : icon.music;
    e.music.classList.toggle('on', m.state === 'playing');
    e.music.setAttribute(
      'aria-label',
      !has ? '导入音乐（MP3）' : m.state === 'playing' ? `暂停音乐：${m.name}` : `播放音乐：${m.name}`,
    );
    e.music.title = !has ? '导入音乐' : m.state === 'playing' ? '暂停音乐' : '播放音乐';
    e.track.hidden = !(has || m.state === 'error');
    e.track.classList.toggle('playing', m.state === 'playing');
    e.track.classList.toggle('err', m.state === 'error' || !!m.notice);
    e.trackName.textContent = m.notice
      ? m.notice
      : m.state === 'error'
        ? m.error
        : m.state === 'loading'
          ? `载入中 · ${m.name}`
          : m.name;
  }

  setProgress(p: number, label: string) {
    this.els.loaderBar.style.transform = `scaleX(${p})`;
    this.els.loaderText.textContent = `${label} · ${Math.round(p * 100)}%`;
  }

  hideLoader() {
    this.els.loader.classList.add('done');
    setTimeout(() => (this.els.loader.hidden = true), 1200);
    this.root.classList.add('ready');
    this.hideHintAt = performance.now() + 9000;
  }

  showError(msg: string) {
    this.els.loader.hidden = true;
    this.els.error.hidden = false;
    this.els.errorMsg.textContent = msg;
    (this.root.querySelector('[data-retry]') as HTMLButtonElement).focus();
  }

  hideError() {
    this.els.error.hidden = true;
  }

  setControls(time: TimeManager, soundOn: boolean) {
    const e = this.els;
    e.play.innerHTML = time.playing ? icon.pause : icon.play;
    e.play.setAttribute('aria-label', time.playing ? '暂停' : '播放');
    e.play.classList.toggle('paused', !time.playing);
    e.speeds.forEach((b) => {
      const on = parseFloat(b.dataset.speed!) === time.speed;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    e.sound.innerHTML = soundOn ? icon.soundOn : icon.soundOff;
    e.sound.setAttribute('aria-label', soundOn ? '关闭环境音' : '开启环境音');
    e.sound.setAttribute('aria-pressed', String(soundOn));
  }

  update(s: TimeState) {
    const e = this.els;
    if (s.seasonIndex !== this.lastSeason) {
      const p = this.presets[s.seasonIndex];
      e.seasonNum.textContent = String(s.seasonIndex + 1).padStart(2, '0');
      e.seasonEn.textContent = p.en;
      e.seasonZh.textContent = `${p.zh} · ${p.motto}`;
      this.root.style.setProperty('--season-accent', p.accent);
      e.segs.forEach((b, i) => {
        b.classList.toggle('active', i === s.seasonIndex);
        b.setAttribute('aria-current', i === s.seasonIndex ? 'true' : 'false');
      });
      if (this.lastSeason !== -1) e.live.textContent = `进入${p.zh}季：${p.motto}`;
      this.lastSeason = s.seasonIndex;
    }
    const meta = `第 ${s.seasonIndex + 1} 圈 · ${Math.floor(s.cycleAngleDeg)}°`;
    if (meta !== this.lastMeta) {
      e.meta.textContent = meta;
      this.lastMeta = meta;
    }
    e.fills.forEach((f, i) => {
      const v = i < s.seasonIndex ? 1 : i === s.seasonIndex ? s.progress : 0;
      f.style.transform = `scaleX(${v.toFixed(4)})`;
    });
    if (this.hideHintAt && performance.now() > this.hideHintAt) {
      e.hint.classList.add('gone');
      this.hideHintAt = 0;
    }
  }

  dismissHint() {
    this.els.hint.classList.add('gone');
    this.hideHintAt = 0;
  }
}
