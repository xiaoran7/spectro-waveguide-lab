import {
  ArrowsClockwise,
  Camera,
  DownloadSimple,
  Eye,
  EyeSlash,
  Shuffle
} from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibleCanvas } from "../../components/AccessibleCanvas";
import { Frac, MathEq, Var } from "../../components/FormulaMath";
import { HelpTip } from "../../components/HelpTip";
import { LiveStatusRegion } from "../../components/LiveStatusRegion";
import { SliderControl } from "../../components/SliderControl";
import { StudioSwitch } from "../../components/StudioPrimitives";
import { DEFAULT_SPECTROMETER_CONFIG } from "../../data/opticalCatalog";
import { EXTRA_SOURCES, REFERENCE_SOURCES } from "../../data/spectraDb";
import { computeGratingLinePosition } from "../../physics/grating";
import {
  computeSnrDb,
  createSeededRng,
  identifyUnknownSpectrum,
  runBlindTestBatch,
  smoothSpectrumSavitzkyGolay
} from "../../physics/identifier";
import { simulateSpectrometer } from "../../physics/spectrometer";
import { downloadCsv, exportReportCanvasPng } from "../../physics/validation";
import { wavelengthToCss, wavelengthToRgb } from "../../physics/wavelengthColor";
import type {
  BlindTestSummary,
  SpectrometerConfig,
  SpectrumSource
} from "../../physics/types";
import { PhotoCalibratorPanel } from "./PhotoCalibratorPanel";

interface IdentifierViewProps {
  config: SpectrometerConfig;
}

type IdSubTab = "blind-box" | "photo-cal";
const UNKNOWN_POOL = EXTRA_SOURCES.filter((s) => s.id.endsWith("-unknown"));

export function IdentifierView({ config }: IdentifierViewProps) {
  const [subTab, setSubTab] = useState<IdSubTab>("blind-box");
  const [noiseLevel, setNoiseLevel] = useState(0.02);
  const [calibrationShiftMm, setCalibrationShiftMm] = useState(0.08);
  const [rejectionThreshold, setRejectionThreshold] = useState(0.62);
  const [includeUnknowns, setIncludeUnknowns] = useState(true);
  const [autoAlignVisible, setAutoAlignVisible] = useState(true);
  const [enableDenoising, setEnableDenoising] = useState(true);
  const [trialCount, setTrialCount] = useState(20);
  const [seed, setSeed] = useState(202612);

  const [singleRound, setSingleRound] = useState(1);
  const [revealed, setRevealed] = useState(false);
  const [selectedTrialIdx, setSelectedTrialIdx] = useState<number | null>(null);
  const [liveStatus, setLiveStatus] = useState("");

  const chartCanvasRef = useRef<HTMLCanvasElement>(null);

  const idConfig: SpectrometerConfig = useMemo(() => {
    if (!autoAlignVisible) return { ...config, orders: [1] };
    const g = config.grooveDensityPerMm;
    const L = config.screenDistanceMm;
    const pMin = computeGratingLinePosition(375, 1, g, L);
    const pMax = computeGratingLinePosition(785, 1, g, L);
    if (pMin.valid && pMax.valid && pMin.screenPositionMm !== null && pMax.screenPositionMm !== null) {
      return {
        ...config,
        detectorCenterMm: (pMin.screenPositionMm + pMax.screenPositionMm) / 2,
        detectorWidthMm: Math.max(36, (pMax.screenPositionMm - pMin.screenPositionMm) * 1.04),
        orders: [1]
      };
    }
    return {
      ...DEFAULT_SPECTROMETER_CONFIG,
      orders: [1]
    };
  }, [config, autoAlignVisible]);

  const singleBlindCase = useMemo(() => {
    const rng = createSeededRng(seed + singleRound * 9973);
    const pickUnknown = includeUnknowns && rng() < 0.25;
    const pool: SpectrumSource[] = pickUnknown ? UNKNOWN_POOL : REFERENCE_SOURCES;
    const hiddenSource = pool[Math.floor(rng() * pool.length)];
    const appliedShift = (rng() * 2 - 1) * calibrationShiftMm;

    const sim = simulateSpectrometer(hiddenSource, idConfig, {
      noiseStd: noiseLevel,
      calibrationShiftMm: appliedShift,
      rng
    });

    const processedSamples = enableDenoising
      ? smoothSpectrumSavitzkyGolay(sim.samples, 1)
      : sim.samples;

    const prediction = identifyUnknownSpectrum(
      processedSamples,
      idConfig,
      REFERENCE_SOURCES,
      rejectionThreshold
    );

    const trueTemplateSim = simulateSpectrometer(hiddenSource, idConfig);
    const rawSnrDb = computeSnrDb(sim.samples, trueTemplateSim.samples);
    const processedSnrDb = computeSnrDb(processedSamples, trueTemplateSim.samples);

    return {
      hiddenSource,
      pickUnknown,
      appliedShift,
      rawSamples: sim.samples,
      samples: processedSamples,
      trueTemplateSamples: trueTemplateSim.samples,
      rawSnrDb,
      processedSnrDb,
      prediction
    };
  }, [
    seed,
    singleRound,
    includeUnknowns,
    calibrationShiftMm,
    noiseLevel,
    idConfig,
    rejectionThreshold,
    enableDenoising
  ]);

  const batchSummary: BlindTestSummary = useMemo(
    () =>
      runBlindTestBatch(idConfig, REFERENCE_SOURCES, UNKNOWN_POOL, {
        trialCount,
        noiseLevel,
        maxCalibrationShiftMm: calibrationShiftMm,
        includeUnknownClasses: includeUnknowns,
        seed,
        rejectionThreshold,
        enableDenoising
      }),
    [
      idConfig,
      trialCount,
      noiseLevel,
      calibrationShiftMm,
      includeUnknowns,
      seed,
      rejectionThreshold,
      enableDenoising
    ]
  );

  useEffect(() => {
    if (subTab !== "blind-box") return;
    const canvas = chartCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 276;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 56;
    const padR = 24;
    const stripTop = 14;
    const stripH = 28;
    const padT = 62;
    const plotH = 166;
    const baselineY = padT + plotH;
    const plotW = cssW - padL - padR;

    const wlToX = (wl: number) => padL + ((wl - 380) / 400) * plotW;

    const validPts = singleBlindCase.samples.filter(
      (s) => s.invertedWavelengthNm !== null && s.invertedWavelengthNm >= 380 && s.invertedWavelengthNm <= 780
    );

    // 1. Unknown sample darkroom spectral fingerprint strip
    ctx.fillStyle = "#040406";
    ctx.fillRect(padL, stripTop, plotW, stripH);
    for (let i = 0; i < validPts.length; i++) {
      const pt = validPts[i];
      if (pt.intensity < 0.02) continue;
      const x = wlToX(pt.invertedWavelengthNm!);
      const { r, g, b } = wavelengthToRgb(pt.invertedWavelengthNm!, Math.min(1, pt.intensity));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x - 1, stripTop + 2, 2.5, stripH - 4);
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, stripTop, plotW, stripH);

    // 2. Grid & Y/X axes
    for (let g = 0; g <= 4; g++) {
      const y = padT + (plotH * g) / 4;
      ctx.strokeStyle = g === 4 ? "rgba(255, 255, 255, 0.18)" : "rgba(255, 255, 255, 0.065)";
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = "#a1a1aa";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText((1 - g * 0.25).toFixed(2), padL - 8, y + 4);
    }

    ctx.save();
    ctx.translate(15, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#71717a";
    ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("相对光强 I / I₀", 0, 0);
    ctx.restore();

    [380, 460, 540, 620, 700, 780].forEach((wl, idx, arr) => {
      const x = wlToX(wl);
      ctx.fillStyle = "#a1a1aa";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = idx === 0 ? "left" : idx === arr.length - 1 ? "right" : "center";
      ctx.fillText(`${wl} nm`, x, baselineY + 18);
    });
    ctx.fillStyle = "#71717a";
    ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("由像素坐标独立反演的光谱波长 λ (nm)", padL + plotW / 2, cssH - 8);

    // 3. Per-wavelength spectral waterfall fill under noisy blind spectrum
    if (validPts.length > 1) {
      for (let i = 0; i < validPts.length - 1; i++) {
        const pt = validPts[i];
        const nextPt = validPts[i + 1];
        const val = Math.min(1, Math.max(0, pt.intensity));
        if (val < 0.015) continue;
        const x0 = wlToX(pt.invertedWavelengthNm!);
        const x1 = wlToX(nextPt.invertedWavelengthNm!);
        const w = Math.max(1.5, Math.abs(x1 - x0) + 0.6);
        const yTop = baselineY - val * plotH;
        const { r, g, b } = wavelengthToRgb(pt.invertedWavelengthNm!, 1);
        const grad = ctx.createLinearGradient(0, yTop, 0, baselineY);
        grad.addColorStop(0, `rgba(${r},${g},${b},0.42)`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0.02)`);
        ctx.fillStyle = grad;
        ctx.fillRect(Math.min(x0, x1), yTop, w, baselineY - yTop);
      }
    }

    if (revealed) {
      const refPts = singleBlindCase.trueTemplateSamples.filter(
        (s) => s.invertedWavelengthNm !== null && s.invertedWavelengthNm >= 380 && s.invertedWavelengthNm <= 780
      );
      if (refPts.length > 1) {
        ctx.beginPath();
        refPts.forEach((pt, idx) => {
          const x = wlToX(pt.invertedWavelengthNm!);
          const y = baselineY - Math.min(1, pt.intensity) * plotH;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = "rgba(251, 191, 36, 0.85)";
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Draw translucent raw noisy trace behind denoised spectrum when SG filter is enabled
    if (enableDenoising && noiseLevel > 0) {
      const rawPts = singleBlindCase.rawSamples.filter(
        (s) => s.invertedWavelengthNm !== null && s.invertedWavelengthNm >= 380 && s.invertedWavelengthNm <= 780
      );
      if (rawPts.length > 1) {
        ctx.beginPath();
        rawPts.forEach((pt, idx) => {
          const x = wlToX(pt.invertedWavelengthNm!);
          const y = baselineY - Math.min(1, pt.intensity) * plotH;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = "rgba(161, 161, 170, 0.34)";
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }

    if (validPts.length > 1) {
      ctx.beginPath();
      validPts.forEach((pt, idx) => {
        const x = wlToX(pt.invertedWavelengthNm!);
        const y = baselineY - Math.min(1, pt.intensity) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "#f4f4f5";
      ctx.lineWidth = 1.9;
      ctx.stroke();
    }

    // 4. Detected peak markers with anti-overlap pill labels
    const placedPeakX: number[] = [];
    for (const pk of singleBlindCase.prediction.detectedPeaks) {
      const x = wlToX(pk.wavelengthNm);
      const y = baselineY - Math.min(1, pk.intensity) * plotH;
      const col = wavelengthToCss(pk.wavelengthNm);
      ctx.strokeStyle = col;
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, baselineY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#09090b";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (placedPeakX.every((px) => Math.abs(px - x) >= 48)) {
        placedPeakX.push(x);
        const txt = `${pk.wavelengthNm.toFixed(1)} nm`;
        ctx.font = '500 10.5px Inter, sans-serif';
        const tw = ctx.measureText(txt).width + 10;
        const bx = Math.max(padL + 2, Math.min(padL + plotW - tw - 2, x - tw / 2));
        const by = Math.max(padT - 17, y - 22);
        ctx.fillStyle = "rgba(12, 12, 16, 0.9)";
        ctx.fillRect(bx, by, tw, 16);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
        ctx.strokeRect(bx, by, tw, 16);
        ctx.fillStyle = "#fafafa";
        ctx.textAlign = "center";
        ctx.fillText(txt, bx + tw / 2, by + 11.5);
      }
    }
  }, [subTab, singleBlindCase, revealed]);

  const handleDrawNext = () => {
    setRevealed(false);
    setSingleRound((r) => r + 1);
  };

  const handleExportBlindCsv = () => {
    downloadCsv(
      `blind_test_${batchSummary.totalCount}trials_seed${seed}.csv`,
      [
        "trial",
        "true_source",
        "is_unknown_class",
        "predicted_source",
        "confidence_pct",
        "rejected",
        "correct",
        "noise_std",
        "calibration_shift_mm"
      ],
      batchSummary.trials.map((t) => [
        t.trialIndex,
        t.trueSourceName,
        t.isUnknownClass ? "yes" : "no",
        t.predictedName,
        (t.confidence * 100).toFixed(2),
        t.rejected ? "yes" : "no",
        t.correct ? "PASS" : "FAIL",
        t.noiseLevel.toFixed(3),
        t.calibrationShiftMm.toFixed(4)
      ])
    );
  };

  const handleExportPng = () => {
    exportReportCanvasPng(
      chartCanvasRef.current,
      `report_blind_sample_${singleRound}.png`,
      `未知光源盲测反演曲线：预测 ${singleBlindCase.prediction.predictedName}（${(singleBlindCase.prediction.confidence * 100).toFixed(1)}%）`,
      `噪声 ${(noiseLevel * 100).toFixed(1)}%，最大偏移 ±${calibrationShiftMm.toFixed(2)} mm，批量正确率 ${(batchSummary.accuracy * 100).toFixed(1)}%`
    );
  };

  const singleCorrect = singleBlindCase.pickUnknown
    ? singleBlindCase.prediction.rejected
    : !singleBlindCase.prediction.rejected &&
      singleBlindCase.prediction.predictedId === singleBlindCase.hiddenSource.id;

  return (
    <div className="studio-container">
      <div className="view-toolbar">
        <div className="seg-group" role="tablist" aria-label="识别模式">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "blind-box"}
            className={`seg-btn ${subTab === "blind-box" ? "active" : ""}`}
            onClick={() => setSubTab("blind-box")}
          >
            隐藏标签盲盒与批量测试
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "photo-cal"}
            className={`seg-btn ${subTab === "photo-cal" ? "active" : ""}`}
            onClick={() => setSubTab("photo-cal")}
          >
            实拍光谱图标定分析
          </button>
        </div>

        {subTab === "blind-box" ? (
          <div className="row-inline">
            <button type="button" className="btn btn-primary btn-sm" onClick={handleDrawNext}>
              <Shuffle size={16} weight="duotone" />
              <span>抽取下一组盲盒</span>
            </button>
            <button type="button" className="btn btn-sm" onClick={handleExportPng}>
              <Camera size={16} weight="duotone" />
              <span>导出报告图</span>
            </button>
            <button type="button" className="btn btn-sm" onClick={handleExportBlindCsv}>
              <DownloadSimple size={16} weight="duotone" />
              <span>导出 CSV</span>
            </button>
          </div>
        ) : null}
      </div>

      {subTab === "photo-cal" ? (
        <PhotoCalibratorPanel idConfig={idConfig} />
      ) : (
        <div className="workbench-split">
          <div className="stage-column">
            <div className="metric-strip cols-3">
              <div className="metric-cell">
                <span className="metric-cell-label">批量总准确率</span>
                <strong className="metric-cell-value">
                  {(batchSummary.accuracy * 100).toFixed(1)}%
                </strong>
                <span className="metric-cell-sub">
                  {batchSummary.correctCount} / {batchSummary.totalCount} 正确
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-cell-label">已知类别准确率</span>
                <strong className="metric-cell-value">
                  {(batchSummary.knownAccuracy * 100).toFixed(1)}%
                </strong>
                <span className="metric-cell-sub">
                  {batchSummary.knownCorrect} / {batchSummary.knownTotal}（目标 ≥ 80%）
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-cell-label">库外未知拒识</span>
                <strong className="metric-cell-value">
                  {batchSummary.unknownTotal > 0
                    ? `${batchSummary.unknownRejectedCorrect} / ${batchSummary.unknownTotal}`
                    : "未启用"}
                </strong>
                <span className="metric-cell-sub">Cd / Li 未知防误报</span>
              </div>
            </div>

            <section className="panel" style={{ padding: 16 }}>
              <div className="panel-header" style={{ marginBottom: 12 }}>
                <div className="panel-title-wrap">
                  <h2 className="panel-title">单次盲测反演（样本 #{singleRound}）</h2>
                  <span
                    className={`status-chip ${singleBlindCase.prediction.rejected ? "warn" : "ok"}`}
                  >
                    <span className="status-dot" />
                    {singleBlindCase.prediction.predictedName} ·{" "}
                    {(singleBlindCase.prediction.confidence * 100).toFixed(1)}%
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-expanded={revealed}
                  onClick={() => {
                    const nextRevealed = !revealed;
                    setRevealed(nextRevealed);
                    if (nextRevealed) {
                      setLiveStatus(
                        `已揭晓样本 #${singleRound} 真实隐藏光源：${singleBlindCase.hiddenSource.name}，算法预测 ${singleBlindCase.prediction.predictedName}（置信度 ${(singleBlindCase.prediction.confidence * 100).toFixed(1)}%），${singleCorrect ? "识别正确" : "识别失误"}`
                      );
                    } else {
                      setLiveStatus(`已隐藏样本 #${singleRound} 真实标签`);
                    }
                  }}
                >
                  {revealed ? <EyeSlash size={16} weight="duotone" /> : <Eye size={16} weight="duotone" />}
                  <span>{revealed ? "隐藏标签" : "揭晓真实标签"}</span>
                </button>
              </div>

              <LiveStatusRegion message={liveStatus} throttleMs={250} />

              {revealed ? (
                <div className="callout" style={{ marginBottom: 12 }}>
                  <strong>真实隐藏光源：</strong>
                  {singleBlindCase.hiddenSource.name}（黄虚线为理论对照）· 偏移{" "}
                  {singleBlindCase.appliedShift.toFixed(3)} mm ·{" "}
                  <span className={`status-chip ${singleCorrect ? "ok" : "danger"}`}>
                    <span className="status-dot" />
                    {singleCorrect ? "识别正确" : "识别失误"}
                  </span>
                </div>
              ) : null}

              <div className="viewport-frame" style={{ marginBottom: 14 }}>
                <AccessibleCanvas
                  ref={chartCanvasRef}
                  label={`单次盲测反演光谱图（样本 #${singleRound}，预测 ${singleBlindCase.prediction.predictedName}，置信度 ${(singleBlindCase.prediction.confidence * 100).toFixed(1)}%）`}
                  description={`样本 #${singleRound} 检出主峰 ${singleBlindCase.prediction.detectedPeaks.length > 0 ? singleBlindCase.prediction.detectedPeaks.map((p) => `${p.wavelengthNm.toFixed(1)} nm`).join("、") : "连续宽谱"}。算法结论：${singleBlindCase.prediction.predictedName}，${singleBlindCase.prediction.reason}。${revealed ? `真实隐藏光源为 ${singleBlindCase.hiddenSource.name}，${singleCorrect ? "识别正确" : "识别失误"}。` : "真实标签尚未揭晓。"}`}
                />
                <div className="viewport-footer">
                  <span>
                    主峰（{singleBlindCase.prediction.detectedPeaks.length}）：
                    <strong>
                      {singleBlindCase.prediction.detectedPeaks.length > 0
                        ? singleBlindCase.prediction.detectedPeaks
                            .map((p) => `${p.wavelengthNm.toFixed(1)} nm`)
                            .join(" · ")
                        : "连续宽谱"}
                    </strong>
                  </span>
                  <span>{singleBlindCase.prediction.reason}</span>
                </div>
              </div>

              <div className="stack-sm">
                {singleBlindCase.prediction.candidates.slice(0, 4).map((cand) => (
                  <div key={cand.sourceId} className="slider-field" style={{ gap: 4 }}>
                    <div className="slider-header">
                      <span className="slider-label">{cand.sourceName}</span>
                      <span className="slider-value">{(cand.score * 100).toFixed(1)}%</span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${Math.round(cand.score * 100)}%` }}
                      />
                    </div>
                    <span className="panel-hint">{cand.evidence}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel" style={{ padding: 16 }}>
              <div className="panel-header" style={{ marginBottom: 10 }}>
                <h2 className="panel-title">批量独立盲测矩阵与明细（共 {batchSummary.totalCount} 次）</h2>
                <div className="row-inline" style={{ gap: 6 }}>
                  <span className="status-chip ok">
                    <span className="status-dot" />
                    已知命中
                  </span>
                  <span className="status-chip" style={{ color: "#38bdf8", borderColor: "rgba(56, 189, 248, 0.35)" }}>
                    <span className="status-dot" style={{ background: "#38bdf8" }} />
                    未知拒识
                  </span>
                  <span className="status-chip danger">
                    <span className="status-dot" />
                    失误
                  </span>
                  <span className="panel-hint">#{seed}</span>
                </div>
              </div>

              {/* Compact visual trial matrix strip */}
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 5,
                  marginBottom: 12,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "var(--bg-subtle)",
                  border: "1px solid var(--border-subtle)"
                }}
              >
                {batchSummary.trials.map((t) => {
                  const isSelected = selectedTrialIdx === t.trialIndex;
                  const bg = !t.correct
                    ? "rgba(225, 29, 72, 0.22)"
                    : t.isUnknownClass
                      ? "rgba(56, 189, 248, 0.2)"
                      : "rgba(16, 185, 129, 0.22)";
                  const border = isSelected
                    ? "var(--text-primary)"
                    : !t.correct
                      ? "rgba(244, 63, 94, 0.55)"
                      : t.isUnknownClass
                        ? "rgba(56, 189, 248, 0.5)"
                        : "rgba(52, 211, 153, 0.5)";
                  const txtColor = !t.correct
                    ? "#fb7185"
                    : t.isUnknownClass
                      ? "#38bdf8"
                      : "#34d399";
                  return (
                    <button
                      key={t.trialIndex}
                      type="button"
                      title={`#${t.trialIndex} 真实：${t.trueSourceName} → 预测：${t.predictedName}（${(t.confidence * 100).toFixed(1)}%）`}
                      onClick={() =>
                        setSelectedTrialIdx((cur) => (cur === t.trialIndex ? null : t.trialIndex))
                      }
                      style={{
                        width: 30,
                        height: 26,
                        borderRadius: 6,
                        border: `1px solid ${border}`,
                        background: bg,
                        color: txtColor,
                        fontSize: 11.5,
                        fontWeight: 600,
                        fontVariantNumeric: "tabular-nums",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 0
                      }}
                    >
                      {t.trialIndex}
                    </button>
                  );
                })}
              </div>

              {selectedTrialIdx !== null ? (() => {
                const tr = batchSummary.trials.find((x) => x.trialIndex === selectedTrialIdx);
                if (!tr) return null;
                return (
                  <div className="callout" style={{ marginBottom: 12 }}>
                    <strong>样本 #{tr.trialIndex}：</strong>真实光源「{tr.trueSourceName}」 → 算法预测「
                    {tr.predictedName}」· 匹配度 {(tr.confidence * 100).toFixed(1)}% · 偏移{" "}
                    {tr.calibrationShiftMm.toFixed(3)} mm ·{" "}
                    <strong>{tr.correct ? (tr.isUnknownClass ? "正确拒识" : "准确命中") : "识别失误"}</strong>
                  </div>
                );
              })() : null}
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="blind-table-caption"
                className="table-wrapper"
              >
                <table className="data-table">
                  <caption id="blind-table-caption">
                    逐次隐藏标签独立盲测记录（严格从像素坐标反演，零标签泄露）
                  </caption>
                  <thead>
                    <tr>
                      <th>序号</th>
                      <th>真实隐藏光源</th>
                      <th>算法预测</th>
                      <th>匹配度</th>
                      <th>偏移 (mm)</th>
                      <th>结果</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchSummary.trials.map((t) => (
                      <tr key={t.trialIndex}>
                        <th>#{t.trialIndex}</th>
                        <td data-label="真实隐藏光源">{t.trueSourceName}</td>
                        <td data-label="算法预测">{t.predictedName}</td>
                        <td data-label="匹配度">{(t.confidence * 100).toFixed(1)}%</td>
                        <td data-label="偏移 (mm)">{t.calibrationShiftMm.toFixed(3)}</td>
                        <td data-label="结果">
                          <span className={`status-chip ${t.correct ? "ok" : "danger"}`}>
                            <span className="status-dot" />
                            {t.correct ? "正确" : "失误"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <aside className="inspector" aria-label="盲测控制参数">
            <div className="inspector-section">
              <div className="inspector-heading">
                <span>干扰、降噪与拒识</span>
                <HelpTip
                  title="无标签盲测反演与 Savitzky-Golay 降噪"
                  body="识别器仅接收像素光强数组，经光栅几何公式独立反演波长，结合 5 点二次 Savitzky-Golay 多项式平滑与峰位 F1 + 曲线余弦相似度联合判别。"
                  formula={
                    <MathEq>
                      λ̂ = <Frac num={<Var>d</Var>} den={<Var>m</Var>} /> sin(arctan(
                      <Frac num={<Var>x</Var>} den={<Var>L</Var>} />)) ， cos(A, B) ={" "}
                      <Frac num="A · B" den="‖A‖‖B‖" />
                    </MathEq>
                  }
                  liveCalc={
                    noiseLevel > 0
                      ? `当前样本 SNR：原始 ${singleBlindCase.rawSnrDb.toFixed(1)} dB → ${enableDenoising ? `SG 降噪后 ${singleBlindCase.processedSnrDb.toFixed(1)} dB (+${Math.max(0, singleBlindCase.processedSnrDb - singleBlindCase.rawSnrDb).toFixed(1)} dB)` : "未开启降噪"}`
                      : "当前无注入噪声（理想高信噪比基线）"
                  }
                  condition="若最高匹配度低于拒识阈值，输出「未知光源（拒识）」以拦截 Cd/Li 等库外元素。"
                />
              </div>
                <StudioSwitch
                label="5点 Savitzky-Golay 降噪"
                checked={enableDenoising}
                onCheckedChange={setEnableDenoising}
              />
              <SliderControl
                label="高斯白噪声"
                value={noiseLevel}
                min={0}
                max={0.12}
                step={0.005}
                formatValue={(v) => `${(v * 100).toFixed(1)}%`}
                onChange={setNoiseLevel}
              />
              <SliderControl
                label="最大标定偏移"
                value={calibrationShiftMm}
                min={0}
                max={0.6}
                step={0.02}
                formatValue={(v) => `±${v.toFixed(2)} mm`}
                onChange={setCalibrationShiftMm}
              />
              <SliderControl
                label="拒识阈值"
                value={rejectionThreshold}
                min={0.45}
                max={0.85}
                step={0.02}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={setRejectionThreshold}
              />
            </div>

            <div className="inspector-section">
              <span className="inspector-heading">测试批次</span>
              <div className="choice-grid-3">
                {[10, 20, 40].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    className={`choice-tile ${trialCount === cnt ? "active" : ""}`}
                    onClick={() => setTrialCount(cnt)}
                  >
                    {cnt} 次
                  </button>
                ))}
              </div>
              <StudioSwitch
                label="混入库外未知源（Cd / Li）"
                checked={includeUnknowns}
                onCheckedChange={setIncludeUnknowns}
              />
              <StudioSwitch
                label="自动对准 380–780 nm 窗"
                checked={autoAlignVisible}
                onCheckedChange={setAutoAlignVisible}
              />
              <button
                type="button"
                className="btn btn-full"
                onClick={() => setSeed((s) => s + 137)}
              >
                <ArrowsClockwise size={16} weight="duotone" />
                <span>切换随机种子（#{seed}）</span>
              </button>
            </div>

            <div className="inspector-section">
              <div className="callout">
                <strong>参考库（7 类）：</strong>
                {REFERENCE_SOURCES.map((s) => s.shortName).join("、")}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
