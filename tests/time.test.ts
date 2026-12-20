/**
 * 时间系统边界测试（任务书 16.2）。运行：npm test
 * 直接使用 TimeManager 的纯函数 evaluate 与实例方法，不依赖浏览器。
 */
import { TimeManager } from '../src/core/TimeManager.ts';
import { wrapAngle } from '../src/core/math.ts';

const D = 30;
const TR = 0.2;
const NAMES = ['春', '夏', '秋', '冬'];
let fail = 0;
const ok = (cond: boolean, msg: string) => {
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) fail++;
};

const cases: [number, number, number][] = [
  [0, 0, 0],
  [29.99, 359.88, 0],
  [30, 360, 1],
  [60, 720, 2],
  [90, 1080, 3],
  [119.99, 1439.88, 3],
  [120, 1440, 0],
  [150, 1800, 1],
];
console.log('— 边界表 —');
for (const [t, deg, season] of cases) {
  const s = TimeManager.evaluate(t, D, TR);
  const angle = (s.totalAngle * 180) / Math.PI;
  ok(Math.abs(angle - deg) < 1e-6 && s.seasonIndex === season,
    `${t}s → ${angle.toFixed(2)}° 季节=${NAMES[s.seasonIndex]}（期望 ${deg}° ${NAMES[season]}） blend=${s.blend.toFixed(3)}`);
}
ok(TimeManager.evaluate(29.99, D, TR).blend > 0.99, '29.99s 已接近夏季视觉（blend>0.99）');
ok(TimeManager.evaluate(119.99, D, TR).blend > 0.99 && TimeManager.evaluate(119.99, D, TR).nextSeasonIndex === 0, '119.99s 接近春季视觉');
ok(TimeManager.evaluate(23.9, D, TR).blend === 0, '季节前 80% 无过渡（blend=0）');

console.log('— 负时间与反向 —');
const n = TimeManager.evaluate(-0.01, D, TR);
ok(n.seasonIndex === 3 && n.progress > 0.999, `-0.01s → 冬季末尾（正模处理），progress=${n.progress.toFixed(4)}`);
const n2 = TimeManager.evaluate(-30, D, TR);
ok(n2.seasonIndex === 3 && n2.progress === 0, '-30s → 冬季起点');

console.log('— 指针角度连续性（跨越 360° 正反向）—');
let maxJump = 0;
let prev = TimeManager.evaluate(25, D, TR).totalAngle;
for (let t = 25; t <= 40; t += 0.01) {
  const a = TimeManager.evaluate(t, D, TR).totalAngle;
  maxJump = Math.max(maxJump, Math.abs(a - prev));
  prev = a;
}
for (let t = 40; t >= 20; t -= 0.01) {
  const a = TimeManager.evaluate(t, D, TR).totalAngle;
  maxJump = Math.max(maxJump, Math.abs(a - prev));
  prev = a;
}
ok(maxJump < 0.003, `每 0.01s 最大角度变化 ${maxJump.toFixed(5)} rad（无跳变）`);

console.log('— 拖动角度展开（unwrap）—');
// 模拟指针从 350° 拖到 10°（跨 0°），再拖回
const tm = new TimeManager(D, TR);
tm.elapsed = (350 / 360) * D;
let last = (350 * Math.PI) / 180;
for (const deg of [355, 359, 3, 10, 3, 359, 350]) {
  const a = Math.atan2(Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180));
  const d = wrapAngle(a - last);
  last = a;
  tm.nudge((d / (Math.PI * 2)) * D);
}
ok(Math.abs(tm.elapsed - (350 / 360) * D) < 1e-9, `往返拖动后回到原时间 ${tm.elapsed.toFixed(4)}s`);
const tm2 = new TimeManager(D, TR);
tm2.elapsed = (350 / 360) * D;
last = (350 * Math.PI) / 180;
for (const deg of [355, 359, 3, 10]) {
  const a = Math.atan2(Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180));
  const d = wrapAngle(a - last);
  last = a;
  tm2.nudge((d / (Math.PI * 2)) * D);
}
ok(Math.abs(tm2.state.cycleAngleDeg - 370) < 1e-6 && tm2.state.seasonIndex === 1, `350°→10° 正向跨越 = 累计 ${tm2.state.cycleAngleDeg.toFixed(1)}°，进入夏`);

console.log('— 暂停 / 变速 / 跳转 —');
const tm3 = new TimeManager(D, TR);
tm3.update(1);
tm3.setPlaying(false);
tm3.update(5);
ok(Math.abs(tm3.elapsed - 1) < 1e-9, '暂停时时间不推进');
tm3.setPlaying(true);
tm3.setSpeed(4);
tm3.update(0.5);
ok(Math.abs(tm3.elapsed - 3) < 1e-9, '4× 速度：0.5s 推进 2s');
tm3.dragging = true;
tm3.update(1);
ok(Math.abs(tm3.elapsed - 3) < 1e-9, '拖动期间自动推进暂停');
tm3.dragging = false;
tm3.elapsed = 200; // 第 2 周期 夏
tm3.jumpToSeason(2);
const jumped = tm3.consumeJump();
ok(tm3.elapsed === 180 && tm3.state.seasonIndex === 2 && tm3.state.cycleIndex === 1 && jumped, `季节定位：200s（第 2 周期夏）点击“秋” → ${tm3.elapsed}s（同一周期第 3 圈），并触发重新同步`);
ok(!tm3.consumeJump(), '跳转标记只消费一次');

console.log('— 长时间运行（两个完整周期）—');
const tm4 = new TimeManager(D, TR);
const seen: number[] = [];
for (let i = 0; i < 240 * 60; i++) {
  tm4.update(1 / 60);
  const s = tm4.state.seasonIndex;
  if (seen[seen.length - 1] !== s) seen.push(s);
}
ok(seen.join('') === '012301230', `240s 季节序列 ${seen.map((s) => NAMES[s]).join('→')}`);
ok(Math.abs(tm4.elapsed - 240) < 1e-6, `累计时间 ${tm4.elapsed.toFixed(6)}s（浮点累计误差可忽略）`);

console.log(fail ? `\n${fail} 项失败` : '\n全部通过');
process.exit(fail ? 1 : 0);
