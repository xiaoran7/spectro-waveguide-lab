/**
 * Shared physics and simulation data contracts across all 5 team modules.
 * Standard units:
 * - Wavelength: nm
 * - Mechanical/spatial dimensions (slit, distance, detector width): mm
 * - Groove density: lines/mm
 * - Angles: degrees (deg) or radians (rad) as explicitly named
 */

export type SpectrumKind = "line" | "continuous" | "hybrid";

export interface SpectralLine {
  wavelengthNm: number;
  /** Normalized relative intensity in [0, 1]. */
  intensity: number;
  label?: string;
}

export interface SpectrumSource {
  id: string;
  name: string;
  kind: SpectrumKind;
  /** Citation for NIST ASD, textbook, or analytical approximation. */
  sourceRef: string;
  lines?: SpectralLine[];
  /** Optional blackbody color temperature in Kelvin for continuous sources. */
  temperatureK?: number;
  /** Optional continuous spectral curve sampled in nm. */
  continuousSamples?: Array<{ wavelengthNm: number; intensity: number }>;
}

export interface SpectrometerConfig {
  grooveDensityPerMm: number;
  illuminatedWidthMm: number;
  slitWidthMm: number;
  screenDistanceMm: number;
  detectorWidthMm: number;
  detectorCenterMm: number;
  detectorPixels: number;
  orders: number[];
}

export interface GratingLinePosition {
  wavelengthNm: number;
  order: number;
  sinTheta: number;
  valid: boolean;
  thetaRad: number | null;
  thetaDeg: number | null;
  screenPositionMm: number | null;
}

export interface DetectorSample {
  pixelIndex: number;
  positionMm: number;
  /** Wavelength inverted from pixel position assuming diffraction order m = +1. */
  invertedWavelengthNm: number | null;
  intensity: number;
}

export interface IdentificationCandidate {
  sourceId: string;
  sourceName: string;
  score: number;
  matchedPeaksCount: number;
  cosineSimilarity: number;
}

export interface IdentificationResult {
  predictedId: string | null;
  predictedName: string;
  confidence: number;
  rejected: boolean;
  detectedPeaksNm: number[];
  candidates: IdentificationCandidate[];
}

export interface WaveguideConfig {
  gratingPeriodNm: number;
  substrateRefractiveIndex: number;
  substrateThicknessMm: number;
  incidentRefractiveIndex: number;
  incidentAngleDeg: number;
  order: number;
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
