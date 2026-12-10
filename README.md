# Spectro-Waveguide Lab

智能光谱分析仪设计与虚拟实验室（大学物理电磁学与光学期末团队项目 · 课题四），并拓展集成 **AR 智能眼镜衍射光波导（Surface Relief Grating, SRG）色散与彩虹效应仿真模块**。

## 项目定位

- **基础盘（100% 对齐任务书量化指标）**：
  - 二维虚拟光谱仪实验台：光源、入射狭缝、准直系统、衍射光栅、有限尺寸线阵探测器实时光路与光谱渲染。
  - 干涉与衍射模型：双缝干涉（$\Delta x = \lambda L / d$）与多缝光栅分光（$d\sin\theta = m\lambda$，$x = L\tan\theta$，含 $|m\lambda/d| < 1$ 与探测器边界裁切）。
  - 光源模拟与参考库：连续光谱（黑体近似白炽灯）、线状特征光谱（H、Na、Hg、He、Ne 等，参考 NIST ASD）、混合光谱及常见 LED/荧光灯。
  - 分辨能力实验：理论分辨本领 $R = |m|N$ 耦合狭缝展宽与探测器像素采样，内置 4 组双谱线测试（500/550 nm、500/510 nm、500/502 nm、钠双线 589.0/589.6 nm）。
  - 智能光谱识别：基于探测器位置反演波长、峰提取与特征匹配（含噪声、标定偏差与未知类别拒识），支持隐藏标签盲测与正确率统计。
  - 工程优化对比：380–780 nm 可见光覆盖设计、相邻谱线分辨权衡（≥3 组仪器配置对比）及导出原始 CSV / 理论验证对照表。
- **拓展创新（AR 衍射光波导镜片仿真）**：
  - 将光栅方程推广至介质斜入射耦合 $n_2\sin\theta_m - n_1\sin\theta_i = m\lambda / d$，结合全内反射临界角 $\theta_c = \arcsin(1/n_2)$ 判定波导导通区间与视场角（FOV）。
  - 可视化模拟单层光波导下的**色散与彩虹效应（Rainbow Effect）**，对比宽带 LED 与窄带 Micro-OLED / RGB 激光光源的波导成像质量差异，并展示多波导层 / 周期优化思路。

## 技术栈

- **Vite + React 19 + TypeScript + HTML5 Canvas**（纯前端零后端依赖，支持打包为单个独立 HTML 离线交付验收）
- **Vitest**（物理方程解析解自动对照测试，保证数值误差严格受控）

## 快速开始

```bash
npm install
npm run dev
```

### 运行物理理论验证测试

```bash
npm test
```

### 构建独立离线交付包

```bash
# 标准静态站点构建（输出至 dist/）
npm run build

# 单文件离线构建（输出至 dist-singlefile/index.html，双击即可离线打开验收）
npm run build:singlefile
```

## 目录结构（5 人按模块分工）

完整分工与轻量协作约定见 [docs/TEAM_PLAN.md](docs/TEAM_PLAN.md)。

```text
spectro-waveguide-lab/
├── docs/                           # 团队分工、物理建模规范与 AI 纠错留痕
│   ├── TEAM_PLAN.md                # 5 人角色分工、领地与 14 天弹性排期
│   ├── PHYSICS_SPEC.md             # 物理方程、单位约定、近似假设与量化考核对照表
│   └── AI_USAGE_LOG.md             # AI 辅助建模/编码与人工理论验证纠错记录
├── src/
│   ├── physics/                    # 纯物理计算内核（无 UI 依赖，可独立单测）
│   │   ├── types.ts                # 5 人共享的核心 TypeScript 物理数据结构
│   │   ├── grating.ts              # 双缝干涉、光栅方程、理论分辨本领与基础波导耦合
│   │   ├── waveguide/              # [成员 B] AR 衍射光波导耦合、FOV 与彩虹色散计算
│   │   └── identifier/             # [成员 C] 波长反演、寻峰、相似度匹配与盲测引擎
│   ├── data/                       # [成员 C] NIST 特征谱线库、4 组双谱线与工程配置预设
│   ├── features/                   # 按功能页拆分的交互模块（降低 Git 冲突）
│   │   ├── spectrometer/           # [成员 D] 虚拟光谱仪主实验台（光路 + 光谱带 + 曲线）
│   │   ├── resolution/             # [成员 D] 分辨能力与 4 组双谱线对照实验
│   │   ├── identifier/             # [成员 C] 未知光源盲测识别界面
│   │   ├── optimization/           # [成员 D] 380–780 nm 工程优化与理论验证面板
│   │   └── waveguide/              # [成员 B] AR 衍射光波导镜片拓展实验室
│   ├── components/                 # [成员 D] 通用基础 UI 组件
│   ├── utils/                      # [成员 D] 波长转 RGB、CSV 导出、可复现噪声工具
│   ├── App.tsx
│   └── main.tsx
├── experiments/                    # [成员 E] 实验原始数据与素材归档
│   ├── data/                       # 导出的原始仿真 CSV、理论误差表与盲测统计
│   ├── charts/                     # 报告用实验曲线与对比图表
│   └── physical/                   # [成员 B/E] 可选低成本实物验证照片与视频
├── report/                         # [成员 E] 8–12 页项目报告、视频脚本、答辩 PPT 与权重表
├── tests/                          # [成员 A] Vitest 物理方程解析解与算法校验
├── AGENTS.md                       # 轻量团队协作底线
├── CHANGELOG.md
└── README.md
```

## 参考资料与数据源

- OpenStax *University Physics, Volume 3*, Chapter 4: Diffraction Gratings
- [NIST Atomic Spectra Database (ASD)](https://physics.nist.gov/asd)
- Kress, B. C. *Optical Architectures for Augmented-, Virtual-, and Mixed-Reality Headsets* (SPIE, 2020)

## License

MIT — Maintained by Tanner & Team.
