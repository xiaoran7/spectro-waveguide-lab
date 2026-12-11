# SpectroLab Video Production Suite (`report/promo-video`)

基于 Remotion 4 + Puppeteer 实时浏览器采集构建的 **SpectroLab (`v0.8.0`)** 演示与宣传视频源码工程，统一输出 `1920×1080 @ 30fps`，均支持含背景乐与无背景乐（`--props=props-nobgm.json`）双版本渲染。

## 四套视频版本

| Composition ID | 定位 | 时长 | 特点 |
| :--- | :--- | :---: | :--- |
| **`CutD-LiveDemo`**（推荐答辩/展示） | **全模块真实实操演示版** | `96.1s` (`2884f`) | 100% 真实网页确定性 30fps 实操录屏（真拖滑块、3D 机位切换、钠双线相图拖拽、9.5% 噪声下 SG 降噪开关 `60% → 100%`、AR 单层→三层爆炸与 Eye-Box 联动），全程克制正视 + 清晰步骤字幕 + 极轻氛围底乐 |
| `CutA-DarkroomKeynote` | 暗室光学发布会预告 | `36.5s` (`1094f`) | 深色暗室质感 + 3D 光学台聚光悬浮 + 钠双线拉杆对比 + 81.3% 里程表与 8 组解析表 + AR 爆炸透视 |
| `CutB-StudioPrecision` | 瓷白精密实验台导览 | `35.5s` (`1062f`) | 瓷白亮底 + 2.5D 公式浮窗贴落 + 15° 斜刃实时换肤 + 8 组验证行逐条嵌入 + Eye-Box 升降臂拉升 |
| `CutC-BeatSyncShowcase` | 130 BPM 节拍快闪秀 | `32.0s` (`958f`) | 预告三连快剪 + 节拍三通道列表 + 钠双线漫画分屏 + 雷达圆心光圈匹配切入 AR 4× 特写 |

## 本地复现与渲染

> 为保持公共 Git 仓库轻量化，本地采集的 2×/4× PNG 切片（`public/textures/live/`）、原始 30fps 录屏片段（`public/video/`）、本地音频素材（`public/audio/`）及成品 MP4（`out/`）均已通过 `.gitignore` 忽略。

```bash
# 1. 启动 SpectroLab 本地预览服务（在 entries/v1 目录）
cd ../../entries/v1
npm install && npm run build
npx vite preview --host 127.0.0.1 --port 4177 --strictPort

# 2. 采集实操演示录屏与轻柔氛围底乐（在 report/promo-video 目录）
cd ../../report/promo-video
npm install
python scripts/make-ambient-bed.py
PREVIEW_URL=http://127.0.0.1:4177 npm run record:demo

# （可选）采集 Cut A / B / C 所需的 2x/4x 静态截图
PREVIEW_URL=http://127.0.0.1:4177 npm run capture

# 3. 渲染成片（带配乐 / 无配乐双版）
npm run render:d
npm run render:d:nobgm
```

如需指定本地 Chrome 路径或持久化配置目录，可设置环境变量 `CHROME_PATH` 与 `CHROME_USER_DATA_DIR`。

## 署名与数据说明

- 全部光学曲线、光谱线波长与验证误差均由 `entries/v1` 物理方程与公开 NIST 原子光谱标准实时计算，无虚构数据与个人隐私信息。
- Maintained by **Tanner**.
