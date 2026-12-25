import { describe, expect, it, vi } from "vitest";
import {
  ENGINEERING_PRESETS,
  EXTRA_SOURCES,
  REFERENCE_SOURCES
} from "../src/data/spectraDb";
import {
  computeGratingLinePosition,
  doubleSlitFringeSpacingMm,
  gratingPeriodNm,
  invertPositionToWavelengthNm,
  multiSlitCoherentIntensity,
  sinc,
  theoreticalResolvingPower
} from "../src/physics/grating";
import {
  ABSORPTION_MEDIA,
  calibratePixelStripToSamples,
  calibratedStripToDetectorSamples,
  generateSimulatedPhotoStrip,
  simulateAbsorptionSpectrum
} from "../src/physics/absorptionAndPhoto";
import {
  cauchyRefractiveIndex,
  DEFAULT_SPECTROMETER_CONFIG,
  DEFAULT_WAVEGUIDE_CONFIG
} from "../src/data/opticalCatalog";
import {
  clearReferenceTemplateCache,
  computeSnrDb,
  createSeededRng,
  identifyUnknownSpectrum,
  prepareReferenceTemplates,
  runBlindTestBatch,
  runNoiseRobustnessSweep,
  smoothSpectrumSavitzkyGolay
} from "../src/physics/identifier";
import { buildDefenseChallengeSet } from "../src/physics/predictChallenge";
import * as spectrometerModule from "../src/physics/spectrometer";
import {
  analyzeDoubletResolution,
  computeBroadeningBreakdown,
  planckRelativeIntensity,
  simulateSpectrometer
} from "../src/physics/spectrometer";
import {
  evaluateEngineeringDesigns,
  runAnalyticalValidationSuite,
  solveVisibleSpectrometerGeometry
} from "../src/physics/validation";
import {
  computeEyeBoxHudMetrics,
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

  it("inverts higher-order doublet detector positions using the active diffraction order", () => {
    const resOrder1 = analyzeDoubletResolution(589.0, 589.6, STANDARD_CONFIG, 1);
    const resOrder2 = analyzeDoubletResolution(589.0, 589.6, STANDARD_CONFIG, 2);

    const peakOf = (samples: typeof resOrder2.samples) =>
      samples.reduce((best, s) => (s.intensity > best.intensity ? s : best), samples[0]);

    const peak1 = peakOf(resOrder1.samples);
    const peak2 = peakOf(resOrder2.samples);

    expect(peak1.invertedWavelengthNm).not.toBeNull();
    expect(peak2.invertedWavelengthNm).not.toBeNull();
    expect(Math.abs(peak1.invertedWavelengthNm! - 589.3)).toBeLessThan(0.5);
    expect(Math.abs(peak2.invertedWavelengthNm! - 589.3)).toBeLessThan(0.5);
  });

  it("inverts single negative-order configs cleanly and keeps order 1 for multi-order or empty configs", () => {
    const targetWl = 546.07;
    const lineSource = {
      id: "mono-green",
      name: "546.07 nm Line",
      shortName: "546 nm",
      kind: "line" as const,
      sourceRef: "Unit test",
      inReferenceDb: false,
      lines: [{ wavelengthNm: targetWl, intensity: 1.0 }]
    };

    const negPos = computeGratingLinePosition(
      targetWl,
      -2,
      STANDARD_CONFIG.grooveDensityPerMm,
      STANDARD_CONFIG.screenDistanceMm
    );
    expect(negPos.valid).toBe(true);
    const negSim = simulateSpectrometer(lineSource, {
      ...STANDARD_CONFIG,
      detectorCenterMm: negPos.screenPositionMm!,
      detectorWidthMm: 20,
      detectorPixels: 401,
      orders: [-2]
    });
    const negPeak = negSim.samples.reduce(
      (best, s) => (s.intensity > best.intensity ? s : best),
      negSim.samples[0]
    );
    expect(negPeak.invertedWavelengthNm).not.toBeNull();
    expect(negPeak.invertedWavelengthNm!).toBeCloseTo(targetWl, 1);

    // Multi-order configs containing 1 keep order 1 as the reference inversion scale
    const multiSim = simulateSpectrometer(lineSource, {
      ...STANDARD_CONFIG,
      orders: [0, 1, 2]
    });
    const order1Sim = simulateSpectrometer(lineSource, {
      ...STANDARD_CONFIG,
      orders: [1]
    });
    for (let i = 0; i < multiSim.samples.length; i += 64) {
      expect(multiSim.samples[i].invertedWavelengthNm).toBeCloseTo(
        order1Sim.samples[i].invertedWavelengthNm!,
        9
      );
    }

    // Zero-only or empty orders fall back to order 1 instead of returning null everywhere
    for (const fallbackOrders of [[0], []]) {
      const fallbackSim = simulateSpectrometer(lineSource, {
        ...STANDARD_CONFIG,
        orders: fallbackOrders
      });
      const midSample = fallbackSim.samples[Math.floor(fallbackSim.samples.length / 2)];
      expect(midSample.invertedWavelengthNm).not.toBeNull();
      expect(midSample.invertedWavelengthNm!).toBeCloseTo(
        order1Sim.samples[midSample.pixelIndex].invertedWavelengthNm!,
        9
      );
    }

    // Explicit inversionOrder option overrides config.orders
    const overrideSim = simulateSpectrometer(
      lineSource,
      { ...STANDARD_CONFIG, orders: [0, 1, 2] },
      { inversionOrder: 2 }
    );
    const midIdx = Math.floor(overrideSim.samples.length / 2);
    expect(overrideSim.samples[midIdx].invertedWavelengthNm!).toBeCloseTo(
      order1Sim.samples[midIdx].invertedWavelengthNm! / 2,
      9
    );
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

  it("computes higher Eye-Box HUD quality score for 3-layer narrowband laser than single-layer broadband LED", () => {
    const poorHud = computeEyeBoxHudMetrics(
      { ...baseWg, substrateRefractiveIndex: 1.52, multiLayerMode: false },
      "broadband-led"
    );
    const proHud = computeEyeBoxHudMetrics(
      { ...baseWg, substrateRefractiveIndex: 2.0, multiLayerMode: true },
      "rgb-laser"
    );
    expect(proHud.visualQualityScore).toBeGreaterThan(poorHud.visualQualityScore + 30);
    expect(proHud.linewidthBlurDeg).toBeLessThan(poorHud.linewidthBlurDeg);
  });

  it("solves exact mirror-symmetric TIR FOV windows for negative order m = -1 vs m = +1", () => {
    const auditWg: WaveguideConfig = {
      ...baseWg,
      gratingPeriodNm: 400,
      substrateRefractiveIndex: 1.8,
      order: 1
    };
    const posFov = computeRgbFovWindows(auditWg, undefined, false);
    const negFov = computeRgbFovWindows({ ...auditWg, order: -1 }, undefined, false);

    expect(negFov.commonMinDeg).not.toBeNull();
    expect(negFov.commonMaxDeg).not.toBeNull();
    expect(negFov.commonMinDeg!).toBeCloseTo(-posFov.commonMaxDeg!, 9);
    expect(negFov.commonMaxDeg!).toBeCloseTo(-posFov.commonMinDeg!, 9);
    expect(negFov.commonFovDeg).toBeCloseTo(posFov.commonFovDeg, 9);
    expect(negFov.commonMinDeg!).toBeCloseTo(-12.269, 3);
    expect(negFov.commonMaxDeg!).toBeCloseTo(7.181, 3);
    expect(negFov.commonFovDeg).toBeCloseTo(19.45, 3);

    for (let i = 0; i < posFov.channels.length; i++) {
      expect(negFov.channels[i].minAngleDeg).toBeCloseTo(-posFov.channels[i].maxAngleDeg!, 9);
      expect(negFov.channels[i].maxAngleDeg).toBeCloseTo(-posFov.channels[i].minAngleDeg!, 9);
      expect(negFov.channels[i].fovSpanDeg).toBeCloseTo(posFov.channels[i].fovSpanDeg, 9);
    }

    const negHud = computeEyeBoxHudMetrics({ ...auditWg, order: -1 }, "rgb-laser");
    expect(negHud.commonFovDeg).toBeGreaterThan(0);
    expect(negHud.channelViewports.green).not.toBeNull();
  });

  it("matches exact analytical TIR FOV spans for m = +1 without artificial margin shrinkage", () => {
    const auditWg: WaveguideConfig = {
      ...baseWg,
      gratingPeriodNm: 400,
      substrateRefractiveIndex: 1.8,
      order: 1
    };
    const fov = computeRgbFovWindows(auditWg, undefined, false);
    const radToDeg = 180 / Math.PI;

    for (const ch of fov.channels) {
      const shift = ch.wavelengthNm / 400;
      const expectedMin = Math.asin(Math.max(-1, 1 - shift)) * radToDeg;
      const expectedMax = Math.asin(Math.min(1, 1.8 - shift)) * radToDeg;
      expect(ch.minAngleDeg).toBeCloseTo(expectedMin, 9);
      expect(ch.maxAngleDeg).toBeCloseTo(expectedMax, 9);
      expect(ch.fovSpanDeg).toBeCloseTo(expectedMax - expectedMin, 9);
    }

    expect(fov.channels[0].fovSpanDeg).toBeCloseTo(49.635, 3);
    expect(fov.channels[1].fovSpanDeg).toBeCloseTo(47.303, 3);
    expect(fov.channels[2].fovSpanDeg).toBeCloseTo(48.249, 3);
    expect(fov.commonFovDeg).toBeCloseTo(19.45, 3);
  });

  it("returns zero FOV and null channel bounds for m = 0", () => {
    const zeroFov = computeRgbFovWindows({ ...baseWg, order: 0 }, undefined, false);
    expect(zeroFov.commonFovDeg).toBe(0);
    expect(zeroFov.commonMinDeg).toBeNull();
    expect(zeroFov.commonMaxDeg).toBeNull();
    for (const ch of zeroFov.channels) {
      expect(ch.minAngleDeg).toBeNull();
      expect(ch.maxAngleDeg).toBeNull();
      expect(ch.fovSpanDeg).toBe(0);
    }
  });

  it("classifies exact 450 nm grazing ray as evanescent while keeping 1 - 1e-6 trapped", () => {
    const auditWg: WaveguideConfig = {
      ...baseWg,
      gratingPeriodNm: 400,
      substrateRefractiveIndex: 1.8,
      order: 1
    };

    const exactGrazing = computeWaveguideCoupling(
      450,
      { ...auditWg, incidentAngleDeg: 42.45415020440094 },
      false
    );
    expect(exactGrazing.status).toBe("evanescent");
    expect(exactGrazing.trappedByTir).toBe(false);
    expect(exactGrazing.diffracted).toBe(false);
    expect(exactGrazing.thetaDeg).toBeNull();
    expect(exactGrazing.bounceCount).toBe(0);

    const nearGrazingSinI = 1.8 * (1 - 1e-6) - 450 / 400;
    const nearGrazingAngleDeg = (Math.asin(nearGrazingSinI) * 180) / Math.PI;
    const nearGrazing = computeWaveguideCoupling(
      450,
      { ...auditWg, incidentAngleDeg: nearGrazingAngleDeg },
      false
    );
    expect(nearGrazing.status).toBe("trapped");
    expect(nearGrazing.trappedByTir).toBe(true);
    expect(nearGrazing.thetaDeg).not.toBeNull();
  });
});

describe("5. Absorption Spectra, Photo Calibration & Defense Predict Drills", () => {
  it("generates deep Kirchhoff absorption dips at Sodium D lines", () => {
    const naMedium = ABSORPTION_MEDIA.find((m) => m.id === "sodium-vapor")!;
    const samples = simulateAbsorptionSpectrum(naMedium, 5500, 1.0, 401);
    const nearD = samples.find((s) => Math.abs(s.wavelengthNm - 589) < 0.6)!;
    const farContinuum = samples.find((s) => Math.abs(s.wavelengthNm - 520) < 0.6)!;
    expect(nearD.transmittance).toBeLessThan(0.15);
    expect(farContinuum.transmittance).toBeGreaterThan(0.98);
  });

  it("calibrates a simulated smartphone+CD mercury photo strip and identifies Mercury accurately", () => {
    const hgSource = REFERENCE_SOURCES.find((s) => s.id === "mercury")!;
    const photo = generateSimulatedPhotoStrip(hgSource, 600, 110, 777);

    // Average central band luminance across rows
    const colAvg: number[] = new Array(photo.width).fill(0);
    for (let x = 0; x < photo.width; x++) {
      let sum = 0;
      for (let y = 35; y < 75; y++) {
        const off = (y * photo.width + x) * 4;
        sum += 0.299 * photo.rgba[off] + 0.587 * photo.rgba[off + 1] + 0.114 * photo.rgba[off + 2];
      }
      colAvg[x] = sum / 40;
    }

    const { samples } = calibratePixelStripToSamples(colAvg, photo.trueCalA, photo.trueCalB);
    const detSamples = calibratedStripToDetectorSamples(samples, 600, 200);
    const idResult = identifyUnknownSpectrum(detSamples, STANDARD_CONFIG, REFERENCE_SOURCES, 0.55);
    expect(idResult.rejected).toBe(false);
    expect(idResult.predictedId).toBe("mercury");
  });

  it("runs all 6 dynamic defense predict-and-verify challenges grounded in live configs", () => {
    const setA = buildDefenseChallengeSet(DEFAULT_SPECTROMETER_CONFIG, DEFAULT_WAVEGUIDE_CONFIG, 0);
    const setB = buildDefenseChallengeSet(DEFAULT_SPECTROMETER_CONFIG, DEFAULT_WAVEGUIDE_CONFIG, 3);
    expect(setA.length).toBe(6);
    expect(setA[0].question).not.toBe(setB[0].question);
    for (const ch of setA) {
      const outcome = ch.verifySimulation();
      expect(outcome.beforeSummary.length).toBeGreaterThan(8);
      expect(outcome.afterSummary.length).toBeGreaterThan(8);
      expect(outcome.explanation.length).toBeGreaterThan(12);
    }
  });

  it("models physical Cauchy normal dispersion (n_blue > n_green > n_red) in waveguide glass", () => {
    const nBlue = cauchyRefractiveIndex(1.8, 450, true);
    const nGreen = cauchyRefractiveIndex(1.8, 532, true);
    const nRed = cauchyRefractiveIndex(1.8, 635, true);
    expect(nBlue).toBeGreaterThan(nGreen);
    expect(nGreen).toBeGreaterThan(nRed);
  });

  it("decomposes doublet resolution intensity into exact linear superposition of component1 and component2", () => {
    const res = analyzeDoubletResolution(589.0, 589.6, STANDARD_CONFIG, 1);
    expect(res.component1.length).toBe(res.samples.length);
    expect(res.component2.length).toBe(res.samples.length);
    for (let i = 0; i < res.samples.length; i++) {
      expect(res.component1[i] + res.component2[i]).toBeCloseTo(res.samples[i].intensity, 8);
    }
  });

  it("improves spectral SNR via Savitzky-Golay polynomial denoising under high Gaussian noise", () => {
    const hg = REFERENCE_SOURCES.find((s) => s.id === "mercury")!;
    const led = REFERENCE_SOURCES.find((s) => s.id === "white-led")!;
    const cleanHg = simulateSpectrometer(hg, STANDARD_CONFIG);
    const noisyHg = simulateSpectrometer(hg, STANDARD_CONFIG, {
      noiseStd: 0.08,
      rng: createSeededRng(1001)
    });
    const denoisedHg = smoothSpectrumSavitzkyGolay(noisyHg.samples, 1);
    expect(computeSnrDb(denoisedHg, cleanHg.samples)).toBeGreaterThan(
      computeSnrDb(noisyHg.samples, cleanHg.samples) + 1.5
    );

    const cleanLed = simulateSpectrometer(led, STANDARD_CONFIG);
    const noisyLed = simulateSpectrometer(led, STANDARD_CONFIG, {
      noiseStd: 0.08,
      rng: createSeededRng(2002)
    });
    const denoisedLed = smoothSpectrumSavitzkyGolay(noisyLed.samples, 1);
    expect(computeSnrDb(denoisedLed, cleanLed.samples)).toBeGreaterThan(
      computeSnrDb(noisyLed.samples, cleanLed.samples) + 2.0
    );
  });

  it("solves Task 1 380-780 nm inverse spectrometer geometry analytically for given box and sensor size", () => {
    const sol = solveVisibleSpectrometerGeometry(180, 75);
    expect(sol.feasible).toBe(true);
    expect(sol.coverageMinNm).not.toBeNull();
    expect(sol.coverageMaxNm).not.toBeNull();
    expect(sol.coverageMinNm!).toBeLessThanOrEqual(380);
    expect(sol.coverageMaxNm!).toBeGreaterThanOrEqual(780);
  });

  it("runs paired noise-robustness sweep across 5 noise levels", () => {
    const unknownPool = EXTRA_SOURCES.filter((s) => s.id.endsWith("-unknown"));
    const sweep = runNoiseRobustnessSweep(STANDARD_CONFIG, REFERENCE_SOURCES, unknownPool, 202612, 10);
    expect(sweep.length).toBe(5);
    expect(sweep[0].rawAccuracy).toBeGreaterThanOrEqual(0.8);
  });
});

describe("6. Reference Template Caching, Planck Peak Cache & Shared Sweep Parity", () => {
  it("matches direct uncached Planck blackbody normalization across temperatures", () => {
    const directPlanck = (wavelengthNm: number, temperatureK: number) => {
      const h = 6.62607015e-34;
      const c = 2.99792458e8;
      const k = 1.380649e-23;
      const raw = (wlNm: number) => {
        const wlM = wlNm * 1e-9;
        const exp = (h * c) / (wlM * k * temperatureK);
        return exp > 700 ? 0 : 1 / (wlM ** 5 * (Math.exp(exp) - 1));
      };
      let peak = 0;
      for (let wl = 380; wl <= 780; wl += 5) {
        const v = raw(wl);
        if (v > peak) peak = v;
      }
      return peak > 0 ? raw(wavelengthNm) / peak : 0;
    };

    for (const temp of [2900, 4200, 5500, 2900]) {
      for (const wl of [380, 450, 550, 656.28, 780]) {
        expect(planckRelativeIntensity(wl, temp)).toBe(directPlanck(wl, temp));
      }
    }
  });

  it("maintains exact parity between cached and uncached identifyUnknownSpectrum and runBlindTestBatch", () => {
    const unknownPool = EXTRA_SOURCES.filter((s) => s.id.endsWith("-unknown"));
    const hg = REFERENCE_SOURCES.find((s) => s.id === "mercury")!;
    const sim = simulateSpectrometer(hg, STANDARD_CONFIG, {
      noiseStd: 0.03,
      calibrationShiftMm: 0.04,
      rng: createSeededRng(909)
    });

    clearReferenceTemplateCache();
    const coldId = identifyUnknownSpectrum(sim.samples, STANDARD_CONFIG, REFERENCE_SOURCES, 0.62);
    const warmId = identifyUnknownSpectrum(sim.samples, STANDARD_CONFIG, REFERENCE_SOURCES, 0.62);
    expect(warmId).toEqual(coldId);

    const batchOpts = {
      trialCount: 16,
      noiseLevel: 0.05,
      maxCalibrationShiftMm: 0.06,
      includeUnknownClasses: true,
      seed: 20261210,
      rejectionThreshold: 0.62,
      enableDenoising: true
    };
    clearReferenceTemplateCache();
    const coldBatch = runBlindTestBatch(STANDARD_CONFIG, REFERENCE_SOURCES, unknownPool, batchOpts);
    const warmBatch = runBlindTestBatch(STANDARD_CONFIG, REFERENCE_SOURCES, unknownPool, batchOpts);
    expect(warmBatch).toEqual(coldBatch);
  });

  it("maintains exact parity between shared-trial runNoiseRobustnessSweep and independent paired runBlindTestBatch calls", () => {
    const unknownPool = EXTRA_SOURCES.filter((s) => s.id.endsWith("-unknown"));
    const seed = 202612;
    const trialsPerLevel = 16;
    const levels = [0, 0.03, 0.06, 0.09, 0.12];

    const expected = levels.map((noiseStd, idx) => {
      const baseOpts = {
        trialCount: trialsPerLevel,
        noiseLevel: noiseStd,
        maxCalibrationShiftMm: 0.06,
        includeUnknownClasses: true,
        seed: seed + idx * 101,
        rejectionThreshold: 0.62
      };
      const raw = runBlindTestBatch(STANDARD_CONFIG, REFERENCE_SOURCES, unknownPool, {
        ...baseOpts,
        enableDenoising: false
      });
      const denoised = runBlindTestBatch(STANDARD_CONFIG, REFERENCE_SOURCES, unknownPool, {
        ...baseOpts,
        enableDenoising: true
      });
      return {
        noiseStd,
        rawAccuracy: raw.accuracy,
        denoisedAccuracy: denoised.accuracy
      };
    });

    clearReferenceTemplateCache();
    const actual = runNoiseRobustnessSweep(
      STANDARD_CONFIG,
      REFERENCE_SOURCES,
      unknownPool,
      seed,
      trialsPerLevel
    );
    expect(actual).toEqual(expected);
  });

  it("reuses cached templates across identifyUnknownSpectrum, runBlindTestBatch, and runNoiseRobustnessSweep (87 cold / 80 warm calls)", () => {
    const unknownPool = EXTRA_SOURCES.filter((s) => s.id.endsWith("-unknown"));
    const spy = vi.spyOn(spectrometerModule, "simulateSpectrometer");

    try {
      clearReferenceTemplateCache();
      runNoiseRobustnessSweep(STANDARD_CONFIG, REFERENCE_SOURCES, unknownPool, 202612, 16);
      // 7 reference templates + (5 noise levels * 16 shared trials) = 87 calls
      expect(spy).toHaveBeenCalledTimes(87);

      spy.mockClear();
      runNoiseRobustnessSweep(STANDARD_CONFIG, REFERENCE_SOURCES, unknownPool, 202612, 16);
      // Warm cache: 0 template calls + 80 shared trials
      expect(spy).toHaveBeenCalledTimes(80);

      spy.mockClear();
      runBlindTestBatch(STANDARD_CONFIG, REFERENCE_SOURCES, unknownPool, {
        trialCount: 20,
        noiseLevel: 0.03,
        maxCalibrationShiftMm: 0.05,
        includeUnknownClasses: true,
        seed: 77
      });
      expect(spy).toHaveBeenCalledTimes(20);

      const sample = simulateSpectrometer(REFERENCE_SOURCES[0], STANDARD_CONFIG);
      spy.mockClear();
      identifyUnknownSpectrum(sample.samples, STANDARD_CONFIG, REFERENCE_SOURCES, 0.62);
      expect(spy).toHaveBeenCalledTimes(0);

      // Changing orders alone still reuses +1-order templates
      identifyUnknownSpectrum(
        sample.samples,
        { ...STANDARD_CONFIG, orders: [0, 1, 2] },
        REFERENCE_SOURCES,
        0.62
      );
      expect(spy).toHaveBeenCalledTimes(0);
    } finally {
      spy.mockRestore();
    }
  });

  it("invalidates cached templates whenever any +1-order geometry field or referenceDb content changes", () => {
    const spy = vi.spyOn(spectrometerModule, "simulateSpectrometer");

    try {
      clearReferenceTemplateCache();
      const basePrepared = prepareReferenceTemplates(STANDARD_CONFIG, REFERENCE_SOURCES);
      expect(spy).toHaveBeenCalledTimes(REFERENCE_SOURCES.length);

      const geometryMutations: Array<[string, Partial<SpectrometerConfig>]> = [
        ["grooveDensityPerMm", { grooveDensityPerMm: 750 }],
        ["illuminatedWidthMm", { illuminatedWidthMm: 10 }],
        ["slitWidthMm", { slitWidthMm: 0.16 }],
        ["screenDistanceMm", { screenDistanceMm: 240 }],
        ["detectorWidthMm", { detectorWidthMm: 84 }],
        ["detectorCenterMm", { detectorCenterMm: 80 }],
        ["detectorPixels", { detectorPixels: 1024 }],
        ["slitOpeningRatio", { slitOpeningRatio: 0.45 }],
        ["includeEnvelope", { includeEnvelope: false }]
      ];

      for (const [, patch] of geometryMutations) {
        const mutatedConfig: SpectrometerConfig = { ...STANDARD_CONFIG, ...patch };
        spy.mockClear();
        const cachedRun = prepareReferenceTemplates(mutatedConfig, REFERENCE_SOURCES);
        expect(spy).toHaveBeenCalledTimes(REFERENCE_SOURCES.length);
        expect(cachedRun).not.toBe(basePrepared);

        // Verify mutated cached result matches a freshly cleared uncached simulation
        const probe = simulateSpectrometer(REFERENCE_SOURCES[1], { ...mutatedConfig, orders: [1] });
        const withCache = identifyUnknownSpectrum(probe.samples, mutatedConfig, REFERENCE_SOURCES, 0.62);
        clearReferenceTemplateCache();
        const uncached = identifyUnknownSpectrum(probe.samples, mutatedConfig, REFERENCE_SOURCES, 0.62);
        expect(withCache).toEqual(uncached);

        // Re-populate basePrepared for subsequent checks
        prepareReferenceTemplates(STANDARD_CONFIG, REFERENCE_SOURCES);
      }

      // Mutating referenceDb contents must also bypass stale cache
      const modifiedDb = REFERENCE_SOURCES.map((src) =>
        src.id === "incandescent" ? { ...src, temperatureK: 3400 } : src
      );
      spy.mockClear();
      prepareReferenceTemplates(STANDARD_CONFIG, modifiedDb);
      expect(spy).toHaveBeenCalledTimes(modifiedDb.length);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("7. Waveguide HUD Bounds, Non-TIR Substrates & Non-Finite Physics Guards", () => {
  const baseWg: WaveguideConfig = {
    gratingPeriodNm: 420,
    substrateRefractiveIndex: 1.8,
    substrateThicknessMm: 0.75,
    propagationLengthMm: 22,
    incidentAngleDeg: 0,
    order: 1,
    multiLayerMode: false
  };

  it("keeps negative-order Eye-Box HUD linewidthBlurDeg non-negative and symmetric with positive order, clamping visualQualityScore to [0, 100]", () => {
    for (const n of [1.8, 2.6]) {
      for (const multiLayerMode of [false, true]) {
        const posHud = computeEyeBoxHudMetrics(
          { ...baseWg, substrateRefractiveIndex: n, order: 1, multiLayerMode },
          "broadband-led"
        );
        const negHud = computeEyeBoxHudMetrics(
          { ...baseWg, substrateRefractiveIndex: n, order: -1, multiLayerMode },
          "broadband-led"
        );

        expect(posHud.linewidthBlurDeg).toBeGreaterThan(0);
        expect(negHud.linewidthBlurDeg).toBeGreaterThan(0);
        expect(negHud.linewidthBlurDeg).toBeCloseTo(posHud.linewidthBlurDeg, 9);
        expect(negHud.visualQualityScore).toBe(posHud.visualQualityScore);
        expect(posHud.visualQualityScore).toBeGreaterThanOrEqual(0);
        expect(posHud.visualQualityScore).toBeLessThanOrEqual(100);
        expect(negHud.visualQualityScore).toBeGreaterThanOrEqual(0);
        expect(negHud.visualQualityScore).toBeLessThanOrEqual(100);
      }
    }

    const zeroHud = computeEyeBoxHudMetrics({ ...baseWg, order: 0 }, "broadband-led");
    expect(zeroHud.linewidthBlurDeg).toBe(0);
    expect(Number.isFinite(zeroHud.visualQualityScore)).toBe(true);
    expect(zeroHud.visualQualityScore).toBeGreaterThanOrEqual(0);
    expect(zeroHud.visualQualityScore).toBeLessThanOrEqual(100);
  });

  it("never classifies n <= 1.0 substrates as TIR trapped and keeps criticalAngleDeg finite at 90 deg", () => {
    for (const n of [1.0, 0.8]) {
      // 450 nm with d = 420 nm previously produced trappedByTir=true via Math.max(1.1, n2)
      const diffractedCase = computeWaveguideCoupling(
        450,
        { ...baseWg, substrateRefractiveIndex: n, order: 1 },
        false
      );
      expect(diffractedCase.trappedByTir).toBe(false);
      expect(diffractedCase.status).toBe("evanescent");
      expect(diffractedCase.criticalAngleDeg).toBe(90);
      expect(Number.isFinite(diffractedCase.criticalAngleDeg)).toBe(true);

      // Zero-order normal incidence leaks through the slab without TIR
      const leakedCase = computeWaveguideCoupling(
        532,
        { ...baseWg, substrateRefractiveIndex: n, order: 0 },
        false
      );
      expect(leakedCase.trappedByTir).toBe(false);
      expect(leakedCase.status).toBe("leaked");
      expect(leakedCase.diffracted).toBe(true);
      expect(leakedCase.criticalAngleDeg).toBe(90);
      expect(Number.isFinite(leakedCase.thetaDeg)).toBe(true);
    }
  });

  it("rejects non-finite and non-positive inputs cleanly in waveguide coupling and RGB FOV windows", () => {
    const invalidCouplings = [
      computeWaveguideCoupling(Number.NaN, baseWg, false),
      computeWaveguideCoupling(Number.POSITIVE_INFINITY, baseWg, false),
      computeWaveguideCoupling(0, baseWg, false),
      computeWaveguideCoupling(-532, baseWg, false),
      computeWaveguideCoupling(532, { ...baseWg, gratingPeriodNm: Number.NaN }, false),
      computeWaveguideCoupling(532, { ...baseWg, gratingPeriodNm: 0 }, false),
      computeWaveguideCoupling(532, { ...baseWg, substrateRefractiveIndex: Number.NaN }, false),
      computeWaveguideCoupling(532, { ...baseWg, substrateRefractiveIndex: 0 }, false),
      computeWaveguideCoupling(532, { ...baseWg, incidentAngleDeg: Number.NaN }, false),
      computeWaveguideCoupling(532, { ...baseWg, order: Number.POSITIVE_INFINITY }, false)
    ];

    for (const res of invalidCouplings) {
      expect(res.diffracted).toBe(false);
      expect(res.status).toBe("evanescent");
      expect(res.trappedByTir).toBe(false);
      expect(res.thetaDeg).toBeNull();
      expect(res.rayPoints).toEqual([]);
      expect(Number.isFinite(res.criticalAngleDeg)).toBe(true);
    }

    const invalidFovConfigs: WaveguideConfig[] = [
      { ...baseWg, gratingPeriodNm: Number.NaN },
      { ...baseWg, gratingPeriodNm: Number.POSITIVE_INFINITY },
      { ...baseWg, gratingPeriodNm: 0 },
      { ...baseWg, substrateRefractiveIndex: Number.NaN },
      { ...baseWg, substrateRefractiveIndex: 1.0 },
      { ...baseWg, substrateRefractiveIndex: 0.8 },
      { ...baseWg, order: Number.NaN },
      { ...baseWg, order: Number.POSITIVE_INFINITY }
    ];

    for (const cfg of invalidFovConfigs) {
      const fov = computeRgbFovWindows(cfg, undefined, false);
      expect(fov.commonFovDeg).toBe(0);
      expect(fov.commonMinDeg).toBeNull();
      expect(fov.commonMaxDeg).toBeNull();
      for (const ch of fov.channels) {
        expect(ch.minAngleDeg).toBeNull();
        expect(ch.maxAngleDeg).toBeNull();
        expect(ch.fovSpanDeg).toBe(0);
      }
    }
  });

  it("guards NaN and Infinity inputs across grating.ts and spectrometer.ts", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => gratingPeriodNm(bad)).toThrow(RangeError);
      expect(() => doubleSlitFringeSpacingMm(bad, 0.5, 1000)).toThrow(RangeError);
      expect(() => doubleSlitFringeSpacingMm(550, bad, 1000)).toThrow(RangeError);
      expect(() => doubleSlitFringeSpacingMm(550, 0.5, bad)).toThrow(RangeError);
      expect(() => theoreticalResolvingPower(bad, 600, 6)).toThrow(RangeError);
      expect(() => theoreticalResolvingPower(1, bad, 6)).toThrow(RangeError);
      expect(() => theoreticalResolvingPower(1, 600, bad)).toThrow(RangeError);
      expect(sinc(bad)).toBe(0);

      const badWl = computeGratingLinePosition(bad, 1, 600, 200);
      expect(badWl.valid).toBe(false);
      expect(badWl.thetaRad).toBeNull();
      expect(badWl.thetaDeg).toBeNull();
      expect(badWl.screenPositionMm).toBeNull();
      expect(badWl.inDetectorRange).toBe(false);

      const badOrder = computeGratingLinePosition(550, bad, 600, 200);
      expect(badOrder.valid).toBe(false);
      expect(badOrder.screenPositionMm).toBeNull();

      const badScreen = computeGratingLinePosition(550, 1, 600, bad);
      expect(badScreen.valid).toBe(false);
      expect(badScreen.screenPositionMm).toBeNull();

      expect(invertPositionToWavelengthNm(bad, 1, 600, 200)).toBeNull();
      expect(planckRelativeIntensity(550, bad)).toBe(0);
      expect(planckRelativeIntensity(bad, 5500)).toBe(0);
    }

    expect(planckRelativeIntensity(0, 5500)).toBe(0);
    expect(planckRelativeIntensity(-550, 5500)).toBe(0);
    expect(planckRelativeIntensity(550, 0)).toBe(0);
    expect(planckRelativeIntensity(550, -3000)).toBe(0);
  });

  it("rejects non-finite, non-positive, and overflowing Eye-Box HUD inputs with RangeError", () => {
    const invalidHudConfigs: WaveguideConfig[] = [
      { ...baseWg, order: Number.NaN },
      { ...baseWg, order: Number.POSITIVE_INFINITY },
      { ...baseWg, order: Number.NEGATIVE_INFINITY },
      { ...baseWg, incidentAngleDeg: Number.NaN },
      { ...baseWg, incidentAngleDeg: Number.POSITIVE_INFINITY },
      { ...baseWg, gratingPeriodNm: Number.NaN },
      { ...baseWg, gratingPeriodNm: Number.POSITIVE_INFINITY },
      { ...baseWg, gratingPeriodNm: 0 },
      { ...baseWg, gratingPeriodNm: -420 },
      { ...baseWg, substrateRefractiveIndex: Number.NaN },
      { ...baseWg, substrateRefractiveIndex: Number.POSITIVE_INFINITY },
      { ...baseWg, substrateRefractiveIndex: 0 },
      { ...baseWg, substrateRefractiveIndex: -1.8 },
      // Extreme values that overflow derived dispersion metrics to Infinity
      { ...baseWg, order: 1e308 },
      { ...baseWg, gratingPeriodNm: 1e-308 }
    ];

    for (const cfg of invalidHudConfigs) {
      expect(() => computeEyeBoxHudMetrics(cfg, "broadband-led")).toThrow(RangeError);
    }

    // Non-finite source band FWHM must also be rejected instead of producing NaN blur/score
    expect(() =>
      computeEyeBoxHudMetrics(baseWg, {
        id: "bad-source",
        name: "Invalid Band",
        shortName: "Invalid",
        kind: "continuous",
        sourceRef: "Unit test",
        inReferenceDb: false,
        bands: [{ centerNm: 550, fwhmNm: Number.NaN, intensity: 1 }]
      })
    ).toThrow(RangeError);
  });
});
