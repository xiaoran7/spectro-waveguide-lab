import { useEffect, useMemo, useRef, useState } from "react";
import { HelpTip } from "../../components/HelpTip";
import { DownloadIcon } from "../../components/LabIcons";
import { SliderControl } from "../../components/SliderControl";
import { DOUBLET_PRESETS } from "../../data/spectraDb";
import { analyzeDoubletResolution, computeBroadeningBreakdown } from "../../physics/spectrometer";
import { downloadCsv } from "../../physics/validation";
import { wavelengthToCss, wavelengthToRgb } from "../../physics/wavelengthColor";
import type { SpectrometerConfig } from "../../physics/types";

interface ResolutionViewProps {
  config: SpectrometerConfig;
  onConfigChange: (next: SpectrometerConfig) => void;
}

export function ResolutionView({ config, onConfigChange }: ResolutionViewProps) {
  const [doubletId, setDoubletId] = useState<string>("sodium-d");
  const [order, setOrder] = useState<number>(1);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const preset = DOUBLET_PRESETS.find((d) => d.id === doubletId) ?? DOUBLET_PRESETS[3];

  const analysis = useMemo(
    () => analyzeDoubletResolution(preset.lambda1Nm, preset.lambda2Nm, config, order),
    [preset, config, order]
  );

  const broadening = useMemo(
    () => computeBroadeningBreakdown((preset.lambda1Nm + preset.lambda2Nm) / 2, order, config),
    [preset, order, config]
  );

  // Side-by-side demonstration of the "L increases linear dispersion, NOT intrinsic R" concept
  const distanceComparison = useMemo(() => {
    const mid = (preset.lambda1Nm + preset.lambda2Nm) / 2;
    const shortL = computeBroadeningBreakdown(mid, order, { ...config, screenDistanceMm: 120 });
    const longL = computeBroadeningBreakdown(mid, order, { ...config, screenDistanceMm: 280 });
    return { shortL, longL };
  }, [preset, order, config]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 310;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#080d18";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 54;
    const padR = 24;
    const stripTop = 18;
    const stripH = 52;
    const plotTop = 94;
    const plotH = 174;
    const plotW = cssW - padL - padR;

    const samples = analysis.samples;
    if (samples.length < 2) {
      return;
    }

    // Zoomed darkroom spectrum band
    ctx.fillStyle = "#03060d";
    ctx.fillRect(padL, stripTop, plotW, stripH);
    const midWl = (preset.lambda1Nm + preset.lambda2Nm) / 2;

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const x = padL + (i / (samples.length - 1)) * plotW;
      const w = Math.max(1.4, plotW / samples.length + 0.6);
      const { r, g, b } = wavelengthToRgb(midWl, Math.min(1, s.intensity));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, stripTop + 2, w, stripH - 4);
    }
    ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
    ctx.strokeRect(padL, stripTop, plotW, stripH);

    // Grid
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = plotTop + (plotH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText((1 - g * 0.25).toFixed(2), padL - 8, y + 4);
    }

    // Waveform
    const strokeCol = wavelengthToCss(midWl);
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const x = padL + (i / (samples.length - 1)) * plotW;
      const y = plotTop + plotH - Math.min(1, samples[i].intensity) * plotH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Sampled pixel dots when sparse so Nyquist sampling effect is immediately visible
    if (samples.length <= 140) {
      ctx.fillStyle = "#f8fafc";
      for (let i = 0; i < samples.length; i++) {
        const x = padL + (i / (samples.length - 1)) * plotW;
        const y = plotTop + plotH - Math.min(1, samples[i].intensity) * plotH;
        ctx.beginPath();
        ctx.arc(x, y, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // X-axis position & wavelength labels (edge-aligned so labels never clip)
    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px Inter, sans-serif";
    for (let t = 0; t <= 4; t++) {
      const idx = Math.round((t / 4) * (samples.length - 1));
      const s = samples[idx];
      const x = padL + (t / 4) * plotW;
      const wlTxt = s.invertedWavelengthNm ? `${s.invertedWavelengthNm.toFixed(2)} nm` : "—";
      ctx.textAlign = t === 0 ? "left" : t === 4 ? "right" : "center";
      ctx.fillText(`${s.positionMm.toFixed(2)} mm (${wlTxt})`, x, plotTop + plotH + 22);
    }
  }, [analysis, preset]);

  const handleApplySodiumOptimal = () => {
    onConfigChange({
      ...config,
      grooveDensityPerMm: 900,
      illuminatedWidthMm: 12,
      slitWidthMm: 0.05,
      screenDistanceMm: 280,
      detectorWidthMm: 80,
      detectorCenterMm: 170,
      detectorPixels: 2048
    });
    setOrder(1);
    setDoubletId("sodium-d");
  };

  const handleExportResolutionCsv = () => {
    downloadCsv(
      `resolution_${preset.lambda1Nm}_${preset.lambda2Nm}nm.csv`,
      ["pixel_index", "position_mm", "inverted_wavelength_nm", "normalized_intensity"],
      analysis.samples.map((s) => [
        s.pixelIndex,
        s.positionMm.toFixed(4),
        s.invertedWavelengthNm !== null ? s.invertedWavelengthNm.toFixed(4) : "",
        s.intensity.toFixed(6)
      ])
    );
  };

  const statusPillClass =
    analysis.status === "resolved"
      ? "pill-ok"
      : analysis.status === "marginal"
        ? "pill-warn"
        : "pill-danger";

  return (
    <div className="page-wrap">
      <div className="page-header">
        <div>
          <h2 className="page-title">光谱仪分辨能力与双谱线实验</h2>
          <p className="page-lead">
            对比四组不同波长间隔双谱线，定量分析理论分辨本领 R = |m|N、入射狭缝宽度、屏距与探测器像素采样对谱线分离的综合影响。
          </p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={handleApplySodiumOptimal}>
            一键切至钠双线高分辨参数
          </button>
          <button type="button" className="btn" onClick={handleExportResolutionCsv}>
            <DownloadIcon />
            <span>导出双峰曲线 CSV</span>
          </button>
        </div>
      </div>

      <div className="segmented" role="tablist" aria-label="双谱线预设">
        {DOUBLET_PRESETS.map((d) => (
          <button
            key={d.id}
            type="button"
            role="tab"
            aria-selected={doubletId === d.id}
            className={`seg-btn ${doubletId === d.id ? "active" : ""}`}
            onClick={() => setDoubletId(d.id)}
          >
            {d.name}
          </button>
        ))}
      </div>

      <div className="workspace-grid">
        <section className="card control-stack">
          <div className="card-header" style={{ marginBottom: 4 }}>
            <div className="card-title-group">
              <h3 className="card-title">分辨率关键参数</h3>
              <HelpTip
                title="三大展宽源合成"
                body="真实仪器的有效半高全宽近似为衍射极限 Δλ_diff = λ/(|m|N)、狭缝像展宽 Δλ_slit = w_s·|dλ/dx| 与像素采样展宽 Δλ_pixel = 2Δx_px·|dλ/dx| 的方和根。"
              />
            </div>
          </div>

          <div className="field-group">
            <span className="field-label-row">观测衍射级次 |m|</span>
            <div className="segmented">
              {[1, 2].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`seg-btn ${order === m ? "active" : ""}`}
                  onClick={() => setOrder(m)}
                >
                  第 {m} 级（R 乘以 {m}×）
                </button>
              ))}
            </div>
          </div>

          <SliderControl
            label="刻线密度 g"
            value={config.grooveDensityPerMm}
            min={300}
            max={1000}
            step={10}
            unit="条/mm"
            onChange={(v) => onConfigChange({ ...config, grooveDensityPerMm: v })}
          />

          <SliderControl
            label="有效照明宽度 W"
            value={config.illuminatedWidthMm}
            min={0.5}
            max={15}
            step={0.5}
            formatValue={(v) => `${v.toFixed(1)} mm`}
            helpTitle="参与衍射的总刻线数 N = g·W"
            helpBody="只有被光束实际照亮区域的刻线才参与干涉，W 越大，R = |m|gW 越高。"
            onChange={(v) => onConfigChange({ ...config, illuminatedWidthMm: v })}
          />

          <SliderControl
            label="入射狭缝宽度 wₛ"
            value={config.slitWidthMm}
            min={0.05}
            max={1.0}
            step={0.01}
            formatValue={(v) => `${v.toFixed(2)} mm`}
            onChange={(v) => onConfigChange({ ...config, slitWidthMm: v })}
          />

          <SliderControl
            label="光栅至屏距 L"
            value={config.screenDistanceMm}
            min={100}
            max={300}
            step={5}
            unit="mm"
            onChange={(v) => onConfigChange({ ...config, screenDistanceMm: v })}
          />

          <SliderControl
            label="探测器采样点数"
            value={config.detectorPixels}
            min={256}
            max={2048}
            step={128}
            unit="px"
            onChange={(v) => onConfigChange({ ...config, detectorPixels: v })}
          />

          <div className="note-box">
            <strong>当前双线说明：</strong>
            {preset.note}
          </div>
        </section>

        <div className="control-stack" style={{ gap: 20 }}>
          <div className="metrics-grid">
            <div className="metric-card">
              <span className="metric-label">实测分辨状态</span>
              <div style={{ marginTop: 4 }}>
                <span className={`pill ${statusPillClass}`}>{analysis.statusLabel}</span>
              </div>
              <span className="metric-sub">
                波谷对比度 {(analysis.dipContrast * 100).toFixed(1)}%（瑞利判据约 19%）
              </span>
            </div>
            <div className="metric-card">
              <span className="metric-label">理论 R / 所需最小 R</span>
              <strong className="metric-value">
                {Math.round(analysis.theoreticalResolvingPower)} /{" "}
                {Math.round(analysis.requiredResolvingPower)}
              </strong>
              <span className="metric-sub">
                {analysis.theoreticalResolvingPower >= analysis.requiredResolvingPower
                  ? "光栅固有分辨本领已达标"
                  : "光栅固有分辨本领不足"}
              </span>
            </div>
            <div className="metric-card">
              <span className="metric-label">综合等效 FWHM</span>
              <strong className="metric-value">{analysis.effectiveFwhmNm.toFixed(3)} nm</strong>
              <span className="metric-sub">目标间隔 Δλ = {analysis.deltaLambdaNm.toFixed(1)} nm</span>
            </div>
            <div className="metric-card">
              <span className="metric-label">屏上物理与像素间隔</span>
              <strong className="metric-value">{analysis.spatialSeparationMm.toFixed(3)} mm</strong>
              <span className="metric-sub">跨越 {analysis.pixelSeparation.toFixed(1)} 个像素</span>
            </div>
          </div>

          <section className="card" style={{ padding: 18 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <h3 className="card-title">
                双谱线放大局部光谱与实测轮廓（{preset.lambda1Nm} / {preset.lambda2Nm} nm）
              </h3>
              <span className="metric-sub">
                展宽分解：衍射 {broadening.diffractionFwhmNm.toFixed(3)} nm · 狭缝{" "}
                {broadening.slitFwhmNm.toFixed(3)} nm · 像素 {broadening.pixelFwhmNm.toFixed(3)} nm
              </span>
            </div>
            <div className="canvas-stage">
              <canvas ref={canvasRef} />
            </div>
          </section>

          <section className="card">
            <div className="card-header" style={{ marginBottom: 12 }}>
              <div className="card-title-group">
                <h3 className="card-title">物理辨析：增大屏距 L 能否提高光栅固有分辨本领？</h3>
                <HelpTip
                  title="核心答辩考点"
                  body="L 增大使空间线色散 dx/dλ 同比增大，确实能缓解狭缝几何宽度和像素颗粒度造成的模糊；但光栅本身的衍射极限分辨本领 R = |m|N 只取决于级次和被照亮的总刻线数，与 L 无关。"
                />
              </div>
            </div>
            <div className="metrics-grid">
              <div className="metric-card">
                <span className="metric-label">短屏距对照（L = 120 mm）</span>
                <strong className="metric-value">
                  R = {Math.round(distanceComparison.shortL.theoreticalResolvingPower)}
                </strong>
                <span className="metric-sub">
                  线色散 {distanceComparison.shortL.linearDispersionMmPerNm.toFixed(3)} mm/nm · 狭缝展宽{" "}
                  {distanceComparison.shortL.slitFwhmNm.toFixed(3)} nm
                </span>
              </div>
              <div className="metric-card">
                <span className="metric-label">长屏距对照（L = 280 mm）</span>
                <strong className="metric-value">
                  R = {Math.round(distanceComparison.longL.theoreticalResolvingPower)}（完全不变）
                </strong>
                <span className="metric-sub">
                  线色散 {distanceComparison.longL.linearDispersionMmPerNm.toFixed(3)} mm/nm（增大{" "}
                  {(
                    distanceComparison.longL.linearDispersionMmPerNm /
                    Math.max(1e-6, distanceComparison.shortL.linearDispersionMmPerNm)
                  ).toFixed(2)}
                  ×）· 狭缝展宽降至 {distanceComparison.longL.slitFwhmNm.toFixed(3)} nm
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
