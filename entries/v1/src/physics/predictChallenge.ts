/**
 * Dynamic, zero-hardcoded oral-defense "Predict -> Simulate -> Verify" challenge generator.
 * Generates fresh physics perturbations directly from the user's live spectrometer & waveguide state.
 */
import { DEFAULT_SPECTROMETER_CONFIG, DEFAULT_WAVEGUIDE_CONFIG } from "../data/opticalCatalog";
import { computeGratingLinePosition, doubleSlitFringeSpacingMm } from "./grating";
import { createSeededRng } from "./identifier";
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

/** Dynamically generates a randomized oral-defense question grounded in live configs. */
export function generateDefenseChallenge(
  liveSpec: SpectrometerConfig = DEFAULT_SPECTROMETER_CONFIG,
  liveWg: WaveguideConfig = DEFAULT_WAVEGUIDE_CONFIG,
  seed = 1
): PredictChallenge {
  const rng = createSeededRng(seed * 2654435761);
  const kind = Math.abs(seed) % 6;

  if (kind === 0) {
    // Dynamic L-distance trap perturbation
    const L1 = Math.max(100, Math.min(200, Math.round((110 + rng() * 60) / 10) * 10));
    const L2 = Math.min(300, L1 + 100 + Math.round((rng() * 40) / 10) * 10);
    const g = liveSpec.grooveDensityPerMm;
    const W = liveSpec.illuminatedWidthMm;
    return {
      id: `dyn-L-${seed}`,
      topic: "屏距与分辨本领陷阱",
      question: `基于当前光栅（${g} 条/mm，照明宽度 ${W.toFixed(1)} mm），将观察屏距离 L 从 ${L1} mm 增大至 ${L2} mm。空间线色散 dx/dλ 与光栅固有理论分辨本领 R = |m|N 将如何变化？`,
      options: [
        { id: "both-up", label: "线色散和光栅固有分辨本领 R 同比增大" },
        { id: "disp-up-r-same", label: "线色散同比增大，但光栅固有理论分辨本领 R 保持不变" },
        { id: "both-down", label: "两者同时减小" }
      ],
      correctOptionId: "disp-up-r-same",
      verifySimulation: () => {
        const b1 = computeBroadeningBreakdown(589.3, 1, { ...liveSpec, screenDistanceMm: L1 });
        const b2 = computeBroadeningBreakdown(589.3, 1, { ...liveSpec, screenDistanceMm: L2 });
        return {
          beforeSummary: `L = ${L1} mm：dx/dλ = ${b1.linearDispersionMmPerNm.toFixed(3)} mm/nm，理论 R = ${Math.round(b1.theoreticalResolvingPower)}`,
          afterSummary: `L = ${L2} mm：dx/dλ = ${b2.linearDispersionMmPerNm.toFixed(3)} mm/nm（${(b2.linearDispersionMmPerNm / b1.linearDispersionMmPerNm).toFixed(2)}×），理论 R = ${Math.round(b2.theoreticalResolvingPower)}`,
          explanation:
            "增大屏距 L 仅按几何比例拉伸空间色散（缓解像素欠采样与狭缝几何宽），不增加参与衍射的总刻线数 N = gW，故固有分辨本领 R = |m|N 严格不变。"
        };
      }
    };
  }

  if (kind === 1) {
    // Dynamic higher-order cutoff test
    const wl = Math.round(520 + rng() * 140);
    const gLow = 400 + Math.round(rng() * 2) * 100;
    const gHigh = Math.min(1000, Math.ceil(1e6 / (wl * 1.6) / 50) * 50 + 50);
    const pAfter = computeGratingLinePosition(wl, 2, gHigh, liveSpec.screenDistanceMm);
    const isCutoff = !pAfter.valid;
    return {
      id: `dyn-cutoff-${seed}`,
      topic: "高级次衍射截止边界",
      question: `入射单色光 λ = ${wl} nm，将刻线密度从 ${gLow} 条/mm 提高至 ${gHigh} 条/mm，m = +2 级衍射光束会出现什么结果？`,
      options: [
        { id: "smaller", label: "衍射角减小并向中央 0 级靠拢" },
        { id: "larger-valid", label: "衍射角增大，仍在物理可观测范围内" },
        { id: "cutoff", label: "满足 |mλ/d| ≥ 1 物理截止，+2 级衍射消失" }
      ],
      correctOptionId: isCutoff ? "cutoff" : "larger-valid",
      verifySimulation: () => {
        const p1 = computeGratingLinePosition(wl, 2, gLow, liveSpec.screenDistanceMm);
        return {
          beforeSummary: `g = ${gLow} 条/mm：sinθ = ${p1.sinTheta.toFixed(3)}，θ = ${p1.thetaDeg !== null ? `${p1.thetaDeg.toFixed(2)}°` : "截止"}`,
          afterSummary: `g = ${gHigh} 条/mm：sinθ = ${pAfter.sinTheta.toFixed(3)}${pAfter.valid && pAfter.thetaDeg !== null ? `，θ = ${pAfter.thetaDeg.toFixed(2)}°` : " ≥ 1（物理截止，无 +2 级）"}`,
          explanation:
            "由光栅方程 sinθ = mλg / 10⁶，当计算值达到或超过 1 时不存在实衍射角，该级次转化为倏逝波而消失。"
        };
      }
    };
  }

  if (kind === 2) {
    // Dynamic slit width brightness vs FWHM trade-off
    const w1 = 0.05;
    const w2 = Number((0.25 + rng() * 0.35).toFixed(2));
    return {
      id: `dyn-slit-${seed}`,
      topic: "狭缝通光量与分辨率权衡",
      question: `在当前光谱仪下，将入射狭缝宽度 wₛ 从 ${w1.toFixed(2)} mm 放宽至 ${w2.toFixed(2)} mm，通光量与综合半高全宽 FWHM 将如何变化？`,
      options: [
        { id: "bright-blur", label: `进光量增大约 ${(w2 / w1).toFixed(1)}×，但 FWHM 变宽、实际分辨率下降` },
        { id: "both-better", label: "进光量增大且分辨率同时提高" },
        { id: "unchanged", label: "仅影响背景噪声，不影响谱线宽度" }
      ],
      correctOptionId: "bright-blur",
      verifySimulation: () => {
        const b1 = computeBroadeningBreakdown(550, 1, { ...liveSpec, slitWidthMm: w1 });
        const b2 = computeBroadeningBreakdown(550, 1, { ...liveSpec, slitWidthMm: w2 });
        return {
          beforeSummary: `wₛ = ${w1.toFixed(2)} mm：相对光通量 ${(w1 / 0.1).toFixed(2)}×，FWHM = ${b1.totalFwhmNm.toFixed(3)} nm`,
          afterSummary: `wₛ = ${w2.toFixed(2)} mm：相对光通量 ${(w2 / 0.1).toFixed(2)}×，FWHM = ${b2.totalFwhmNm.toFixed(3)} nm`,
          explanation:
            "更宽的狭缝让更多光子进入系统改善信噪比，但其几何像宽 wₛ 经线色散折算后直接拉宽仪器函数，牺牲谱线分辨力。"
        };
      }
    };
  }

  if (kind === 3) {
    // Dynamic double-slit wavelength scaling
    const wl1 = Math.round(410 + rng() * 60);
    const wl2 = Math.round(610 + rng() * 90);
    const dMm = Number((0.3 + rng() * 0.4).toFixed(2));
    const ratio = wl2 / wl1;
    return {
      id: `dyn-ds-${seed}`,
      topic: "双缝干涉波长标度律",
      question: `杨氏双缝实验（d = ${dMm.toFixed(2)} mm, L = 1000 mm）中，入射光由 ${wl1} nm 换为 ${wl2} nm，屏上条纹间距 Δx 如何变化？`,
      options: [
        { id: "shrink", label: `缩小为原来的 ${(1 / ratio).toFixed(2)} 倍` },
        { id: "expand", label: `扩大为原来的 ${ratio.toFixed(2)} 倍，条纹变宽变疏` },
        { id: "same", label: "间距不变，仅条纹颜色改变" }
      ],
      correctOptionId: "expand",
      verifySimulation: () => {
        const dx1 = doubleSlitFringeSpacingMm(wl1, dMm, 1000);
        const dx2 = doubleSlitFringeSpacingMm(wl2, dMm, 1000);
        return {
          beforeSummary: `λ = ${wl1} nm：Δx = ${dx1.toFixed(3)} mm`,
          afterSummary: `λ = ${wl2} nm：Δx = ${dx2.toFixed(3)} mm（实算比例 ${(dx2 / dx1).toFixed(2)}×）`,
          explanation: "由远场双缝干涉条纹公式 Δx = λL/d，条纹间距与波长严格成正比。"
        };
      }
    };
  }

  if (kind === 4) {
    // Dynamic AR waveguide refractive index -> FOV
    const n1 = Number((1.5 + rng() * 0.14).toFixed(2));
    const n2 = Number((1.9 + rng() * 0.36).toFixed(2));
    return {
      id: `dyn-wg-n-${seed}`,
      topic: "AR 波导折射率与视场角",
      question: `保持光栅周期 d = ${liveWg.gratingPeriodNm} nm 不变，将波导基底折射率从 n = ${n1.toFixed(2)} 换为 n = ${n2.toFixed(2)}，全内反射临界角 θc 与 RGB 公共 FOV 会如何变化？`,
      options: [
        { id: "fov-wider", label: "临界角 θc 减小，TIR 窗口变宽，RGB 公共 FOV 明显增大" },
        { id: "fov-narrow", label: "临界角 θc 增大，导致 RGB 公共 FOV 变窄" },
        { id: "same", label: "仅改变镜片厚度需求，不改变 FOV" }
      ],
      correctOptionId: "fov-wider",
      verifySimulation: () => {
        const f1 = computeRgbFovWindows({ ...liveWg, substrateRefractiveIndex: n1 });
        const f2 = computeRgbFovWindows({ ...liveWg, substrateRefractiveIndex: n2 });
        const c1 = (Math.asin(1 / n1) * 180) / Math.PI;
        const c2 = (Math.asin(1 / n2) * 180) / Math.PI;
        return {
          beforeSummary: `n = ${n1.toFixed(2)}：θc = ${c1.toFixed(1)}°，RGB 公共 FOV = ${f1.commonFovDeg.toFixed(1)}°`,
          afterSummary: `n = ${n2.toFixed(2)}：θc = ${c2.toFixed(1)}°，RGB 公共 FOV = ${f2.commonFovDeg.toFixed(1)}°`,
          explanation:
            "全内反射导通条件为 1/n₂ < |sinθₘ| < 1。折射率越高，下限 1/n₂ 越低，允许导通的入射视角跨度随之显著拓宽。"
        };
      }
    };
  }

  // kind === 5: Dynamic AR rainbow dispersion suppression
  return {
    id: `dyn-wg-rainbow-${seed}`,
    topic: "AR 衍射波导彩虹效应抑制",
    question: `在当前折射率 n₂ = ${liveWg.substrateRefractiveIndex.toFixed(2)} 下，把波导系统由「单层波导 + 宽带白光 LED」升级为「三层分色波导 + 窄带 RGB 激光」，耦出端色散角展宽会如何变化？`,
    options: [
      { id: "worse", label: "三层波导叠加导致色散展宽角变大" },
      { id: "reduced", label: "耦出端彩虹色散角大幅收窄，画面色边显著收敛" },
      { id: "same", label: "只提高亮度，不影响色散角" }
    ],
    correctOptionId: "reduced",
    verifySimulation: () => {
      const r1 = simulateRainbowEffect("broadband-led", { ...liveWg, multiLayerMode: false });
      const r2 = simulateRainbowEffect("rgb-laser", { ...liveWg, multiLayerMode: true });
      return {
        beforeSummary: `单层 + 宽带 LED：耦出色散角展宽 ${r1.angularSpreadDeg.toFixed(1)}°`,
        afterSummary: `三层分色 + RGB 激光：耦出色散角展宽降至 ${r2.angularSpreadDeg.toFixed(1)}°`,
        explanation:
          "窄带激光压缩单通道 Δλ，同时三层波导按红绿蓝独立优化光栅周期，消除通道间衍射角错位，从物理根源抑制彩虹效应。"
      };
    }
  };
}

/** Convenience batch of 6 dynamic challenges generated from live spectrometer & waveguide state. */
export function buildDefenseChallengeSet(
  liveSpec: SpectrometerConfig = DEFAULT_SPECTROMETER_CONFIG,
  liveWg: WaveguideConfig = DEFAULT_WAVEGUIDE_CONFIG,
  batchSeed = 0
): PredictChallenge[] {
  return [0, 1, 2, 3, 4, 5].map((offset) =>
    generateDefenseChallenge(liveSpec, liveWg, batchSeed * 6 + offset)
  );
}
