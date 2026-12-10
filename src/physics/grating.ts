/**
 * Core grating and double-slit diffraction physics utilities.
 * Units:
 * - wavelengthNm: nanometers (nm)
 * - grooveDensityPerMm: lines per millimeter (lines/mm)
 * - distanceMm: millimeters (mm)
 * - illuminatedWidthMm: millimeters (mm)
 */

export interface GratingLinePosition {
  wavelengthNm: number;
  order: number;
  sinTheta: number;
  valid: boolean;
  thetaRad: number | null;
  thetaDeg: number | null;
  screenPositionMm: number | null;
}

export interface WaveguideCouplingResult {
  wavelengthNm: number;
  order: number;
  sinThetaOut: number;
  diffracted: boolean;
  thetaDeg: number | null;
  criticalAngleDeg: number;
  trappedByTir: boolean;
}

/** Grating period d in nanometers from groove density (lines/mm). */
export function gratingPeriodNm(grooveDensityPerMm: number): number {
  if (grooveDensityPerMm <= 0) {
    throw new RangeError("grooveDensityPerMm must be > 0");
  }
  return 1e6 / grooveDensityPerMm;
}

/** Small-angle far-field double-slit fringe spacing Delta x = lambda * L / d (in mm). */
export function doubleSlitFringeSpacingMm(
  wavelengthNm: number,
  slitSeparationMm: number,
  screenDistanceMm: number
): number {
  if (wavelengthNm <= 0 || slitSeparationMm <= 0 || screenDistanceMm <= 0) {
    throw new RangeError("All physical dimensions and wavelength must be > 0");
  }
  const wavelengthMm = wavelengthNm * 1e-6;
  return (wavelengthMm * screenDistanceMm) / slitSeparationMm;
}

/** Normal-incidence grating equation: d * sin(theta) = m * lambda, x = L * tan(theta). */
export function computeGratingLinePosition(
  wavelengthNm: number,
  order: number,
  grooveDensityPerMm: number,
  screenDistanceMm: number
): GratingLinePosition {
  const dNm = gratingPeriodNm(grooveDensityPerMm);
  const sinTheta = (order * wavelengthNm) / dNm;

  if (Math.abs(sinTheta) >= 1) {
    return {
      wavelengthNm,
      order,
      sinTheta,
      valid: false,
      thetaRad: null,
      thetaDeg: null,
      screenPositionMm: null
    };
  }

  const thetaRad = Math.asin(sinTheta);
  const thetaDeg = (thetaRad * 180) / Math.PI;
  const screenPositionMm = screenDistanceMm * Math.tan(thetaRad);

  return {
    wavelengthNm,
    order,
    sinTheta,
    valid: true,
    thetaRad,
    thetaDeg,
    screenPositionMm
  };
}

/** Ideal grating theoretical resolving power R = |m| * N. */
export function theoreticalResolvingPower(
  order: number,
  grooveDensityPerMm: number,
  illuminatedWidthMm: number
): number {
  if (grooveDensityPerMm <= 0 || illuminatedWidthMm <= 0) {
    throw new RangeError("grooveDensityPerMm and illuminatedWidthMm must be > 0");
  }
  const totalGroovesN = grooveDensityPerMm * illuminatedWidthMm;
  return Math.abs(order) * totalGroovesN;
}

/**
 * AR Diffractive Waveguide in-coupling check (oblique incidence into substrate n2):
 * n2 * sin(theta_m) - n1 * sin(theta_i) = m * lambda / d
 * Total Internal Reflection (TIR) condition in air-clad substrate:
 * sin(theta_c) = 1 / n2 < |sin(theta_m)| < 1
 */
export function computeWaveguideCoupling(
  wavelengthNm: number,
  order: number,
  gratingPeriodD_Nm: number,
  substrateRefractiveIndex: number,
  incidentAngleDeg = 0,
  incidentRefractiveIndex = 1.0
): WaveguideCouplingResult {
  if (gratingPeriodD_Nm <= 0 || substrateRefractiveIndex <= 1.0) {
    throw new RangeError("gratingPeriodD_Nm must be > 0 and substrateRefractiveIndex > 1");
  }

  const thetaIRad = (incidentAngleDeg * Math.PI) / 180;
  const sinThetaOut =
    (incidentRefractiveIndex * Math.sin(thetaIRad) + (order * wavelengthNm) / gratingPeriodD_Nm) /
    substrateRefractiveIndex;
  const sinCritical = 1 / substrateRefractiveIndex;
  const criticalAngleDeg = (Math.asin(sinCritical) * 180) / Math.PI;

  if (Math.abs(sinThetaOut) >= 1) {
    return {
      wavelengthNm,
      order,
      sinThetaOut,
      diffracted: false,
      thetaDeg: null,
      criticalAngleDeg,
      trappedByTir: false
    };
  }

  const thetaDeg = (Math.asin(sinThetaOut) * 180) / Math.PI;
  const trappedByTir = Math.abs(sinThetaOut) > sinCritical;

  return {
    wavelengthNm,
    order,
    sinThetaOut,
    diffracted: true,
    thetaDeg,
    criticalAngleDeg,
    trappedByTir
  };
}
