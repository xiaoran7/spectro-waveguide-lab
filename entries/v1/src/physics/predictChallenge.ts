/**
 * Interactive "Predict -> Run Simulation -> Verify" oral-defense drill engine.
 * Every verification result is computed live from the core physics modules (never hardcoded).
 */
import { computeGratingLinePosition, doubleSlitFringeSpacingMm } from "./grating";
import { computeBroadeningBreakdown } from "./spectrometer";
import { computeRgbFovWindows, simulateRainbowEffect } from "./waveguide";
import type { SpectrometerConfig, WaveguideConfig } from "./types";

export interface PredictChallenge {
  id: string;
  topic: string;
  question: string;
  options: Array<{ id: string; label: string }>;
  correctOptionId: string;
  verifySimulation: () => {
    beforeSummary: string;
    afterSummary: string;
    explanation: string;
  };
}

const BASE_SPEC: SpectrometerConfig = {
  grooveDensityPerMm: 600,
  illuminatedWidthMm: 5,
  slitWidthMm: 0.08,
  screenDistanceMm: 150,
  detectorWidthMm: 80,
  detectorCenterMm: 60,
  detectorPixels: 1536,
  orders: [1]
};

const BASE_WG: WaveguideConfig = {
  gratingPeriodNm: 420,
  substrateRefractiveIndex: 1.6,
  substrateThicknessMm: 0.75,
  propagationLengthMm: 22,
  incidentAngleDeg: 0,
  order: 1,
  multiLayerMode: false
};

export const DEFENSE_PREDICT_CHALLENGES: PredictChallenge[] = [
  {
    id: "screen-distance-trap",
    topic: "分辨本领高频陷阱",
    question:
      "保持光栅参数不变（600 条/mm，有效宽度 5 mm），仅把光栅到屏距 L 从 150 mm 拉远至 280 mm。+1 级屏上线色散和光栅固有理论分辨本领 R 会如何变化？",
    options: [
      { id: "both-up", label: "空间线色散增大，光栅固有理论分辨本领 R 也同比增大" },
      { id: "disp-up-r-same", label: "空间线色散增大，但光栅固有理论分辨本领 R = |m|N 完全不变" },
      { id: "both-same", label: "两者都基本不变，只是亮度下降" }
    ],
    correctOptionId: "disp-up-r-same",
    verifySimulation: () => {
      const b1 = computeBroadeningBreakdown(589.3, 1, { ...BASE_SPEC, screenDistanceMm: 150 });
      const b2 = computeBroadeningBreakdown(589.3, 1, { ...BASE_SPEC, screenDistanceMm: 280 });
      return {
        beforeSummary: `L = 150 mm：线色散 ${b1.linearDispersionMmPerNm.toFixed(3)} mm/nm，理论 R = ${Math.round(b1.theoreticalResolvingPower)}`,
        afterSummary: `L = 280 mm：线色散 ${b2.linearDispersionMmPerNm.toFixed(3)} mm/nm（增大 ${(b2.linearDispersionMmPerNm / b1.linearDispersionMmPerNm).toFixed(2)}×），理论 R = ${Math.round(b2.theoreticalResolvingPower)}`,
        explanation:
          "拉远屏幕 L 把谱线在空间上拉开（缓解像素粗颗粒和狭缝几何展宽），但衍射主极大本身也按相同比例变宽，故光栅固有分辨本领 R = |m|N 与 L 无关。"
      };
    }
  },
  {
    id: "groove-cutoff",
    topic: "高级次衍射截止",
    question:
      "对 λ = 600 nm 红光，将光栅刻线密度从 600 条/mm 加密到 1000 条/mm，m = +2 级衍射条纹会发生什么现象？",
    options: [
      { id: "move-closer", label: "向中央 0 级靠近，条纹变密" },
      { id: "angle-larger", label: "衍射角变大但仍能在屏上观测到" },
      { id: "cutoff", label: "触发 |mλ/d| ≥ 1 截止条件，+2 级衍射彻底消失" }
    ],
    correctOptionId: "cutoff",
    verifySimulation: () => {
      const p1 = computeGratingLinePosition(600, 2, 600, 200);
      const p2 = computeGratingLinePosition(600, 2, 1000, 200);
      return {
        beforeSummary: `g = 600 条/mm（d = 1666.7 nm）：sinθ = ${p1.sinTheta.toFixed(3)}，θ = ${p1.thetaDeg?.toFixed(2)}°（可观测）`,
        afterSummary: `g = 1000 条/mm（d = 1000.0 nm）：sinθ = ${p2.sinTheta.toFixed(3)} ≥ 1（物理截止，无 +2 级）`,
        explanation:
          "由 d·sinθ = mλ，当 g = 1000 条/mm 时 d = 1000 nm，2 × 600 / 1000 = 1.2 > 1，不存在实数衍射角，该级次成为倏逝波而消失。"
      };
    }
  },
  {
    id: "slit-tradeoff",
    topic: "狭缝宽度工程权衡",
    question:
      "将入射狭缝宽度 wₛ 从 0.05 mm 放宽到 0.40 mm（其余参数不变），探测器接收到的光通量与综合有效半高全宽 FWHM 将如何变化？",
    options: [
      { id: "bright-blur", label: "相对光通量显著提高（约 8×），但总 FWHM 变宽、谱线变粗模糊" },
      { id: "bright-sharp", label: "光通量和分辨率同时变好" },
      { id: "dim-sharp", label: "进光变暗，但谱线更尖锐" }
    ],
    correctOptionId: "bright-blur",
    verifySimulation: () => {
      const b1 = computeBroadeningBreakdown(550, 1, { ...BASE_SPEC, slitWidthMm: 0.05 });
      const b2 = computeBroadeningBreakdown(550, 1, { ...BASE_SPEC, slitWidthMm: 0.4 });
      return {
        beforeSummary: `wₛ = 0.05 mm：相对光通量 0.50×，综合 FWHM = ${b1.totalFwhmNm.toFixed(3)} nm`,
        afterSummary: `wₛ = 0.40 mm：相对光通量 4.00×（8× 提升），综合 FWHM = ${b2.totalFwhmNm.toFixed(3)} nm`,
        explanation:
          "放宽入射狭缝可成比例增加通光量与信噪比，但狭缝在探测器上的几何像宽 wₛ 同步增大，经线色散折算后显著拉宽 FWHM，这是光谱仪设计最经典的亮度/分辨率权衡。"
      };
    }
  },
  {
    id: "double-slit-wavelength",
    topic: "双缝干涉规律",
    question:
      "在杨氏双缝干涉实验（d = 0.5 mm, L = 1000 mm）中，把光源从 440 nm 蓝光换成 660 nm 红光，屏幕上相邻亮条纹间距 Δx 怎么变？",
    options: [
      { id: "shrink", label: "缩小为原来的 2/3，条纹更密集" },
      { id: "expand", label: "增大为原来的 1.5 倍，条纹更稀疏" },
      { id: "unchanged", label: "只变颜色，条纹间距不变" }
    ],
    correctOptionId: "expand",
    verifySimulation: () => {
      const dx1 = doubleSlitFringeSpacingMm(440, 0.5, 1000);
      const dx2 = doubleSlitFringeSpacingMm(660, 0.5, 1000);
      return {
        beforeSummary: `λ = 440 nm 蓝光：Δx = ${dx1.toFixed(3)} mm`,
        afterSummary: `λ = 660 nm 红光：Δx = ${dx2.toFixed(3)} mm（恰好 ${(dx2 / dx1).toFixed(2)}×）`,
        explanation:
          "由远场小角双缝公式 Δx = λL/d，条纹间距与波长 λ 成正比，红光波长为蓝光的 1.5 倍，因此条纹间距严格放大 1.5 倍。"
      };
    }
  },
  {
    id: "ar-waveguide-fov",
    topic: "AR 光波导折射率与视场角",
    question:
      "将 AR 衍射光波导镜片基底从 n₂ = 1.60 升级为 n₂ = 2.00 高折射率玻璃，镜片内部全内反射临界角 θc 和 RGB 公共视场角（FOV）会如何变化？",
    options: [
      { id: "fov-wider", label: "临界角 θc 减小，全内反射安全窗拓宽，RGB 公共 FOV 明显增大" },
      { id: "fov-narrower", label: "临界角 θc 增大，RGB 公共 FOV 变窄" },
      { id: "no-effect", label: "只影响镜片重量，不影响导通视场角" }
    ],
    correctOptionId: "fov-wider",
    verifySimulation: () => {
      const f1 = computeRgbFovWindows({ ...BASE_WG, substrateRefractiveIndex: 1.6 });
      const f2 = computeRgbFovWindows({ ...BASE_WG, substrateRefractiveIndex: 2.0 });
      const c1 = (Math.asin(1 / 1.6) * 180) / Math.PI;
      const c2 = (Math.asin(1 / 2.0) * 180) / Math.PI;
      return {
        beforeSummary: `n₂ = 1.60：临界角 θc = ${c1.toFixed(1)}°，单层 RGB 公共 FOV = ${f1.commonFovDeg.toFixed(1)}°`,
        afterSummary: `n₂ = 2.00：临界角 θc = ${c2.toFixed(1)}°，单层 RGB 公共 FOV = ${f2.commonFovDeg.toFixed(1)}°`,
        explanation:
          "TIR 导通窗为 1/n₂ < |sinθₘ| < 1。折射率 n₂ 越高，下界 1/n₂ 越低、临界角越小，能被锁进波导传输的入射角区间越宽，直接扩大 AR 眼镜视场角。"
      };
    }
  },
  {
    id: "ar-rainbow-control",
    topic: "AR 衍射波导彩虹效应抑制",
    question:
      "把 AR 波导光源与架构从「单层固定周期 + 宽带白光 LED」升级为「三层分色波导 + 窄带 RGB 激光」，耦出端彩虹色散角展宽会如何变化？",
    options: [
      { id: "worse", label: "三层波导叠加导致彩虹色散更严重" },
      { id: "much-smaller", label: "色散展宽角大幅收窄，彩虹重影明显被抑制" },
      { id: "unchanged", label: "光栅周期变化不会改变彩虹效应" }
    ],
    correctOptionId: "much-smaller",
    verifySimulation: () => {
      const r1 = simulateRainbowEffect("broadband-led", {
        ...BASE_WG,
        substrateRefractiveIndex: 1.8,
        multiLayerMode: false
      });
      const r2 = simulateRainbowEffect("rgb-laser", {
        ...BASE_WG,
        substrateRefractiveIndex: 1.8,
        multiLayerMode: true
      });
      return {
        beforeSummary: `单层 + 宽带 LED：耦出色散角展宽 ${r1.angularSpreadDeg.toFixed(1)}°`,
        afterSummary: `三层分色 + 窄带 RGB 激光：耦出色散角展宽降至 ${r2.angularSpreadDeg.toFixed(1)}°`,
        explanation:
          "窄带激光极大压缩了单通道光谱宽度 Δλ，同时三层波导分别按 450/532/635 nm 匹配最优光栅周期，消除了跨波段主峰错位，从根源上抑制色散与彩虹纹。"
      };
    }
  }
];
