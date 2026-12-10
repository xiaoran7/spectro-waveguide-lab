import { useEffect, useMemo, useRef, useState } from "react";
import { HelpTip } from "../../components/HelpTip";
import { DownloadIcon } from "../../components/LabIcons";
import { SliderControl } from "../../components/SliderControl";
import { downloadCsv } from "../../physics/validation";
import { wavelengthToCss, wavelengthToRgb } from "../../physics/wavelengthColor";
import {
  computeRgbFovWindows,
  computeWaveguideCoupling,
  optimalWaveguidePeriodNm,
  simulateRainbowEffect,
  type WaveguideLightPreset
} from "../../physics/waveguide";
import type { WaveguideConfig } from "../../physics/types";

const SUBSTRATE_MATERIALS = [
  { label: "BK7 玻璃 (1.52)", n: 1.52 },
  { label: "高折玻璃 (1.80)", n: 1.8 },
  { label: "铌酸锂 (2.20)", n: 2.2 },
  { label: "碳化硅 SiC (2.60)", n: 2.6 }
] as const;

export function WaveguideView() {
  const [wgConfig, setWgConfig] = useState<WaveguideConfig>({
    gratingPeriodNm: 420,
    substrateRefractiveIndex: 1.8,
    substrateThicknessMm: 0.75,
    propagationLengthMm: 22,
    incidentAngleDeg: 0,
    order: 1,
    multiLayerMode: false
  });
  const [lightPreset, setLightPreset] = useState<WaveguideLightPreset>("broadband-led");

  const slabCanvasRef = useRef<HTMLCanvasElement>(null);
  const rainbowCanvasRef = useRef<HTMLCanvasElement>(null);

  const rgbRays = useMemo(
    () => [
      { label: "蓝光 B", wl: 450, res: computeWaveguideCoupling(450, wgConfig) },
      { label: "绿光 G", wl: 532, res: computeWaveguideCoupling(532, wgConfig) },
      { label: "红光 R", wl: 635, res: computeWaveguideCoupling(635, wgConfig) }
    ],
    [wgConfig]
  );

  const fovWindows = useMemo(() => computeRgbFovWindows(wgConfig), [wgConfig]);
  const rainbow = useMemo(
    () => simulateRainbowEffect(lightPreset, wgConfig),
    [lightPreset, wgConfig]
  );

  const criticalAngleDeg = (Math.asin(1 / wgConfig.substrateRefractiveIndex) * 180) / Math.PI;

  // 1. Draw AR Glass Waveguide Slab & TIR Zigzag Ray Tracing
  useEffect(() => {
    const canvas = slabCanvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 295;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#080d18";
    ctx.fillRect(0, 0, cssW, cssH);

    // Geometry mapping
    const slabLeft = 110;
    const slabRight = 760;
    const slabW = slabRight - slabLeft;
    const slabTop = 104;
    // Visual amplification of thickness so bounces are crisp and unmistakable
    const slabH = Math.round(54 + wgConfig.substrateThicknessMm * 32);
    const slabBottom = slabTop + slabH;

    // Glass waveguide substrate
    const glassGrad = ctx.createLinearGradient(0, slabTop, 0, slabBottom);
    glassGrad.addColorStop(0, "rgba(125, 211, 252, 0.16)");
    glassGrad.addColorStop(0.5, "rgba(56, 189, 248, 0.08)");
    glassGrad.addColorStop(1, "rgba(125, 211, 252, 0.16)");
    ctx.fillStyle = glassGrad;
    ctx.fillRect(slabLeft, slabTop, slabW, slabH);

    ctx.strokeStyle = "rgba(186, 230, 253, 0.65)";
    ctx.lineWidth = 1.6;
    ctx.strokeRect(slabLeft, slabTop, slabW, slabH);

    // Surface Relief Grating (SRG) micro-teeth at in-coupler & out-coupler
    const drawGratingTeeth = (xStart: number, width: number, yPos: number) => {
      ctx.strokeStyle = "#a5b4fc";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let x = xStart; x < xStart + width; x += 6) {
        ctx.moveTo(x, yPos);
        ctx.lineTo(x + 3, yPos - 6);
        ctx.lineTo(x + 6, yPos);
      }
      ctx.stroke();
    };
    drawGratingTeeth(slabLeft + 18, 56, slabTop);
    drawGratingTeeth(slabRight - 94, 72, slabBottom + 6);

    // Incident micro-display beam hitting in-coupler center
    const inX = slabLeft + 46;
    const incRad = (wgConfig.incidentAngleDeg * Math.PI) / 180;
    const srcLen = 70;
    const srcX = inX - srcLen * Math.sin(incRad);
    const srcY = slabTop - srcLen * Math.cos(incRad);

    ctx.strokeStyle = "rgba(241, 245, 249, 0.9)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(srcX, srcY);
    ctx.lineTo(inX, slabTop);
    ctx.stroke();

    // Normal dashed reference line at in-coupler
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(inX, slabTop - 42);
    ctx.lineTo(inX, slabBottom + 28);
    ctx.stroke();
    ctx.setLineDash([]);

    // Map waveguide mm coordinates to canvas pixels
    const propW = slabRight - 58 - inX;
    const mapX = (xMm: number) => inX + (xMm / wgConfig.propagationLengthMm) * propW;
    const mapY = (yMm: number) => slabTop + (yMm / wgConfig.substrateThicknessMm) * slabH;

    // Optional subtle layer dividers in 3-layer RGB waveguide architecture
    if (wgConfig.multiLayerMode) {
      ctx.strokeStyle = "rgba(186, 230, 253, 0.25)";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      for (const frac of [1 / 3, 2 / 3]) {
        const ly = slabTop + slabH * frac;
        ctx.beginPath();
        ctx.moveTo(slabLeft, ly);
        ctx.lineTo(slabRight, ly);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Trace B, G, R rays inside waveguide (slight vertical layer offset in 3-layer mode so RGB stay distinct)
    rgbRays.forEach((ray, rayIdx) => {
      const col = wavelengthToCss(ray.wl, 0.92);
      if (ray.res.status === "evanescent" || ray.res.rayPoints.length < 2) {
        return;
      }
      const layerShiftPx = wgConfig.multiLayerMode ? (rayIdx - 1) * 3.5 : 0;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.0;
      ctx.setLineDash(ray.res.trappedByTir ? [] : [6, 5]);
      ctx.beginPath();
      ray.res.rayPoints.forEach((pt, idx) => {
        const cx = mapX(pt.xMm);
        const cy = mapY(pt.yMm) + layerShiftPx;
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      if (!ray.res.trappedByTir) {
        // Draw leaked continuation below slab
        const last = ray.res.rayPoints[ray.res.rayPoints.length - 1];
        const lx = mapX(last.xMm);
        const ly = mapY(last.yMm);
        ctx.strokeStyle = wavelengthToCss(ray.wl, 0.45);
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx + 24, ly + 42);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // Out-coupled ray exiting toward eye at bottom-right
        const last = ray.res.rayPoints[ray.res.rayPoints.length - 1];
        const ox = mapX(last.xMm) + layerShiftPx;
        const oy = slabBottom;
        const outAngleRad = (wgConfig.incidentAngleDeg * Math.PI) / 180;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(ox + 56 * Math.sin(outAngleRad), oy + 56 * Math.cos(outAngleRad));
        ctx.stroke();
      }
    });

    // Eye schematic under out-coupler
    const eyeX = slabRight - 58;
    const eyeY = slabBottom + 66;
    ctx.strokeStyle = "rgba(226, 232, 240, 0.6)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, 16, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(eyeX, eyeY - 4, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Annotations
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "12px Inter, HarmonyOS Sans SC, Microsoft YaHei UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("微显示器入射光 (θᵢ)", Math.max(16, srcX - 58), Math.max(22, srcY - 8));
    ctx.fillText("耦入光栅 (SRG)", slabLeft + 14, slabTop - 12);
    ctx.fillText(
      `高折波导镜片 (n₂ = ${wgConfig.substrateRefractiveIndex.toFixed(2)}, 临界角 θc = ${criticalAngleDeg.toFixed(1)}°)`,
      slabLeft + 180,
      slabTop - 12
    );
    ctx.fillText("耦出光栅 → 人眼瞳孔", slabRight - 145, slabBottom + 32);
    if (wgConfig.multiLayerMode) {
      ctx.fillStyle = "#34d399";
      ctx.fillText("当前模式：三层 R/G/B 独立最优周期分色波导", slabLeft + 14, cssH - 14);
    } else {
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(`当前模式：单层统一周期波导 (d = ${wgConfig.gratingPeriodNm} nm)`, slabLeft + 14, cssH - 14);
    }
  }, [wgConfig, rgbRays, criticalAngleDeg]);

  // 2. Draw Rainbow Dispersion Distribution at Out-Coupler
  useEffect(() => {
    const canvas = rainbowCanvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 190;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#080d18";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 52;
    const padR = 24;
    const stripTop = 22;
    const stripH = 54;
    const plotTop = 92;
    const plotH = 62;
    const plotW = cssW - padL - padR;

    const minDeg = -45;
    const maxDeg = 45;
    const degToX = (deg: number) => padL + ((deg - minDeg) / (maxDeg - minDeg)) * plotW;

    // Darkroom eye-box rainbow strip
    ctx.fillStyle = "#03060d";
    ctx.fillRect(padL, stripTop, plotW, stripH);

    for (const s of rainbow.samples) {
      if (s.outAngleDeg === null || !s.trapped || s.intensity < 0.03) {
        continue;
      }
      if (s.outAngleDeg < minDeg || s.outAngleDeg > maxDeg) {
        continue;
      }
      const x = degToX(s.outAngleDeg);
      const { r, g, b } = wavelengthToRgb(s.wavelengthNm, Math.min(1, s.intensity));
      ctx.fillStyle = `rgba(${r},${g},${b},0.85)`;
      ctx.fillRect(x - 3, stripTop + 2, 6, stripH - 4);
    }
    ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
    ctx.strokeRect(padL, stripTop, plotW, stripH);

    // Intensity bars over out-coupling angle
    for (const s of rainbow.samples) {
      if (s.outAngleDeg === null || !s.trapped || s.intensity < 0.02) {
        continue;
      }
      if (s.outAngleDeg < minDeg || s.outAngleDeg > maxDeg) {
        continue;
      }
      const x = degToX(s.outAngleDeg);
      const h = Math.min(1, s.intensity) * plotH;
      ctx.strokeStyle = wavelengthToCss(s.wavelengthNm, 0.9);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x, plotTop + plotH);
      ctx.lineTo(x, plotTop + plotH - h);
      ctx.stroke();
    }

    // Angle ticks
    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px Inter, sans-serif";
    ctx.textAlign = "center";
    for (const deg of [-40, -20, 0, 20, 40]) {
      const x = degToX(deg);
      ctx.fillText(`${deg > 0 ? `+${deg}` : deg}°`, x, plotTop + plotH + 20);
    }
  }, [rainbow]);

  const handleApplyOptimalGreenPeriod = () => {
    const opt = Math.round(optimalWaveguidePeriodNm(532, wgConfig.substrateRefractiveIndex));
    setWgConfig({ ...wgConfig, gratingPeriodNm: opt, multiLayerMode: false });
  };

  const handleExportWaveguideCsv = () => {
    downloadCsv(
      `ar_waveguide_n${wgConfig.substrateRefractiveIndex}_d${wgConfig.gratingPeriodNm}.csv`,
      ["wavelength_nm", "period_nm", "status", "tir_angle_deg", "critical_angle_deg", "bounces", "bounce_step_mm"],
      rgbRays.map((r) => [
        r.wl,
        r.res.periodUsedNm.toFixed(1),
        r.res.status,
        r.res.thetaDeg !== null ? r.res.thetaDeg.toFixed(3) : "",
        r.res.criticalAngleDeg.toFixed(3),
        r.res.bounceCount,
        r.res.bounceStepMm !== null ? r.res.bounceStepMm.toFixed(3) : ""
      ])
    );
  };

  return (
    <div className="page-wrap">
      <div className="page-header">
        <div>
          <h2 className="page-title">AR 智能眼镜衍射光波导镜片实验室</h2>
          <p className="page-lead">
            将光栅方程推广至介质斜入射耦合 n₂ sinθₘ − n₁ sinθᵢ = mλ/d，实时仿真镜片内全内反射（TIR）导通、RGB 视场角窗口与彩虹效应抑制。
          </p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={handleApplyOptimalGreenPeriod}>
            计算当前折射率绿光最优周期
          </button>
          <button type="button" className="btn" onClick={handleExportWaveguideCsv}>
            <DownloadIcon />
            <span>导出波导仿真 CSV</span>
          </button>
        </div>
      </div>

      <div className="workspace-grid">
        <section className="card control-stack">
          <div className="card-header" style={{ marginBottom: 4 }}>
            <div className="card-title-group">
              <h3 className="card-title">光波导镜片参数</h3>
              <HelpTip
                title="全内反射双边导通条件"
                body="进入折射率 n₂ 镜片的光线需满足 1/n₂ < |sinθₘ| < 1 才能被锁在镜片内反复全内反射；小于等于 1/n₂ 会透射漏光，大于等于 1 则衍射截止。"
              />
            </div>
          </div>

          <div className="field-group">
            <span className="field-label-row">镜片架构切换</span>
            <div className="segmented">
              <button
                type="button"
                className={`seg-btn ${!wgConfig.multiLayerMode ? "active" : ""}`}
                onClick={() => setWgConfig({ ...wgConfig, multiLayerMode: false })}
              >
                单层固定周期
              </button>
              <button
                type="button"
                className={`seg-btn ${wgConfig.multiLayerMode ? "active" : ""}`}
                onClick={() => setWgConfig({ ...wgConfig, multiLayerMode: true })}
              >
                三层 R/G/B 分色波导
              </button>
            </div>
          </div>

          <div className="field-group">
            <span className="field-label-row">常用镜片基底折射率预设</span>
            <div className="row-wrap">
              {SUBSTRATE_MATERIALS.map((mat) => (
                <button
                  key={mat.label}
                  type="button"
                  className={`seg-btn ${Math.abs(wgConfig.substrateRefractiveIndex - mat.n) < 0.02 ? "active" : ""}`}
                  style={{ border: "1px solid var(--border-subtle)", fontSize: 12.5, padding: "0 10px" }}
                  onClick={() =>
                    setWgConfig({ ...wgConfig, substrateRefractiveIndex: mat.n })
                  }
                >
                  {mat.label}
                </button>
              ))}
            </div>
          </div>

          <SliderControl
            label="波导基底折射率 n₂"
            value={wgConfig.substrateRefractiveIndex}
            min={1.45}
            max={2.65}
            step={0.02}
            formatValue={(v) => v.toFixed(2)}
            helpTitle="高折射率与视场角 (FOV)"
            helpBody="n₂ 越大，临界角 θc = arcsin(1/n₂) 越小，允许全内反射的角度窗口越宽，AR 眼镜视场角 (FOV) 随之显著扩大。"
            onChange={(v) => setWgConfig({ ...wgConfig, substrateRefractiveIndex: v })}
          />

          <SliderControl
            label={wgConfig.multiLayerMode ? "基准光栅周期（三层模式自动匹配）" : "表面浮雕光栅周期 d"}
            value={wgConfig.gratingPeriodNm}
            min={300}
            max={560}
            step={5}
            unit="nm"
            onChange={(v) => setWgConfig({ ...wgConfig, gratingPeriodNm: v })}
          />

          <SliderControl
            label="入射视场角 θᵢ"
            value={wgConfig.incidentAngleDeg}
            min={-35}
            max={35}
            step={1}
            formatValue={(v) => `${v > 0 ? `+${v}` : v}°`}
            onChange={(v) => setWgConfig({ ...wgConfig, incidentAngleDeg: v })}
          />

          <SliderControl
            label="镜片厚度 t"
            value={wgConfig.substrateThicknessMm}
            min={0.4}
            max={1.5}
            step={0.05}
            formatValue={(v) => `${v.toFixed(2)} mm`}
            onChange={(v) => setWgConfig({ ...wgConfig, substrateThicknessMm: v })}
          />

          <div className="field-group">
            <span className="field-label-row">彩虹效应测试光源</span>
            <div className="segmented">
              <button
                type="button"
                className={`seg-btn ${lightPreset === "broadband-led" ? "active" : ""}`}
                onClick={() => setLightPreset("broadband-led")}
              >
                宽带白光 LED
              </button>
              <button
                type="button"
                className={`seg-btn ${lightPreset === "micro-oled" ? "active" : ""}`}
                onClick={() => setLightPreset("micro-oled")}
              >
                Micro-OLED
              </button>
              <button
                type="button"
                className={`seg-btn ${lightPreset === "rgb-laser" ? "active" : ""}`}
                onClick={() => setLightPreset("rgb-laser")}
              >
                窄带 RGB 激光
              </button>
            </div>
          </div>

          <div className="note-box">
            <strong>彩虹效应分析：</strong>
            {rainbow.summary}
          </div>
        </section>

        <div className="control-stack" style={{ gap: 20 }}>
          <div className="metrics-grid">
            <div className="metric-card">
              <span className="metric-label">全内反射临界角 θc</span>
              <strong className="metric-value">{criticalAngleDeg.toFixed(2)}°</strong>
              <span className="metric-sub">sinθc = 1/n₂ = {(1 / wgConfig.substrateRefractiveIndex).toFixed(3)}</span>
            </div>
            <div className="metric-card">
              <span className="metric-label">RGB 全彩公共 FOV</span>
              <strong className="metric-value">{fovWindows.commonFovDeg.toFixed(1)}°</strong>
              <span className="metric-sub">
                {fovWindows.commonMinDeg !== null && fovWindows.commonMaxDeg !== null
                  ? `[${fovWindows.commonMinDeg.toFixed(1)}°, ${fovWindows.commonMaxDeg.toFixed(1)}°]`
                  : "当前参数无三色公共窗口"}
              </span>
            </div>
            <div className="metric-card">
              <span className="metric-label">耦出彩虹色散展宽角</span>
              <strong className="metric-value">{rainbow.angularSpreadDeg.toFixed(1)}°</strong>
              <span className="metric-sub">越小代表画面色边/彩虹纹越轻</span>
            </div>
            <div className="metric-card">
              <span className="metric-label">当前视角导通状态</span>
              <div className="row-wrap" style={{ gap: 6, marginTop: 2 }}>
                {rgbRays.map((r) => (
                  <span
                    key={r.wl}
                    className={`pill ${
                      r.res.trappedByTir
                        ? "pill-ok"
                        : r.res.status === "leaked"
                          ? "pill-warn"
                          : "pill-danger"
                    }`}
                    style={{ padding: "2px 8px", fontSize: 12 }}
                  >
                    {r.label.slice(0, 1)}:{" "}
                    {r.res.trappedByTir ? `${r.res.thetaDeg?.toFixed(0)}°` : r.res.status === "leaked" ? "漏光" : "截止"}
                  </span>
                ))}
              </div>
              <span className="metric-sub">绿光弹跳 {rgbRays[1].res.bounceCount} 次</span>
            </div>
          </div>

          <section className="card" style={{ padding: 18 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <h3 className="card-title">衍射光波导镜片二维全内反射（TIR）光路追踪</h3>
              <span className="metric-sub">
                实线：全内反射导通 · 虚线：未达临界角透射漏出
              </span>
            </div>
            <div className="canvas-stage">
              <canvas ref={slabCanvasRef} />
            </div>
          </section>

          <section className="card">
            <div className="card-header" style={{ marginBottom: 14 }}>
              <h3 className="card-title">RGB 三色可导通视场角（FOV）窗口对比（−45° 至 +45°）</h3>
              <span className="pill pill-brand">公共全彩视场：{fovWindows.commonFovDeg.toFixed(1)}°</span>
            </div>
            <div className="control-stack" style={{ gap: 12 }}>
              {fovWindows.channels.map((ch) => {
                const leftPct =
                  ch.minAngleDeg !== null ? ((ch.minAngleDeg + 45) / 90) * 100 : 0;
                const widthPct =
                  ch.minAngleDeg !== null && ch.maxAngleDeg !== null
                    ? Math.max(0, ((ch.maxAngleDeg - ch.minAngleDeg) / 90) * 100)
                    : 0;
                const clampedLeft = Math.max(0, Math.min(100, leftPct));
                const clampedWidth = Math.max(0, Math.min(100 - clampedLeft, widthPct));
                return (
                  <div key={ch.wavelengthNm} className="field-group" style={{ gap: 5 }}>
                    <div className="field-label-row" style={{ fontSize: 13.5 }}>
                      <span>{ch.label}</span>
                      <span className="metric-sub">
                        {ch.minAngleDeg !== null && ch.maxAngleDeg !== null
                          ? `${ch.minAngleDeg.toFixed(1)}° ~ ${ch.maxAngleDeg.toFixed(1)}°（宽 ${ch.fovSpanDeg.toFixed(1)}°）`
                          : "当前周期无导通角度"}
                      </span>
                    </div>
                    <div
                      className="progress-bar-track"
                      style={{ position: "relative", height: 14 }}
                    >
                      <div
                        style={{
                          position: "absolute",
                          left: `${clampedLeft}%`,
                          width: `${clampedWidth}%`,
                          top: 0,
                          bottom: 0,
                          borderRadius: 999,
                          background: wavelengthToCss(ch.wavelengthNm, 0.9)
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card" style={{ padding: 18 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <h3 className="card-title">耦出端色散与彩虹效应（Rainbow Effect）角分布</h3>
              <span className="metric-sub">横轴为相对出射色散角（°），谱线越集中彩虹纹越弱</span>
            </div>
            <div className="canvas-stage">
              <canvas ref={rainbowCanvasRef} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
