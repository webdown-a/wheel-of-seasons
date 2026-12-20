import { readRuntimeOptions } from './config/config';
import { Experience } from './core/Experience';
import { PerfMonitor } from './core/PerfMonitor';
import { HandDrag } from './interaction/HandDrag';
import { AmbientAudio } from './audio/AmbientAudio';
import { MusicPlayer } from './audio/MusicPlayer';
import { UI } from './ui/UI';
import { SEASON_PRESETS } from './seasons/SeasonPresets';
import { installDebug } from './debug';
import { CONFIG } from './config/config';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const ui = new UI(document.getElementById('ui')!, SEASON_PRESETS);

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

async function boot() {
  if (!webglAvailable()) {
    ui.showError('当前浏览器或设备不支持 WebGL 2，无法渲染实时三维场景。请使用最新版 Chrome / Safari / Edge / Firefox，并确认已开启硬件加速。');
    return;
  }
  const opts = readRuntimeOptions();
  const exp = new Experience(canvas, opts);
  await exp.init((p, l) => ui.setProgress(p, l));

  const audio = new AmbientAudio();
  const music = new MusicPlayer();
  music.onChange = () => {
    ui.setMusic(music);
    // 导入音乐播放时，环境音降到 30%
    audio.setDuck(music.state === 'playing' ? 0.3 : 1);
  };
  ui.setMusic(music);
  const drag = new HandDrag(exp);
  drag.onDragStart = () => ui.dismissHint();
  const perf = new PerfMonitor(
    () => exp.tier,
    (t) => exp.setTier(t),
    !opts.qualityForced,
  );

  const sync = () => ui.setControls(exp.time, audio.enabled);
  exp.time.onChange(sync);
  const unbindKeys = ui.bind({
    onTogglePlay: () => exp.time.setPlaying(!exp.time.playing),
    onSpeed: (s) => exp.time.setSpeed(s),
    onSeason: (i) => exp.time.jumpToSeason(i),
    onResetView: () => exp.camera.reset(),
    onToggleSound: async () => {
      await audio.setEnabled(!audio.enabled);
      sync();
    },
    onNudge: (turns) => exp.time.setElapsed(exp.time.elapsed + turns * CONFIG.seasonDuration),
    onMusicToggle: () => {
      if (music.hasTrack) music.toggle();
      else ui.pickMusic();
    },
    onMusicFile: (f) => music.load(f),
    onMusicRemove: () => music.remove(),
  });
  exp.addDisposer(unbindKeys);
  exp.addDisposer(() => audio.dispose());
  exp.addDisposer(() => music.dispose());

  exp.addFrameHook((dt, lifeDt) => {
    ui.update(exp.time.state);
    drag.update(dt);
    audio.update(lifeDt, exp.seasons.params, exp.time.speed);
    perf.tick(dt);
  });

  await exp.compile((p, l) => ui.setProgress(p, l));
  sync();
  exp.start();
  ui.hideLoader();

  // 页面进入后台：停止渲染循环；返回时重置计时基准，避免时间跳跃
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      exp.stop();
      audio.suspend(true);
    } else {
      exp.resume();
      perf.reset();
      audio.suspend(false);
    }
  });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    exp.stop();
    ui.showError('图形上下文已丢失（可能是显卡驱动重置或内存不足）。正在尝试恢复；如长时间无响应，请重新加载。');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    ui.hideError();
    exp.resume();
  });

  const w = window as unknown as Record<string, unknown>;
  w.__wos = exp;
  w.__perf = perf;
  w.__music = music;
  if (opts.debug) installDebug(exp);
}

boot().catch((err) => {
  console.error(err);
  ui.showError(`加载失败：${err instanceof Error ? err.message : String(err)}`);
});
