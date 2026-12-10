import {
  computeGratingLinePosition,
  doubleSlitFringeSpacingMm,
  simulateDoubleSlitProfile,
  theoreticalResolvingPower
} from "./grating";
import {
  analyzeDoubletResolution,
  computeBroadeningBreakdown,
  computeDetectorCoverageNm
} from "./spectrometer";
import { computeWaveguideCoupling } from "./waveguide";
import type {
  EngineeringComparisonRow,
  EngineeringDesignPreset,
  SpectrometerConfig,
  ValidationRow
} from "./types";

function relativeErrorPercent(theory: number, sim: number): number {
  if (Math.abs(theory) < 1e-12) {
    return Math.abs(sim - theory) * 100;
  }
  return (Math.abs(sim - theory) / Math.abs(theory)) * 100;
}

/**
 * Runs 8 independent analytical vs. simulated physical verification checks across
 * double-slit interference, grating diffraction, resolving power, and AR waveguide TIR.
 */
export function runAnalyticalValidationSuite(): ValidationRow[] {
  const rows: ValidationRow[] = [];

  const pushRow = (
    id: string,
    category: string,
    caseDescription: string,
    unit: string,
    theoreticalValue: number,
    simulatedValue: number,
    tolerancePercent = 5.0
  ) => {
    const err = relativeErrorPercent(theoreticalValue, simulatedValue);
    rows.push({
      id,
      category,
      caseDescription,
      unit,
      theoreticalValue,
      simulatedValue,
      relativeErrorPercent: err,
      passed: err <= tolerancePercent
    });
  };

  // 1. Double-slit fringe spacing measured directly from simulated intensity peaks vs lambda*L/d
  const dsTheory = doubleSlitFringeSpacingMm(550, 0.5, 1000); // 1.100 mm
  const dsProfile = simulateDoubleSlitProfile({
    wavelengthNm: 550,
    slitSeparationMm: 0.5,
    slitWidthMm: 0.08,
    screenDistanceMm: 1000,
    screenWidthMm: 6,
    includeSingleSlitEnvelope: false,
    samples: 2401
  });
  // Find first positive maximum near x = +1.1 mm
  let peakPosMm = 0;
  let peakVal = -1;
  for (const pt of dsProfile) {
    if (pt.positionMm > 0.6 && pt.positionMm < 1.6 && pt.intensity > peakVal) {
      peakVal = pt.intensity;
      peakPosMm = pt.positionMm;
    }
  }
  pushRow(
    "v1",
    "双缝干涉",
    "λ=550 nm, d=0.5 mm, L=1000 mm 首级亮纹间距 Δx",
    "mm",
    dsTheory,
    peakPosMm
  );

  // 2. Normal-incidence grating diffraction angle: 600 lines/mm, 500 nm, m=+1
  const g1 = computeGratingLinePosition(500, 1, 600, 200);
  const theta1Theory = (Math.asin(0.3) * 180) / Math.PI;
  pushRow(
    "v2",
    "光栅衍射角",
    "g=600 条/mm, λ=500 nm, m=+1 衍射角 θ",
    "deg",
    theta1Theory,
    g1.thetaDeg ?? NaN
  );

  // 3. Screen position x = L * tan(theta) at 600 lines/mm, 589.3 nm (Na D), L=200 mm
  const g2 = computeGratingLinePosition(589.3, 1, 600, 200);
  const sinTheta2 = 589.3 / (1e6 / 600);
  const x2Theory = 200 * Math.tan(Math.asin(sinTheta2));
  pushRow(
    "v3",
    "光谱位置",
    "g=600 条/mm, λ=589.3 nm, L=200 mm, m=+1 屏上位置 x",
    "mm",
    x2Theory,
    g2.screenPositionMm ?? NaN
  );

  // 4. Higher groove density 1000 lines/mm, λ=656.28 nm (Hα), L=150 mm, m=+1
  const g3 = computeGratingLinePosition(656.28, 1, 1000, 150);
  const x3Theory = 150 * Math.tan(Math.asin(0.65628));
  pushRow(
    "v4",
    "高刻线色散",
    "g=1000 条/mm, Hα=656.28 nm, L=150 mm 屏上位置 x",
    "mm",
    x3Theory,
    g3.screenPositionMm ?? NaN
  );

  // 5. Second-order diffraction m=+2: 300 lines/mm, λ=546.07 nm (Hg green), L=250 mm
  const g4 = computeGratingLinePosition(546.07, 2, 300, 250);
  const sinTheta4 = (2 * 546.07) / (1e6 / 300);
  const x4Theory = 250 * Math.tan(Math.asin(sinTheta4));
  pushRow(
    "v5",
    "二级衍射",
    "g=300 条/mm, Hg=546.07 nm, m=+2, L=250 mm 屏上位置 x",
    "mm",
    x4Theory,
    g4.screenPositionMm ?? NaN
  );

  // 6. Theoretical resolving power R = |m|N: g=600 lines/mm, W=5 mm, m=+1
  const rSim = theoreticalResolvingPower(1, 600, 5);
  pushRow(
    "v6",
    "理论分辨本领",
    "g=600 条/mm, 有效宽度 W=5 mm, m=+1 理想分辨本领 R",
    "无量纲",
    3000,
    rSim
  );

  // 7. Sodium D doublet dispersion check: 900 lines/mm, L=280 mm, Δx between 589.0 & 589.6 nm
  const na1 = computeGratingLinePosition(589.0, 1, 900, 280);
  const na2 = computeGratingLinePosition(589.6, 1, 900, 280);
  const naSepSim =
    na1.screenPositionMm !== null && na2.screenPositionMm !== null
      ? Math.abs(na2.screenPositionMm - na1.screenPositionMm)
      : NaN;
  const sinNaMid = 589.3 / (1e6 / 900);
  const cosNaMid = Math.sqrt(1 - sinNaMid * sinNaMid);
  // First-order Taylor analytical separation dx/dlambda * 0.6 nm
  const naSepTheory = (280 / ((1e6 / 900) * cosNaMid ** 3)) * 0.6;
  pushRow(
    "v7",
    "钠双线色散间距",
    "g=900 条/mm, L=280 mm, 589.0/589.6 nm 屏上间距 Δx",
    "mm",
    naSepTheory,
    naSepSim
  );

  // 8. AR diffractive waveguide TIR diffraction angle: n2=1.8, d=420 nm, λ=532 nm, θi=0°
  const wg = computeWaveguideCoupling(532, {
    gratingPeriodNm: 420,
    substrateRefractiveIndex: 1.8,
    substrateThicknessMm: 0.7,
    propagationLengthMm: 22,
    incidentAngleDeg: 0,
    order: 1,
    multiLayerMode: false
  });
  const wgTheoryDeg = (Math.asin((532 / 420) / 1.8) * 180) / Math.PI;
  pushRow(
    "v8",
    "AR 衍射波导",
    "n₂=1.8, d=420 nm, λ=532 nm, θᵢ=0° 波导内全内反射角 θₘ",
    "deg",
    wgTheoryDeg,
    wg.thetaDeg ?? NaN
  );

  return rows;
}

/** Evaluates multiple engineering spectrometer designs under identical physical metrics. */
export function evaluateEngineeringDesigns(
  presets: EngineeringDesignPreset[],
  currentConfig?: SpectrometerConfig
): EngineeringComparisonRow[] {
  const list: EngineeringDesignPreset[] = currentConfig
    ? [
        ...presets,
        {
          id: "current-user",
          name: "当前实验台配置",
          targetUse: "实时自定义参数对照",
          config: currentConfig,
          notes: "当前在主实验台/分辨实验室调节的实时参数，可直接与三套标准方案横向权衡。"
        }
      ]
    : presets;

  return list.map((preset) => {
    const cfg = preset.config;
    const cov = computeDetectorCoverageNm(cfg);
    const br589 = computeBroadeningBreakdown(589.3, 1, cfg);
    const sodiumCheck = analyzeDoubletResolution(589.0, 589.6, cfg, 1);
    const coversVisible = cov !== null && cov[0] <= 385 && cov[1] >= 775;

    return {
      id: preset.id,
      name: preset.name,
      targetUse: preset.targetUse,
      grooveDensityPerMm: cfg.grooveDensityPerMm,
      illuminatedWidthMm: cfg.illuminatedWidthMm,
      slitWidthMm: cfg.slitWidthMm,
      screenDistanceMm: cfg.screenDistanceMm,
      detectorWidthMm: cfg.detectorWidthMm,
      detectorPixels: cfg.detectorPixels,
      coverageMinNm: cov ? cov[0] : null,
      coverageMaxNm: cov ? cov[1] : null,
      coversVisible380to780: coversVisible,
      theoreticalR: br589.theoreticalResolvingPower,
      effectiveFwhmAt589Nm: br589.totalFwhmNm,
      resolvesSodiumD: sodiumCheck.status === "resolved",
      relativeThroughput: cfg.slitWidthMm / 0.1,
      footprintMm: Math.round(cfg.screenDistanceMm + cfg.detectorWidthMm * 0.6),
      notes: preset.notes
    };
  });
}

/** Triggers client-side CSV download with UTF-8 BOM for seamless Excel viewing. */
export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escapeCell = (cell: string | number) => {
    const s = String(cell);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csvBody = [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join(
    "\n"
  );
  const blob = new Blob(["\uFEFF" + csvBody], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface VisibleInverseSolution {
  feasible: boolean;
  grooveDensityPerMm: number;
  detectorCenterMm: number;
  requiredSpanMm: number;
  coverageMinNm: number | null;
  coverageMaxNm: number | null;
  linearDispersion550: number;
}

/**
 * Task 1 Analytical Inverse Solver:
 * Given enclosure distance L (mm) and detector chip width D_det (mm), finds the highest groove
 * density g in [300, 1000] lines/mm whose +1 order 380–780 nm span fits inside 94% of D_det.
 */
export function solveVisibleSpectrometerGeometry(
  screenDistanceMm: number,
  detectorWidthMm: number
): VisibleInverseSolution {
  const usableSpan = detectorWidthMm * 0.94;
  let bestG = 300;
  let feasible = false;

  for (let g = 1000; g >= 300; g -= 5) {
    const pMin = computeGratingLinePosition(380, 1, g, screenDistanceMm);
    const pMax = computeGratingLinePosition(780, 1, g, screenDistanceMm);
    if (
      pMin.valid &&
      pMax.valid &&
      pMin.screenPositionMm !== null &&
      pMax.screenPositionMm !== null
    ) {
      const span = pMax.screenPositionMm - pMin.screenPositionMm;
      if (span <= usableSpan) {
        bestG = g;
        feasible = true;
        break;
      }
    }
  }

  const pMin = computeGratingLinePosition(380, 1, bestG, screenDistanceMm);
  const pMax = computeGratingLinePosition(780, 1, bestG, screenDistanceMm);
  const centerMm =
    pMin.valid && pMax.valid && pMin.screenPositionMm !== null && pMax.screenPositionMm !== null
      ? Math.round(((pMin.screenPositionMm + pMax.screenPositionMm) / 2) * 10) / 10
      : 60;
  const requiredSpanMm =
    pMin.valid && pMax.valid && pMin.screenPositionMm !== null && pMax.screenPositionMm !== null
      ? pMax.screenPositionMm - pMin.screenPositionMm
      : detectorWidthMm;

  const probeCfg: SpectrometerConfig = {
    grooveDensityPerMm: bestG,
    illuminatedWidthMm: 6,
    slitWidthMm: 0.08,
    screenDistanceMm,
    detectorWidthMm,
    detectorCenterMm: centerMm,
    detectorPixels: 1536,
    orders: [1]
  };
  const cov = computeDetectorCoverageNm(probeCfg);
  const br = computeBroadeningBreakdown(550, 1, probeCfg);

  return {
    feasible,
    grooveDensityPerMm: bestG,
    detectorCenterMm: centerMm,
    requiredSpanMm,
    coverageMinNm: cov ? cov[0] : null,
    coverageMaxNm: cov ? cov[1] : null,
    linearDispersion550: br.linearDispersionMmPerNm
  };
}

/** Triggers client-side Markdown report draft download for the final team report. */
export function downloadMarkdownFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports a report-ready high-resolution PNG from any lab canvas, stamped with
 * clear title, physical axis units, and exact experimental conditions (meets task spec p.14).
 */
export function exportReportCanvasPng(
  sourceCanvas: HTMLCanvasElement | null,
  filename: string,
  title: string,
  conditionsLine: string
): void {
  if (!sourceCanvas) {
    return;
  }
  const padX = 28;
  const headerH = 66;
  const footerH = 34;
  const out = document.createElement("canvas");
  out.width = sourceCanvas.width + padX * 2;
  out.height = sourceCanvas.height + headerH + footerH;
  const ctx = out.getContext("2d");
  if (!ctx) {
    return;
  }

  ctx.fillStyle = "#0b111c";
  ctx.fillRect(0, 0, out.width, out.height);

  const scale = Math.max(1, sourceCanvas.width / 860);
  ctx.fillStyle = "#f8fafc";
  ctx.font = `600 ${Math.round(16 * scale)}px Inter, "HarmonyOS Sans SC", "Microsoft YaHei UI", sans-serif`;
  ctx.fillText(title, padX, Math.round(28 * scale));

  ctx.fillStyle = "#94a3b8";
  ctx.font = `400 ${Math.round(12 * scale)}px Inter, "HarmonyOS Sans SC", "Microsoft YaHei UI", sans-serif`;
  ctx.fillText(conditionsLine, padX, Math.round(49 * scale));

  ctx.drawImage(sourceCanvas, padX, headerH);

  ctx.fillStyle = "#64748b";
  ctx.font = `400 ${Math.round(11 * scale)}px Inter, "HarmonyOS Sans SC", "Microsoft YaHei UI", sans-serif`;
  ctx.fillText(
    "Spectro-Waveguide Lab · 物理仿真导出图（含实验条件与单位标注）",
    padX,
    out.height - Math.round(12 * scale)
  );

  const url = out.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
