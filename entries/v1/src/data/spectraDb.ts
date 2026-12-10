import type { DoubletPreset, EngineeringDesignPreset, SpectrumSource } from "../physics/types";

/**
 * Reference and test spectral light sources.
 * Atomic emission lines are curated from NIST Atomic Spectra Database (ASD)
 * visible strong transitions (380–780 nm, air wavelengths) with teaching-normalized
 * relative intensities. Continuous / LED / hybrid models explicitly note their analytical form.
 */
export const REFERENCE_SOURCES: SpectrumSource[] = [
  {
    id: "hydrogen",
    name: "氢原子发射灯 (H 巴尔末系)",
    shortName: "氢灯 (H)",
    kind: "line",
    sourceRef: "NIST ASD (H I Balmer series: Hα 656.28, Hβ 486.13, Hγ 434.05, Hδ 410.17 nm)",
    inReferenceDb: true,
    lines: [
      { wavelengthNm: 410.17, intensity: 0.28, label: "Hδ" },
      { wavelengthNm: 434.05, intensity: 0.48, label: "Hγ" },
      { wavelengthNm: 486.13, intensity: 0.78, label: "Hβ" },
      { wavelengthNm: 656.28, intensity: 1.0, label: "Hα" }
    ]
  },
  {
    id: "sodium",
    name: "钠蒸气灯 (Na 含 D 双线)",
    shortName: "钠灯 (Na)",
    kind: "line",
    sourceRef: "NIST ASD (Na I D1 589.592 nm, D2 588.995 nm + subordinate visible lines)",
    inReferenceDb: true,
    lines: [
      { wavelengthNm: 498.28, intensity: 0.14, label: "Na 498" },
      { wavelengthNm: 568.82, intensity: 0.24, label: "Na 569" },
      { wavelengthNm: 588.995, intensity: 1.0, label: "Na D₂" },
      { wavelengthNm: 589.592, intensity: 0.85, label: "Na D₁" },
      { wavelengthNm: 616.07, intensity: 0.2, label: "Na 616" }
    ]
  },
  {
    id: "mercury",
    name: "高压汞灯 (Hg 特征谱线)",
    shortName: "汞灯 (Hg)",
    kind: "line",
    sourceRef: "NIST ASD (Hg I visible lines: 404.66, 435.83, 546.07, 576.96, 579.07 nm)",
    inReferenceDb: true,
    lines: [
      { wavelengthNm: 404.66, intensity: 0.55, label: "Hg h" },
      { wavelengthNm: 435.83, intensity: 0.92, label: "Hg g" },
      { wavelengthNm: 546.07, intensity: 1.0, label: "Hg e (绿)" },
      { wavelengthNm: 576.96, intensity: 0.72, label: "Hg 黄₁" },
      { wavelengthNm: 579.07, intensity: 0.7, label: "Hg 黄₂" }
    ]
  },
  {
    id: "helium",
    name: "氦气放电灯 (He 特征谱线)",
    shortName: "氦灯 (He)",
    kind: "line",
    sourceRef: "NIST ASD (He I strong visible lines: 447.15, 501.57, 587.56, 667.82, 706.52 nm)",
    inReferenceDb: true,
    lines: [
      { wavelengthNm: 447.15, intensity: 0.62, label: "He 蓝" },
      { wavelengthNm: 471.31, intensity: 0.28, label: "He 471" },
      { wavelengthNm: 501.57, intensity: 0.52, label: "He 绿" },
      { wavelengthNm: 587.56, intensity: 1.0, label: "He D₃" },
      { wavelengthNm: 667.82, intensity: 0.74, label: "He 红" },
      { wavelengthNm: 706.52, intensity: 0.42, label: "He 深红" }
    ]
  },
  {
    id: "neon",
    name: "氖气放电灯 (Ne 橙红谱系)",
    shortName: "氖灯 (Ne)",
    kind: "line",
    sourceRef: "NIST ASD (Ne I persistent orange-red lines: 540.06 to 703.24 nm)",
    inReferenceDb: true,
    lines: [
      { wavelengthNm: 540.06, intensity: 0.34, label: "Ne 绿" },
      { wavelengthNm: 585.25, intensity: 0.92, label: "Ne 黄" },
      { wavelengthNm: 614.31, intensity: 0.76, label: "Ne 橙₁" },
      { wavelengthNm: 640.22, intensity: 1.0, label: "Ne 橙红" },
      { wavelengthNm: 650.65, intensity: 0.68, label: "Ne 红₁" },
      { wavelengthNm: 692.95, intensity: 0.54, label: "Ne 红₂" }
    ]
  },
  {
    id: "incandescent",
    name: "钨丝白炽灯 (连续黑体近似)",
    shortName: "白炽灯",
    kind: "continuous",
    sourceRef: "Analytical Planck blackbody radiator approximation (T = 2900 K)",
    inReferenceDb: true,
    temperatureK: 2900
  },
  {
    id: "white-led",
    name: "白光 LED (蓝芯 + 黄粉近似)",
    shortName: "白光 LED",
    kind: "continuous",
    sourceRef: "Teaching dual-Gaussian approximation (InGaN 452 nm + YAG:Ce 565 nm phosphor)",
    inReferenceDb: true,
    bands: [
      { centerNm: 452, fwhmNm: 22, intensity: 0.96 },
      { centerNm: 565, fwhmNm: 115, intensity: 0.82 }
    ]
  }
];

/** Extra sources for extended lab experiments and unknown-class rejection testing. */
export const EXTRA_SOURCES: SpectrumSource[] = [
  {
    id: "fluorescent",
    name: "三基色荧光灯 (混合光谱)",
    shortName: "荧光灯",
    kind: "hybrid",
    sourceRef: "Teaching hybrid model: Hg discharge lines + phosphor emission bands",
    inReferenceDb: false,
    lines: [
      { wavelengthNm: 435.83, intensity: 0.72, label: "Hg 436" },
      { wavelengthNm: 546.07, intensity: 1.0, label: "Tb/Hg 546" },
      { wavelengthNm: 611.5, intensity: 0.88, label: "Eu 611" }
    ],
    bands: [
      { centerNm: 450, fwhmNm: 40, intensity: 0.28 },
      { centerNm: 550, fwhmNm: 55, intensity: 0.32 },
      { centerNm: 612, fwhmNm: 35, intensity: 0.35 }
    ]
  },
  {
    id: "rgb-laser",
    name: "AR 三基色激光 (窄带 RGB)",
    shortName: "RGB 激光",
    kind: "line",
    sourceRef: "Synthetic AR display reference (450 / 532 / 635 nm narrow-band emitters)",
    inReferenceDb: false,
    lines: [
      { wavelengthNm: 450, intensity: 0.9, label: "Blue 450" },
      { wavelengthNm: 532, intensity: 1.0, label: "Green 532" },
      { wavelengthNm: 635, intensity: 0.92, label: "Red 635" }
    ]
  },
  {
    id: "cadmium-unknown",
    name: "镉灯 (Cd · 库外未知测试源)",
    shortName: "镉灯 (未知)",
    kind: "line",
    sourceRef: "NIST ASD (Cd I 467.81, 479.99, 508.58, 643.85 nm) — excluded from ref DB for rejection test",
    inReferenceDb: false,
    lines: [
      { wavelengthNm: 467.81, intensity: 0.62, label: "Cd 468" },
      { wavelengthNm: 479.99, intensity: 0.88, label: "Cd 480" },
      { wavelengthNm: 508.58, intensity: 0.94, label: "Cd 509" },
      { wavelengthNm: 643.85, intensity: 1.0, label: "Cd 644" }
    ]
  },
  {
    id: "lithium-unknown",
    name: "锂灯 (Li · 库外未知测试源)",
    shortName: "锂灯 (未知)",
    kind: "line",
    sourceRef: "NIST ASD (Li I 460.29, 610.36, 670.78 nm) — excluded from ref DB for rejection test",
    inReferenceDb: false,
    lines: [
      { wavelengthNm: 460.29, intensity: 0.38, label: "Li 460" },
      { wavelengthNm: 610.36, intensity: 0.58, label: "Li 610" },
      { wavelengthNm: 670.78, intensity: 1.0, label: "Li 671" }
    ]
  }
];

export const ALL_SOURCES: SpectrumSource[] = [...REFERENCE_SOURCES, ...EXTRA_SOURCES];

export const DOUBLET_PRESETS: DoubletPreset[] = [
  {
    id: "d50",
    name: "500 / 550 nm（Δλ = 50 nm）",
    lambda1Nm: 500,
    lambda2Nm: 550,
    note: "宽间隔双线，基础低刻线光栅即可轻松分开"
  },
  {
    id: "d10",
    name: "500 / 510 nm（Δλ = 10 nm）",
    lambda1Nm: 500,
    lambda2Nm: 510,
    note: "中等间隔，宽狭缝或低采样像素下开始出现拖尾混叠"
  },
  {
    id: "d2",
    name: "500 / 502 nm（Δλ = 2 nm）",
    lambda1Nm: 500,
    lambda2Nm: 502,
    note: "窄间隔双线，需收窄狭缝并保证足够照明宽度与采样数"
  },
  {
    id: "sodium-d",
    name: "589.0 / 589.6 nm（钠 D 双线）",
    lambda1Nm: 589.0,
    lambda2Nm: 589.6,
    note: "经典高分辨基准，要求理论 R = |m|N ≥ 983 且狭缝与像素均满足窄带条件"
  }
];

export const ENGINEERING_PRESETS: EngineeringDesignPreset[] = [
  {
    id: "compact-vis",
    name: "方案 A：便携全可见光型",
    targetUse: "任务一 · 380–780 nm 紧凑全波段覆盖",
    config: {
      grooveDensityPerMm: 350,
      illuminatedWidthMm: 4,
      slitWidthMm: 0.12,
      screenDistanceMm: 160,
      detectorWidthMm: 36,
      detectorCenterMm: 33,
      detectorPixels: 1024,
      orders: [0, 1]
    },
    notes: "采用较低刻线密度与短屏距，让 380–780 nm 的 +1 级光谱完整落入 36 mm 紧凑传感器，便携性最优但钠双线无法分开。"
  },
  {
    id: "balanced-lab",
    name: "方案 B：教学均衡通用型",
    targetUse: "全波段覆盖与中等分辨率折中",
    config: {
      grooveDensityPerMm: 600,
      illuminatedWidthMm: 6,
      slitWidthMm: 0.08,
      screenDistanceMm: 200,
      detectorWidthMm: 72,
      detectorCenterMm: 76,
      detectorPixels: 1536,
      orders: [0, 1]
    },
    notes: "600 lines/mm 配合 200 mm 屏距与 72 mm 探测器，兼顾 380–780 nm 全范围、较高进光量与亚纳米级分辨潜力。"
  },
  {
    id: "high-res-sodium",
    name: "方案 C：钠双线高分辨型",
    targetUse: "任务二 · 相邻谱线精细分离（可分 589.0/589.6 nm）",
    config: {
      grooveDensityPerMm: 900,
      illuminatedWidthMm: 12,
      slitWidthMm: 0.05,
      screenDistanceMm: 280,
      detectorWidthMm: 80,
      detectorCenterMm: 170,
      detectorPixels: 2048,
      orders: [1]
    },
    notes: "高刻线密度 + 宽照明光束（N = 10800）+ 0.05 mm 窄狭缝 + 长屏距，轻松分辨钠 D 双线，但牺牲了光通量、体积与全波段一次性覆盖。"
  },
  {
    id: "high-throughput",
    name: "方案 D：宽缝高通量弱光型",
    targetUse: "弱光快速采样对比组（展示狭缝加宽代价）",
    config: {
      grooveDensityPerMm: 500,
      illuminatedWidthMm: 5,
      slitWidthMm: 0.5,
      screenDistanceMm: 180,
      detectorWidthMm: 56,
      detectorCenterMm: 56,
      detectorPixels: 512,
      orders: [0, 1]
    },
    notes: "0.50 mm 宽狭缝带来 10× 相对进光量，但狭缝几何展宽主导总 FWHM，导致 500/502 nm 与钠双线明显混叠。"
  }
];
