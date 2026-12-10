import { useEffect, useMemo, useRef, useState } from "react";
import { HelpTip } from "../../components/HelpTip";
import { CameraIcon, DownloadIcon } from "../../components/LabIcons";
import { SliderControl } from "../../components/SliderControl";
import { downloadCsv, exportReportCanvasPng } from "../../physics/validation";
import { wavelengthToCss, wavelengthToRgb } from "../../physics/wavelengthColor";
import {
  computeEyeBoxHudMetrics,
  computeRgbFovWindows,
  computeWaveguideCoupling,
  optimalWaveguidePeriodNm,
  simulateRainbowEffect,
  type WaveguideLightPreset
} from "../../physics/waveguide";
import type { WaveguideConfig } from "../../physics/types";
import { EyeBoxHudCanvas } from "./EyeBoxHudCanvas";

interface WaveguideViewProps {
  motionEnabled: boolean;
}

const SUBSTRATE_MATERIALS = [
  { label: "BK7 玻璃 (1.52)", n: 1.52 },
  { label: "高折玻璃 (1.80)", n: 1.8 },
  { label: "铌酸锂 (2.20)", n: 2.2 },
  { label: "碳化硅 SiC (2.60)", n: 2.6 }
] as const;

const SLAB_W = 860;
const SLAB_H = 305;
const SLAB_LEFT = 110;
const SLAB_RIGHT = 764;
const SLAB_TOP = 104;
const IN_COUPLER_X = SLAB_LEFT + 48;

export function WaveguideView({ motionEnabled }: WaveguideViewProps) {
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
  const [draggingAngle, setDraggingAngle] = useState(false);
  const [hoverAngleKnob, setHoverAngleKnob] = useState(false);
  const phaseRef = useRef(0);

  const slabCanvasRef = useRef<HTMLCanvasElement>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement>(null);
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
  const hudMetrics = useMemo(
    () => computeEyeBoxHudMetrics(wgConfig, lightPreset),
    [wgConfig, lightPreset]
  );

  const criticalAngleDeg = (Math.asin(1 / wgConfig.substrateRefractiveIndex) * 180) / Math.PI;

  // Interactive angle drag handle on waveguide canvas
  const knobPos = useMemo(() => {
    const rad = (wgConfig.incidentAngleDeg * Math.PI) / 180;
    const len = 72;
    return {
      x: IN_COUPLER_X - len * Math.sin(rad),
      y: SLAB_TOP - len * Math.cos(rad)
    };
  }, [wgConfig.incidentAngleDeg]);

  const toSlabCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * SLAB_W,
      y: ((e.clientY - rect.top) / rect.height) * SLAB_H
    };
  };

  const updateAngleFromPointer = (x: number, y: number) => {
    const dx = IN_COUPLER_X - x;
    const dy = Math.max(16, SLAB_TOP - y);
    const deg = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
    const clamped = Math.max(-35, Math.min(35, deg));
    setWgConfig((prev) => (prev.incidentAngleDeg === clamped ? prev : { ...prev, incidentAngleDeg: clamped }));
  };

  // 1. Draw AR Glass Waveguide Slab, TIR Zigzag Rays & EPE Multi-Point Out-Coupling
  useEffect(() => {
    const canvas = slabCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animate = motionEnabled && !prefersReduced;
    let rafId = 0;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== SLAB_W * dpr || canvas.height !== SLAB_H * dpr) {
        canvas.width = SLAB_W * dpr;
        canvas.height = SLAB_H * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.fillStyle = "#060b14";
      ctx.fillRect(0, 0, SLAB_W, SLAB_H);

      const slabW = SLAB_RIGHT - SLAB_LEFT;
      const slabH = Math.round(56 + wgConfig.substrateThicknessMm * 32);
      const slabBottom = SLAB_TOP + slabH;

      // Glass waveguide substrate
      const glassGrad = ctx.createLinearGradient(0, SLAB_TOP, 0, slabBottom);
      glassGrad.addColorStop(0, "rgba(125, 211, 252, 0.17)");
      glassGrad.addColorStop(0.5, "rgba(56, 189, 248, 0.06)");
      glassGrad.addColorStop(1, "rgba(125, 211, 252, 0.17)");
      ctx.fillStyle = glassGrad;
      ctx.fillRect(SLAB_LEFT, SLAB_TOP, slabW, slabH);

      ctx.strokeStyle = "rgba(186, 230, 253, 0.65)";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(SLAB_LEFT, SLAB_TOP, slabW, slabH);

      // Optional 3-layer glass dividers
      if (wgConfig.multiLayerMode) {
        ctx.strokeStyle = "rgba(186, 230, 253, 0.28)";
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        for (const frac of [1 / 3, 2 / 3]) {
          const ly = SLAB_TOP + slabH * frac;
          ctx.beginPath();
          ctx.moveTo(SLAB_LEFT, ly);
          ctx.lineTo(SLAB_RIGHT, ly);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      // Surface Relief Grating (SRG) micro-teeth at in-coupler & EPE out-coupler zone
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
      drawGratingTeeth(SLAB_LEFT + 20, 56, SLAB_TOP);
      const outZoneStart = SLAB_RIGHT - 154;
      drawGratingTeeth(outZoneStart, 134, slabBottom + 6);

      // Incident micro-display beam + draggable FOV angle handle
      const incActive = draggingAngle || hoverAngleKnob;
      ctx.strokeStyle = incActive ? "#7dd3fc" : "rgba(241, 245, 249, 0.9)";
      ctx.lineWidth = incActive ? 3.0 : 2.4;
      ctx.beginPath();
      ctx.moveTo(knobPos.x, knobPos.y);
      ctx.lineTo(IN_COUPLER_X, SLAB_TOP);
      ctx.stroke();

      // Draggable circular handle knob
      ctx.fillStyle = incActive ? "#38bdf8" : "#1e293b";
      ctx.strokeStyle = "#7dd3fc";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(knobPos.x, knobPos.y, incActive ? 9 : 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Normal dashed reference line
      ctx.strokeStyle = "rgba(148, 163, 184, 0.32)";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(IN_COUPLER_X, SLAB_TOP - 54);
      ctx.lineTo(IN_COUPLER_X, slabBottom + 24);
      ctx.stroke();
      ctx.setLineDash([]);

      const propW = SLAB_RIGHT - 34 - IN_COUPLER_X;
      const mapX = (xMm: number) => IN_COUPLER_X + (xMm / wgConfig.propagationLengthMm) * propW;
      const mapY = (yMm: number) => SLAB_TOP + (yMm / wgConfig.substrateThicknessMm) * slabH;

      // Trace RGB internal rays + animated photons + EPE multi-point out-coupling beams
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
          // Animated energy pulse gliding along zigzag path
          if (animate && ray.res.rayPoints.length >= 2) {
            const pts = ray.res.rayPoints;
            const totalSegs = pts.length - 1;
            const u = ((phaseRef.current + rayIdx * 0.17) % 1) * totalSegs;
            const segIdx = Math.min(totalSegs - 1, Math.floor(u));
            const frac = u - segIdx;
            const px = mapX(pts[segIdx].xMm + (pts[segIdx + 1].xMm - pts[segIdx].xMm) * frac);
            const py =
              mapY(pts[segIdx].yMm + (pts[segIdx + 1].yMm - pts[segIdx].yMm) * frac) + layerShiftPx;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(px, py, 3.0, 0, Math.PI * 2);
            ctx.fill();
          }

          // Exit Pupil Expansion (EPE): every bounce hitting bottom inside out-coupler emits a beam to eye
          const outRad = (wgConfig.incidentAngleDeg * Math.PI) / 180;
          const epePoints = ray.res.rayPoints.filter(
            (pt) => Math.abs(pt.yMm - wgConfig.substrateThicknessMm) < 1e-3 && mapX(pt.xMm) >= outZoneStart
          );
          const emitters = epePoints.length > 0 ? epePoints : [ray.res.rayPoints[ray.res.rayPoints.length - 1]];
          emitters.forEach((pt, eIdx) => {
            const ox = mapX(pt.xMm) + layerShiftPx;
            const oy = slabBottom;
            ctx.strokeStyle = wavelengthToCss(ray.wl, Math.max(0.45, 0.92 - eIdx * 0.18));
            ctx.lineWidth = 1.9;
            ctx.beginPath();
            ctx.moveTo(ox, oy);
            ctx.lineTo(ox + 54 * Math.sin(outRad), oy + 54 * Math.cos(outRad));
            ctx.stroke();
          });
        }
      });

      // Human eye pupil & eye-box indicator under EPE out-coupler
      const eyeX = outZoneStart + 68;
      const eyeY = slabBottom + 66;
      ctx.strokeStyle = "rgba(226, 232, 240, 0.65)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 17, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(eyeX, eyeY - 4, 4.8, 0, Math.PI * 2);
      ctx.fill();

      // Labels
      ctx.fillStyle = incActive ? "#7dd3fc" : "#cbd5e1";
      ctx.font = '500 12px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.textAlign = "left";
      ctx.fillText(
        `拖动旋转入射角 θᵢ = ${wgConfig.incidentAngleDeg > 0 ? `+${wgConfig.incidentAngleDeg}` : wgConfig.incidentAngleDeg}°`,
        Math.max(16, knobPos.x - 54),
        Math.max(20, knobPos.y - 14)
      );
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText("耦入光栅 (SRG)", SLAB_LEFT + 14, SLAB_TOP - 12);
      ctx.fillText(
        `波导镜片 (n₂ = ${wgConfig.substrateRefractiveIndex.toFixed(2)}, 临界角 θc = ${criticalAngleDeg.toFixed(1)}°)`,
        SLAB_LEFT + 178,
        SLAB_TOP - 12
      );
      ctx.fillText("扩瞳耦出区 (EPE) → 人眼眼盒", outZoneStart - 10, slabBottom + 28);
      ctx.fillStyle = wgConfig.multiLayerMode ? "#34d399" : "#94a3b8";
      ctx.fillText(
        wgConfig.multiLayerMode
          ? "三层 R/G/B 独立最优周期分色波导"
          : `单层统一周期波导 (d = ${wgConfig.gratingPeriodNm} nm)`,
        SLAB_LEFT + 14,
        SLAB_H - 14
      );

      if (animate) {
        phaseRef.current = (phaseRef.current + 0.0055) % 1;
        rafId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [wgConfig, rgbRays, criticalAngleDeg, motionEnabled, draggingAngle, hoverAngleKnob, knobPos]);

  // 2. Rainbow angular dispersion chart
  useEffect(() => {
    const canvas = rainbowCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 540;
    const cssH = 195;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#060b14";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 24;
    const padR = 24;
    const stripTop = 18;
    const stripH = 52;
    const plotTop = 86;
    const plotH = 68;
    const plotW = cssW - padL - padR;

    const minDeg = -45;
    const maxDeg = 45;
    const degToX = (deg: number) => padL + ((deg - minDeg) / (maxDeg - minDeg)) * plotW;

    ctx.fillStyle = "#02050b";
    ctx.fillRect(padL, stripTop, plotW, stripH);

    for (const s of rainbow.samples) {
      if (s.outAngleDeg === null || !s.trapped || s.intensity < 0.03) continue;
      if (s.outAngleDeg < minDeg || s.outAngleDeg > maxDeg) continue;
      const x = degToX(s.outAngleDeg);
      const { r, g, b } = wavelengthToRgb(s.wavelengthNm, Math.min(1, s.intensity));
      ctx.fillStyle = `rgba(${r},${g},${b},0.85)`;
      ctx.fillRect(x - 3, stripTop + 2, 6, stripH - 4);
    }
    ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
    ctx.strokeRect(padL, stripTop, plotW, stripH);

    for (const s of rainbow.samples) {
      if (s.outAngleDeg === null || !s.trapped || s.intensity < 0.02) continue;
      if (s.outAngleDeg < minDeg || s.outAngleDeg > maxDeg) continue;
      const x = degToX(s.outAngleDeg);
      const h = Math.min(1, s.intensity) * plotH;
      ctx.strokeStyle = wavelengthToCss(s.wavelengthNm, 0.9);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x, plotTop + plotH);
      ctx.lineTo(x, plotTop + plotH - h);
      ctx.stroke();
    }

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "500 12.5px Inter, sans-serif";
    [-40, -20, 0, 20, 40].forEach((deg, i, arr) => {
      const x = degToX(deg);
      ctx.textAlign = i === 0 ? "left" : i === arr.length - 1 ? "right" : "center";
      ctx.fillText(`${deg > 0 ? `+${deg}` : deg}°`, x, plotTop + plotH + 22);
    });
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

  const handleExportWaveguidePng = () => {
    exportReportCanvasPng(
      slabCanvasRef.current,
      `report_ar_waveguide_n${wgConfig.substrateRefractiveIndex}.png`,
      `AR 衍射光波导全内反射光路：${wgConfig.multiLayerMode ? "三层分色架构" : "单层周期架构"}`,
      `n₂ = ${wgConfig.substrateRefractiveIndex.toFixed(2)}，θc = ${criticalAngleDeg.toFixed(1)}°，d = ${wgConfig.gratingPeriodNm} nm，θᵢ = ${wgConfig.incidentAngleDeg}°，RGB 公共 FOV = ${fovWindows.commonFovDeg.toFixed(1)}°`
    );
  };

  return (
    <div className="page-wrap">
      <div className="page-header">
        <div>
          <h2 className="page-title">AR 智能眼镜衍射光波导镜片实验室</h2>
          <p className="page-lead">
            基于介质斜入射光栅方程 n₂ sinθₘ − n₁ sinθᵢ = mλ/d 与全内反射条件，联动镜片内部光路追踪、RGB 视场角窗口与第一人称人眼 HUD 实景预览。
          </p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={handleApplyOptimalGreenPeriod}>
            匹配当前折射率绿光最优周期
          </button>
          <button type="button" className="btn" onClick={handleExportWaveguidePng}>
            <CameraIcon />
            <span>导出光路报告图</span>
          </button>
          <button type="button" className="btn" onClick={handleExportWaveguideCsv}>
            <DownloadIcon />
            <span>导出 CSV</span>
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
            <span className="field-label-row">镜片波导架构</span>
            <div className="preset-grid-2">
              <button
                type="button"
                className={`choice-btn ${!wgConfig.multiLayerMode ? "active" : ""}`}
                onClick={() => setWgConfig({ ...wgConfig, multiLayerMode: false })}
              >
                单层固定周期
              </button>
              <button
                type="button"
                className={`choice-btn ${wgConfig.multiLayerMode ? "active" : ""}`}
                onClick={() => setWgConfig({ ...wgConfig, multiLayerMode: true })}
              >
                三层 R/G/B 分色
              </button>
            </div>
          </div>

          <div className="field-group">
            <span className="field-label-row">镜片基底材料折射率</span>
            <div className="preset-grid-2">
              {SUBSTRATE_MATERIALS.map((mat) => (
                <button
                  key={mat.label}
                  type="button"
                  className={`choice-btn ${Math.abs(wgConfig.substrateRefractiveIndex - mat.n) < 0.02 ? "active" : ""}`}
                  onClick={() => setWgConfig({ ...wgConfig, substrateRefractiveIndex: mat.n })}
                >
                  {mat.label}
                </button>
              ))}
            </div>
          </div>

          <SliderControl
            label="波导基底折射率 n₂"
            value={wgConfig.substrateRefractiveIndex}
            min={1.46}
            max={2.66}
            step={0.02}
            formatValue={(v) => v.toFixed(2)}
            helpTitle="高折射率与视场角 (FOV)"
            helpBody="n₂ 越大，临界角 θc = arcsin(1/n₂) 越小，允许全内反射的角度窗口越宽，AR 眼镜视场角 (FOV) 随之显著扩大。"
            onChange={(v) => setWgConfig({ ...wgConfig, substrateRefractiveIndex: v })}
          />

          <SliderControl
            label={wgConfig.multiLayerMode ? "基准光栅周期（三层自动优化）" : "表面浮雕光栅周期 d"}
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
            <span className="field-label-row">微显示 / 彩虹测试光源</span>
            <div className="preset-grid-3">
              <button
                type="button"
                className={`choice-btn ${lightPreset === "broadband-led" ? "active" : ""}`}
                onClick={() => setLightPreset("broadband-led")}
              >
                宽带 LED
              </button>
              <button
                type="button"
                className={`choice-btn ${lightPreset === "micro-oled" ? "active" : ""}`}
                onClick={() => setLightPreset("micro-oled")}
              >
                Micro-OLED
              </button>
              <button
                type="button"
                className={`choice-btn ${lightPreset === "rgb-laser" ? "active" : ""}`}
                onClick={() => setLightPreset("rgb-laser")}
              >
                RGB 激光
              </button>
            </div>
          </div>

          <div className="note-box">
            <strong>彩虹效应分析：</strong>
            {rainbow.summary}
          </div>
        </section>

        <div className="control-stack" style={{ gap: 18 }}>
          <div className="metrics-grid-4">
            <div className="metric-card">
              <span className="metric-label">全内反射临界角 θc</span>
              <strong className="metric-value">{criticalAngleDeg.toFixed(2)}°</strong>
              <span className="metric-sub">sinθc = {(1 / wgConfig.substrateRefractiveIndex).toFixed(3)}</span>
            </div>
            <div className="metric-card">
              <span className="metric-label">RGB 全彩公共 FOV</span>
              <strong className="metric-value">{fovWindows.commonFovDeg.toFixed(1)}°</strong>
              <span className="metric-sub">
                {fovWindows.commonMinDeg !== null && fovWindows.commonMaxDeg !== null
                  ? `[${fovWindows.commonMinDeg.toFixed(1)}°, ${fovWindows.commonMaxDeg.toFixed(1)}°]`
                  : "无公共全彩窗口"}
              </span>
            </div>
            <div className="metric-card">
              <span className="metric-label">耦出彩虹色散展宽</span>
              <strong className="metric-value">{rainbow.angularSpreadDeg.toFixed(1)}°</strong>
              <span className="metric-sub">越窄代表彩虹伪影越轻</span>
            </div>
            <div className="metric-card">
              <span className="metric-label">当前视角导通状态</span>
              <div className="row-wrap" style={{ gap: 5, marginTop: 2 }}>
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
                    style={{ padding: "2px 7px", fontSize: 11.5 }}
                  >
                    {r.label.slice(0, 1)}:
                    {r.res.trappedByTir
                      ? `${r.res.thetaDeg?.toFixed(0)}°`
                      : r.res.status === "leaked"
                        ? "漏光"
                        : "截止"}
                  </span>
                ))}
              </div>
              <span className="metric-sub">绿光弹跳 {rgbRays[1].res.bounceCount} 次</span>
            </div>
          </div>

          {/* Interactive TIR Waveguide Slab */}
          <section className="card" style={{ padding: 18 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <div className="card-title-group">
                <h3 className="card-title">衍射光波导镜片二维全内反射与扩瞳（EPE）追踪</h3>
                <span className="pill pill-interactive">直接拖动圆点旋转入射视场角 θᵢ</span>
              </div>
              <span className="metric-sub">实线：TIR 导通 · 虚线：穿透漏光</span>
            </div>
            <div className="canvas-stage">
              <canvas
                ref={slabCanvasRef}
                style={{ cursor: draggingAngle ? "grabbing" : hoverAngleKnob ? "grab" : "default" }}
                onPointerDown={(e) => {
                  const pt = toSlabCoords(e);
                  const dKnob = Math.hypot(pt.x - knobPos.x, pt.y - knobPos.y);
                  if (dKnob <= 26 || (pt.y < SLAB_TOP && pt.x < SLAB_LEFT + 160)) {
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDraggingAngle(true);
                    updateAngleFromPointer(pt.x, pt.y);
                  }
                }}
                onPointerMove={(e) => {
                  const pt = toSlabCoords(e);
                  if (draggingAngle) {
                    updateAngleFromPointer(pt.x, pt.y);
                  } else {
                    setHoverAngleKnob(Math.hypot(pt.x - knobPos.x, pt.y - knobPos.y) <= 24);
                  }
                }}
                onPointerUp={(e) => {
                  if (draggingAngle) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                    setDraggingAngle(false);
                  }
                }}
                onPointerCancel={() => setDraggingAngle(false)}
                onPointerLeave={() => {
                  if (!draggingAngle) setHoverAngleKnob(false);
                }}
              />
            </div>
          </section>

          {/* First-person AR Eye-Box HUD Preview */}
          <section className="card" style={{ padding: 18 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <div className="card-title-group">
                <h3 className="card-title">人眼视角 AR 视网膜成像模拟（Eye-Box）</h3>
                <HelpTip
                  title="物理驱动成像原理"
                  body="分别将 R/G/B 通道严格裁切到各自物理导通 FOV 区间内，并按当前光栅色散角施加红蓝横向偏移、线宽模糊与杂光彩虹炫光——直观对比高折射率与三层分色波导带来的真实视效跃升。"
                />
              </div>
              <span
                className={`pill ${hudMetrics.visualQualityScore >= 75 ? "pill-ok" : hudMetrics.visualQualityScore >= 45 ? "pill-warn" : "pill-danger"}`}
              >
                视效评分 {hudMetrics.visualQualityScore} / 100
              </span>
            </div>
            <div className="canvas-stage">
              <EyeBoxHudCanvas
                metrics={hudMetrics}
                refractiveIndex={wgConfig.substrateRefractiveIndex}
                multiLayerMode={wgConfig.multiLayerMode}
                lightPreset={lightPreset}
                canvasRef={hudCanvasRef}
              />
            </div>
          </section>

          <div className="two-col-grid">
            <section className="card">
              <div className="card-header" style={{ marginBottom: 12 }}>
                <h3 className="card-title">RGB 三色导通视场角窗口</h3>
                <span className="pill pill-brand">公共 {fovWindows.commonFovDeg.toFixed(1)}°</span>
              </div>
              <div className="control-stack" style={{ gap: 11 }}>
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
                    <div key={ch.wavelengthNm} className="field-group" style={{ gap: 4 }}>
                      <div className="field-label-row" style={{ fontSize: 13 }}>
                        <span>{ch.label}</span>
                        <span className="metric-sub">
                          {ch.minAngleDeg !== null && ch.maxAngleDeg !== null
                            ? `${ch.minAngleDeg.toFixed(1)}° ~ ${ch.maxAngleDeg.toFixed(1)}°`
                            : "截止"}
                        </span>
                      </div>
                      <div className="progress-bar-track" style={{ position: "relative", height: 12 }}>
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
              <div className="card-header" style={{ marginBottom: 10 }}>
                <h3 className="card-title">耦出端彩虹色散角分布</h3>
                <span className="metric-sub">展宽 {rainbow.angularSpreadDeg.toFixed(1)}°</span>
              </div>
              <div className="canvas-stage">
                <canvas ref={rainbowCanvasRef} />
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
