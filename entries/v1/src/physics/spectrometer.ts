import {
  computeGratingLinePosition,
  gratingPeriodNm,
  invertPositionToWavelengthNm,
  linearDispersionMmPerNm,
  sinc,
  theoreticalResolvingPower
} from "./grating";
import type {
  BroadeningBreakdown,
  DetectorSample,
  ResolutionAnalysis,
  SpectrometerConfig,
  SpectrometerSimulationResult,
  SpectrumSource
} from "./types";

const PLANCK_H = 6.62607015e-34;
const SPEED_OF_LIGHT = 2.99792458e8;
const BOLTZMANN_K = 1.380649e-23;
const FWHM_TO_SIGMA = 1 / (2 * Math.sqrt(2 * Math.LN2)); // ~0.42466
const MAX_PLANCK_PEAK_CACHE_ENTRIES = 64;

const planckPeakCache = new Map<number, number>();

function planckRawRadiance(wavelengthNm: number, temperatureK: number): number {
  if (
    !Number.isFinite(wavelengthNm) ||
    !Number.isFinite(temperatureK) ||
    wavelengthNm <= 0 ||
    temperatureK <= 0
  ) {
    return 0;
  }
  const wlM = wavelengthNm * 1e-9;
  const exponent = (PLANCK_H * SPEED_OF_LIGHT) / (wlM * BOLTZMANN_K * temperatureK);
  if (!Number.isFinite(exponent) || exponent > 700) {
    return 0;
  }
  const denom = wlM ** 5 * (Math.exp(exponent) - 1);
  if (!Number.isFinite(denom) || denom <= 0) {
    return 0;
  }
  const radiance = 1 / denom;
  return Number.isFinite(radiance) ? radiance : 0;
}

function getPlanckVisiblePeak(temperatureK: number): number {
  const canCache = Number.isFinite(temperatureK) && temperatureK > 0;
  if (canCache) {
    const cached = planckPeakCache.get(temperatureK);
    if (cached !== undefined) {
      planckPeakCache.delete(temperatureK);
      planckPeakCache.set(temperatureK, cached);
      return cached;
    }
  }

  let peak = 0;
  for (let wl = 380; wl <= 780; wl += 5) {
    const v = planckRawRadiance(wl, temperatureK);
    if (v > peak) {
      peak = v;
    }
  }

  if (canCache) {
    if (planckPeakCache.size >= MAX_PLANCK_PEAK_CACHE_ENTRIES) {
      const oldestKey = planckPeakCache.keys().next().value;
      if (oldestKey !== undefined) {
        planckPeakCache.delete(oldestKey);
      }
    }
    planckPeakCache.set(temperatureK, peak);
  }
  return peak;
}

/** Normalized Planck blackbody spectral radiance across 380–780 nm. */
export function planckRelativeIntensity(wavelengthNm: number, temperatureK: number): number {
  if (
    !Number.isFinite(wavelengthNm) ||
    !Number.isFinite(temperatureK) ||
    wavelengthNm <= 0 ||
    temperatureK <= 0
  ) {
    return 0;
  }
  const peak = getPlanckVisiblePeak(temperatureK);
  if (!Number.isFinite(peak) || peak <= 0) {
    return 0;
  }
  const relative = planckRawRadiance(wavelengthNm, temperatureK) / peak;
  return Number.isFinite(relative) ? relative : 0;
}

/** Evaluates continuous (blackbody + Gaussian bands) spectral density at wavelengthNm. */
export function evaluateContinuousSpectrum(source: SpectrumSource, wavelengthNm: number): number {
  let value = 0;
  if (source.temperatureK && source.temperatureK > 0) {
    value += planckRelativeIntensity(wavelengthNm, source.temperatureK);
  }
  if (source.bands) {
    for (const band of source.bands) {
      const sigma = band.fwhmNm * FWHM_TO_SIGMA;
      const delta = wavelengthNm - band.centerNm;
      value += band.intensity * Math.exp(-0.5 * (delta / sigma) ** 2);
    }
  }
  return value;
}

/**
 * Computes diffraction, slit-width, and pixel-sampling broadening components at a given wavelength & order.
 * Approximation: Gaussian quadrature combination sqrt(diff^2 + slit^2 + pixel^2).
 */
export function computeBroadeningBreakdown(
  wavelengthNm: number,
  order: number,
  config: SpectrometerConfig
): BroadeningBreakdown {
  const absOrder = Math.max(1, Math.abs(order));
  const theoreticalR = theoreticalResolvingPower(
    absOrder,
    config.grooveDensityPerMm,
    config.illuminatedWidthMm
  );
  const diffractionFwhmNm = wavelengthNm / Math.max(1, theoreticalR);
  const dispersion = linearDispersionMmPerNm(
    wavelengthNm,
    absOrder,
    config.grooveDensityPerMm,
    config.screenDistanceMm
  );
  const pixelPitchMm = config.detectorWidthMm / Math.max(1, config.detectorPixels - 1);

  const invDispersion = dispersion > 1e-9 ? 1 / dispersion : 0;
  const slitFwhmNm = config.slitWidthMm * invDispersion;
  // Nyquist criterion requires ~2 pixels to resolve two distinct peaks with a valley
  const pixelFwhmNm = 2 * pixelPitchMm * invDispersion;
  const totalFwhmNm = Math.hypot(diffractionFwhmNm, slitFwhmNm, pixelFwhmNm);
  const effectiveR = totalFwhmNm > 0 ? wavelengthNm / totalFwhmNm : 0;

  return {
    wavelengthNm,
    order: absOrder,
    diffractionFwhmNm,
    slitFwhmNm,
    pixelFwhmNm,
    totalFwhmNm,
    linearDispersionMmPerNm: dispersion,
    theoreticalResolvingPower: theoreticalR,
    effectiveResolvingPower: effectiveR
  };
}

/** Recommended detector center (mm) so the +1 order 380–780 nm band sits centered on the sensor. */
export function recommendedDetectorCenterMm(
  grooveDensityPerMm: number,
  screenDistanceMm: number,
  minNm = 380,
  maxNm = 780
): number {
  const pMin = computeGratingLinePosition(minNm, 1, grooveDensityPerMm, screenDistanceMm);
  const pMax = computeGratingLinePosition(maxNm, 1, grooveDensityPerMm, screenDistanceMm);
  if (pMin.valid && pMax.valid && pMin.screenPositionMm !== null && pMax.screenPositionMm !== null) {
    return (pMin.screenPositionMm + pMax.screenPositionMm) / 2;
  }
  const pMid = computeGratingLinePosition(550, 1, grooveDensityPerMm, screenDistanceMm);
  return pMid.valid && pMid.screenPositionMm !== null ? pMid.screenPositionMm : 60;
}

/** Computes visible-band coverage [lambdaMin, lambdaMax] captured by the detector at m = +1. */
export function computeDetectorCoverageNm(config: SpectrometerConfig): [number, number] | null {
  const xMin = config.detectorCenterMm - config.detectorWidthMm / 2;
  const xMax = config.detectorCenterMm + config.detectorWidthMm / 2;
  const lamMin = invertPositionToWavelengthNm(
    Math.max(0.001, xMin),
    1,
    config.grooveDensityPerMm,
    config.screenDistanceMm
  );
  const lamMax = invertPositionToWavelengthNm(
    Math.max(0.001, xMax),
    1,
    config.grooveDensityPerMm,
    config.screenDistanceMm
  );
  if (lamMin === null || lamMax === null || lamMax <= lamMin) {
    return null;
  }
  return [lamMin, lamMax];
}

export interface SimulateOptions {
  /** Additive Gaussian noise standard deviation (relative to peak = 1). */
  noiseStd?: number;
  /** Optional mechanical detector calibration offset in mm (simulates misalignment). */
  calibrationShiftMm?: number;
  /** Deterministic PRNG function returning [0, 1). */
  rng?: () => number;
  /** Optional explicit non-zero integer diffraction order used to invert detector positions to wavelength. */
  inversionOrder?: number;
}

function resolveInversionOrder(orders: number[], explicitOrder?: number): number {
  if (explicitOrder !== undefined && Number.isInteger(explicitOrder) && explicitOrder !== 0) {
    return explicitOrder;
  }

  const nonZeroOrders = Array.from(
    new Set(orders.filter((order) => Number.isInteger(order) && order !== 0))
  );
  if (nonZeroOrders.length === 0) {
    return 1;
  }
  if (nonZeroOrders.length === 1) {
    return nonZeroOrders[0];
  }
  if (nonZeroOrders.includes(1)) {
    return 1;
  }
  return nonZeroOrders.find((order) => order > 0) ?? nonZeroOrders[0];
}

function gaussianRandom(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Full physical 1D grating spectrometer simulation.
 * Maps discrete lines & continuous spectral density through d*sin(theta)=m*lambda, x=L*tan(theta),
 * applies diffraction/slit/pixel broadening and single-slit envelope if enabled, and samples the detector.
 */
export function simulateSpectrometer(
  source: SpectrumSource,
  config: SpectrometerConfig,
  options: SimulateOptions = {}
): SpectrometerSimulationResult {
  const pixels = Math.max(64, Math.round(config.detectorPixels));
  const halfWidth = config.detectorWidthMm / 2;
  const xStart = config.detectorCenterMm - halfWidth;
  const xEnd = config.detectorCenterMm + halfWidth;
  const dx = config.detectorWidthMm / (pixels - 1);
  const dNm = gratingPeriodNm(config.grooveDensityPerMm);
  const slitRatio = config.slitOpeningRatio ?? 0.32;
  const includeEnv = config.includeEnvelope ?? true;
  const shiftMm = options.calibrationShiftMm ?? 0;

  // Relative optical throughput roughly scales with slit width (normalized to 0.10 mm baseline)
  const relativeThroughput = config.slitWidthMm / 0.1;

  const intensities = new Float64Array(pixels);
  const positions = new Float64Array(pixels);
  for (let i = 0; i < pixels; i++) {
    positions[i] = xStart + i * dx;
  }

  const envelopeAt = (sinTheta: number, wavelengthNm: number): number => {
    if (!includeEnv) {
      return 1;
    }
    const alpha = (Math.PI * dNm * slitRatio * sinTheta) / wavelengthNm;
    return sinc(alpha) ** 2;
  };

  // Helper to deposit a Gaussian line centered at centerMm with spatial sigmaMm
  const depositGaussian = (centerMm: number, sigmaMm: number, amplitude: number) => {
    const shiftedCenter = centerMm + shiftMm;
    const cutoff = Math.max(4 * sigmaMm, dx * 2);
    const iMin = Math.max(0, Math.floor((shiftedCenter - cutoff - xStart) / dx));
    const iMax = Math.min(pixels - 1, Math.ceil((shiftedCenter + cutoff - xStart) / dx));
    const invTwoSigmaSq = 1 / (2 * sigmaMm * sigmaMm);
    for (let i = iMin; i <= iMax; i++) {
      const dist = positions[i] - shiftedCenter;
      intensities[i] += amplitude * Math.exp(-dist * dist * invTwoSigmaSq);
    }
  };

  const mappedLines: SpectrometerSimulationResult["mappedLines"] = [];

  // 1. Discrete spectral lines
  if (source.lines && source.lines.length > 0) {
    for (const order of config.orders) {
      for (const line of source.lines) {
        const pos = computeGratingLinePosition(
          line.wavelengthNm,
          order,
          config.grooveDensityPerMm,
          config.screenDistanceMm,
          [xStart, xEnd]
        );
        mappedLines.push({
          ...pos,
          intensity: line.intensity,
          label: line.label
        });

        if (!pos.valid || pos.screenPositionMm === null) {
          continue;
        }

        const env = envelopeAt(pos.sinTheta, line.wavelengthNm);
        if (order === 0) {
          const sigmaZeroMm = Math.max(dx * 0.85, config.slitWidthMm * FWHM_TO_SIGMA);
          depositGaussian(0, sigmaZeroMm, line.intensity * 0.45);
          continue;
        }

        const br = computeBroadeningBreakdown(line.wavelengthNm, order, config);
        // Convert effective wavelength FWHM (diffraction + slit) to spatial sigma on screen;
        // pixel pitch is naturally applied by discrete sampling, add small sub-pixel PSF floor
        const opticalFwhmNm = Math.hypot(br.diffractionFwhmNm, br.slitFwhmNm);
        const spatialFwhmMm = Math.max(dx * 0.9, opticalFwhmNm * br.linearDispersionMmPerNm);
        const sigmaMm = spatialFwhmMm * FWHM_TO_SIGMA;
        depositGaussian(pos.screenPositionMm, sigmaMm, line.intensity * env);
      }
    }
  }

  // 2. Continuous / phosphor band emission
  const hasContinuous = Boolean(source.temperatureK || (source.bands && source.bands.length > 0));
  if (hasContinuous) {
    // Integrate continuous spectrum over 380–780 nm at fine 2 nm step with physical broadening
    const stepNm = 2;
    for (const order of config.orders) {
      if (order === 0) {
        const sigmaZeroMm = Math.max(dx * 1.0, config.slitWidthMm * FWHM_TO_SIGMA);
        depositGaussian(0, sigmaZeroMm, 0.75);
        continue;
      }
      for (let wl = 380; wl <= 780; wl += stepNm) {
        const spectralVal = evaluateContinuousSpectrum(source, wl);
        if (spectralVal < 1e-4) {
          continue;
        }
        const pos = computeGratingLinePosition(
          wl,
          order,
          config.grooveDensityPerMm,
          config.screenDistanceMm,
          [xStart, xEnd]
        );
        if (!pos.valid || pos.screenPositionMm === null) {
          continue;
        }
        const br = computeBroadeningBreakdown(wl, order, config);
        const stepSpatialMm = stepNm * br.linearDispersionMmPerNm;
        const opticalFwhmMm =
          Math.hypot(br.diffractionFwhmNm, br.slitFwhmNm) * br.linearDispersionMmPerNm;
        const sigmaMm = Math.max(dx * 0.9, stepSpatialMm * 0.7, opticalFwhmMm * FWHM_TO_SIGMA);
        const env = envelopeAt(pos.sinTheta, wl);
        // Normalize continuous deposition so area remains independent of step size
        const weight = (stepSpatialMm / (sigmaMm * Math.sqrt(2 * Math.PI))) * spectralVal * env;
        depositGaussian(pos.screenPositionMm, sigmaMm, weight);
      }
    }
  }

  let maxRawIntensity = 0;
  for (let i = 0; i < pixels; i++) {
    if (intensities[i] > maxRawIntensity) {
      maxRawIntensity = intensities[i];
    }
  }

  const rng = options.rng ?? Math.random;
  const noiseStd = options.noiseStd ?? 0;

  const samples: DetectorSample[] = new Array(pixels);
  const normDivisor = maxRawIntensity > 1e-12 ? maxRawIntensity : 1;
  const inversionOrder = resolveInversionOrder(config.orders, options.inversionOrder);

  for (let i = 0; i < pixels; i++) {
    let normalized = intensities[i] / normDivisor;
    if (noiseStd > 0) {
      // Narrower slit reduces SNR slightly (shot-noise intuition)
      const effectiveNoise = noiseStd / Math.sqrt(Math.max(0.35, relativeThroughput));
      normalized = Math.max(0, normalized + gaussianRandom(rng) * effectiveNoise);
    }
    const posMm = positions[i];
    samples[i] = {
      pixelIndex: i,
      positionMm: posMm,
      invertedWavelengthNm: invertPositionToWavelengthNm(
        posMm,
        inversionOrder,
        config.grooveDensityPerMm,
        config.screenDistanceMm
      ),
      intensity: normalized
    };
  }

  const coverage = computeDetectorCoverageNm(config);
  const centerWl =
    coverage !== null
      ? Math.max(380, Math.min(780, (coverage[0] + coverage[1]) / 2))
      : 550;

  return {
    samples,
    mappedLines,
    broadeningAt550Nm: computeBroadeningBreakdown(centerWl, 1, config),
    relativeThroughput,
    wavelengthCoverageNm: coverage,
    maxRawIntensity
  };
}

/**
 * Evaluates a two-line doublet (lambda1, lambda2) under the given spectrometer parameters.
 * Automatically centers a focused zoom window around the doublet while preserving physical pixel pitch.
 */
export function analyzeDoubletResolution(
  lambda1Nm: number,
  lambda2Nm: number,
  config: SpectrometerConfig,
  order = 1
): ResolutionAnalysis {
  const low = Math.min(lambda1Nm, lambda2Nm);
  const high = Math.max(lambda1Nm, lambda2Nm);
  const mid = (low + high) / 2;
  const deltaLambdaNm = high - low;
  const absOrder = Math.max(1, Math.abs(order));

  const requiredResolvingPower = mid / Math.max(1e-6, deltaLambdaNm);
  const br = computeBroadeningBreakdown(mid, absOrder, config);
  const pos1 = computeGratingLinePosition(
    low,
    absOrder,
    config.grooveDensityPerMm,
    config.screenDistanceMm
  );
  const pos2 = computeGratingLinePosition(
    high,
    absOrder,
    config.grooveDensityPerMm,
    config.screenDistanceMm
  );

  const pixelPitchMm = config.detectorWidthMm / Math.max(1, config.detectorPixels - 1);
  const spatialSeparationMm =
    pos1.valid && pos2.valid && pos1.screenPositionMm !== null && pos2.screenPositionMm !== null
      ? Math.abs(pos2.screenPositionMm - pos1.screenPositionMm)
      : 0;
  const pixelSeparation = pixelPitchMm > 0 ? spatialSeparationMm / pixelPitchMm : 0;

  // Build focused detector sampling preserving exact physical pixel pitch of the spectrometer
  const midPosMm =
    pos1.valid && pos2.valid && pos1.screenPositionMm !== null && pos2.screenPositionMm !== null
      ? (pos1.screenPositionMm + pos2.screenPositionMm) / 2
      : 0;

  const spanMm = Math.max(
    spatialSeparationMm * 3.8,
    br.totalFwhmNm * br.linearDispersionMmPerNm * 5,
    pixelPitchMm * 40
  );
  const localPixels = Math.min(600, Math.max(41, Math.round(spanMm / pixelPitchMm) + 1));

  const doubletSource: SpectrumSource = {
    id: "doublet-probe",
    name: `${low}/${high} nm Doublet`,
    shortName: "Doublet",
    kind: "line",
    sourceRef: "Resolution test doublet",
    inReferenceDb: false,
    lines: [
      { wavelengthNm: low, intensity: 1.0, label: `${low} nm` },
      { wavelengthNm: high, intensity: 1.0, label: `${high} nm` }
    ]
  };

  const localConfig: SpectrometerConfig = {
    ...config,
    detectorCenterMm: midPosMm,
    detectorWidthMm: (localPixels - 1) * pixelPitchMm,
    detectorPixels: localPixels,
    orders: [absOrder]
  };

  const sim = simulateSpectrometer(doubletSource, localConfig, { inversionOrder: absOrder });

  // Compute exact individual broadened component profiles under the identical localConfig
  const sim1 = simulateSpectrometer(
    { ...doubletSource, id: "doublet-c1", lines: [{ wavelengthNm: low, intensity: 1.0 }] },
    localConfig,
    { inversionOrder: absOrder }
  );
  const sim2 = simulateSpectrometer(
    { ...doubletSource, id: "doublet-c2", lines: [{ wavelengthNm: high, intensity: 1.0 }] },
    localConfig,
    { inversionOrder: absOrder }
  );
  const normBase = sim.maxRawIntensity > 1e-12 ? sim.maxRawIntensity : 1;
  const scale1 = sim1.maxRawIntensity / normBase;
  const scale2 = sim2.maxRawIntensity / normBase;
  const component1 = sim1.samples.map((s) => s.intensity * scale1);
  const component2 = sim2.samples.map((s) => s.intensity * scale2);

  // Measure actual dip contrast between the two exact line positions
  let dipContrast = 0;
  if (
    pos1.valid &&
    pos2.valid &&
    pos1.screenPositionMm !== null &&
    pos2.screenPositionMm !== null &&
    sim.samples.length > 5
  ) {
    const idxOf = (targetMm: number) => {
      let best = 0;
      let bestDist = Infinity;
      for (let i = 0; i < sim.samples.length; i++) {
        const d = Math.abs(sim.samples[i].positionMm - targetMm);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      return best;
    };
    const i1 = idxOf(pos1.screenPositionMm);
    const i2 = idxOf(pos2.screenPositionMm);
    const left = Math.min(i1, i2);
    const right = Math.max(i1, i2);

    if (right - left >= 2) {
      let peakLeft = 0;
      for (let i = Math.max(0, left - 2); i <= Math.min(sim.samples.length - 1, left + 1); i++) {
        peakLeft = Math.max(peakLeft, sim.samples[i].intensity);
      }
      let peakRight = 0;
      for (let i = Math.max(0, right - 1); i <= Math.min(sim.samples.length - 1, right + 2); i++) {
        peakRight = Math.max(peakRight, sim.samples[i].intensity);
      }
      let valley = Infinity;
      for (let i = left + 1; i <= right - 1; i++) {
        valley = Math.min(valley, sim.samples[i].intensity);
      }
      const lowerPeak = Math.min(peakLeft, peakRight);
      if (lowerPeak > 1e-6 && valley < lowerPeak) {
        dipContrast = Math.max(0, Math.min(1, (lowerPeak - valley) / lowerPeak));
      }
    }
  }

  // Rayleigh criterion corresponds to ~19% intensity dip between equal-height sinc/Gaussian peaks
  let status: ResolutionAnalysis["status"];
  let statusLabel: string;
  if (!pos1.valid || !pos2.valid) {
    status = "unresolved";
    statusLabel = "超出衍射极限（不可观测）";
  } else if (dipContrast >= 0.22 && pixelSeparation >= 2.0) {
    status = "resolved";
    statusLabel = "清晰分辨";
  } else if (dipContrast >= 0.06 && pixelSeparation >= 1.8) {
    status = "marginal";
    statusLabel = "临界可分（接近瑞利判据）";
  } else {
    status = "unresolved";
    statusLabel = "混叠不可分";
  }

  return {
    lambda1Nm: low,
    lambda2Nm: high,
    deltaLambdaNm,
    requiredResolvingPower,
    theoreticalResolvingPower: br.theoreticalResolvingPower,
    effectiveFwhmNm: br.totalFwhmNm,
    linearDispersionMmPerNm: br.linearDispersionMmPerNm,
    spatialSeparationMm,
    pixelSeparation,
    dipContrast,
    status,
    statusLabel,
    samples: sim.samples,
    component1,
    component2,
    line1PositionMm: pos1.valid ? pos1.screenPositionMm : null,
    line2PositionMm: pos2.valid ? pos2.screenPositionMm : null
  };
}
