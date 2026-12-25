# Spectro-Waveguide Lab

**Interactive virtual optics experiments for university physics: spectroscopy, diffraction, resolution, spectral recognition and AR display waveguides.**

This MIT-licensed educational project lets students vary optical parameters, compare calculated results with theory, and export experiment data. Four independently built implementations explore different approaches to the same coursework.

**Start here:** [Download the source ZIP](https://github.com/xiaoran7/spectro-waveguide-lab/archive/refs/heads/main.zip) and extract it. No account or optical hardware is required for the virtual experiments.

| Implementation | What to explore | How to run |
| --- | --- | --- |
| [v1 · SpectroLab](entries/v1/README.md) | 3D/2D spectrometer, resolution maps, spectral recognition, AR waveguide and HUD preview | `cd entries/v1`, `npm ci`, `npm run dev` |
| [v2 · 棱谱](entries/v2/README.md) | Double-slit interference, spectrometer, resolution, recognition and waveguide | Open [`entries/v2/index.html`](entries/v2/index.html) locally in a modern browser |
| [v3 · Python lab](entries/v3/README.md) | Spectrometry, calibration, convergence, design and experiment bundles; no AR module | Python 3.10+: `python entries/v3/server.py`; browse to `http://127.0.0.1:8765` |
| [v4 · Virtual lab](entries/v4/README.md) | Guided 3D workbench, diffraction, resolution, recognition and AR waveguide | Open the [offline single-file HTML](entries/v4/光栅光谱分析虚拟实验室-单文件.html) locally |

**Teaching ideas:** vary slit spacing and screen distance, compare sodium double-line resolution as grating density changes, or explore how incidence angle affects total internal reflection. These are calculated teaching models, not calibrated physical instruments or measured optical performance. See the [shared physics specification](docs/PHYSICS_SPEC.md) and each implementation's documentation for assumptions and validation limits.

## 项目简介

智能光谱分析仪设计与虚拟实验室（大学物理电磁学与光学期末团队项目 · 课题四），并拓展集成 **AR 智能眼镜衍射光波导（Surface Relief Grating, SRG）色散与彩虹效应仿真模块**。

## 协作方式（4 人赛马 + 定稿提交）

- **独立赛马**：4 位成员分别在 `entries/v1/` ~ `entries/v4/` 独立实现一版原型，**不限技术栈**（纯 HTML、React/Vite、Vue、Python 等均可），互不冲突。
- **可选参考模板**：想用 Vite + React + TypeScript 起步的同学可直接复制 `starter/` 到自己的 `entries/vX/` 目录。
- **挑优定稿**：赛马结束后将最优版本（或融合各家亮点后的版本）放入 `final/`，统一导出实验数据至 `experiments/` 并完成 `report/` 中的报告与演示视频。

## 目录结构

```text
spectro-waveguide-lab/
├── entries/                # 4 人独立赛马区（每人一版，互不冲突，技术栈不限）
│   ├── v1/
│   ├── v2/
│   ├── v3/
│   └── v4/
├── starter/                # 可选 Vite + React + TS 参考骨架（含基础物理函数与单测）
├── final/                  # 赛马选定/融合后的最终提交版本
├── docs/                   # 共享物理公式规范、赛马认领模板与 AI 使用记录
│   ├── PHYSICS_SPEC.md
│   ├── TEAM_PLAN.md
│   └── AI_USAGE_LOG.md
├── experiments/            # 原始实验数据、图表与可选实物验证素材
│   ├── data/
│   ├── charts/
│   └── physical/
├── report/                 # 8–12 页项目报告、演示视频脚本、答辩材料与权重表
├── AGENTS.md
├── CHANGELOG.md
└── README.md
```

## 快速体验参考模板 (`starter/`)

```bash
cd starter
npm install
npm run dev

# 物理公式解析解单测
npm test

# 打包为单个离线 HTML（输出至 starter/dist-singlefile/index.html）
npm run build:singlefile
```

## Python 独立赛马版 (`entries/v3/`)

Python 3.10+，仅标准库，无需安装第三方依赖：

```bash
python entries/v3/server.py
# 浏览器访问 http://127.0.0.1:8765

python entries/v3/checks/check_stage2.py
python entries/v3/checks/check_stage2_http.py
```

Windows也可双击 `entries/v3/start.bat`。本版聚焦光谱仪实验，AR波导拓展未实现。详见[Entry v3](entries/v3/README.md)与[模型及验证边界](entries/v3/STAGE2.md)。

## 参考资料与数据源

- OpenStax *University Physics, Volume 3*, Chapter 4: Diffraction Gratings
- [NIST Atomic Spectra Database (ASD)](https://physics.nist.gov/asd)
- Kress, B. C. *Optical Architectures for Augmented-, Virtual-, and Mixed-Reality Headsets* (SPIE, 2020)

## License

MIT — Maintained by Tanner & Team.
