# 四季之轮 · The Wheel of Seasons

> 时间在旋转，生命在轮回。

一件实时 3D 交互艺术网页：深黑宇宙中悬浮着一座覆盖细密草叶的圆形微缩世界，中央黑色机械轴心带动一根香槟金巨大指针缓慢顺时针转动。**每转满一圈（360°）进入下一个季节，四圈为一个轮回**；一黑一白两只猫在岛上奔跑、追逐、休息，冬天相互依偎，春天先后醒来。

技术栈：Vite 8 + TypeScript + Three.js r186 + 自定义 GLSL，无其他运行时依赖。

## 运行

```bash
npm install
npm run dev        # 开发服务 http://localhost:5180
npm run build      # 类型检查 + 生产构建到 dist/
npm run preview    # 预览生产构建 http://localhost:5187
npm test           # 时间系统边界测试（Node 22+，无需浏览器）
```

## 交互

| 操作 | 说明 |
| --- | --- |
| 拖动金色指针 | 拨动时间（正向/反向，可跨越 0°/360°）。拖动时暂停自动推进，松开后恢复原播放状态 |
| 拖动画面 / 滚轮 / 双指 | 旋转与缩放镜头（有阻尼、俯仰与距离限制，不会进入岛屿底部） |
| 双击 / 双击触屏 | 恢复初始视角 |
| 底部控制条 | 播放/暂停、0.5× / 1× / 2× / 4×、四季进度（点击定位到当前周期对应圈数）、环境音开关、恢复视角 |
| 导入音乐 | 点控制条上的 ♪ 按钮选择本地 MP3（也支持 m4a / wav / ogg / flac 等浏览器能解码的格式），或直接把文件拖到页面上；导入后自动循环播放。再点 ♪ 暂停/继续，曲目条上可“更换”或 ✕ 移除。音乐只在本机浏览器中播放，不会上传；播放时环境音自动降到 30%。刷新页面后需要重新导入 |
| 键盘 | `Space` 播放/暂停，`1–4` 定位季节，`←/→` 微调时间（`Shift` 加大步长），`R` 复位视角，`M` 声音 |

URL 参数（调试/演示用）：`?duration=30`（每圈秒数）`?quality=low|medium|high` `?t=95`（起始时间，秒）`?speed=2` `?paused=1` `?debug`（挂载 `window.__dbg` 姿态检查工具）。

## 可调参数

全部集中在 `src/config/config.ts`：

- **季节时长**：`seasonDuration`（默认 30 秒/圈，四圈 120 秒）、`transitionRatio`（默认每季最后 20% 过渡）、`playbackSpeeds`
- **草地数量**：`grassCount: { low: 20000, medium: 60000, high: 150000 }`；单根草基准高度 `grassMaxHeight`
- **画质**：`QUALITY`（每档的最大 DPR、Bloom、MSAA、粒子系数、星星数量）
- **岛屿/指针**：`islandRadius`、`rimWidth`、`hubRadius`、`hubHeight`、`handHeight`、`handLength`
- **猫**：`catScale`、`catSafeRadius`（最大活动半径）、`catHubAvoid`（轴心避让半径）、`cuddleSpot`（冬季依偎地点）
- **镜头**：`camera.fov / elevationDeg / widthFill / heightFill / min/maxPolarDeg / 距离系数`

每个季节的视觉与行为参数（草色、高度、密度、枯黄比例、积雪、落叶覆盖、花量、风、日光方向/色温、半球光、曝光、各类粒子发射率、猫咪行为权重、环境音权重）在 `src/seasons/SeasonPresets.ts`，每季有 `base`（季初）与 `late`（季内演变目标），`SeasonController` 负责季内演变 + 季末 20% 向下一季插值（颜色在线性空间插值）。

## 画质档位

启动时按设备自动选择（触屏小屏 → medium/low，≤4 核 → medium，其余 → high），运行时 `PerfMonitor` 每 2 秒统计一次帧率，连续两次低于 40 FPS 自动降一档（`?quality=` 强制指定时不自动降级）。降档不重建场景：草地/花/落叶通过 `instanceCount` 截取（样本随机排列，截取后仍均匀），后期链路与 DPR 重新配置。

| 档位 | 草叶 | 花 | 最大 DPR | Bloom | MSAA |
| --- | --- | --- | --- | --- | --- |
| low | 20,000 | 1,400 | 1.25 | 关 | 关（原生抗锯齿） |
| medium | 60,000 | 3,000 | 1.5 | 开 | 2× |
| high | 150,000 | 5,200 | 2 | 开 | 4× |

## 目录结构

```text
src/
├── core/         Experience（帧循环/模块编排）Renderer（后期）TemporalPass（时间抗锯齿）Camera（取景/阻尼/复位）TimeManager（唯一时间源）PerfMonitor math
├── world/        Island（地面/积雪/土壤侧壁/底座）Grass Flowers GroundLeaves ClockHand Lighting Environment（星空/银河）TrailMap（压草/足迹贴图）
├── seasons/      SeasonPresets SeasonController
├── characters/   CatRig（程序化建模+骨骼）CatPoses（程序化动作）Cat（运动/姿态混合）CatBehavior（单猫状态机）CatInteraction（双猫叙事/指针反应）
├── particles/    PointPool FlakePool Snow Petals Leaves Fireflies(含浮尘) Particles
├── shaders/      common（风场/解析软阴影）grass
├── interaction/  HandDrag（射线拾取 + 角度展开）
├── audio/        AmbientAudio（Web Audio 程序化合成）MusicPlayer（导入的本地音乐）
├── ui/           UI style.css
├── config/       config.ts
└── main.ts / debug.ts
tests/time.test.ts
references/       参考图（不参与渲染）
```

## 实现要点

- **单一时间源**：`TimeManager` 只维护 `elapsed / playing / speed / dragging`，按任务书公式计算 `totalAngle、seasonIndex、progress、blend`。指针、季节参数、UI、猫咪叙事全部读取同一状态；跳转（季节定位、键盘微调）会设置一次性 `jump` 标记，让猫与粒子重新同步，拖动属于连续调整不触发重同步。
- **草地**：`InstancedBufferGeometry`，每根草 13 顶点，实例属性包含位置/朝向/高度/宽度/弯曲/色差/风相位/生长阈值/枯黄阈值，全部由固定种子生成；季节只改 uniform。顶点着色器内做多尺度风（阵风带 + fbm + 高频抖动）、猫咪实时推开、压草贴图（被压弯后约 1–2 秒恢复）、指针掠过时的衰减振荡；片元着色器做背光透射、高光、根部 AO、积雪覆盖（朝上的面与叶尖先白）。
- **阴影**：不用阴影贴图，而是对指针轮廓（与几何共用同一宽度函数）、轴心圆柱和两只猫做**解析软阴影**，草叶、地面、花、落叶共享；随日光方向变化，半影随高度增大。
- **冬季**：地面顶点按积雪量抬高并带 fbm 起伏，导数法线做明暗；草叶被压低、叶尖积雪，只露出少量枯草；猫的脚印和躺卧压痕写入足迹贴图，随降雪缓慢消退。
- **粒子**：花瓣/落叶为实例化片状网格（翻转飘落→落地静置→缩小消失），雪花/萤火虫/浮尘为点精灵；全部按发射率渐变，生命周期自然消亡，季节边界不会清空。秋季猫会追逐已落地的叶子。

## 双猫

- **模型**：两只猫均为**代码程序化建模**（`CatRig.ts`）：椭圆截面放样的躯干、变形球体头部（吻部/面颊）、锥形耳、三节四肢、六节尾巴，合并为一个 `SkinnedMesh`，26 根骨骼平滑蒙皮；眼睛（含竖瞳）挂在头骨上，可眨眼与闭眼。材质为带 sheen 的物理材质（绒毛感）。
- **动作**（`CatPoses.ts`，程序化骨骼动画，状态间交叉淡入）：Idle（呼吸、重心转移、尾巴摆动）、Walk（侧对步序）、Run（半跳跃步态 + 脊柱屈伸，按速度与 Walk 连续混合）、Sit、Sleep / Cuddle（蜷缩、尾巴绕身）、Stretch（前伸下沉→后腿后伸）、Play/Chase（追逐 + 蓄力扑击）、Groom（坐姿舔爪/洗脸）；另有转向时的身体侧弯、头部注视（看同伴/看头顶经过的指针）、耳朵抖动、奔跑时耳朵后压。步态相位按实际位移推进以减少滑步。
- **行为**：轻量状态机，按季节权重随机选择动作并设定目标点（随机目标点保证与当前位置有足够距离，不会绕圈）；含轴心绕行、边界约束、同伴最小间距（防穿模）、指针临近时禁止扑跳。**叙事**：冬季 30% 后两只猫前往依偎点，黑白相对蜷成一团；春季 3.5% / 7.5% 时先后醒来伸懒腰；跳转后直接同步到合理状态。
- **替换为 GLB 模型**：若取得合法授权的带骨骼猫模型，可在 `Cat.ts` 中替换 `buildCatRig()` 的产物（保留 `root` 分组、`setAct()` 接口），用 `AnimationMixer` 播放对应动作片段；`CatBehavior` / `CatInteraction` 无需修改。

## 资源与许可

- **本项目不包含任何第三方模型、纹理、音频文件。** 草地、花、落叶、猫、轴心与指针、星空均为代码生成；环境音由 Web Audio 实时合成（粉红噪声 + 滤波器 + 振荡器）。
- 依赖：three.js（MIT）、Vite（MIT）、TypeScript（Apache-2.0）。
- `references/` 中为用户提供的参考图，仅作开发参考，不参与渲染。

## 实测结果（2026-12-07）

测试环境：macOS（Apple M4 Max），Chrome 158（Playwright 驱动 + Chrome DevTools 协议），开发服务。

| 项目 | 结果 |
| --- | --- |
| `npm run build` | 通过（tsc 无错误；JS 729 KB / gzip 192 KB） |
| `npm test` 时间边界 | 23/23 通过：0s/29.99s/30s/60s/90s/119.99s/120s/150s 角度与季节全部符合任务书表格；负时间正模；每 0.01s 角度变化 ≤ 0.0021 rad（无跳变）；350°→10° 拖动展开为 370° 并进入夏季；往返拖动回到原时间；暂停/4× 变速/拖动暂停/季节定位/240 秒两周期序列 |
| 浏览器端到端 | 指针拖动正向 +3 rad = +14.3s、反向跨越周期边界（第 3 周期春 → 第 2 周期冬）连续；季节定位后环境参数、指针角度、UI 立即一致；暂停后时间静止；4× 两秒推进 8.03 秒；声音开关、镜头旋转与双击复位正常；生产预览控制台无错误 |
| 帧率 high（150k 草） | 1440×860 @DPR1：~120 FPS；1440×854 @DPR2（2880×1708）：~89.5 FPS |
| 移动端模拟 | 390×844 @DPR3、触屏、CPU 4× 降速：自动选择 medium（60k 草、DPR 1.5）；**GPU 仍为本机 M4 Max，帧率数据不代表真实手机** |
| 自动降级 | 人为注入 25 FPS 帧时间后 medium → low（草 20k、DPR、关闭 Bloom）生效 |
| 稳定性 | 4× 速度连续运行 2 个完整周期：几何体 35 / 纹理 19 / 着色器程序 38 恒定，JS 堆在 41–60 MB 间随 GC 波动，无持续增长 |

## 已知限制 / 未实现

- **猫是程序化模型，不是专业美术制作的 GLB。** 开发环境中无法获取许可清晰、带骨骼动画的猫模型（Blender 连接不可用，Poly Pizza 被 Cloudflare 拦截），因此采用代码建模 + 程序化骨骼动画。默认镜头距离下轮廓、动作清晰可辨；近距离观察时仍能看出是光滑简化造型（无毛发、关节处有轻微褶皱）。如需更高精度，建议按上文接口替换为授权 GLB。
- **未在真实手机上测试**，移动端仅做了浏览器设备模拟。
- 环境音为程序化合成，已验证开关、交叉渐变逻辑与无报错，**未经人耳试听评估**，音色较为简朴。
- 蝴蝶、露水未实现（P2）；萤火虫、浮尘、花瓣、落叶、雪花、雪地足迹已实现。
- 猫与指针的避让采用“指针高度高于猫最高点 + 指针临近时禁止扑跳”，而不是让猫主动躲避指针。
- 草叶极细（屏幕上 1–2 像素），风吹时会产生像素级细碎闪烁。已加入轻量时间抗锯齿（`src/core/TemporalPass.ts`：当前帧与历史帧混合 + 邻域方差裁剪，镜头运动时自动减弱以免拖影），实测夏季闪烁像素从约 0.24% 降到 0.002%。该实现没有运动矢量重投影，快速运动的物体边缘会略微柔化；可通过 `temporal.feedback`（默认 0.72）调整强弱。
- WebGL 上下文丢失时会提示并在 `webglcontextrestored` 后恢复渲染循环；未针对每种驱动重置场景做专门测试。
