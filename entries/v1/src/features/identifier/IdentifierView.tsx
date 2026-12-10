import { useEffect, useMemo, useRef, useState } from "react";
import { HelpTip } from "../../components/HelpTip";
import { CameraIcon, DownloadIcon } from "../../components/LabIcons";
import { SliderControl } from "../../components/SliderControl";
import { EXTRA_SOURCES, REFERENCE_SOURCES } from "../../data/spectraDb";
import { computeGratingLinePosition } from "../../physics/grating";
import {
  createSeededRng,
  identifyUnknownSpectrum,
  runBlindTestBatch
} from "../../physics/identifier";
import { simulateSpectrometer } from "../../physics/spectrometer";
import { downloadCsv, exportReportCanvasPng } from "../../physics/validation";
import { wavelengthToCss } from "../../physics/wavelengthColor";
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
  const [trialCount, setTrialCount] = useState(20);
  const [seed, setSeed] = useState(202612);

  const [singleRound, setSingleRound] = useState(1);
  const [revealed, setRevealed] = useState(false);

  const chartCanvasRef = useRef<HTMLCanvasElement>(null);

  const idConfig: SpectrometerConfig = useMemo(() => {
    if (!autoAlignVisible) {
      return { ...config, orders: [1] };
    }
    const g = config.grooveDensityPerMm;
    const L = config.screenDistanceMm;
    const pMin = computeGratingLinePosition(375, 1, g, L);
    const pMax = computeGratingLinePosition(785, 1, g, L);
    if (pMin.valid && pMax.valid && pMin.screenPositionMm !== null && pMax.screenPositionMm !== null) {
      const center = (pMin.screenPositionMm + pMax.screenPositionMm) / 2;
      const width = Math.max(36, (pMax.screenPositionMm - pMin.screenPositionMm) * 1.04);
      return {
        ...config,
        detectorCenterMm: center,
        detectorWidthMm: width,
        orders: [1]
      };
    }
    return {
      ...config,
      grooveDensityPerMm: 600,
      screenDistanceMm: 200,
      detectorCenterMm: 76,
      detectorWidthMm: 78,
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

    const prediction = identifyUnknownSpectrum(
      sim.samples,
      idConfig,
      REFERENCE_SOURCES,
      rejectionThreshold
    );

    // Clean theoretical template of true source (only displayed when user clicks Reveal)
    const trueTemplateSim = simulateSpectrometer(hiddenSource, idConfig);

    return {
      hiddenSource,
      pickUnknown,
      appliedShift,
      samples: sim.samples,
      trueTemplateSamples: trueTemplateSim.samples,
      prediction
    };
  }, [seed, singleRound, includeUnknowns, calibrationShiftMm, noiseLevel, idConfig, rejectionThreshold]);

  const batchSummary: BlindTestSummary = useMemo(
    () =>
      runBlindTestBatch(idConfig, REFERENCE_SOURCES, UNKNOWN_POOL, {
        trialCount,
        noiseLevel,
        maxCalibrationShiftMm: calibrationShiftMm,
        includeUnknownClasses: includeUnknowns,
        seed,
        rejectionThreshold
      }),
    [idConfig, trialCount, noiseLevel, calibrationShiftMm, includeUnknowns, seed, rejectionThreshold]
  );

  useEffect(() => {
    if (subTab !== "blind-box") return;
    const canvas = chartCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 240;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#060b14";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 52;
    const padR = 24;
    const padT = 26;
    const plotH = 164;
    const plotW = cssW - padL - padR;

    const wlToX = (wl: number) => padL + ((wl - 380) / 400) * plotW;

    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = padT + (plotH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText((1 - g * 0.25).toFixed(2), padL - 8, y + 4);
    }

    [380, 460, 540, 620, 700, 780].forEach((wl, idx, arr) => {
      const x = wlToX(wl);
      ctx.fillStyle = "#94a3b8";
      ctx.textAlign = idx === 0 ? "left" : idx === arr.length - 1 ? "right" : "center";
      ctx.fillText(`${wl} nm`, x, padT + plotH + 22);
    });

    // When revealed, draw clean theoretical reference overlay (amber dashed) to compare peak shift/noise
    if (revealed) {
      const refPts = singleBlindCase.trueTemplateSamples.filter(
        (s) => s.invertedWavelengthNm !== null && s.invertedWavelengthNm >= 380 && s.invertedWavelengthNm <= 780
      );
      if (refPts.length > 1) {
        ctx.beginPath();
        refPts.forEach((pt, idx) => {
          const x = wlToX(pt.invertedWavelengthNm!);
          const y = padT + plotH - Math.min(1, pt.intensity) * plotH;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = "rgba(251, 191, 36, 0.72)";
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Observed noisy curve
    const validPts = singleBlindCase.samples.filter(
      (s) => s.invertedWavelengthNm !== null && s.invertedWavelengthNm >= 380 && s.invertedWavelengthNm <= 780
    );
    if (validPts.length > 1) {
      ctx.beginPath();
      validPts.forEach((pt, idx) => {
        const x = wlToX(pt.invertedWavelengthNm!);
        const y = padT + plotH - Math.min(1, pt.intensity) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Detected peaks
    for (const pk of singleBlindCase.prediction.detectedPeaks) {
      const x = wlToX(pk.wavelengthNm);
      const y = padT + plotH - Math.min(1, pk.intensity) * plotH;
      const col = wavelengthToCss(pk.wavelengthNm);
      ctx.strokeStyle = col;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#f8fafc";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${pk.wavelengthNm.toFixed(1)}`, x, Math.max(14, y - 9));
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
      `噪声 ${(noiseLevel * 100).toFixed(1)}%，最大偏移 ±${calibrationShiftMm.toFixed(2)} mm，批量正确率 ${(batchSummary.accuracy * 100).toFixed(1)}%（${batchSummary.correctCount}/${batchSummary.totalCount}）`
    );
  };

  const singleCorrect = singleBlindCase.pickUnknown
    ? singleBlindCase.prediction.rejected
    : !singleBlindCase.prediction.rejected &&
      singleBlindCase.prediction.predictedId === singleBlindCase.hiddenSource.id;

  return (
    <div className="page-wrap">
      <div className="page-header">
        <div>
          <h2 className="page-title">未知光源智能识别与实拍标定</h2>
          <p className="page-lead">
            基于 7 类参考光谱库，仅从探测器像素反演波长并融合峰值与余弦相似度分类；支持库外拒识与实物照片两点标定分析。
          </p>
        </div>
        <div className="row-wrap">
          <div className="segmented" role="tablist" aria-label="识别模式">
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
            <>
              <button type="button" className="btn btn-primary" onClick={handleDrawNext}>
                抽取下一组盲盒
              </button>
              <button type="button" className="btn" onClick={handleExportPng}>
                <CameraIcon />
                <span>导出报告图</span>
              </button>
              <button type="button" className="btn" onClick={handleExportBlindCsv}>
                <DownloadIcon />
                <span>导出盲测 CSV</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      {subTab === "photo-cal" ? (
        <PhotoCalibratorPanel idConfig={idConfig} />
      ) : (
        <div className="workspace-grid">
          <section className="card control-stack">
            <div className="card-header" style={{ marginBottom: 4 }}>
              <div className="card-title-group">
                <h3 className="card-title">盲测与抗干扰设置</h3>
                <HelpTip
                  title="无标签泄露盲测机制"
                  body="识别算法只能读取探测器采样数组 I(x_k) 与标定几何 (L, d)，通过 λ = (d/m)·sin(atan(x/L)) 独立反演波长，严禁读取隐藏光源 ID。"
                />
              </div>
            </div>

            <SliderControl
              label="探测器高斯噪声"
              value={noiseLevel}
              min={0}
              max={0.12}
              step={0.005}
              formatValue={(v) => `${(v * 100).toFixed(1)}%`}
              onChange={setNoiseLevel}
            />

            <SliderControl
              label="最大机械标定偏移"
              value={calibrationShiftMm}
              min={0}
              max={0.6}
              step={0.02}
              formatValue={(v) => `±${v.toFixed(2)} mm`}
              onChange={setCalibrationShiftMm}
            />

            <SliderControl
              label="未知类别拒识阈值"
              value={rejectionThreshold}
              min={0.45}
              max={0.85}
              step={0.02}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={setRejectionThreshold}
            />

            <div className="field-group">
              <span className="field-label-row">批量独立盲测次数</span>
              <div className="preset-grid-3">
                {[10, 20, 40].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    className={`choice-btn ${trialCount === cnt ? "active" : ""}`}
                    onClick={() => setTrialCount(cnt)}
                  >
                    {cnt} 次
                  </button>
                ))}
              </div>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={includeUnknowns}
                onChange={(e) => setIncludeUnknowns(e.target.checked)}
              />
              <span>混入库外未知源（Cd / Li）拒识</span>
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={autoAlignVisible}
                onChange={(e) => setAutoAlignVisible(e.target.checked)}
              />
              <span>自动对准 380–780 nm 全可见光采集窗</span>
            </label>

            <button type="button" className="btn" onClick={() => setSeed((s) => s + 137)}>
              更换随机种子重跑（当前 #{seed}）
            </button>

            <div className="note-box">
              <strong>参考数据库（7 类）：</strong>
              {REFERENCE_SOURCES.map((s) => s.shortName).join("、")}
            </div>
          </section>

          <div className="control-stack" style={{ gap: 18 }}>
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <h3 className="card-title">单次未知样本反演（样本 #{singleRound}）</h3>
                  <span
                    className={`pill ${singleBlindCase.prediction.rejected ? "pill-warn" : "pill-brand"}`}
                  >
                    预测：{singleBlindCase.prediction.predictedName}（
                    {(singleBlindCase.prediction.confidence * 100).toFixed(1)}%）
                  </span>
                </div>
                <button type="button" className="btn" onClick={() => setRevealed((r) => !r)}>
                  {revealed ? "隐藏真实标签" : "揭晓真实标签并叠加对照"}
                </button>
              </div>

              {revealed ? (
                <div className="note-box" style={{ marginBottom: 14 }}>
                  <strong>真实隐藏光源：</strong>
                  {singleBlindCase.hiddenSource.name}（图中黄色虚线为无噪理论对照谱）· 实际标定偏移{" "}
                  {singleBlindCase.appliedShift.toFixed(3)} mm ·
                  <span
                    className={`pill ${singleCorrect ? "pill-ok" : "pill-danger"}`}
                    style={{ marginLeft: 8 }}
                  >
                    {singleCorrect ? "识别正确" : "识别失误"}
                  </span>
                </div>
              ) : null}

              <div className="canvas-stage" style={{ marginBottom: 14 }}>
                <canvas ref={chartCanvasRef} />
                <div className="canvas-readout">
                  <span>
                    反演检测主峰（{singleBlindCase.prediction.detectedPeaks.length} 个）：
                    {singleBlindCase.prediction.detectedPeaks.length > 0
                      ? singleBlindCase.prediction.detectedPeaks
                          .map((p) => `${p.wavelengthNm.toFixed(1)} nm`)
                          .join(" · ")
                      : "连续宽谱（无孤立尖峰）"}
                  </span>
                  <span>依据：{singleBlindCase.prediction.reason}</span>
                </div>
              </div>

              <div className="control-stack" style={{ gap: 10 }}>
                {singleBlindCase.prediction.candidates.slice(0, 4).map((cand) => (
                  <div key={cand.sourceId} className="field-group" style={{ gap: 4 }}>
                    <div className="field-label-row" style={{ fontSize: 13.5 }}>
                      <span>{cand.sourceName}</span>
                      <span className="field-value">{(cand.score * 100).toFixed(1)}%</span>
                    </div>
                    <div className="progress-bar-track">
                      <div
                        className="progress-bar-fill"
                        style={{ width: `${Math.round(cand.score * 100)}%` }}
                      />
                    </div>
                    <span className="metric-sub">{cand.evidence}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h3 className="card-title">批量独立盲测统计（共 {batchSummary.totalCount} 次）</h3>
                <span
                  className={`pill ${batchSummary.knownAccuracy >= 0.8 ? "pill-ok" : "pill-warn"}`}
                >
                  总正确率 {(batchSummary.accuracy * 100).toFixed(1)}% · 已知类{" "}
                  {(batchSummary.knownAccuracy * 100).toFixed(1)}%
                </span>
              </div>

              <div className="metrics-grid-3" style={{ marginBottom: 16 }}>
                <div className="metric-card">
                  <span className="metric-label">总正确 / 总测试</span>
                  <strong className="metric-value">
                    {batchSummary.correctCount} / {batchSummary.totalCount}
                  </strong>
                  <span className="metric-sub">任务书低噪目标 ≥ 80%</span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">已知类别准确率</span>
                  <strong className="metric-value">
                    {(batchSummary.knownAccuracy * 100).toFixed(1)}%
                  </strong>
                  <span className="metric-sub">
                    {batchSummary.knownCorrect} / {batchSummary.knownTotal} 命中
                  </span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">库外未知拒识成功</span>
                  <strong className="metric-value">
                    {batchSummary.unknownTotal > 0
                      ? `${batchSummary.unknownRejectedCorrect} / ${batchSummary.unknownTotal}`
                      : "未启用"}
                  </strong>
                  <span className="metric-sub">Cd / Li 未知元素防误报</span>
                </div>
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-labelledby="blind-table-caption"
                className="table-wrapper"
              >
                <table className="data-table">
                  <caption id="blind-table-caption">
                    逐次隐藏标签盲测记录（种子 #{seed}，噪声 {(noiseLevel * 100).toFixed(1)}%）
                  </caption>
                  <thead>
                    <tr>
                      <th>序号</th>
                      <th>真实隐藏光源</th>
                      <th>算法预测结果</th>
                      <th>匹配度</th>
                      <th>偏移 (mm)</th>
                      <th>判定</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchSummary.trials.map((t) => (
                      <tr key={t.trialIndex}>
                        <th>#{t.trialIndex}</th>
                        <td data-label="真实隐藏光源">{t.trueSourceName}</td>
                        <td data-label="算法预测结果">{t.predictedName}</td>
                        <td data-label="匹配度">{(t.confidence * 100).toFixed(1)}%</td>
                        <td data-label="偏移 (mm)">{t.calibrationShiftMm.toFixed(3)}</td>
                        <td data-label="判定">
                          <span className={`pill ${t.correct ? "pill-ok" : "pill-danger"}`}>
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
        </div>
      )}
    </div>
  );
}
