/**
 * Centralized declarative optical catalog — eliminates scattered magic numbers
 * and hardcoded constants across physics solvers and UI views.
 */
import type { SpectrometerConfig, SpectrumSource, WaveguideConfig } from "../physics/types";

export const VISIBLE_BAND_NM = {
  min: 380,
  max: 780,
  referenceMid: 550
} as const;

export const DEFAULT_SPECTROMETER_CONFIG: SpectrometerConfig = {
  grooveDensityPerMm: 600,
  illuminatedWidthMm: 6,
  slitWidthMm: 0.08,
  screenDistanceMm: 200,
  detectorWidthMm: 78,
  detectorCenterMm: 76,
  detectorPixels: 1536,
  orders: [0, 1]
};

export interface SubstrateMaterial {
  id: string;
  label: string;
  /** Nominal refractive index at reference d-line (587.6 nm). */
  nd: number;
  /** Cauchy dispersion coefficient B in um^2: n(lambda) = nd + B * (1/lambda_um^2 - 1/0.5876^2). */
  cauchyB_um2: number;
}

export const WAVEGUIDE_SUBSTRATES: SubstrateMaterial[] = [
  { id: "bk7", label: "BK7 (1.52)", nd: 1.52, cauchyB_um2: 0.0042 },
  { id: "high-index-glass", label: "高折 (1.80)", nd: 1.8, cauchyB_um2: 0.0118 },
  { id: "linbo3", label: "铌酸锂 (2.20)", nd: 2.2, cauchyB_um2: 0.0215 },
  { id: "sic", label: "SiC (2.60)", nd: 2.6, cauchyB_um2: 0.0337 }
];

export const DEFAULT_WAVEGUIDE_CONFIG: WaveguideConfig = {
  gratingPeriodNm: 420,
  substrateRefractiveIndex: 1.8,
  substrateThicknessMm: 0.75,
  propagationLengthMm: 22,
  incidentAngleDeg: 0,
  order: 1,
  multiLayerMode: false
};

export interface WaveguideChannelSpec {
  id: "blue" | "green" | "red";
  label: string;
  shortLabel: string;
  wavelengthNm: number;
}

export const DEFAULT_WAVEGUIDE_CHANNELS: WaveguideChannelSpec[] = [
  { id: "blue", label: "蓝光 B (450 nm)", shortLabel: "蓝", wavelengthNm: 450 },
  { id: "green", label: "绿光 G (532 nm)", shortLabel: "绿", wavelengthNm: 532 },
  { id: "red", label: "红光 R (635 nm)", shortLabel: "红", wavelengthNm: 635 }
];

/** Physics-based micro-display sources for AR waveguide dispersion & rainbow testing. */
export const WAVEGUIDE_DISPLAY_SOURCES: Record<string, SpectrumSource> = {
  "broadband-led": {
    id: "broadband-led",
    name: "宽带白光 LED",
    shortName: "宽带 LED",
    kind: "continuous",
    sourceRef: "InGaN 455 nm + YAG phosphor 560 nm broadband spectrum",
    inReferenceDb: false,
    bands: [
      { centerNm: 455, fwhmNm: 28, intensity: 0.92 },
      { centerNm: 560, fwhmNm: 120, intensity: 0.85 }
    ]
  },
  "micro-oled": {
    id: "micro-oled",
    name: "Micro-OLED 三峰",
    shortName: "OLED",
    kind: "continuous",
    sourceRef: "RGB tandem Micro-OLED (FWHM ~24 nm per channel)",
    inReferenceDb: false,
    bands: [
      { centerNm: 452, fwhmNm: 22, intensity: 0.92 },
      { centerNm: 532, fwhmNm: 26, intensity: 1.0 },
      { centerNm: 628, fwhmNm: 24, intensity: 0.94 }
    ]
  },
  "rgb-laser": {
    id: "rgb-laser",
    name: "窄带 RGB 激光",
    shortName: "RGB 激光",
    kind: "continuous",
    sourceRef: "Narrowband RGB laser diode / Micro-LED (FWHM ~3.5 nm per channel)",
    inReferenceDb: false,
    bands: [
      { centerNm: 450, fwhmNm: 3.5, intensity: 0.92 },
      { centerNm: 532, fwhmNm: 3.5, intensity: 1.0 },
      { centerNm: 635, fwhmNm: 3.5, intensity: 0.95 }
    ]
  }
};

/** Computes real wavelength-dependent refractive index using Cauchy dispersion anchored at 587.6 nm. */
export function cauchyRefractiveIndex(
  nominalNd: number,
  wavelengthNm: number,
  enableDispersion = true
): number {
  if (!enableDispersion) {
    return nominalNd;
  }
  // Interpolate Cauchy B coefficient smoothly across the glass catalog by nominal nd
  const sorted = [...WAVEGUIDE_SUBSTRATES].sort((a, b) => a.nd - b.nd);
  let cauchyB = sorted[0].cauchyB_um2;
  if (nominalNd >= sorted[sorted.length - 1].nd) {
    cauchyB = sorted[sorted.length - 1].cauchyB_um2;
  } else {
    for (let i = 0; i < sorted.length - 1; i++) {
      if (nominalNd >= sorted[i].nd && nominalNd <= sorted[i + 1].nd) {
        const t = (nominalNd - sorted[i].nd) / (sorted[i + 1].nd - sorted[i].nd);
        cauchyB = sorted[i].cauchyB_um2 + t * (sorted[i + 1].cauchyB_um2 - sorted[i].cauchyB_um2);
        break;
      }
    }
  }
  const lamUm = Math.max(0.35, wavelengthNm * 1e-3);
  const refUm = 0.5876;
  return nominalNd + cauchyB * (1 / (lamUm * lamUm) - 1 / (refUm * refUm));
}
