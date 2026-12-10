/**
 * Core physical data contracts for Spectro-Waveguide Lab (v1).
 * Units:
 * - Wavelength: nm
 * - Spatial dimensions (slit width, screen distance, detector width, position): mm
 * - Groove density: lines/mm
 * - Angles: degrees (deg) or radians (rad) as explicitly named
 */

export type SpectrumKind = "line" | "continuous" | "hybrid";

export interface SpectralLine {
  wavelengthNm: number;
  /** Normalized relative intensity in (0, 1]. */
  intensity: number;
  label?: string;
}

export interface GaussianBand {
  centerNm: number;
  fwhmNm: number;
  intensity: number;
}

export interface SpectrumSource {
  id: string;
  name: string;
  shortName: string;
  kind: SpectrumKind;
  /** Citation for NIST ASD, textbook reference, or analytical approximation. */
  sourceRef: string;
  /** Whether this source belongs to the known identification reference library. */
  inReferenceDb: boolean;
  lines?: SpectralLine[];
  /** Blackbody effective temperature (K) for thermal continuous spectra. */
  temperatureK?: number;
  /** Continuous Gaussian emission bands (e.g. phosphor LED). */
  bands?: GaussianBand[];
}

export interface DoubleSlitConfig {
  wavelengthNm: number;
  /** Center-to-center slit separation d in mm. */
  slitSeparationMm: number;
  /** Individual slit width a in mm (must be <= slitSeparationMm). */
  slitWidthMm: number;
  /** Distance L from double-slit plane to observation screen in mm. */
  screenDistanceMm: number;
  /** Observation screen full span in mm (centered at 0). */
  screenWidthMm: number;
  /** Whether to multiply single-slit diffraction envelope sinc^2(alpha). */
  includeSingleSlitEnvelope: boolean;
  samples: number;
}

export interface DoubleSlitSample {
  positionMm: number;
  angleDeg: number;
  intensity: number;
  envelope: number;
}

export interface SpectrometerConfig {
  grooveDensityPerMm: number;
  illuminatedWidthMm: number;
  slitWidthMm: number;
  screenDistanceMm: number;
  detectorWidthMm: number;
  /** Center coordinate of the 1D detector along the screen axis (mm). */
  detectorCenterMm: number;
  detectorPixels: number;
  orders: number[];
  /** Optional relative slit-to-period ratio a/d for single-slit diffraction envelope. */
  slitOpeningRatio?: number;
  includeEnvelope?: boolean;
}

export interface GratingLinePosition {
  wavelengthNm: number;
  order: number;
  sinTheta: number;
  valid: boolean;
  thetaRad: number | null;
  thetaDeg: number | null;
  screenPositionMm: number | null;
  inDetectorRange: boolean;
}

export interface BroadeningBreakdown {
  wavelengthNm: number;
  order: number;
  diffractionFwhmNm: number;
  slitFwhmNm: number;
  pixelFwhmNm: number;
  totalFwhmNm: number;
  linearDispersionMmPerNm: number;
  theoreticalResolvingPower: number;
  effectiveResolvingPower: number;
}

export interface DetectorSample {
  pixelIndex: number;
  positionMm: number;
  /** Wavelength inverted from pixel coordinate assuming order m = +1. */
  invertedWavelengthNm: number | null;
  intensity: number;
}

export interface SpectrometerSimulationResult {
  samples: DetectorSample[];
  mappedLines: Array<GratingLinePosition & { intensity: number; label?: string }>;
  broadeningAt550Nm: BroadeningBreakdown;
  relativeThroughput: number;
  wavelengthCoverageNm: [number, number] | null;
  /** Spatial peak-normalized raw signal before display scaling. */
  maxRawIntensity: number;
}

export interface DoubletPreset {
  id: string;
  name: string;
  lambda1Nm: number;
  lambda2Nm: number;
  note: string;
}

export interface ResolutionAnalysis {
  lambda1Nm: number;
  lambda2Nm: number;
  deltaLambdaNm: number;
  requiredResolvingPower: number;
  theoreticalResolvingPower: number;
  effectiveFwhmNm: number;
  linearDispersionMmPerNm: number;
  spatialSeparationMm: number;
  pixelSeparation: number;
  /** Rayleigh-like contrast: (min(I1, I2) - I_dip) / min(I1, I2) in [0, 1]. */
  dipContrast: number;
  status: "resolved" | "marginal" | "unresolved";
  statusLabel: string;
  samples: DetectorSample[];
  /** Individual normalized spectral profile of lambda1 (component1 + component2 === samples.intensity). */
  component1: number[];
  /** Individual normalized spectral profile of lambda2 (component1 + component2 === samples.intensity). */
  component2: number[];
  line1PositionMm: number | null;
  line2PositionMm: number | null;
}

export interface DetectedPeak {
  wavelengthNm: number;
  positionMm: number;
  intensity: number;
}

export interface IdentificationCandidate {
  sourceId: string;
  sourceName: string;
  score: number;
  peakMatchScore: number;
  cosineSimilarity: number;
  matchedPeaksCount: number;
  referencePeaksCount: number;
  evidence: string;
}

export interface IdentificationResult {
  predictedId: string | null;
  predictedName: string;
  confidence: number;
  rejected: boolean;
  detectedPeaks: DetectedPeak[];
  candidates: IdentificationCandidate[];
  reason: string;
}

export interface BlindTestTrial {
  trialIndex: number;
  trueSourceId: string;
  trueSourceName: string;
  isUnknownClass: boolean;
  predictedId: string | null;
  predictedName: string;
  confidence: number;
  rejected: boolean;
  correct: boolean;
  noiseLevel: number;
  calibrationShiftMm: number;
}

export interface BlindTestSummary {
  trials: BlindTestTrial[];
  totalCount: number;
  correctCount: number;
  accuracy: number;
  knownTotal: number;
  knownCorrect: number;
  knownAccuracy: number;
  unknownTotal: number;
  unknownRejectedCorrect: number;
}

export interface ValidationRow {
  id: string;
  category: string;
  caseDescription: string;
  unit: string;
  theoreticalValue: number;
  simulatedValue: number;
  relativeErrorPercent: number;
  passed: boolean;
}

export interface EngineeringDesignPreset {
  id: string;
  name: string;
  targetUse: string;
  config: SpectrometerConfig;
  notes: string;
}

export interface EngineeringComparisonRow {
  id: string;
  name: string;
  targetUse: string;
  grooveDensityPerMm: number;
  illuminatedWidthMm: number;
  slitWidthMm: number;
  screenDistanceMm: number;
  detectorWidthMm: number;
  detectorPixels: number;
  coverageMinNm: number | null;
  coverageMaxNm: number | null;
  coversVisible380to780: boolean;
  theoreticalR: number;
  effectiveFwhmAt589Nm: number;
  resolvesSodiumD: boolean;
  relativeThroughput: number;
  footprintMm: number;
  notes: string;
}

export interface WaveguideConfig {
  /** Surface relief grating period d_wg in nm (typical 350–520 nm). */
  gratingPeriodNm: number;
  /** Glass/crystal substrate refractive index n2 (1.5–2.6). */
  substrateRefractiveIndex: number;
  /** Waveguide plate thickness in mm (0.4–2.0 mm). */
  substrateThicknessMm: number;
  /** Waveguide propagation length between in-coupler and out-coupler in mm. */
  propagationLengthMm: number;
  /** Incident light angle theta_i in air (deg, representing FOV ray). */
  incidentAngleDeg: number;
  /** Diffraction order (typically +1). */
  order: number;
  /** Compare single-layer vs RGB 3-layer optimized periods. */
  multiLayerMode: boolean;
}

export interface WaveguideCouplingResult {
  wavelengthNm: number;
  order: number;
  periodUsedNm: number;
  sinThetaOut: number;
  diffracted: boolean;
  thetaDeg: number | null;
  criticalAngleDeg: number;
  trappedByTir: boolean;
  status: "trapped" | "leaked" | "evanescent";
  bounceStepMm: number | null;
  bounceCount: number;
  /** Ray path segments inside the waveguide plate (x in mm, y in [0, thickness]). */
  rayPoints: Array<{ xMm: number; yMm: number }>;
}

export interface WaveguideFovWindow {
  wavelengthNm: number;
  label: string;
  minAngleDeg: number | null;
  maxAngleDeg: number | null;
  fovSpanDeg: number;
}

export interface RainbowDispersionSample {
  wavelengthNm: number;
  intensity: number;
  outAngleDeg: number | null;
  trapped: boolean;
}
