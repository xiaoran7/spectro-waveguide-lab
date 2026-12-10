import { invertPositionToWavelengthNm } from "./grating";
import { computeBroadeningBreakdown, simulateSpectrometer } from "./spectrometer";
import type {
  BlindTestSummary,
  BlindTestTrial,
  DetectedPeak,
  DetectorSample,
  IdentificationCandidate,
  IdentificationResult,
  SpectrometerConfig,
  SpectrumSource
} from "./types";

const GRID_MIN_NM = 380;
const GRID_MAX_NM = 780;
const GRID_STEP_NM = 1;
const GRID_LEN = Math.floor((GRID_MAX_NM - GRID_MIN_NM) / GRID_STEP_NM) + 1;

/** Mulberry32 deterministic PRNG so blind tests are 100% reproducible for reports. */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooths a 1D intensity array lightly (3-point triangular filter) to suppress high-freq noise. */
function smoothIntensity(values: number[]): number[] {
  const n = values.length;
  if (n < 3) {
    return [...values];
  }
  const out = new Array<number>(n);
  out[0] = (values[0] * 2 + values[1]) / 3;
  out[n - 1] = (values[n - 1] * 2 + values[n - 2]) / 3;
  for (let i = 1; i < n - 1; i++) {
    out[i] = 0.25 * values[i - 1] + 0.5 * values[i] + 0.25 * values[i + 1];
  }
  return out;
}

/**
 * Resamples detector samples onto a uniform 380–780 nm wavelength grid by inverting
 * pixel coordinates x_k -> theta_k -> lambda_k (strictly without knowing source labels).
 */
export function resampleToWavelengthGrid(
  samples: DetectorSample[],
  config: SpectrometerConfig,
  order = 1
): Float64Array {
  const grid = new Float64Array(GRID_LEN);
  const counts = new Float64Array(GRID_LEN);

  // Pair each valid pixel with its physically inverted wavelength
  const pts: Array<{ wl: number; val: number }> = [];
  for (const s of samples) {
    const wl = invertPositionToWavelengthNm(
      s.positionMm,
      order,
      config.grooveDensityPerMm,
      config.screenDistanceMm
    );
    if (wl !== null && wl >= GRID_MIN_NM - 5 && wl <= GRID_MAX_NM + 5) {
      pts.push({ wl, val: Math.max(0, s.intensity) });
    }
  }
  if (pts.length < 2) {
    return grid;
  }
  pts.sort((a, b) => a.wl - b.wl);

  // Linear interpolation onto uniform 1 nm grid
  let cursor = 0;
  for (let i = 0; i < GRID_LEN; i++) {
    const targetWl = GRID_MIN_NM + i * GRID_STEP_NM;
    while (cursor < pts.length - 2 && pts[cursor + 1].wl < targetWl) {
      cursor++;
    }
    const p0 = pts[cursor];
    const p1 = pts[cursor + 1];
    if (targetWl >= p0.wl && targetWl <= p1.wl && p1.wl > p0.wl) {
      const t = (targetWl - p0.wl) / (p1.wl - p0.wl);
      grid[i] = p0.val + t * (p1.val - p0.val);
      counts[i] = 1;
    }
  }

  let maxVal = 0;
  for (let i = 0; i < GRID_LEN; i++) {
    if (grid[i] > maxVal) {
      maxVal = grid[i];
    }
  }
  if (maxVal > 1e-9) {
    for (let i = 0; i < GRID_LEN; i++) {
      grid[i] /= maxVal;
    }
  }
  return grid;
}

/** Detects spectral peaks from inverted detector samples with parabolic sub-pixel refinement. */
export function detectSpectralPeaks(
  samples: DetectorSample[],
  config: SpectrometerConfig,
  minRelativeIntensity = 0.14
): DetectedPeak[] {
  const raw = samples.map((s) => s.intensity);
  const smoothed = smoothIntensity(raw);
  const maxVal = Math.max(...smoothed, 1e-9);
  const threshold = maxVal * minRelativeIntensity;

  // Estimate noise floor from lower 30% quartile to avoid mistaking noise ripples for peaks
  const sorted = [...smoothed].sort((a, b) => a - b);
  const baseline = sorted[Math.floor(sorted.length * 0.3)] ?? 0;
  const effectiveThreshold = Math.max(threshold, baseline + maxVal * 0.12);

  const peaks: DetectedPeak[] = [];
  for (let i = 2; i < smoothed.length - 2; i++) {
    const v = smoothed[i];
    if (
      v >= effectiveThreshold &&
      v >= smoothed[i - 1] &&
      v > smoothed[i + 1] &&
      v >= smoothed[i - 2] &&
      v >= smoothed[i + 2]
    ) {
      // Parabolic sub-pixel interpolation around index i
      const yL = smoothed[i - 1];
      const yC = smoothed[i];
      const yR = smoothed[i + 1];
      const denom = yL - 2 * yC + yR;
      const offset = Math.abs(denom) > 1e-9 ? Math.max(-0.5, Math.min(0.5, (0.5 * (yL - yR)) / denom)) : 0;
      const stepMm = samples[i + 1].positionMm - samples[i].positionMm;
      const refinedPosMm = samples[i].positionMm + offset * stepMm;
      const wl = invertPositionToWavelengthNm(
        refinedPosMm,
        1,
        config.grooveDensityPerMm,
        config.screenDistanceMm
      );
      if (wl !== null && wl >= GRID_MIN_NM && wl <= GRID_MAX_NM) {
        peaks.push({
          wavelengthNm: wl,
          positionMm: refinedPosMm,
          intensity: v / maxVal
        });
      }
    }
  }

  // Merge peaks closer than 2.0 nm (e.g. unresolved doublet shoulders) keeping the stronger one
  peaks.sort((a, b) => b.intensity - a.intensity);
  const merged: DetectedPeak[] = [];
  for (const p of peaks) {
    if (!merged.some((existing) => Math.abs(existing.wavelengthNm - p.wavelengthNm) < 2.0)) {
      merged.push(p);
    }
  }
  return merged.sort((a, b) => a.wavelengthNm - b.wavelengthNm);
}

function cosineSimilarity(a: Float64Array, b: Float64Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA < 1e-12 || normB < 1e-12) {
    return 0;
  }
  return dot / Math.sqrt(normA * normB);
}

/** Measures how concentrated (line-like) vs broadband (continuous-like) a normalized spectrum is. */
function spectrumFillFraction(grid: Float64Array): number {
  let active = 0;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] > 0.12) {
      active++;
    }
  }
  return active / grid.length;
}

/**
 * Identifies an unknown light source purely from detector pixel measurements.
 * Combines inverted peak matching + normalized wavelength-grid cosine similarity + fill-factor prior,
 * with explicit unknown-class rejection when similarity falls below threshold.
 */
export function identifyUnknownSpectrum(
  observedSamples: DetectorSample[],
  config: SpectrometerConfig,
  referenceDb: SpectrumSource[],
  rejectionThreshold = 0.62
): IdentificationResult {
  const obsGrid = resampleToWavelengthGrid(observedSamples, config, 1);
  const obsPeaks = detectSpectralPeaks(observedSamples, config);
  const obsFill = spectrumFillFraction(obsGrid);
  const broadening = computeBroadeningBreakdown(550, 1, config);
  const peakToleranceNm = Math.max(3.5, broadening.totalFwhmNm * 2.2);

  // Use +1 order clean simulation under the same spectrometer geometry for each reference template
  const templateConfig: SpectrometerConfig = {
    ...config,
    orders: [1]
  };

  const candidates: IdentificationCandidate[] = referenceDb.map((refSource) => {
    const refSim = simulateSpectrometer(refSource, templateConfig);
    const refGrid = resampleToWavelengthGrid(refSim.samples, templateConfig, 1);
    const refFill = spectrumFillFraction(refGrid);
    const cosSim = cosineSimilarity(obsGrid, refGrid);

    let peakMatchScore = cosSim;
    let matchedPeaksCount = 0;
    let referencePeaksCount = 0;
    let evidence = "";

    if (refSource.kind === "line" && refSource.lines && refSource.lines.length > 0) {
      // Cluster close reference lines (like Na D1/D2) if below current instrument resolution
      const clusteredRef: Array<{ wl: number; intensity: number }> = [];
      for (const l of [...refSource.lines].sort((a, b) => b.intensity - a.intensity)) {
        if (l.intensity < 0.18) {
          continue;
        }
        if (!clusteredRef.some((c) => Math.abs(c.wl - l.wavelengthNm) < Math.max(2.0, broadening.totalFwhmNm))) {
          clusteredRef.push({ wl: l.wavelengthNm, intensity: l.intensity });
        }
      }
      referencePeaksCount = clusteredRef.length;

      let matchedWeight = 0;
      let totalRefWeight = 0;
      const matchedLabels: string[] = [];

      for (const rPeak of clusteredRef) {
        totalRefWeight += rPeak.intensity;
        const bestObs = obsPeaks.reduce<DetectedPeak | null>((best, p) => {
          const dist = Math.abs(p.wavelengthNm - rPeak.wl);
          if (dist <= peakToleranceNm) {
            if (!best || dist < Math.abs(best.wavelengthNm - rPeak.wl)) {
              return p;
            }
          }
          return best;
        }, null);
        if (bestObs) {
          matchedPeaksCount++;
          const accuracyFactor = 1 - Math.abs(bestObs.wavelengthNm - rPeak.wl) / (peakToleranceNm * 1.5);
          matchedWeight += rPeak.intensity * Math.max(0.4, accuracyFactor);
          const peakText = `${bestObs.wavelengthNm.toFixed(1)} nm`;
          if (!matchedLabels.includes(peakText)) {
            matchedLabels.push(peakText);
          }
        }
      }

      // Precision penalty: unexplained strong peaks in observed spectrum reduce score
      let explainedObsWeight = 0;
      let totalObsWeight = 0;
      for (const oPeak of obsPeaks) {
        totalObsWeight += oPeak.intensity;
        const hitsRef = clusteredRef.some((r) => Math.abs(r.wl - oPeak.wavelengthNm) <= peakToleranceNm);
        if (hitsRef) {
          explainedObsWeight += oPeak.intensity;
        }
      }

      const recall = totalRefWeight > 0 ? matchedWeight / totalRefWeight : 0;
      const precision = totalObsWeight > 0 ? explainedObsWeight / totalObsWeight : 0;
      peakMatchScore = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;

      // Penalize matching a continuous broadband signal against a discrete atomic line source
      const fillPenalty = obsFill > 0.35 ? Math.max(0.25, 1 - (obsFill - 0.35) * 1.4) : 1;
      const combined = (0.58 * peakMatchScore + 0.42 * cosSim) * fillPenalty;

      evidence =
        matchedPeaksCount > 0
          ? `命中 ${matchedPeaksCount}/${referencePeaksCount} 条特征峰（${matchedLabels.slice(0, 3).join("、")}），曲线余弦 ${(cosSim * 100).toFixed(1)}%`
          : `未命中参考特征峰（容差 ±${peakToleranceNm.toFixed(1)} nm），曲线余弦 ${(cosSim * 100).toFixed(1)}%`;

      return {
        sourceId: refSource.id,
        sourceName: refSource.name,
        score: Math.max(0, Math.min(1, combined)),
        peakMatchScore,
        cosineSimilarity: cosSim,
        matchedPeaksCount,
        referencePeaksCount,
        evidence
      };
    } else {
      // Continuous or broadband reference: rely on curve similarity + broadband fill consistency
      const fillDiffPenalty = Math.max(0.35, 1 - Math.abs(obsFill - refFill) * 1.1);
      // Also check L1 mean absolute shape error across the visible band
      let l1 = 0;
      for (let i = 0; i < GRID_LEN; i++) {
        l1 += Math.abs(obsGrid[i] - refGrid[i]);
      }
      const shapeScore = Math.max(0, 1 - (l1 / GRID_LEN) * 2.1);
      const combined = (0.65 * cosSim + 0.35 * shapeScore) * fillDiffPenalty;
      evidence = `连续谱归一化余弦相似度 ${(cosSim * 100).toFixed(1)}%，包络匹配 ${(shapeScore * 100).toFixed(1)}%`;

      return {
        sourceId: refSource.id,
        sourceName: refSource.name,
        score: Math.max(0, Math.min(1, combined)),
        peakMatchScore: shapeScore,
        cosineSimilarity: cosSim,
        matchedPeaksCount: 0,
        referencePeaksCount: 0,
        evidence
      };
    }
  });

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  const second = candidates[1];

  if (!top || top.score < rejectionThreshold) {
    return {
      predictedId: null,
      predictedName: "未知光源（拒识）",
      confidence: top ? top.score : 0,
      rejected: true,
      detectedPeaks: obsPeaks,
      candidates,
      reason: top
        ? `最高匹配度 ${(top.score * 100).toFixed(1)}% 低于拒识阈值 ${(rejectionThreshold * 100).toFixed(0)}%，判定为参考库外未知光源。`
        : "未检测到有效光强信号。"
    };
  }

  const marginNote =
    second && top.score - second.score < 0.08
      ? `（与次优候选 ${second.sourceName} 较为接近，建议收窄狭缝或提高信噪比）`
      : "";

  return {
    predictedId: top.sourceId,
    predictedName: top.sourceName,
    confidence: top.score,
    rejected: false,
    detectedPeaks: obsPeaks,
    candidates,
    reason: `${top.evidence}${marginNote}`
  };
}

/**
 * Adaptive 5-point quadratic Savitzky-Golay polynomial filter ([-3, 12, 17, 12, -3] / 35)
 * paired with upper-quartile high-frequency noise estimation & soft dark-floor gating.
 * Preserves narrow atomic line centroids & heights while suppressing rectified white noise in dark channels.
 */
export function smoothSpectrumSavitzkyGolay(
  samples: DetectorSample[],
  passes = 1
): DetectorSample[] {
  if (samples.length < 5 || passes <= 0) return samples;
  const n = samples.length;
  let cur = samples.map((s) => s.intensity);

  // 1. Estimate high-frequency pixel noise using 75th percentile of |ΔI| (robust to 50%-zero half-wave clamping)
  const absDiffs = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    absDiffs[i] = Math.abs(cur[i + 1] - cur[i]);
  }
  absDiffs.sort((a, b) => a - b);
  const q75Diff = absDiffs[Math.floor(absDiffs.length * 0.75)] ?? 0;
  // On smooth noise-free spectra q75Diff is tiny (<0.002); on rectified Gaussian noise σ, q75(|ΔI|) ≈ 1.15 σ
  const estNoiseSigma = q75Diff / 1.15;

  // 2. Apply 5-point quadratic Savitzky-Golay filter preserving narrow peaks
  const kernel = [-3, 12, 17, 12, -3];
  const norm = 35;

  for (let p = 0; p < passes; p++) {
    const next = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      let acc = 0;
      for (let k = -2; k <= 2; k++) {
        const idx = Math.max(0, Math.min(n - 1, i + k));
        acc += cur[idx] * kernel[k + 2];
      }
      next[i] = Math.max(0, acc / norm);
    }
    cur = next;
  }

  // 3. Soft dark-floor gating only when significant detector white noise is detected
  if (estNoiseSigma > 0.008) {
    const gate = estNoiseSigma * 0.95;
    cur = cur.map((v) => (v <= gate ? 0 : v - gate * 0.55));
  }

  return samples.map((s, i) => ({
    ...s,
    intensity: cur[i]
  }));
}

/** Computes signal-to-noise ratio (dB) of an observed spectrum relative to its clean physical reference. */
export function computeSnrDb(observed: DetectorSample[], reference: DetectorSample[]): number {
  const n = Math.min(observed.length, reference.length);
  if (n === 0) return 0;
  let sigPower = 0;
  let noisePower = 0;
  for (let i = 0; i < n; i++) {
    const r = reference[i].intensity;
    const diff = observed[i].intensity - r;
    sigPower += r * r;
    noisePower += diff * diff;
  }
  if (noisePower < 1e-12) return 60;
  if (sigPower < 1e-12) return 0;
  return 10 * Math.log10(sigPower / noisePower);
}

export interface BlindTestBatchOptions {
  trialCount: number;
  noiseLevel: number;
  maxCalibrationShiftMm: number;
  includeUnknownClasses: boolean;
  seed: number;
  rejectionThreshold?: number;
  enableDenoising?: boolean;
}

/**
 * Executes N independent hidden-label blind recognition trials purely from simulated detector output.
 */
export function runBlindTestBatch(
  config: SpectrometerConfig,
  referenceDb: SpectrumSource[],
  unknownPool: SpectrumSource[],
  options: BlindTestBatchOptions
): BlindTestSummary {
  const rng = createSeededRng(options.seed);
  const trials: BlindTestTrial[] = [];
  const threshold = options.rejectionThreshold ?? 0.62;

  // Enforce +1 order clean measurement axis for blind identification
  const testConfig: SpectrometerConfig = {
    ...config,
    orders: [1]
  };

  let correctCount = 0;
  let knownTotal = 0;
  let knownCorrect = 0;
  let unknownTotal = 0;
  let unknownRejectedCorrect = 0;

  for (let i = 0; i < options.trialCount; i++) {
    const pickUnknown =
      options.includeUnknownClasses && unknownPool.length > 0 && rng() < 0.25;
    const pool = pickUnknown ? unknownPool : referenceDb;
    const hiddenSource = pool[Math.floor(rng() * pool.length)];

    const shiftMm =
      options.maxCalibrationShiftMm > 0
        ? (rng() * 2 - 1) * options.maxCalibrationShiftMm
        : 0;

    // Generate detector pixel array ONLY; label is never passed to identifier
    const sim = simulateSpectrometer(hiddenSource, testConfig, {
      noiseStd: options.noiseLevel,
      calibrationShiftMm: shiftMm,
      rng
    });

    const inputSamples = options.enableDenoising
      ? smoothSpectrumSavitzkyGolay(sim.samples, 1)
      : sim.samples;
    const result = identifyUnknownSpectrum(inputSamples, testConfig, referenceDb, threshold);
    const isCorrect = pickUnknown
      ? result.rejected
      : !result.rejected && result.predictedId === hiddenSource.id;

    if (isCorrect) {
      correctCount++;
    }
    if (pickUnknown) {
      unknownTotal++;
      if (result.rejected) {
        unknownRejectedCorrect++;
      }
    } else {
      knownTotal++;
      if (isCorrect) {
        knownCorrect++;
      }
    }

    trials.push({
      trialIndex: i + 1,
      trueSourceId: hiddenSource.id,
      trueSourceName: hiddenSource.name,
      isUnknownClass: pickUnknown,
      predictedId: result.predictedId,
      predictedName: result.predictedName,
      confidence: result.confidence,
      rejected: result.rejected,
      correct: isCorrect,
      noiseLevel: options.noiseLevel,
      calibrationShiftMm: shiftMm
    });
  }

  return {
    trials,
    totalCount: trials.length,
    correctCount,
    accuracy: trials.length > 0 ? correctCount / trials.length : 0,
    knownTotal,
    knownCorrect,
    knownAccuracy: knownTotal > 0 ? knownCorrect / knownTotal : 0,
    unknownTotal,
    unknownRejectedCorrect
  };
}

export interface NoiseSweepPoint {
  noiseStd: number;
  rawAccuracy: number;
  denoisedAccuracy: number;
}

/** Runs paired raw vs Savitzky-Golay denoised blind-test batches across increasing noise levels. */
export function runNoiseRobustnessSweep(
  config: SpectrometerConfig,
  referenceDb: SpectrumSource[],
  unknownPool: SpectrumSource[],
  seed = 202612,
  trialsPerLevel = 16
): NoiseSweepPoint[] {
  const levels = [0, 0.03, 0.06, 0.09, 0.12];
  return levels.map((noiseStd, idx) => {
    const baseOpts = {
      trialCount: trialsPerLevel,
      noiseLevel: noiseStd,
      maxCalibrationShiftMm: 0.06,
      includeUnknownClasses: true,
      seed: seed + idx * 101,
      rejectionThreshold: 0.62
    };
    const raw = runBlindTestBatch(config, referenceDb, unknownPool, {
      ...baseOpts,
      enableDenoising: false
    });
    const denoised = runBlindTestBatch(config, referenceDb, unknownPool, {
      ...baseOpts,
      enableDenoising: true
    });
    return {
      noiseStd,
      rawAccuracy: raw.accuracy,
      denoisedAccuracy: denoised.accuracy
    };
  });
}
