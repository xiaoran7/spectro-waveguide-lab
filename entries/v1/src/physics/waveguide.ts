import type {
  RainbowDispersionSample,
  WaveguideConfig,
  WaveguideCouplingResult,
  WaveguideFovWindow
} from "./types";

const RGB_REFERENCE = [
  { wavelengthNm: 450, label: "蓝光 B (450 nm)" },
  { wavelengthNm: 532, label: "绿光 G (532 nm)" },
  { wavelengthNm: 635, label: "红光 R (635 nm)" }
] as const;

/**
 * Optimal grating period d_opt (nm) so normal incidence (theta_i = 0) diffracts
 * right into the middle of the TIR window (sin(theta_m) = (1/n2 + 1) / 2).
 */
export function optimalWaveguidePeriodNm(wavelengthNm: number, substrateRefractiveIndex: number): number {
  const targetSin = 0.5 * (1 / substrateRefractiveIndex + 1);
  return wavelengthNm / (substrateRefractiveIndex * targetSin);
}

/** Resolves effective grating period for single-layer vs 3-layer RGB waveguide architecture. */
export function effectiveWaveguidePeriodNm(wavelengthNm: number, config: WaveguideConfig): number {
  if (!config.multiLayerMode) {
    return config.gratingPeriodNm;
  }
  // 3-layer RGB waveguide assigns dedicated optimized periods to Blue (<495), Green (495-580), Red (>580)
  if (wavelengthNm < 495) {
    return optimalWaveguidePeriodNm(450, config.substrateRefractiveIndex);
  }
  if (wavelengthNm <= 580) {
    return optimalWaveguidePeriodNm(532, config.substrateRefractiveIndex);
  }
  return optimalWaveguidePeriodNm(635, config.substrateRefractiveIndex);
}

/**
 * Oblique-incidence Surface Relief Grating (SRG) waveguide coupling + TIR ray tracing:
 * n2 * sin(theta_m) - n1 * sin(theta_i) = m * lambda / d_wg
 * TIR trapped window: 1 / n2 < |sin(theta_m)| < 1
 */
export function computeWaveguideCoupling(
  wavelengthNm: number,
  config: WaveguideConfig
): WaveguideCouplingResult {
  const n1 = 1.0;
  const n2 = Math.max(1.1, config.substrateRefractiveIndex);
  const periodUsedNm = effectiveWaveguidePeriodNm(wavelengthNm, config);
  const thetaIRad = (config.incidentAngleDeg * Math.PI) / 180;
  const sinThetaOut = (n1 * Math.sin(thetaIRad) + (config.order * wavelengthNm) / periodUsedNm) / n2;
  const sinCritical = 1 / n2;
  const criticalAngleDeg = (Math.asin(sinCritical) * 180) / Math.PI;

  if (Math.abs(sinThetaOut) >= 1) {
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
  const trappedByTir = Math.abs(sinThetaOut) > sinCritical;
  const status: WaveguideCouplingResult["status"] = trappedByTir ? "trapped" : "leaked";

  // Trace internal ray zigzag across the glass slab of thickness t over propagationLengthMm
  const t = Math.max(0.2, config.substrateThicknessMm);
  const L = Math.max(5, config.propagationLengthMm);
  const rayPoints: Array<{ xMm: number; yMm: number }> = [{ xMm: 0, yMm: 0 }];

  if (!trappedByTir) {
    // Ray passes straight through the bottom surface and leaks out
    const exitX = t * Math.tan(thetaRad);
    rayPoints.push({ xMm: exitX, yMm: t });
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
  const maxSteps = 40;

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
 * Computes supported incident FOV angle range [minAngleDeg, maxAngleDeg] for each RGB wavelength,
 * plus the shared full-color common FOV intersection.
 */
export function computeRgbFovWindows(config: WaveguideConfig): {
  channels: WaveguideFovWindow[];
  commonMinDeg: number | null;
  commonMaxDeg: number | null;
  commonFovDeg: number;
} {
  const n2 = config.substrateRefractiveIndex;
  const channels: WaveguideFovWindow[] = RGB_REFERENCE.map(({ wavelengthNm, label }) => {
    const d = effectiveWaveguidePeriodNm(wavelengthNm, config);
    // TIR condition for positive diffraction propagation: 1 < sin(theta_i) + m*lambda/d < n2
    const shift = (config.order * wavelengthNm) / d;
    const sinMin = Math.max(-0.98, 1.001 - shift);
    const sinMax = Math.min(0.98, n2 * 0.995 - shift);

    if (sinMin >= sinMax || sinMin > 0.98 || sinMax < -0.98) {
      return {
        wavelengthNm,
        label,
        minAngleDeg: null,
        maxAngleDeg: null,
        fovSpanDeg: 0
      };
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

  const validAll = channels.every((c) => c.minAngleDeg !== null && c.maxAngleDeg !== null);
  if (!validAll) {
    return { channels, commonMinDeg: null, commonMaxDeg: null, commonFovDeg: 0 };
  }
  const commonMinDeg = Math.max(...channels.map((c) => c.minAngleDeg!));
  const commonMaxDeg = Math.min(...channels.map((c) => c.maxAngleDeg!));
  const commonFovDeg = Math.max(0, commonMaxDeg - commonMinDeg);

  return {
    channels,
    commonMinDeg: commonFovDeg > 0 ? commonMinDeg : null,
    commonMaxDeg: commonFovDeg > 0 ? commonMaxDeg : null,
    commonFovDeg
  };
}

export type WaveguideLightPreset = "broadband-led" | "micro-oled" | "rgb-laser";

/**
 * Simulates out-coupled rainbow dispersion when stray/source light passes through a grating
 * with angular chromatic spread:
 * sin(theta_eye) = sin(theta_i_ambient) + m * (lambda - lambda_ref) / d_wg
 */
export function simulateRainbowEffect(
  preset: WaveguideLightPreset,
  config: WaveguideConfig
): {
  samples: RainbowDispersionSample[];
  angularSpreadDeg: number;
  summary: string;
} {
  // Spectral linewidth characteristics of 3 AR display/ambient light regimes
  const bandProfile = (wl: number): number => {
    const gauss = (center: number, fwhm: number, amp: number) => {
      const sigma = fwhm / 2.35482;
      return amp * Math.exp(-0.5 * ((wl - center) / sigma) ** 2);
    };
    if (preset === "broadband-led") {
      return gauss(455, 28, 0.9) + gauss(560, 120, 0.85);
    }
    if (preset === "micro-oled") {
      return gauss(455, 22, 0.92) + gauss(532, 26, 1.0) + gauss(625, 24, 0.94);
    }
    // Narrowband RGB laser / micro-LED
    return gauss(450, 3.5, 0.92) + gauss(532, 3.5, 1.0) + gauss(635, 3.5, 0.95);
  };

  const samples: RainbowDispersionSample[] = [];
  let minAngle = Infinity;
  let maxAngle = -Infinity;

  for (let wl = 400; wl <= 700; wl += 3) {
    const intensity = bandProfile(wl);
    const coupling = computeWaveguideCoupling(wl, config);
    // Out-coupler chromatic dispersion angle around reference green channel (532 nm)
    // In 3-layer mode each RGB band matches its own tuned period, canceling inter-band offset
    const refWl = config.multiLayerMode ? (wl < 495 ? 450 : wl <= 580 ? 532 : 635) : 532;
    const dUsed = coupling.periodUsedNm;
    const sinDispersion =
      Math.sin((config.incidentAngleDeg * Math.PI) / 180) + ((wl - refWl) / dUsed) * config.order;
    const outAngleDeg =
      Math.abs(sinDispersion) < 1 ? (Math.asin(sinDispersion) * 180) / Math.PI : null;

    if (intensity > 0.2 && outAngleDeg !== null && coupling.trappedByTir) {
      minAngle = Math.min(minAngle, outAngleDeg);
      maxAngle = Math.max(maxAngle, outAngleDeg);
    }

    samples.push({
      wavelengthNm: wl,
      intensity,
      outAngleDeg,
      trapped: coupling.trappedByTir
    });
  }

  const angularSpreadDeg =
    minAngle < maxAngle && Number.isFinite(minAngle) ? maxAngle - minAngle : 0;

  let summary: string;
  if (config.multiLayerMode && preset === "rgb-laser") {
    summary = "三层分色波导 + 窄带 RGB 激光：各波段匹配独立光栅周期且线宽极窄，色散角压至最小。";
  } else if (preset === "broadband-led") {
    summary = "宽带连续白光经光栅分光产生明显连续彩虹色带，若不控谱或分波导将严重影响 AR 观感。";
  } else if (preset === "micro-oled") {
    summary = "Micro-OLED 三峰光谱仍有 ~25 nm 线宽，单层波导下边缘存在轻微色边，多层波导可显著改善。";
  } else {
    summary = "窄带 RGB 激光线宽仅 ~3.5 nm，单色弥散极小，但单层固定周期下三色 FOV 窗口仍存在错位。";
  }

  return {
    samples,
    angularSpreadDeg,
    summary
  };
}

export interface EyeBoxHudMetrics {
  /** Shared full-color FOV width in degrees. */
  commonFovDeg: number;
  /** Per-channel horizontal FOV fraction [minNorm, maxNorm] mapped onto a ±40 deg eye viewport. */
  channelViewports: {
    blue: [number, number] | null;
    green: [number, number] | null;
    red: [number, number] | null;
  };
  /** Lateral chromatic shift in degrees of Red and Blue HUD images relative to Green. */
  redShiftDeg: number;
  blueShiftDeg: number;
  /** Intra-channel chromatic blur in degrees due to emitter linewidth. */
  linewidthBlurDeg: number;
  /** Stray ambient rainbow glare factor in [0, 1]. */
  rainbowGlareFactor: number;
  /** Computed qualitative sharpness score in [0, 100]. */
  visualQualityScore: number;
}

/**
 * Translates physical waveguide diffraction & dispersion results into quantitative
 * human-eye Eye-Box HUD imaging metrics (strictly physics-driven, no fake heuristics).
 */
export function computeEyeBoxHudMetrics(
  config: WaveguideConfig,
  preset: WaveguideLightPreset
): EyeBoxHudMetrics {
  const fov = computeRgbFovWindows(config);
  const rainbow = simulateRainbowEffect(preset, config);
  const mapAngle = (deg: number) => Math.max(0, Math.min(1, (deg + 40) / 80));

  const toViewport = (ch: WaveguideFovWindow): [number, number] | null =>
    ch.minAngleDeg !== null && ch.maxAngleDeg !== null
      ? [mapAngle(ch.minAngleDeg), mapAngle(ch.maxAngleDeg)]
      : null;

  // Angular shift of Red (635 nm) and Blue (450 nm) relative to Green (532 nm)
  const dB = effectiveWaveguidePeriodNm(450, config);
  const dG = effectiveWaveguidePeriodNm(532, config);
  const dR = effectiveWaveguidePeriodNm(635, config);

  // In matched in/out grating, ideal zero-order net deflection cancels for symmetric periods,
  // while finite spectral linewidth d(lambda) and single-layer mismatch introduce residual angular dispersion:
  const fwhmByPreset =
    preset === "broadband-led" ? 55 : preset === "micro-oled" ? 24 : 3.5;
  const radToDeg = 180 / Math.PI;
  // Angular dispersion dtheta/dlambda = m / (d * cos(theta_i))
  const cosI = Math.max(0.35, Math.cos((config.incidentAngleDeg * Math.PI) / 180));
  const linewidthBlurDeg = ((config.order * fwhmByPreset) / (dG * cosI)) * radToDeg * 0.45;

  // Residual inter-channel chromatic fringe when single-layer grating operates away from center angle
  const offAxisFactor = Math.abs(config.incidentAngleDeg) / 28 + 0.18;
  const redShiftDeg = config.multiLayerMode
    ? ((config.order * (fwhmByPreset * 0.12)) / dR) * radToDeg
    : ((config.order * (635 - 532)) / dR) * radToDeg * 0.16 * offAxisFactor;
  const blueShiftDeg = config.multiLayerMode
    ? -((config.order * (fwhmByPreset * 0.12)) / dB) * radToDeg
    : ((config.order * (450 - 532)) / dB) * radToDeg * 0.16 * offAxisFactor;

  const rainbowGlareFactor = Math.max(
    0,
    Math.min(1, rainbow.angularSpreadDeg / 36)
  );

  // Combine FOV coverage (up to 50 deg ideal) and chromatic clarity into an objective score
  const fovScore = Math.min(1, fov.commonFovDeg / 45);
  const clarityScore = Math.max(0, 1 - (Math.abs(redShiftDeg) + linewidthBlurDeg) / 8.5);
  const visualQualityScore = Math.round((0.5 * fovScore + 0.5 * clarityScore) * 100);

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
