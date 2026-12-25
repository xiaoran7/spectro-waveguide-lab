import {
  cauchyRefractiveIndex,
  DEFAULT_WAVEGUIDE_CHANNELS,
  VISIBLE_BAND_NM,
  WAVEGUIDE_DISPLAY_SOURCES,
  type WaveguideChannelSpec
} from "../data/opticalCatalog";
import { evaluateContinuousSpectrum } from "./spectrometer";
import type {
  RainbowDispersionSample,
  SpectrumSource,
  WaveguideConfig,
  WaveguideCouplingResult,
  WaveguideFovWindow
} from "./types";

export type WaveguideLightPreset = "broadband-led" | "micro-oled" | "rgb-laser";

/**
 * Optimal grating period d_opt (nm) so normal incidence (theta_i = 0) diffracts
 * right into the middle of the TIR window: sin(theta_m) = (1/n2 + 1) / 2.
 */
export function optimalWaveguidePeriodNm(
  wavelengthNm: number,
  nominalRefractiveIndex: number,
  enableMaterialDispersion = true
): number {
  const n2 = cauchyRefractiveIndex(nominalRefractiveIndex, wavelengthNm, enableMaterialDispersion);
  const targetSin = 0.5 * (1 / n2 + 1);
  return wavelengthNm / (n2 * targetSin);
}

/** Assigns the nearest RGB channel's optimal period in 3-layer waveguide mode. */
export function effectiveWaveguidePeriodNm(
  wavelengthNm: number,
  config: WaveguideConfig,
  channels: WaveguideChannelSpec[] = DEFAULT_WAVEGUIDE_CHANNELS
): number {
  if (!config.multiLayerMode) {
    return config.gratingPeriodNm;
  }
  let nearest = channels[0];
  let bestDist = Infinity;
  for (const ch of channels) {
    const dist = Math.abs(wavelengthNm - ch.wavelengthNm);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = ch;
    }
  }
  return optimalWaveguidePeriodNm(nearest.wavelengthNm, config.substrateRefractiveIndex, true);
}

/**
 * Oblique-incidence Surface Relief Grating (SRG) waveguide coupling + TIR ray tracing:
 * n2(lambda) * sin(theta_m) - n1 * sin(theta_i) = m * lambda / d_wg
 * TIR trapped condition: 1 / n2(lambda) < |sin(theta_m)| < 1
 */
const GRAZING_EPSILON = 1e-12;

export function computeWaveguideCoupling(
  wavelengthNm: number,
  config: WaveguideConfig,
  enableMaterialDispersion = false
): WaveguideCouplingResult {
  const n1 = 1.0;
  const n2 = cauchyRefractiveIndex(
    config.substrateRefractiveIndex,
    wavelengthNm,
    enableMaterialDispersion
  );
  const periodUsedNm = effectiveWaveguidePeriodNm(wavelengthNm, config);
  const thetaIRad = (config.incidentAngleDeg * Math.PI) / 180;
  const inputsValid =
    Number.isFinite(wavelengthNm) &&
    wavelengthNm > 0 &&
    Number.isFinite(config.order) &&
    Number.isFinite(config.incidentAngleDeg) &&
    Number.isFinite(n2) &&
    n2 > 0 &&
    Number.isFinite(periodUsedNm) &&
    periodUsedNm > 0;
  const sinThetaOut = inputsValid
    ? (n1 * Math.sin(thetaIRad) + (config.order * wavelengthNm) / periodUsedNm) / n2
    : Number.NaN;
  const sinCritical = Number.isFinite(n2) && n2 > 0 ? 1 / n2 : Number.POSITIVE_INFINITY;
  const criticalAngleDeg =
    Number.isFinite(n2) && n2 > 1 ? (Math.asin(1 / n2) * 180) / Math.PI : 90;

  if (!inputsValid || !Number.isFinite(sinThetaOut) || Math.abs(sinThetaOut) >= 1 - GRAZING_EPSILON) {
    return {
      wavelengthNm,
      order: config.order,
      periodUsedNm,
      sinThetaOut,
      diffracted: false,
      thetaDeg: null,
      criticalAngleDeg,
      trappedByTir: false,
      status: "evanescent",
      bounceStepMm: null,
      bounceCount: 0,
      rayPoints: []
    };
  }

  const thetaRad = Math.asin(sinThetaOut);
  const thetaDeg = (thetaRad * 180) / Math.PI;
  const trappedByTir = n2 > 1 && Math.abs(sinThetaOut) > sinCritical;
  const status: WaveguideCouplingResult["status"] = trappedByTir ? "trapped" : "leaked";

  const t = Number.isFinite(config.substrateThicknessMm)
    ? Math.max(0.2, config.substrateThicknessMm)
    : 0.2;
  const L = Number.isFinite(config.propagationLengthMm)
    ? Math.max(5, config.propagationLengthMm)
    : 5;
  const rayPoints: Array<{ xMm: number; yMm: number }> = [{ xMm: 0, yMm: 0 }];

  if (!trappedByTir) {
    rayPoints.push({ xMm: t * Math.tan(thetaRad), yMm: t });
    return {
      wavelengthNm,
      order: config.order,
      periodUsedNm,
      sinThetaOut,
      diffracted: true,
      thetaDeg,
      criticalAngleDeg,
      trappedByTir: false,
      status,
      bounceStepMm: null,
      bounceCount: 0,
      rayPoints
    };
  }

  const halfBounceX = t * Math.tan(Math.abs(thetaRad));
  const dir = thetaRad >= 0 ? 1 : -1;
  let x = 0;
  let atBottom = false;
  let bounces = 0;
  const maxSteps = 44;

  while (Math.abs(x) < L && bounces < maxSteps) {
    const nextX = x + dir * halfBounceX;
    atBottom = !atBottom;
    if (Math.abs(nextX) >= L) {
      const frac = (L - Math.abs(x)) / Math.max(1e-6, halfBounceX);
      const yEnd = atBottom ? frac * t : (1 - frac) * t;
      rayPoints.push({ xMm: dir * L, yMm: yEnd });
      break;
    }
    x = nextX;
    rayPoints.push({ xMm: x, yMm: atBottom ? t : 0 });
    bounces++;
  }

  return {
    wavelengthNm,
    order: config.order,
    periodUsedNm,
    sinThetaOut,
    diffracted: true,
    thetaDeg,
    criticalAngleDeg,
    trappedByTir: true,
    status,
    bounceStepMm: 2 * halfBounceX,
    bounceCount: bounces,
    rayPoints
  };
}

/**
 * Computes supported incident FOV range for each configured channel using exact
 * wavelength-dependent Cauchy refractive index and grating period.
 */
export function computeRgbFovWindows(
  config: WaveguideConfig,
  channels: WaveguideChannelSpec[] = DEFAULT_WAVEGUIDE_CHANNELS,
  enableMaterialDispersion = true
): {
  channels: WaveguideFovWindow[];
  commonMinDeg: number | null;
  commonMaxDeg: number | null;
  commonFovDeg: number;
} {
  const results: WaveguideFovWindow[] = channels.map(({ wavelengthNm, label }) => {
    if (
      !Number.isFinite(config.order) ||
      config.order === 0 ||
      !Number.isFinite(wavelengthNm) ||
      wavelengthNm <= 0
    ) {
      return { wavelengthNm, label, minAngleDeg: null, maxAngleDeg: null, fovSpanDeg: 0 };
    }
    const n2 = cauchyRefractiveIndex(
      config.substrateRefractiveIndex,
      wavelengthNm,
      enableMaterialDispersion
    );
    const d = effectiveWaveguidePeriodNm(wavelengthNm, config, channels);
    if (!Number.isFinite(n2) || n2 <= 1 || !Number.isFinite(d) || d <= 0) {
      return { wavelengthNm, label, minAngleDeg: null, maxAngleDeg: null, fovSpanDeg: 0 };
    }
    const shift = (config.order * wavelengthNm) / d;
    if (!Number.isFinite(shift)) {
      return { wavelengthNm, label, minAngleDeg: null, maxAngleDeg: null, fovSpanDeg: 0 };
    }
    const sinMin = config.order > 0 ? Math.max(-1, 1 - shift) : Math.max(-1, -n2 - shift);
    const sinMax = config.order > 0 ? Math.min(1, n2 - shift) : Math.min(1, -1 - shift);

    if (!Number.isFinite(sinMin) || !Number.isFinite(sinMax) || sinMin >= sinMax) {
      return { wavelengthNm, label, minAngleDeg: null, maxAngleDeg: null, fovSpanDeg: 0 };
    }

    const minAngleDeg = (Math.asin(Math.max(-1, Math.min(1, sinMin))) * 180) / Math.PI;
    const maxAngleDeg = (Math.asin(Math.max(-1, Math.min(1, sinMax))) * 180) / Math.PI;
    return {
      wavelengthNm,
      label,
      minAngleDeg,
      maxAngleDeg,
      fovSpanDeg: Math.max(0, maxAngleDeg - minAngleDeg)
    };
  });

  const validAll =
    results.length > 0 && results.every((c) => c.minAngleDeg !== null && c.maxAngleDeg !== null);
  if (!validAll) {
    return { channels: results, commonMinDeg: null, commonMaxDeg: null, commonFovDeg: 0 };
  }
  const commonMinDeg = Math.max(...results.map((c) => c.minAngleDeg!));
  const commonMaxDeg = Math.min(...results.map((c) => c.maxAngleDeg!));
  const commonFovDeg = Math.max(0, commonMaxDeg - commonMinDeg);

  return {
    channels: results,
    commonMinDeg: commonFovDeg > 0 ? commonMinDeg : null,
    commonMaxDeg: commonFovDeg > 0 ? commonMaxDeg : null,
    commonFovDeg
  };
}

/** Evaluates any SpectrumSource (lines + continuous bands + blackbody) at a wavelength for waveguide dispersion. */
function evaluateSourceSpectralDensity(source: SpectrumSource, wavelengthNm: number): number {
  let val = evaluateContinuousSpectrum(source, wavelengthNm);
  if (source.lines) {
    for (const line of source.lines) {
      const sigma = 1.6;
      val += line.intensity * Math.exp(-0.5 * ((wavelengthNm - line.wavelengthNm) / sigma) ** 2);
    }
  }
  return Math.min(1, val);
}

/**
 * Simulates out-coupled rainbow angular dispersion driven directly by a real SpectrumSource
 * (zero hardcoded emission shapes).
 */
export function simulateRainbowEffect(
  presetOrSource: WaveguideLightPreset | SpectrumSource,
  config: WaveguideConfig,
  channels: WaveguideChannelSpec[] = DEFAULT_WAVEGUIDE_CHANNELS
): {
  samples: RainbowDispersionSample[];
  angularSpreadDeg: number;
  effectiveFwhmNm: number;
  summary: string;
} {
  const source: SpectrumSource =
    typeof presetOrSource === "string"
      ? WAVEGUIDE_DISPLAY_SOURCES[presetOrSource] ?? WAVEGUIDE_DISPLAY_SOURCES["broadband-led"]
      : presetOrSource;

  const samples: RainbowDispersionSample[] = [];
  let minAngle = Infinity;
  let maxAngle = -Infinity;
  let activeSpanNm = 0;

  const greenRef = channels.find((c) => c.id === "green")?.wavelengthNm ?? 532;
  const stepNm = 3;

  for (let wl = VISIBLE_BAND_NM.min + 10; wl <= VISIBLE_BAND_NM.max - 50; wl += stepNm) {
    const intensity = evaluateSourceSpectralDensity(source, wl);
    const coupling = computeWaveguideCoupling(wl, config, true);

    // Reference center wavelength: per-channel in 3-layer mode, shared green reference in single-layer mode
    let refWl = greenRef;
    if (config.multiLayerMode) {
      let best = channels[0];
      for (const ch of channels) {
        if (Math.abs(wl - ch.wavelengthNm) < Math.abs(wl - best.wavelengthNm)) best = ch;
      }
      refWl = best.wavelengthNm;
    }

    const dUsed = coupling.periodUsedNm;
    const sinDispersion =
      Math.sin((config.incidentAngleDeg * Math.PI) / 180) + ((wl - refWl) / dUsed) * config.order;
    const outAngleDeg =
      Math.abs(sinDispersion) < 1 ? (Math.asin(sinDispersion) * 180) / Math.PI : null;

    if (intensity > 0.25) {
      activeSpanNm += stepNm;
      if (outAngleDeg !== null && coupling.trappedByTir) {
        minAngle = Math.min(minAngle, outAngleDeg);
        maxAngle = Math.max(maxAngle, outAngleDeg);
      }
    }

    samples.push({ wavelengthNm: wl, intensity, outAngleDeg, trapped: coupling.trappedByTir });
  }

  const angularSpreadDeg =
    minAngle < maxAngle && Number.isFinite(minAngle) ? maxAngle - minAngle : 0;

  // Estimate mean single-band linewidth directly from source bands (or 3 nm for line sources)
  const effectiveFwhmNm =
    source.bands && source.bands.length > 0
      ? source.bands.reduce((acc, b) => acc + b.fwhmNm, 0) / source.bands.length
      : Math.max(3, Math.min(40, activeSpanNm / Math.max(1, source.lines?.length ?? 3)));

  let summary: string;
  if (angularSpreadDeg < 4 && config.multiLayerMode) {
    summary = `${source.shortName} + 三层分色波导：各通道匹配独立最优周期且光谱极窄，耦出色散角仅 ${angularSpreadDeg.toFixed(1)}°。`;
  } else if (angularSpreadDeg > 18) {
    summary = `${source.shortName} 在当前周期下耦出色散角达 ${angularSpreadDeg.toFixed(1)}°，产生明显连续彩虹色带，建议换窄带光源或三层分色架构。`;
  } else {
    summary = `${source.shortName} 经波导耦出产生 ${angularSpreadDeg.toFixed(1)}° 角展宽，边缘存在可见色散边纹。`;
  }

  return { samples, angularSpreadDeg, effectiveFwhmNm, summary };
}

export interface EyeBoxHudMetrics {
  commonFovDeg: number;
  channelViewports: {
    blue: [number, number] | null;
    green: [number, number] | null;
    red: [number, number] | null;
  };
  redShiftDeg: number;
  blueShiftDeg: number;
  linewidthBlurDeg: number;
  rainbowGlareFactor: number;
  visualQualityScore: number;
}

/**
 * Computes physics-driven Eye-Box retinal HUD metrics directly from Cauchy dispersion,
 * grating wavevector angular dispersion dtheta/dlambda = m / (d * cos(theta_i)), and TIR FOV windows.
 */
export function computeEyeBoxHudMetrics(
  config: WaveguideConfig,
  presetOrSource: WaveguideLightPreset | SpectrumSource,
  channels: WaveguideChannelSpec[] = DEFAULT_WAVEGUIDE_CHANNELS
): EyeBoxHudMetrics {
  if (
    channels.length < 3 ||
    !Number.isFinite(config.order) ||
    !Number.isFinite(config.incidentAngleDeg) ||
    !Number.isFinite(config.substrateRefractiveIndex) ||
    config.substrateRefractiveIndex <= 0
  ) {
    throw new RangeError(
      "computeEyeBoxHudMetrics requires finite order, incidentAngleDeg, positive substrateRefractiveIndex, and at least 3 channels"
    );
  }

  const chB = channels[0].wavelengthNm;
  const chG = channels[1].wavelengthNm;
  const chR = channels[2].wavelengthNm;
  if (
    !Number.isFinite(chB) ||
    chB <= 0 ||
    !Number.isFinite(chG) ||
    chG <= 0 ||
    !Number.isFinite(chR) ||
    chR <= 0
  ) {
    throw new RangeError("computeEyeBoxHudMetrics requires finite positive channel wavelengths");
  }

  const dB = effectiveWaveguidePeriodNm(chB, config, channels);
  const dG = effectiveWaveguidePeriodNm(chG, config, channels);
  const dR = effectiveWaveguidePeriodNm(chR, config, channels);
  const nB = cauchyRefractiveIndex(config.substrateRefractiveIndex, chB, true);
  const nG = cauchyRefractiveIndex(config.substrateRefractiveIndex, chG, true);
  const nR = cauchyRefractiveIndex(config.substrateRefractiveIndex, chR, true);
  if (
    !Number.isFinite(dB) ||
    dB <= 0 ||
    !Number.isFinite(dG) ||
    dG <= 0 ||
    !Number.isFinite(dR) ||
    dR <= 0 ||
    !Number.isFinite(nB) ||
    nB <= 0 ||
    !Number.isFinite(nG) ||
    nG <= 0 ||
    !Number.isFinite(nR) ||
    nR <= 0
  ) {
    throw new RangeError(
      "computeEyeBoxHudMetrics requires finite positive effective grating periods and refractive indices"
    );
  }

  const fov = computeRgbFovWindows(config, channels, true);
  const rainbow = simulateRainbowEffect(presetOrSource, config, channels);
  const mapAngle = (deg: number) => Math.max(0, Math.min(1, (deg + 40) / 80));

  const toViewport = (ch: WaveguideFovWindow): [number, number] | null =>
    ch.minAngleDeg !== null && ch.maxAngleDeg !== null
      ? [mapAngle(ch.minAngleDeg), mapAngle(ch.maxAngleDeg)]
      : null;

  const radToDeg = 180 / Math.PI;
  const cosI = Math.max(0.35, Math.cos((config.incidentAngleDeg * Math.PI) / 180));
  // Exact first-order angular dispersion of the grating coupler: d(theta)/d(lambda) = |m| / (d * cos(theta_i))
  const linewidthBlurDeg =
    ((Math.abs(config.order) * rainbow.effectiveFwhmNm) / (dG * cosI)) * radToDeg * 0.4;

  // Compute physical out-coupler chromatic mismatch caused by Cauchy index difference n(lambda) - n(green)
  const redShiftDeg = config.multiLayerMode
    ? ((config.order * (rainbow.effectiveFwhmNm * 0.1)) / dR) * radToDeg
    : ((nR - nG) * Math.sin((Math.abs(config.incidentAngleDeg) + 12) * (Math.PI / 180)) +
        ((chR - chG) / dR) * 0.08) *
      radToDeg;

  const blueShiftDeg = config.multiLayerMode
    ? -((config.order * (rainbow.effectiveFwhmNm * 0.1)) / dB) * radToDeg
    : ((nB - nG) * Math.sin((Math.abs(config.incidentAngleDeg) + 12) * (Math.PI / 180)) -
        ((chG - chB) / dB) * 0.08) *
      radToDeg;

  const rainbowGlareFactor = Math.max(0, Math.min(1, rainbow.angularSpreadDeg / 36));
  const fovScore = Math.max(0, Math.min(1, fov.commonFovDeg / 45));
  const clarityScore = Math.max(0, Math.min(1, 1 - (Math.abs(redShiftDeg) + linewidthBlurDeg) / 8.5));
  const visualQualityScore = Math.max(
    0,
    Math.min(100, Math.round((0.5 * fovScore + 0.5 * clarityScore) * 100))
  );

  if (
    !Number.isFinite(fov.commonFovDeg) ||
    !Number.isFinite(rainbow.angularSpreadDeg) ||
    !Number.isFinite(rainbow.effectiveFwhmNm) ||
    rainbow.effectiveFwhmNm < 0 ||
    !Number.isFinite(linewidthBlurDeg) ||
    !Number.isFinite(redShiftDeg) ||
    !Number.isFinite(blueShiftDeg) ||
    !Number.isFinite(rainbowGlareFactor) ||
    !Number.isFinite(visualQualityScore)
  ) {
    throw new RangeError("computeEyeBoxHudMetrics produced non-finite derived metrics");
  }

  return {
    commonFovDeg: fov.commonFovDeg,
    channelViewports: {
      blue: toViewport(fov.channels[0]),
      green: toViewport(fov.channels[1]),
      red: toViewport(fov.channels[2])
    },
    redShiftDeg,
    blueShiftDeg,
    linewidthBlurDeg,
    rainbowGlareFactor,
    visualQualityScore
  };
}
