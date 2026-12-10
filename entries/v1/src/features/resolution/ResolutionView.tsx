import { useEffect, useMemo, useRef, useState } from "react";
import { HelpTip } from "../../components/HelpTip";
import { CameraIcon, DownloadIcon } from "../../components/LabIcons";
import { SliderControl } from "../../components/SliderControl";
import { DOUBLET_PRESETS } from "../../data/spectraDb";
import { analyzeDoubletResolution, computeBroadeningBreakdown } from "../../physics/spectrometer";
import { downloadCsv, exportReportCanvasPng } from "../../physics/validation";
import { wavelengthToCss, wavelengthToRgb } from "../../physics/wavelengthColor";
import type { SpectrometerConfig } from "../../physics/types";

interface ResolutionViewProps {
  config: SpectrometerConfig;
  onConfigChange: (next: SpectrometerConfig) => void;
}

const PHASE_G_MIN = 300;
const PHASE_G_MAX = 1000;
const PHASE_SLIT_MIN = 0.05;
const PHASE_SLIT_MAX = 0.6;

export function ResolutionView({ config, onConfigChange }: ResolutionViewProps) {
  const [doubletId, setDoubletId] = useState<string>("sodium-d");
  const [order, setOrder] = useState<number>(1);
  const [draggingPhase, setDraggingPhase] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phaseCanvasRef = useRef<HTMLCanvasElement>(null);

  const preset = DOUBLET_PRESETS.find((d) => d.id === doubletId) ?? DOUBLET_PRESETS[3];

  const analysis = useMemo(
    () => analyzeDoubletResolution(preset.lambda1Nm, preset.lambda2Nm, config, order),
    [preset, config, order]
  );

  const broadening = useMemo(
    () => computeBroadeningBreakdown((preset.lambda1Nm + preset.lambda2Nm) / 2, order, config),
    [preset, order, config]
  );

  const distanceComparison = useMemo(() => {
    const mid = (preset.lambda1Nm + preset.lambda2Nm) / 2;
    const shortL = computeBroadeningBreakdown(mid, order, { ...config, screenDistanceMm: 120 });
    const longL = computeBroadeningBreakdown(mid, order, { ...config, screenDistanceMm: 280 });
    return { shortL, longL };
  }, [preset, order, config]);

  // 1. Render zoomed doublet waveform & darkroom spectrum strip
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 290;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#060b14";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 54;
    const padR = 24;
    const stripTop = 18;
    const stripH = 50;
    const plotTop = 90;
    const plotH = 160;
    const plotW = cssW - padL - padR;

    const samples = analysis.samples;
    if (samples.length < 2) return;

    ctx.fillStyle = "#02050b";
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

    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = plotTop + (plotH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11.5px Inter, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText((1 - g * 0.25).toFixed(2), padL - 8, y + 4);
    }

    // Rayleigh 0.81 reference dashed guide line
    const rayleighY = plotTop + plotH * (1 - 0.81);
    ctx.strokeStyle = "rgba(52, 211, 153, 0.35)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, rayleighY);
    ctx.lineTo(padL + plotW, rayleighY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(52, 211, 153, 0.78)";
    ctx.font = "500 10.5px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("瑞利判据波谷线 (0.81)", padL + plotW - 6, rayleighY - 5);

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

    ctx.lineTo(padL + plotW, plotTop + plotH);
    ctx.lineTo(padL, plotTop + plotH);
    ctx.closePath();
    ctx.fillStyle = strokeCol.replace("rgb(", "rgba(").replace(")", ", 0.16)");
    ctx.fill();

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

    ctx.fillStyle = "#94a3b8";
    ctx.font = "11.5px Inter, sans-serif";
    for (let t = 0; t <= 4; t++) {
      const idx = Math.round((t / 4) * (samples.length - 1));
      const s = samples[idx];
      const x = padL + (t / 4) * plotW;
      const wlTxt = s.invertedWavelengthNm ? `${s.invertedWavelengthNm.toFixed(2)} nm` : "—";
      ctx.textAlign = t === 0 ? "left" : t === 4 ? "right" : "center";
      ctx.fillText(`${s.positionMm.toFixed(2)} mm (${wlTxt})`, x, plotTop + plotH + 22);
    }
  }, [analysis, preset]);

  // 2. Render interactive 2D Resolution Phase Map (groove density g vs slit width w_s)
  useEffect(() => {
    const canvas = phaseCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 220;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#060b14";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 62;
    const padR = 24;
    const padT = 18;
    const padB = 34;
    const plotW = cssW - padL - padR;
    const plotH = cssH - padT - padB;

    const midWl = (preset.lambda1Nm + preset.lambda2Nm) / 2;
    const deltaWl = Math.abs(preset.lambda2Nm - preset.lambda1Nm);

    const cols = 42;
    const rows = 22;
    const cellW = plotW / cols;
    const cellH = plotH / rows;

    for (let cx = 0; cx < cols; cx++) {
      const g = PHASE_G_MIN + ((cx + 0.5) / cols) * (PHASE_G_MAX - PHASE_G_MIN);
      for (let cy = 0; cy < rows; cy++) {
        // Top = narrow slit (0.05 mm), Bottom = wide slit (0.60 mm)
        const slit = PHASE_SLIT_MIN + ((cy + 0.5) / rows) * (PHASE_SLIT_MAX - PHASE_SLIT_MIN);
        const br = computeBroadeningBreakdown(midWl, order, {
          ...config,
          grooveDensityPerMm: g,
          slitWidthMm: slit
        });
        const ratio = br.totalFwhmNm / Math.max(1e-6, deltaWl);
        // ratio < 0.85 => cleanly resolved (emerald), 0.85..1.18 => marginal (amber), > 1.18 => unresolved (rose/slate)
        let color: string;
        if (br.linearDispersionMmPerNm <= 0) {
          color = "rgba(71, 85, 105, 0.35)";
        } else if (ratio < 0.85) {
          const strength = Math.max(0.32, Math.min(0.85, 1 - ratio * 0.55));
          color = `rgba(16, 185, 129, ${strength.toFixed(2)})`;
        } else if (ratio < 1.18) {
          color = "rgba(245, 158, 11, 0.55)";
        } else {
          const depth = Math.min(0.55, 0.18 + (ratio - 1.18) * 0.12);
          color = `rgba(225, 29, 72, ${depth.toFixed(2)})`;
        }
        ctx.fillStyle = color;
        ctx.fillRect(padL + cx * cellW, padT + cy * cellH, cellW + 0.6, cellH + 0.6);
      }
    }

    ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
    ctx.strokeRect(padL, padT, plotW, plotH);

    // Axis ticks
    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px Inter, sans-serif";
    [300, 500, 700, 900, 1000].forEach((g, idx, arr) => {
      const x = padL + ((g - PHASE_G_MIN) / (PHASE_G_MAX - PHASE_G_MIN)) * plotW;
      ctx.textAlign = idx === 0 ? "left" : idx === arr.length - 1 ? "right" : "center";
      ctx.fillText(`${g} 条/mm`, x, padT + plotH + 18);
    });

    [0.05, 0.2, 0.4, 0.6].forEach((s) => {
      const y = padT + ((s - PHASE_SLIT_MIN) / (PHASE_SLIT_MAX - PHASE_SLIT_MIN)) * plotH;
      ctx.textAlign = "right";
      ctx.fillText(`${s.toFixed(2)} mm`, padL - 8, y + 4);
    });

    // Current working point crosshair
    const clampedG = Math.max(PHASE_G_MIN, Math.min(PHASE_G_MAX, config.grooveDensityPerMm));
    const clampedSlit = Math.max(PHASE_SLIT_MIN, Math.min(PHASE_SLIT_MAX, config.slitWidthMm));
    const curX = padL + ((clampedG - PHASE_G_MIN) / (PHASE_G_MAX - PHASE_G_MIN)) * plotW;
    const curY = padT + ((clampedSlit - PHASE_SLIT_MIN) / (PHASE_SLIT_MAX - PHASE_SLIT_MIN)) * plotH;

    ctx.strokeStyle = "rgba(248, 250, 252, 0.72)";
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, padT + plotH);
    ctx.moveTo(padL, curY);
    ctx.lineTo(padL + plotW, curY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(curX, curY, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }, [preset, order, config]);

  const applyPhasePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 860;
    const y = ((e.clientY - rect.top) / rect.height) * 220;
    const padL = 62;
    const padR = 24;
    const padT = 18;
    const padB = 34;
    const plotW = 860 - padL - padR;
    const plotH = 220 - padT - padB;

    const fx = Math.max(0, Math.min(1, (x - padL) / plotW));
    const fy = Math.max(0, Math.min(1, (y - padT) / plotH));

    const nextG = Math.round((PHASE_G_MIN + fx * (PHASE_G_MAX - PHASE_G_MIN)) / 10) * 10;
    const nextSlit =
      Math.round((PHASE_SLIT_MIN + fy * (PHASE_SLIT_MAX - PHASE_SLIT_MIN)) * 100) / 100;
    onConfigChange({
      ...config,
      grooveDensityPerMm: nextG,
      slitWidthMm: nextSlit
    });
  };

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

  const handleExportPng = () => {
    exportReportCanvasPng(
      canvasRef.current,
      `report_resolution_${preset.id}.png`,
      `双谱线分辨能力仿真：${preset.name}（${analysis.statusLabel}）`,
      `g = ${config.grooveDensityPerMm} 条/mm，W = ${config.illuminatedWidthMm.toFixed(1)} mm，wₛ = ${config.slitWidthMm.toFixed(2)} mm，L = ${config.screenDistanceMm} mm，m = ${order}，波谷对比度 ${(analysis.dipContrast * 100).toFixed(1)}%`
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
            在二维分辨相图上拖动工作点，实时探索理论分辨本领 R = |m|N、入射狭缝宽度、屏距与像素采样对四组双谱线分离的影响。
          </p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={handleApplySodiumOptimal}>
            一键切至钠双线高分辨参数
          </button>
          <button type="button" className="btn" onClick={handleExportPng}>
            <CameraIcon />
            <span>导出报告图</span>
          </button>
          <button type="button" className="btn" onClick={handleExportResolutionCsv}>
            <DownloadIcon />
            <span>导出 CSV</span>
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
            <div className="preset-grid-2">
              {[1, 2].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`choice-btn ${order === m ? "active" : ""}`}
                  onClick={() => setOrder(m)}
                >
                  第 {m} 级（R × {m}）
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

        <div className="control-stack" style={{ gap: 18 }}>
          <div className="metrics-grid-4">
            <div className="metric-card">
              <span className="metric-label">实测分辨状态</span>
              <div style={{ marginTop: 2 }}>
                <span className={`pill ${statusPillClass}`}>{analysis.statusLabel}</span>
              </div>
              <span className="metric-sub">
                波谷对比度 {(analysis.dipContrast * 100).toFixed(1)}%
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
                  ? "光栅固有分辨本领达标"
                  : "固有分辨本领不足"}
              </span>
            </div>
            <div className="metric-card">
              <span className="metric-label">综合等效 FWHM</span>
              <strong className="metric-value">{analysis.effectiveFwhmNm.toFixed(3)} nm</strong>
              <span className="metric-sub">目标间隔 Δλ = {analysis.deltaLambdaNm.toFixed(1)} nm</span>
            </div>
            <div className="metric-card">
              <span className="metric-label">屏上与像素间隔</span>
              <strong className="metric-value">{analysis.spatialSeparationMm.toFixed(3)} mm</strong>
              <span className="metric-sub">跨越 {analysis.pixelSeparation.toFixed(1)} 像素</span>
            </div>
          </div>

          <section className="card" style={{ padding: 18 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <h3 className="card-title">
                双谱线局部放大光谱与实测轮廓（{preset.lambda1Nm} / {preset.lambda2Nm} nm）
              </h3>
              <span className="metric-sub">
                衍射 {broadening.diffractionFwhmNm.toFixed(3)} · 狭缝{" "}
                {broadening.slitFwhmNm.toFixed(3)} · 像素 {broadening.pixelFwhmNm.toFixed(3)} nm
              </span>
            </div>
            <div className="canvas-stage">
              <canvas ref={canvasRef} />
            </div>
          </section>

          <section className="card" style={{ padding: 18 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <div className="card-title-group">
                <h3 className="card-title">二维分辨相图（刻线密度 g × 狭缝宽度 wₛ）</h3>
                <span className="pill pill-interactive">点击或拖拽白点实时跨边界调参</span>
              </div>
              <div className="row-wrap" style={{ gap: 6 }}>
                <span className="pill pill-ok">绿区：可分辨</span>
                <span className="pill pill-warn">黄区：临界</span>
                <span className="pill pill-danger">红区：混叠</span>
              </div>
            </div>
            <div className="canvas-stage">
              <canvas
                ref={phaseCanvasRef}
                style={{ cursor: draggingPhase ? "grabbing" : "crosshair" }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDraggingPhase(true);
                  applyPhasePointer(e);
                }}
                onPointerMove={(e) => {
                  if (draggingPhase) applyPhasePointer(e);
                }}
                onPointerUp={(e) => {
                  if (draggingPhase) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                    setDraggingPhase(false);
                  }
                }}
                onPointerCancel={() => setDraggingPhase(false)}
              />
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
            <div className="two-col-grid">
              <div className="note-box">
                <strong>短屏距对照（L = 120 mm）</strong>
                <div>
                  理论 R = {Math.round(distanceComparison.shortL.theoreticalResolvingPower)} · 线色散{" "}
                  {distanceComparison.shortL.linearDispersionMmPerNm.toFixed(3)} mm/nm · 狭缝展宽{" "}
                  {distanceComparison.shortL.slitFwhmNm.toFixed(3)} nm
                </div>
              </div>
              <div className="note-box">
                <strong>长屏距对照（L = 280 mm）</strong>
                <div>
                  理论 R = {Math.round(distanceComparison.longL.theoreticalResolvingPower)}（完全不变）· 线色散{" "}
                  {distanceComparison.longL.linearDispersionMmPerNm.toFixed(3)} mm/nm（增大{" "}
                  {(
                    distanceComparison.longL.linearDispersionMmPerNm /
                    Math.max(1e-6, distanceComparison.shortL.linearDispersionMmPerNm)
                  ).toFixed(2)}
                  ×）
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
