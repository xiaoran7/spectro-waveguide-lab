import { describe, expect, it } from "vitest";
import {
  ENGINEERING_PRESETS,
  EXTRA_SOURCES,
  REFERENCE_SOURCES
} from "../src/data/spectraDb";
import {
  computeGratingLinePosition,
  doubleSlitFringeSpacingMm,
  invertPositionToWavelengthNm,
  multiSlitCoherentIntensity,
  theoreticalResolvingPower
} from "../src/physics/grating";
import { runBlindTestBatch } from "../src/physics/identifier";
import {
  analyzeDoubletResolution,
  computeBroadeningBreakdown,
  simulateSpectrometer
} from "../src/physics/spectrometer";
import {
  evaluateEngineeringDesigns,
  runAnalyticalValidationSuite
} from "../src/physics/validation";
import {
  computeRgbFovWindows,
  computeWaveguideCoupling,
  simulateRainbowEffect
} from "../src/physics/waveguide";
import type { SpectrometerConfig, WaveguideConfig } from "../src/physics/types";

const STANDARD_CONFIG: SpectrometerConfig = {
  grooveDensityPerMm: 600,
  illuminatedWidthMm: 6,
  slitWidthMm: 0.08,
  screenDistanceMm: 200,
  detectorWidthMm: 78,
  detectorCenterMm: 76,
  detectorPixels: 1536,
  orders: [1]
};

describe("1. Analytical Validation Suite (Task Requirement <= 5% error)", () => {
  it("passes all 8 analytical vs simulated physics checks with < 0.5% relative error", () => {
    const rows = runAnalyticalValidationSuite();
    expect(rows.length).toBeGreaterThanOrEqual(8);
    for (const row of rows) {
      expect(row.passed).toBe(true);
      expect(row.relativeErrorPercent).toBeLessThan(0.5);
    }
  });

  it("recovers exact wavelength from inverted screen position", () => {
    const pos = computeGratingLinePosition(546.07, 1, 600, 200);
    expect(pos.valid).toBe(true);
    const inverted = invertPositionToWavelengthNm(pos.screenPositionMm!, 1, 600, 200);
    expect(inverted).toBeCloseTo(546.07, 6);
  });

  it("handles evanescent cutoffs and multi-slit sharpening correctly", () => {
    const evanescent = computeGratingLinePosition(650, 2, 1000, 200);
    expect(evanescent.valid).toBe(false);
    expect(doubleSlitFringeSpacingMm(500, 0.5, 1000)).toBeCloseTo(1.0, 6);

    // At exact principal maximum sin(theta) = lambda / d, coherent factor peaks near 1 (modulated by envelope)
    const dNm = 1e6 / 600;
    const peak = multiSlitCoherentIntensity(500 / dNm, 500, dNm, 20, 0.25, false);
    expect(peak).toBeCloseTo(1.0, 6);
  });
});

describe("2. Spectrometer Resolving Power & L-distance Trap Verification", () => {
  it("proves increasing screen distance L raises linear dispersion without changing theoretical R", () => {
    const nearCfg: SpectrometerConfig = { ...STANDARD_CONFIG, screenDistanceMm: 120 };
    const farCfg: SpectrometerConfig = { ...STANDARD_CONFIG, screenDistanceMm: 280 };
    const bNear = computeBroadeningBreakdown(589.3, 1, nearCfg);
    const bFar = computeBroadeningBreakdown(589.3, 1, farCfg);

    expect(bNear.theoreticalResolvingPower).toBe(bFar.theoreticalResolvingPower);
    expect(bFar.linearDispersionMmPerNm).toBeGreaterThan(bNear.linearDispersionMmPerNm * 2.2);
  });

  it("resolves Sodium D doublet (589.0 / 589.6 nm) with high-res preset and fails with wide slit", () => {
    const highRes = ENGINEERING_PRESETS.find((p) => p.id === "high-res-sodium")!;
    const wideSlit = ENGINEERING_PRESETS.find((p) => p.id === "high-throughput")!;

    const resHigh = analyzeDoubletResolution(589.0, 589.6, highRes.config, 1);
    const resWide = analyzeDoubletResolution(589.0, 589.6, wideSlit.config, 1);

    expect(resHigh.status).toBe("resolved");
    expect(resHigh.dipContrast).toBeGreaterThan(0.25);
    expect(resWide.status).toBe("unresolved");
    expect(theoreticalResolvingPower(1, 900, 12)).toBe(10800);
  });

  it("evaluates all 4 engineering presets cleanly", () => {
    const rows = evaluateEngineeringDesigns(ENGINEERING_PRESETS, STANDARD_CONFIG);
    expect(rows.length).toBe(5);
    expect(rows[0].coversVisible380to780).toBe(true);
    expect(rows[2].resolvesSodiumD).toBe(true);
  });
});

describe("3. Unknown Spectrum Blind Identification (No Label Leakage)", () => {
  it("achieves >= 90% accuracy on 20 known low-noise blind tests", () => {
    const summary = runBlindTestBatch(STANDARD_CONFIG, REFERENCE_SOURCES, [], {
      trialCount: 20,
      noiseLevel: 0.015,
      maxCalibrationShiftMm: 0.08,
      includeUnknownClasses: false,
      seed: 20261210
    });
    expect(summary.totalCount).toBe(20);
    expect(summary.knownAccuracy).toBeGreaterThanOrEqual(0.9);
  });

  it("rejects out-of-database unknown elements (Cd / Li) reliably", () => {
    const unknowns = EXTRA_SOURCES.filter((s) => s.id.endsWith("-unknown"));
    const summary = runBlindTestBatch(STANDARD_CONFIG, REFERENCE_SOURCES, unknowns, {
      trialCount: 24,
      noiseLevel: 0.015,
      maxCalibrationShiftMm: 0.05,
      includeUnknownClasses: true,
      seed: 42
    });
    expect(summary.unknownTotal).toBeGreaterThan(0);
    expect(summary.accuracy).toBeGreaterThanOrEqual(0.85);
  });

  it("generates physically non-empty detector arrays for every reference source", () => {
    for (const src of REFERENCE_SOURCES) {
      const sim = simulateSpectrometer(src, STANDARD_CONFIG);
      expect(sim.samples.length).toBe(STANDARD_CONFIG.detectorPixels);
      expect(sim.maxRawIntensity).toBeGreaterThan(0);
    }
  });
});

describe("4. AR Diffractive Waveguide (SRG) Extension Physics", () => {
  const baseWg: WaveguideConfig = {
    gratingPeriodNm: 420,
    substrateRefractiveIndex: 1.8,
    substrateThicknessMm: 0.7,
    propagationLengthMm: 22,
    incidentAngleDeg: 0,
    order: 1,
    multiLayerMode: false
  };

  it("traps 532 nm green light by TIR and generates zigzag bounce coordinates", () => {
    const res = computeWaveguideCoupling(532, baseWg);
    expect(res.trappedByTir).toBe(true);
    expect(res.bounceCount).toBeGreaterThan(5);
    expect(res.rayPoints.length).toBeGreaterThan(5);
  });

  it("expands common RGB FOV with higher refractive index and 3-layer waveguide architecture", () => {
    const lowN = computeRgbFovWindows({ ...baseWg, substrateRefractiveIndex: 1.52 });
    const highN = computeRgbFovWindows({ ...baseWg, substrateRefractiveIndex: 2.0 });
    const multiLayer = computeRgbFovWindows({ ...baseWg, multiLayerMode: true });

    expect(highN.commonFovDeg).toBeGreaterThan(lowN.commonFovDeg);
    expect(multiLayer.commonFovDeg).toBeGreaterThan(
      computeRgbFovWindows(baseWg).commonFovDeg
    );
  });

  it("shows significantly lower rainbow angular spread for narrowband laser + 3-layer mode than broadband LED", () => {
    const broadband = simulateRainbowEffect("broadband-led", baseWg);
    const narrowMulti = simulateRainbowEffect("rgb-laser", {
      ...baseWg,
      multiLayerMode: true
    });
    expect(broadband.angularSpreadDeg).toBeGreaterThan(narrowMulti.angularSpreadDeg * 3);
  });
});
