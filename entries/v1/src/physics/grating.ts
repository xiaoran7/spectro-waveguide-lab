import type { DoubleSlitConfig, DoubleSlitSample, GratingLinePosition } from "./types";

/** Grating period d in nanometers from groove density g (lines/mm). */
export function gratingPeriodNm(grooveDensityPerMm: number): number {
  if (!Number.isFinite(grooveDensityPerMm) || grooveDensityPerMm <= 0) {
    throw new RangeError("grooveDensityPerMm must be > 0");
  }
  return 1e6 / grooveDensityPerMm;
}

/** Normalized sinc(x) = sin(x) / x with removable singularity handled at x = 0. */
export function sinc(x: number): number {
  if (!Number.isFinite(x)) {
    return 0;
  }
  if (Math.abs(x) < 1e-9) {
    return 1;
  }
  return Math.sin(x) / x;
}

/**
 * Small-angle far-field double-slit fringe spacing:
 * Delta x = lambda * L / d (returned in mm).
 */
export function doubleSlitFringeSpacingMm(
  wavelengthNm: number,
  slitSeparationMm: number,
  screenDistanceMm: number
): number {
  if (
    !Number.isFinite(wavelengthNm) ||
    !Number.isFinite(slitSeparationMm) ||
    !Number.isFinite(screenDistanceMm) ||
    wavelengthNm <= 0 ||
    slitSeparationMm <= 0 ||
    screenDistanceMm <= 0
  ) {
    throw new RangeError("wavelengthNm, slitSeparationMm, and screenDistanceMm must be > 0");
  }
  return (wavelengthNm * 1e-6 * screenDistanceMm) / slitSeparationMm;
}

/**
 * Exact far-field double-slit intensity profile across the observation screen:
 * I(theta) = cos^2(pi * d * sin(theta) / lambda) * sinc^2(pi * a * sin(theta) / lambda)
 */
export function simulateDoubleSlitProfile(config: DoubleSlitConfig): DoubleSlitSample[] {
  const {
    wavelengthNm,
    slitSeparationMm,
    slitWidthMm,
    screenDistanceMm,
    screenWidthMm,
    includeSingleSlitEnvelope,
    samples
  } = config;
  const wavelengthMm = wavelengthNm * 1e-6;
  const halfSpan = screenWidthMm / 2;
  const n = Math.max(64, samples);
  const out: DoubleSlitSample[] = [];

  for (let i = 0; i < n; i++) {
    const positionMm = -halfSpan + (screenWidthMm * i) / (n - 1);
    const thetaRad = Math.atan2(positionMm, screenDistanceMm);
    const sinTheta = Math.sin(thetaRad);
    const beta = (Math.PI * slitSeparationMm * sinTheta) / wavelengthMm;
    const alpha = (Math.PI * Math.min(slitWidthMm, slitSeparationMm) * sinTheta) / wavelengthMm;
    const interference = Math.cos(beta) ** 2;
    const envelope = sinc(alpha) ** 2;
    out.push({
      positionMm,
      angleDeg: (thetaRad * 180) / Math.PI,
      intensity: includeSingleSlitEnvelope ? interference * envelope : interference,
      envelope
    });
  }

  return out;
}

/**
 * Normal-incidence diffraction grating principal maxima:
 * d * sin(theta) = m * lambda, x = L * tan(theta)
 */
export function computeGratingLinePosition(
  wavelengthNm: number,
  order: number,
  grooveDensityPerMm: number,
  screenDistanceMm: number,
  detectorBoundsMm?: [number, number]
): GratingLinePosition {
  const dNm = gratingPeriodNm(grooveDensityPerMm);
  const inputsFinite =
    Number.isFinite(wavelengthNm) &&
    Number.isFinite(order) &&
    Number.isFinite(screenDistanceMm);
  const sinTheta = inputsFinite ? (order * wavelengthNm) / dNm : Number.NaN;

  if (!inputsFinite || !Number.isFinite(sinTheta) || Math.abs(sinTheta) >= 1) {
    return {
      wavelengthNm,
      order,
      sinTheta,
      valid: false,
      thetaRad: null,
      thetaDeg: null,
      screenPositionMm: null,
      inDetectorRange: false
    };
  }

  const thetaRad = Math.asin(sinTheta);
  const thetaDeg = (thetaRad * 180) / Math.PI;
  const screenPositionMm = screenDistanceMm * Math.tan(thetaRad);
  const inDetectorRange = detectorBoundsMm
    ? screenPositionMm >= detectorBoundsMm[0] && screenPositionMm <= detectorBoundsMm[1]
    : true;

  return {
    wavelengthNm,
    order,
    sinTheta,
    valid: true,
    thetaRad,
    thetaDeg,
    screenPositionMm,
    inDetectorRange
  };
}

/**
 * Finite-N coherent multi-slit grating intensity factor (extension model):
 * I_N(theta) = (sin(N * beta) / (N * sin(beta)))^2 * sinc^2(alpha)
 */
export function multiSlitCoherentIntensity(
  sinTheta: number,
  wavelengthNm: number,
  gratingPeriodD_Nm: number,
  slitCountN: number,
  slitOpeningRatio = 0.35,
  includeEnvelope = true
): number {
  const beta = (Math.PI * gratingPeriodD_Nm * sinTheta) / wavelengthNm;
  const sinBeta = Math.sin(beta);
  let interference: number;
  if (Math.abs(sinBeta) < 1e-9) {
    interference = 1;
  } else {
    const ratio = Math.sin(slitCountN * beta) / (slitCountN * sinBeta);
    interference = ratio * ratio;
  }
  if (!includeEnvelope) {
    return interference;
  }
  const aNm = gratingPeriodD_Nm * Math.max(0.05, Math.min(0.95, slitOpeningRatio));
  const alpha = (Math.PI * aNm * sinTheta) / wavelengthNm;
  return interference * sinc(alpha) ** 2;
}

/** Ideal grating theoretical resolving power R = |m| * N. */
export function theoreticalResolvingPower(
  order: number,
  grooveDensityPerMm: number,
  illuminatedWidthMm: number
): number {
  if (
    !Number.isFinite(order) ||
    !Number.isFinite(grooveDensityPerMm) ||
    !Number.isFinite(illuminatedWidthMm) ||
    grooveDensityPerMm <= 0 ||
    illuminatedWidthMm <= 0
  ) {
    throw new RangeError("grooveDensityPerMm and illuminatedWidthMm must be > 0");
  }
  return Math.abs(order) * grooveDensityPerMm * illuminatedWidthMm;
}

/**
 * Linear dispersion dx/dlambda (mm/nm) at normal incidence:
 * dx/dlambda = (m * L) / (d * cos^3(theta))
 */
export function linearDispersionMmPerNm(
  wavelengthNm: number,
  order: number,
  grooveDensityPerMm: number,
  screenDistanceMm: number
): number {
  const pos = computeGratingLinePosition(wavelengthNm, order, grooveDensityPerMm, screenDistanceMm);
  if (!pos.valid || pos.thetaRad === null || order === 0) {
    return 0;
  }
  const dNm = gratingPeriodNm(grooveDensityPerMm);
  const cosTheta = Math.cos(pos.thetaRad);
  return Math.abs((order * screenDistanceMm) / (dNm * cosTheta ** 3));
}

/**
 * Inverse mapping from screen coordinate x (mm) back to wavelength (nm) for order m != 0:
 * theta = atan(x / L), lambda = (d / m) * sin(theta)
 */
export function invertPositionToWavelengthNm(
  positionMm: number,
  order: number,
  grooveDensityPerMm: number,
  screenDistanceMm: number
): number | null {
  if (
    !Number.isFinite(positionMm) ||
    !Number.isFinite(order) ||
    !Number.isFinite(screenDistanceMm) ||
    order === 0 ||
    screenDistanceMm <= 0
  ) {
    return null;
  }
  const dNm = gratingPeriodNm(grooveDensityPerMm);
  const thetaRad = Math.atan2(positionMm, screenDistanceMm);
  const wavelengthNm = (dNm / order) * Math.sin(thetaRad);
  return Number.isFinite(wavelengthNm) && wavelengthNm > 0 ? wavelengthNm : null;
}
