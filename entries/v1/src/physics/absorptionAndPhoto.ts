/**
 * Absorption spectroscopy (Kirchhoff dark-line model) and synthetic / uploaded
 * spectral strip image extraction with two-point wavelength calibration.
 */
import { createSeededRng } from "./identifier";
import { planckRelativeIntensity } from "./spectrometer";
import { wavelengthToRgb } from "./wavelengthColor";
import type { DetectorSample, SpectrumSource } from "./types";

export interface AbsorptionMedium {
  id: string;
  name: string;
  sourceRef: string;
  /** Characteristic dark absorption lines (wavelength nm, optical depth in (0, 1], natural/instrument width nm). */
  lines: Array<{ wavelengthNm: number; depth: number; fwhmNm: number; label: string }>;
}

export const ABSORPTION_MEDIA: AbsorptionMedium[] = [
  {
    id: "fraunhofer-solar",
    name: "太阳夫琅禾费暗线（H/Na/Fe）",
    sourceRef: "NIST & Solar Fraunhofer standard lines (C 656.3, D 589.3, b 518.4, F 486.1, G 430.8 nm)",
    lines: [
      { wavelengthNm: 430.8, depth: 0.72, fwhmNm: 2.8, label: "G (Fe/Ca)" },
      { wavelengthNm: 486.13, depth: 0.84, fwhmNm: 3.0, label: "F (Hβ)" },
      { wavelengthNm: 518.36, depth: 0.68, fwhmNm: 2.5, label: "b₁ (Mg)" },
      { wavelengthNm: 589.0, depth: 0.88, fwhmNm: 1.6, label: "D₂ (Na)" },
      { wavelengthNm: 589.59, depth: 0.82, fwhmNm: 1.6, label: "D₁ (Na)" },
      { wavelengthNm: 656.28, depth: 0.86, fwhmNm: 3.2, label: "C (Hα)" },
      { wavelengthNm: 686.7, depth: 0.75, fwhmNm: 3.5, label: "B (O₂ 大气)" }
    ]
  },
  {
    id: "sodium-vapor",
    name: "低温钠蒸气吸收池（Na D 吸收暗线）",
    sourceRef: "Kirchhoff resonance absorption at Na I 588.995 / 589.592 nm",
    lines: [
      { wavelengthNm: 588.995, depth: 0.94, fwhmNm: 1.5, label: "Na D₂" },
      { wavelengthNm: 589.592, depth: 0.9, fwhmNm: 1.5, label: "Na D₁" }
    ]
  },
  {
    id: "hydrogen-cloud",
    name: "氢原子云吸收谱（巴尔末暗线）",
    sourceRef: "Balmer series absorption transitions (Hα–Hδ)",
    lines: [
      { wavelengthNm: 410.17, depth: 0.58, fwhmNm: 2.6, label: "Hδ" },
      { wavelengthNm: 434.05, depth: 0.7, fwhmNm: 2.8, label: "Hγ" },
      { wavelengthNm: 486.13, depth: 0.82, fwhmNm: 3.0, label: "Hβ" },
      { wavelengthNm: 656.28, depth: 0.9, fwhmNm: 3.4, label: "Hα" }
    ]
  },
  {
    id: "chlorophyll-band",
    name: "叶绿素溶液吸收带（红蓝双峰吸收）",
    sourceRef: "Teaching molecular absorption bands (~435 nm Soret & ~662 nm Qy bands)",
    lines: [
      { wavelengthNm: 435, depth: 0.92, fwhmNm: 42, label: "蓝紫吸收带" },
      { wavelengthNm: 662, depth: 0.88, fwhmNm: 36, label: "红光吸收带" }
    ]
  }
];

export interface AbsorptionSample {
  wavelengthNm: number;
  continuum: number;
  transmittance: number;
  transmittedIntensity: number;
}

/**
 * Evaluates Kirchhoff absorption spectrum across 380–780 nm:
 * T(lambda) = exp(-sum tau_i(lambda)), I(lambda) = I_blackbody(lambda, T) * T(lambda)
 */
export function simulateAbsorptionSpectrum(
  medium: AbsorptionMedium,
  continuumTempK = 5500,
  instrumentFwhmNm = 1.5,
  samplesCount = 401
): AbsorptionSample[] {
  const out: AbsorptionSample[] = [];
  const n = Math.max(80, samplesCount);
  const fwhmToSigma = 1 / 2.35482;

  for (let i = 0; i < n; i++) {
    const wavelengthNm = 380 + (400 * i) / (n - 1);
    const continuum = planckRelativeIntensity(wavelengthNm, continuumTempK);
    let opticalDepthSum = 0;

    for (const line of medium.lines) {
      const effFwhm = Math.hypot(line.fwhmNm, instrumentFwhmNm);
      const sigma = effFwhm * fwhmToSigma;
      const d = wavelengthNm - line.wavelengthNm;
      // Map desired fractional dip depth in (0, 0.98) to peak optical depth tau0 = -ln(1 - depth)
      const tau0 = -Math.log(Math.max(0.02, 1 - line.depth));
      opticalDepthSum += tau0 * Math.exp(-0.5 * (d / sigma) ** 2);
    }

    const transmittance = Math.exp(-opticalDepthSum);
    out.push({
      wavelengthNm,
      continuum,
      transmittance,
      transmittedIntensity: continuum * transmittance
    });
  }

  return out;
}

export interface CalibrationPoint {
  pixelX: number;
  wavelengthNm: number;
}

/**
 * Linear two-point pixel-to-wavelength calibration (standard method for DIY CD/phone spectrometers):
 * lambda(x) = lambda1 + (x - x1) * (lambda2 - lambda1) / (x2 - x1)
 */
export function calibratePixelStripToSamples(
  rowIntensities: number[],
  pointA: CalibrationPoint,
  pointB: CalibrationPoint
): {
  samples: Array<{ pixelX: number; wavelengthNm: number; intensity: number }>;
  nmPerPixel: number;
} {
  const dx = pointB.pixelX - pointA.pixelX;
  if (Math.abs(dx) < 1e-6) {
    throw new RangeError("Two calibration points must have distinct pixel positions");
  }
  const nmPerPixel = (pointB.wavelengthNm - pointA.wavelengthNm) / dx;
  const maxVal = Math.max(...rowIntensities, 1e-9);
  const samples = rowIntensities.map((v, pixelX) => ({
    pixelX,
    wavelengthNm: pointA.wavelengthNm + (pixelX - pointA.pixelX) * nmPerPixel,
    intensity: Math.max(0, v / maxVal)
  }));
  return { samples, nmPerPixel };
}

/**
 * Converts a calibrated wavelength-intensity array back into synthetic DetectorSample[]
 * compatible with the core identification engine (given target spectrometer geometry).
 */
export function calibratedStripToDetectorSamples(
  calibrated: Array<{ wavelengthNm: number; intensity: number }>,
  grooveDensityPerMm: number,
  screenDistanceMm: number
): DetectorSample[] {
  const dNm = 1e6 / grooveDensityPerMm;
  const out: DetectorSample[] = [];
  let idx = 0;

  for (const pt of calibrated) {
    if (pt.wavelengthNm < 375 || pt.wavelengthNm > 785) {
      continue;
    }
    const sinTheta = pt.wavelengthNm / dNm;
    if (Math.abs(sinTheta) >= 0.99) {
      continue;
    }
    const posMm = screenDistanceMm * Math.tan(Math.asin(sinTheta));
    out.push({
      pixelIndex: idx++,
      positionMm: posMm,
      invertedWavelengthNm: pt.wavelengthNm,
      intensity: pt.intensity
    });
  }
  return out;
}

/**
 * Renders a realistic simulated DIY smartphone+CD spectrometer photograph onto an ImageData-like
 * RGBA buffer (with subtle lens blur, camera noise, and slight dark background) for built-in demo.
 */
export function generateSimulatedPhotoStrip(
  source: SpectrumSource,
  width = 600,
  height = 110,
  seed = 1024
): {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  trueCalA: CalibrationPoint;
  trueCalB: CalibrationPoint;
} {
  const rng = createSeededRng(seed);
  const rgba = new Uint8ClampedArray(width * height * 4);

  // Map x in [40, width-40] linearly to [380, 740] nm
  const xMin = 40;
  const xSpan = width - 80;
  const wlStart = 380;
  const wlSpan = 360;
  const xToWl = (x: number) => wlStart + ((x - xMin) / xSpan) * wlSpan;
  const wlToX = (wl: number) => xMin + ((wl - wlStart) / wlSpan) * xSpan;

  const colIntensity = new Float64Array(width);
  for (let x = 0; x < width; x++) {
    const wl = xToWl(x);
    let val = 0;
    if (source.lines) {
      for (const line of source.lines) {
        const sigma = 2.6;
        val += line.intensity * Math.exp(-0.5 * ((wl - line.wavelengthNm) / sigma) ** 2);
      }
    }
    if (source.bands) {
      for (const b of source.bands) {
        const sigma = b.fwhmNm / 2.35482;
        val += b.intensity * Math.exp(-0.5 * ((wl - b.centerNm) / sigma) ** 2);
      }
    }
    if (source.temperatureK) {
      val += planckRelativeIntensity(Math.max(380, Math.min(780, wl)), source.temperatureK);
    }
    colIntensity[x] = val;
  }

  let peak = 1e-6;
  for (let x = 0; x < width; x++) {
    if (colIntensity[x] > peak) peak = colIntensity[x];
  }

  for (let y = 0; y < height; y++) {
    // Vertical slit beam profile (bright in middle, falls off near top/bottom)
    const dy = (y - height / 2) / (height * 0.34);
    const vProfile = Math.exp(-0.5 * dy * dy * dy * dy);
    for (let x = 0; x < width; x++) {
      const wl = xToWl(x);
      const norm = (colIntensity[x] / peak) * vProfile;
      const noise = (rng() - 0.5) * 0.035;
      const lum = Math.max(0, Math.min(1, norm + 0.02 + noise));
      const { r, g, b } = wavelengthToRgb(Math.max(380, Math.min(780, wl)), lum);
      const offset = (y * width + x) * 4;
      rgba[offset] = Math.min(255, r + 6);
      rgba[offset + 1] = Math.min(255, g + 8);
      rgba[offset + 2] = Math.min(255, b + 14);
      rgba[offset + 3] = 255;
    }
  }

  // Pick two well-separated known calibration landmarks (e.g. 435.8 nm & 546.1 nm for Hg/fluorescent)
  const linesSorted = source.lines
    ? [...source.lines].filter((l) => l.intensity >= 0.4).sort((a, b) => a.wavelengthNm - b.wavelengthNm)
    : [];
  const calWlA = linesSorted.length >= 2 ? linesSorted[0].wavelengthNm : 435.83;
  const calWlB = linesSorted.length >= 2 ? linesSorted[linesSorted.length - 1].wavelengthNm : 546.07;

  return {
    rgba,
    width,
    height,
    trueCalA: { pixelX: Math.round(wlToX(calWlA)), wavelengthNm: calWlA },
    trueCalB: { pixelX: Math.round(wlToX(calWlB)), wavelengthNm: calWlB }
  };
}
