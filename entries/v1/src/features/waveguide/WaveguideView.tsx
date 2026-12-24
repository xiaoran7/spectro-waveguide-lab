import { Camera, Cube, DownloadSimple, Sparkle, Stack } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibleCanvas } from "../../components/AccessibleCanvas";
import { Frac, MathEq, Var } from "../../components/FormulaMath";
import { HelpTip } from "../../components/HelpTip";
import { LiveStatusRegion } from "../../components/LiveStatusRegion";
import { SliderControl } from "../../components/SliderControl";
import { StudioSwitch } from "../../components/StudioPrimitives";
import {
  DEFAULT_WAVEGUIDE_CHANNELS,
  WAVEGUIDE_SUBSTRATES
} from "../../data/opticalCatalog";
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
import { Waveguide3DCanvas } from "../three/Waveguide3DCanvas";
import { EyeBoxHudCanvas } from "./EyeBoxHudCanvas";

interface WaveguideViewProps {
  wgConfig: WaveguideConfig;
  lightPreset: WaveguideLightPreset;
  motionEnabled: boolean;
  onWgConfigChange: (next: WaveguideConfig | ((prev: WaveguideConfig) => WaveguideConfig)) => void;
  onLightPresetChange: (next: WaveguideLightPreset) => void;
}

const SLAB_W = 860;
const SLAB_H = 300;
const SLAB_LEFT = 110;
const SLAB_RIGHT = 764;
const SLAB_TOP = 102;
const IN_COUPLER_X = SLAB_LEFT + 48;

export function WaveguideView({
  wgConfig,
  lightPreset,
  motionEnabled,
  onWgConfigChange: setWgConfig,
  onLightPresetChange: setLightPreset
}: WaveguideViewProps) {
  const [viewDim, setViewDim] = useState<"3d" | "2d">("3d");
  const [enableDispersion, setEnableDispersion] = useState<boolean>(true);
  const [draggingAngle, setDraggingAngle] = useState(false);
  const [hoverAngleKnob, setHoverAngleKnob] = useState(false);
  const [liveStatus, setLiveStatus] = useState("");
  const phaseRef = useRef(0);

  const slabCanvasRef = useRef<HTMLCanvasElement>(null);
  const wgViewportRef = useRef<HTMLDivElement>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement>(null);
  const rainbowCanvasRef = useRef<HTMLCanvasElement>(null);

  const rgbRays = useMemo(
    () =>
      DEFAULT_WAVEGUIDE_CHANNELS.map((ch) => ({
        label: `${ch.shortLabel} ${ch.id.charAt(0).toUpperCase()}`,
        wl: ch.wavelengthNm,
        res: computeWaveguideCoupling(ch.wavelengthNm, wgConfig, enableDispersion)
      })),
    [wgConfig, enableDispersion]
  );

  const fovWindows = useMemo(
    () => computeRgbFovWindows(wgConfig, DEFAULT_WAVEGUIDE_CHANNELS, enableDispersion),
    [wgConfig, enableDispersion]
  );
  const rainbow = useMemo(
    () => simulateRainbowEffect(lightPreset, wgConfig, DEFAULT_WAVEGUIDE_CHANNELS),
    [lightPreset, wgConfig]
  );
  const hudMetrics = useMemo(
    () => computeEyeBoxHudMetrics(wgConfig, lightPreset, DEFAULT_WAVEGUIDE_CHANNELS),
    [wgConfig, lightPreset]
  );

  const criticalAngleDeg = (Math.asin(1 / wgConfig.substrateRefractiveIndex) * 180) / Math.PI;

  const knobPos = useMemo(() => {
    const rad = (wgConfig.incidentAngleDeg * Math.PI) / 180;
    const len = 70;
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
    setWgConfig((prev) =>
      prev.incidentAngleDeg === clamped ? prev : { ...prev, incidentAngleDeg: clamped }
    );
  };

  const handleSlabKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (e.key === "Escape") {
      e.currentTarget.blur();
      setLiveStatus("已退出 2D 光波导剖面画布键盘调节");
      return;
    }

    let nextDeg: number | null = null;
    const step = e.shiftKey || e.key === "PageUp" || e.key === "PageDown" ? 5 : 1;

    if (e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "PageUp") {
      nextDeg = Math.min(35, wgConfig.incidentAngleDeg + step);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "PageDown") {
      nextDeg = Math.max(-35, wgConfig.incidentAngleDeg - step);
    } else if (e.key === "Home") {
      nextDeg = -35;
    } else if (e.key === "End") {
      nextDeg = 35;
    } else if (e.key === "0") {
      nextDeg = 0;
    }

    if (nextDeg === null) return;
    e.preventDefault();
    const nextCfg = { ...wgConfig, incidentAngleDeg: nextDeg };
    if (nextDeg !== wgConfig.incidentAngleDeg) {
      setWgConfig(nextCfg);
    }
    const nextFov = computeRgbFovWindows(nextCfg, DEFAULT_WAVEGUIDE_CHANNELS, enableDispersion);
    const nextHud = computeEyeBoxHudMetrics(nextCfg, lightPreset, DEFAULT_WAVEGUIDE_CHANNELS);
    const degStr = nextDeg > 0 ? `+${nextDeg}°` : `${nextDeg}°`;
    setLiveStatus(
      `入射角 θᵢ = ${degStr}，RGB 公共视场角 ${nextFov.commonFovDeg.toFixed(1)}°，HUD 视效评分 ${nextHud.visualQualityScore} / 100`
    );
  };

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

      ctx.fillStyle = "#0c0c0e";
      ctx.fillRect(0, 0, SLAB_W, SLAB_H);

      const slabW = SLAB_RIGHT - SLAB_LEFT;
      const slabH = Math.round(56 + wgConfig.substrateThicknessMm * 32);
      const slabBottom = SLAB_TOP + slabH;

      // Clean optical glass waveguide slab
      const glassGrad = ctx.createLinearGradient(0, SLAB_TOP, 0, slabBottom);
      glassGrad.addColorStop(0, "rgba(255, 255, 255, 0.11)");
      glassGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.03)");
      glassGrad.addColorStop(1, "rgba(255, 255, 255, 0.11)");
      ctx.fillStyle = glassGrad;
      ctx.fillRect(SLAB_LEFT, SLAB_TOP, slabW, slabH);

      ctx.strokeStyle = "rgba(244, 244, 245, 0.45)";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(SLAB_LEFT, SLAB_TOP, slabW, slabH);

      if (wgConfig.multiLayerMode) {
        ctx.strokeStyle = "rgba(244, 244, 245, 0.22)";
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

      const drawGratingTeeth = (xStart: number, width: number, yPos: number) => {
        ctx.strokeStyle = "rgba(228, 228, 231, 0.72)";
        ctx.lineWidth = 1.4;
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

      // Incident micro-display beam + draggable handle
      const incActive = draggingAngle || hoverAngleKnob;
      ctx.strokeStyle = incActive ? "#ffffff" : "rgba(244, 244, 245, 0.85)";
      ctx.lineWidth = incActive ? 2.8 : 2.2;
      ctx.beginPath();
      ctx.moveTo(knobPos.x, knobPos.y);
      ctx.lineTo(IN_COUPLER_X, SLAB_TOP);
      ctx.stroke();

      ctx.fillStyle = incActive ? "#ffffff" : "#18181b";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(knobPos.x, knobPos.y, incActive ? 8.5 : 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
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

      rgbRays.forEach((ray, rayIdx) => {
        const col = wavelengthToCss(ray.wl, 0.94);
        if (ray.res.status === "evanescent" || ray.res.rayPoints.length < 2) return;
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
          ctx.strokeStyle = wavelengthToCss(ray.wl, 0.42);
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + 24, ly + 42);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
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
            ctx.arc(px, py, 2.8, 0, Math.PI * 2);
            ctx.fill();
          }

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
            ctx.lineTo(ox + 52 * Math.sin(outRad), oy + 52 * Math.cos(outRad));
            ctx.stroke();
          });
        }
      });

      // Eye schematic
      const eyeX = outZoneStart + 68;
      const eyeY = slabBottom + 64;
      ctx.strokeStyle = "rgba(244, 244, 245, 0.6)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 16, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.fillStyle = "#e4e4e7";
      ctx.beginPath();
      ctx.arc(eyeX, eyeY - 4, 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = incActive ? "#ffffff" : "#d4d4d8";
      ctx.font = '500 12px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.textAlign = "left";
      ctx.fillText(
        `拖动旋转 θᵢ = ${wgConfig.incidentAngleDeg > 0 ? `+${wgConfig.incidentAngleDeg}` : wgConfig.incidentAngleDeg}°`,
        Math.max(16, knobPos.x - 48),
        Math.max(20, knobPos.y - 14)
      );
      ctx.fillStyle = "#a1a1aa";
      ctx.fillText("耦入 SRG", SLAB_LEFT + 14, SLAB_TOP - 12);
      ctx.fillText(
        `波导镜片 (n₂ = ${wgConfig.substrateRefractiveIndex.toFixed(2)}, θc = ${criticalAngleDeg.toFixed(1)}°)`,
        SLAB_LEFT + 172,
        SLAB_TOP - 12
      );
      ctx.fillText("扩瞳耦出 (EPE) → 眼盒", outZoneStart - 6, slabBottom + 28);
      ctx.fillStyle = wgConfig.multiLayerMode ? "#34d399" : "#a1a1aa";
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
  }, [viewDim, wgConfig, rgbRays, criticalAngleDeg, motionEnabled, draggingAngle, hoverAngleKnob, knobPos]);

  useEffect(() => {
    const canvas = rainbowCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 540;
    const cssH = 190;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 22;
    const padR = 22;
    const stripTop = 16;
    const stripH = 50;
    const plotTop = 82;
    const plotH = 68;
    const plotW = cssW - padL - padR;

    const minDeg = -45;
    const maxDeg = 45;
    const degToX = (deg: number) => padL + ((deg - minDeg) / (maxDeg - minDeg)) * plotW;

    ctx.fillStyle = "#050507";
    ctx.fillRect(padL, stripTop, plotW, stripH);

    for (const s of rainbow.samples) {
      if (s.outAngleDeg === null || !s.trapped || s.intensity < 0.03) continue;
      if (s.outAngleDeg < minDeg || s.outAngleDeg > maxDeg) continue;
      const x = degToX(s.outAngleDeg);
      const { r, g, b } = wavelengthToRgb(s.wavelengthNm, Math.min(1, s.intensity));
      ctx.fillStyle = `rgba(${r},${g},${b},0.88)`;
      ctx.fillRect(x - 3, stripTop + 2, 6, stripH - 4);
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.strokeRect(padL, stripTop, plotW, stripH);

    for (const s of rainbow.samples) {
      if (s.outAngleDeg === null || !s.trapped || s.intensity < 0.02) continue;
      if (s.outAngleDeg < minDeg || s.outAngleDeg > maxDeg) continue;
      const x = degToX(s.outAngleDeg);
      const h = Math.min(1, s.intensity) * plotH;
      ctx.strokeStyle = wavelengthToCss(s.wavelengthNm, 0.92);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x, plotTop + plotH);
      ctx.lineTo(x, plotTop + plotH - h);
      ctx.stroke();
    }

    ctx.fillStyle = "#d4d4d8";
    ctx.font = "500 12px Inter, sans-serif";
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
    const activeCanvas =
      viewDim === "3d"
        ? (wgViewportRef.current?.querySelector("canvas") ?? null)
        : slabCanvasRef.current;
    exportReportCanvasPng(
      activeCanvas,
      `report_ar_waveguide_${viewDim}_n${wgConfig.substrateRefractiveIndex}.png`,
      `AR 衍射光波导全内反射光路：${wgConfig.multiLayerMode ? "三层分色架构" : "单层周期架构"}`,
      `n₂ = ${wgConfig.substrateRefractiveIndex.toFixed(2)}，θc = ${criticalAngleDeg.toFixed(1)}°，d = ${wgConfig.gratingPeriodNm} nm，θᵢ = ${wgConfig.incidentAngleDeg}°，RGB 公共 FOV = ${fovWindows.commonFovDeg.toFixed(1)}°`
    );
  };

  const hudTone =
    hudMetrics.visualQualityScore >= 75 ? "ok" : hudMetrics.visualQualityScore >= 45 ? "warn" : "danger";

  return (
    <div className="studio-container">
      <div className="view-toolbar">
        <div className="view-heading-group">
          <h2 className="view-title">AR 衍射光波导镜片仿真</h2>
          <p className="view-subtitle">
            斜入射光栅耦合 n₂ sinθₘ − n₁ sinθᵢ = mλ/d · 全内反射导通 · 第一人称人眼 HUD 实景预览
          </p>
        </div>
        <div className="row-inline">
          <button type="button" className="btn btn-primary btn-sm" onClick={handleApplyOptimalGreenPeriod}>
            <Sparkle size={16} weight="duotone" />
            <span>绿光最优周期</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleExportWaveguidePng}>
            <Camera size={16} weight="duotone" />
            <span>导出光路图</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleExportWaveguideCsv}>
            <DownloadSimple size={16} weight="duotone" />
            <span>导出 CSV</span>
          </button>
        </div>
      </div>

      <div className="workbench-split">
        <div className="stage-column">
          <div className="metric-strip">
            <div className="metric-cell">
              <span className="metric-cell-label">
                <span>全内反射临界角 θc</span>
                <HelpTip
                  title="全内反射临界角与导通边界"
                  body="波导内衍射光只有满足 |sinθₘ| > 1/n₂ 且 < 1，才能被锁在玻璃镜片上下表面之间折返传输而不漏出。"
                  formula={
                    <MathEq>
                      <Var sub="c">θ</Var> = arcsin(<Frac num="1" den={<Var sub="2">n</Var>} />) ，{" "}
                      <Frac num="1" den={<Var sub="2">n</Var>} /> &lt; |sin<Var sub="m">θ</Var>| &lt; 1
                    </MathEq>
                  }
                  liveCalc={`n₂ = ${wgConfig.substrateRefractiveIndex.toFixed(2)} → sinθc = ${(1 / wgConfig.substrateRefractiveIndex).toFixed(3)}，θc = ${criticalAngleDeg.toFixed(2)}°`}
                  condition="介质界面假定为理想光学抛光平面，周围空气折射率 n₁ = 1.00。"
                />
              </span>
              <strong className="metric-cell-value">{criticalAngleDeg.toFixed(2)}°</strong>
              <span className="metric-cell-sub">
                sinθc = {(1 / wgConfig.substrateRefractiveIndex).toFixed(3)}
              </span>
            </div>
            <div className="metric-cell">
              <span className="metric-cell-label">
                <span>RGB 公共 FOV</span>
                <HelpTip
                  title="斜入射光栅耦合与全彩视场窗"
                  body="不同波长满足不同的导通入射角区间，单层波导的全彩无色缺视场角由 R/G/B 三色导通区间交集决定；三层独立周期可大幅拓宽公共 FOV。"
                  formula={
                    <MathEq>
                      <Var sub="2">n</Var>(λ) sin<Var sub="m">θ</Var> − <Var sub="1">n</Var> sin<Var sub="i">θ</Var> ={" "}
                      <Frac num={<><Var>m</Var>λ</>} den={<Var sub="wg">d</Var>} />
                    </MathEq>
                  }
                  liveCalc={`当前公共全彩 FOV = ${fovWindows.commonFovDeg.toFixed(1)}°（${wgConfig.multiLayerMode ? "三层分色独立周期" : `单层 d = ${wgConfig.gratingPeriodNm} nm`}）`}
                  condition="含 Cauchy 正常色散 n(λ) = n_d + B(1/λ² − 1/λ_d²) 时，蓝光折射率略高于红光。"
                />
              </span>
              <strong className="metric-cell-value">{fovWindows.commonFovDeg.toFixed(1)}°</strong>
              <span className="metric-cell-sub">
                {fovWindows.commonMinDeg !== null && fovWindows.commonMaxDeg !== null
                  ? `[${fovWindows.commonMinDeg.toFixed(1)}°, ${fovWindows.commonMaxDeg.toFixed(1)}°]`
                  : "无公共全彩窗口"}
              </span>
            </div>
            <div className="metric-cell">
              <span className="metric-cell-label">
                <span>彩虹色散展宽</span>
                <HelpTip
                  title="AR 光波导彩虹伪影机理"
                  body="宽带光源或环境光经耦出光栅色散后按不同角度射向人眼产生彩色条纹；采用窄带 RGB 激光或多层分色波导可有效抑制。"
                  formula={
                    <MathEq>
                      Δθ ≈ <Frac num="Δλ" den={<><Var sub="wg">d</Var> cosθ</>} />
                    </MathEq>
                  }
                  liveCalc={`当前耦出角展宽 = ${rainbow.angularSpreadDeg.toFixed(1)}°`}
                  condition="一阶角色散近似，未计入多层膜抗反射镀膜效率曲线。"
                />
              </span>
              <strong className="metric-cell-value">{rainbow.angularSpreadDeg.toFixed(1)}°</strong>
              <span className="metric-cell-sub">越窄彩虹伪影越轻</span>
            </div>
            <div className="metric-cell">
              <span className="metric-cell-label">当前视角导通</span>
              <div className="row-inline" style={{ gap: 4, marginTop: 2 }}>
                {rgbRays.map((r) => (
                  <span
                    key={r.wl}
                    className={`status-chip ${
                      r.res.trappedByTir ? "ok" : r.res.status === "leaked" ? "warn" : "danger"
                    }`}
                    style={{ padding: "1px 6px", fontSize: 11.5 }}
                  >
                    {r.label.slice(0, 1)}:
                    {r.res.trappedByTir
                      ? `${r.res.thetaDeg?.toFixed(0)}°`
                      : r.res.status === "leaked"
                        ? "漏"
                        : "止"}
                  </span>
                ))}
              </div>
              <span className="metric-cell-sub">绿光弹跳 {rgbRays[1].res.bounceCount} 次</span>
            </div>
          </div>

          <section className="panel" style={{ padding: 16 }}>
            <div className="panel-header" style={{ marginBottom: 10 }}>
              <div className="panel-title-wrap">
                <h3 className="panel-title">
                  {viewDim === "3d"
                    ? "3D AR 智能眼镜与衍射光波导镜片（WebGL）"
                    : "镜片内部全内反射（TIR）与扩瞳耦出（EPE）"}
                </h3>
                <HelpTip
                  title="3D AR 眼镜 / 2D 剖面拖拽"
                  body="3D 模式支持 360° 旋转推进观察眼镜镜片、微光机、三层玻璃结构及全内反射光柱；2D 模式可直接拖动左上白点旋转入射角 θᵢ。"
                />
              </div>
              <div className="seg-group" role="tablist" aria-label="波导维度切换">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewDim === "3d"}
                  className={`seg-btn ${viewDim === "3d" ? "active" : ""}`}
                  style={{ height: 28, padding: "0 10px", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5 }}
                  onClick={() => setViewDim("3d")}
                >
                  <Cube size={15} weight="duotone" />
                  <span>3D AR 眼镜</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewDim === "2d"}
                  className={`seg-btn ${viewDim === "2d" ? "active" : ""}`}
                  style={{ height: 28, padding: "0 10px", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5 }}
                  onClick={() => setViewDim("2d")}
                >
                  <Stack size={15} weight="duotone" />
                  <span>2D 剖面拖拽</span>
                </button>
              </div>
            </div>
            <div ref={wgViewportRef} className="viewport-frame">
              {viewDim === "3d" ? (
                <Waveguide3DCanvas
                  wgConfig={wgConfig}
                  channels={DEFAULT_WAVEGUIDE_CHANNELS}
                  enableDispersion={enableDispersion}
                  motionEnabled={motionEnabled}
                  hudMetrics={hudMetrics}
                  lightPreset={lightPreset}
                  onWgConfigChange={setWgConfig}
                  onLightPresetChange={setLightPreset}
                  onStatusChange={setLiveStatus}
                />
              ) : (
                <AccessibleCanvas
                  ref={slabCanvasRef}
                  interactive
                  label={`AR 光波导 2D 全内反射剖面图（入射角 θᵢ = ${wgConfig.incidentAngleDeg}°，折射率 n₂ = ${wgConfig.substrateRefractiveIndex.toFixed(2)}，周期 d = ${wgConfig.gratingPeriodNm} nm）`}
                  description={`当前架构：${wgConfig.multiLayerMode ? "三层 R/G/B 分色" : "单层固定周期"}，RGB 公共视场角 ${fovWindows.commonFovDeg.toFixed(1)}°，HUD 视效评分 ${hudMetrics.visualQualityScore} / 100。按左右或上下方向键步进入射角，Shift+方向键或 PageUp/PageDown 粗调 5°，Home/End 跳至极限角，按 0 归零，Escape 退出。`}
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
                    if (draggingAngle) updateAngleFromPointer(pt.x, pt.y);
                    else setHoverAngleKnob(Math.hypot(pt.x - knobPos.x, pt.y - knobPos.y) <= 24);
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
                  onKeyDown={handleSlabKeyDown}
                />
              )}
              <LiveStatusRegion message={liveStatus} throttleMs={280} />
            </div>
          </section>

          <section className="panel" style={{ padding: 16 }}>
            <div className="panel-header" style={{ marginBottom: 10 }}>
              <div className="panel-title-wrap">
                <h3 className="panel-title">人眼视角 AR 视网膜成像模拟（Eye-Box）</h3>
                <HelpTip
                  title="物理驱动 HUD 成像"
                  body="R/G/B 通道分别按各自物理导通 FOV 窗口裁切，并叠加光栅色散横向偏移、线宽模糊与彩虹杂光。"
                />
              </div>
              <span className={`status-chip ${hudTone}`}>
                <span className="status-dot" />
                视效评分 {hudMetrics.visualQualityScore} / 100
              </span>
            </div>
            <div className="viewport-frame">
              <EyeBoxHudCanvas
                metrics={hudMetrics}
                refractiveIndex={wgConfig.substrateRefractiveIndex}
                multiLayerMode={wgConfig.multiLayerMode}
                lightPreset={lightPreset}
                canvasRef={hudCanvasRef}
              />
            </div>
          </section>

          <div className="two-col">
            <section className="panel">
              <div className="panel-header" style={{ marginBottom: 12 }}>
                <h3 className="panel-title">RGB 导通视场角窗口</h3>
                <span className="panel-hint">公共 {fovWindows.commonFovDeg.toFixed(1)}°</span>
              </div>
              <div className="stack-sm">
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
                    <div key={ch.wavelengthNm} className="slider-field" style={{ gap: 5 }}>
                      <div className="slider-header">
                        <span className="slider-label">{ch.label}</span>
                        <span className="panel-hint">
                          {ch.minAngleDeg !== null && ch.maxAngleDeg !== null
                            ? `${ch.minAngleDeg.toFixed(1)}° ~ ${ch.maxAngleDeg.toFixed(1)}°`
                            : "截止"}
                        </span>
                      </div>
                      <div className="progress-track" style={{ position: "relative", height: 10 }}>
                        <div
                          style={{
                            position: "absolute",
                            left: `${clampedLeft}%`,
                            width: `${clampedWidth}%`,
                            top: 0,
                            bottom: 0,
                            borderRadius: 999,
                            background: wavelengthToCss(ch.wavelengthNm, 0.92)
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="panel" style={{ padding: 16 }}>
              <div className="panel-header" style={{ marginBottom: 10 }}>
                <h3 className="panel-title">耦出端彩虹色散角分布</h3>
                <span className="panel-hint">展宽 {rainbow.angularSpreadDeg.toFixed(1)}°</span>
              </div>
              <div className="viewport-frame">
                <AccessibleCanvas
                  ref={rainbowCanvasRef}
                  label={`耦出端彩虹色散角分布图（角展宽 ${rainbow.angularSpreadDeg.toFixed(1)}°）`}
                  description={`展示当前光源与波导光栅周期 d = ${wgConfig.gratingPeriodNm} nm 下耦出端的色散角分布，彩虹角展宽 ${rainbow.angularSpreadDeg.toFixed(1)}°。`}
                />
              </div>
            </section>
          </div>
        </div>

        <aside className="inspector" aria-label="AR 光波导参数">
          <div className="inspector-section">
            <span className="inspector-heading">波导架构与基底</span>
            <div className="choice-grid-2">
              <button
                type="button"
                className={`choice-tile ${!wgConfig.multiLayerMode ? "active" : ""}`}
                onClick={() => setWgConfig({ ...wgConfig, multiLayerMode: false })}
              >
                单层固定周期
              </button>
              <button
                type="button"
                className={`choice-tile ${wgConfig.multiLayerMode ? "active" : ""}`}
                onClick={() => setWgConfig({ ...wgConfig, multiLayerMode: true })}
              >
                三层 R/G/B 分色
              </button>
            </div>
            <div className="choice-grid-2">
              {WAVEGUIDE_SUBSTRATES.map((mat) => (
                <button
                  key={mat.id}
                  type="button"
                  className={`choice-tile ${Math.abs(wgConfig.substrateRefractiveIndex - mat.nd) < 0.02 ? "active" : ""}`}
                  onClick={() => setWgConfig({ ...wgConfig, substrateRefractiveIndex: mat.nd })}
                >
                  {mat.label}
                </button>
              ))}
            </div>
            <StudioSwitch
              label="玻璃 Cauchy 波长色散 n(λ)"
              checked={enableDispersion}
              onCheckedChange={setEnableDispersion}
            />
          </div>

          <div className="inspector-section">
            <span className="inspector-heading">几何与微结构</span>
            <SliderControl
              label="基底折射率 n₂"
              value={wgConfig.substrateRefractiveIndex}
              min={1.46}
              max={2.66}
              step={0.02}
              formatValue={(v) => v.toFixed(2)}
              helpTitle="高折射率与视场角"
              helpBody="n₂ 越大临界角 θc 越小，全内反射导通窗越宽，视野随之扩大。"
              onChange={(v) => setWgConfig({ ...wgConfig, substrateRefractiveIndex: v })}
            />
            <SliderControl
              label={wgConfig.multiLayerMode ? "基准周期（三层自动）" : "光栅周期 d"}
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
          </div>

          <div className="inspector-section">
            <span className="inspector-heading">彩虹效应光源</span>
            <div className="choice-grid-3">
              <button
                type="button"
                className={`choice-tile ${lightPreset === "broadband-led" ? "active" : ""}`}
                onClick={() => setLightPreset("broadband-led")}
              >
                宽带 LED
              </button>
              <button
                type="button"
                className={`choice-tile ${lightPreset === "micro-oled" ? "active" : ""}`}
                onClick={() => setLightPreset("micro-oled")}
              >
                OLED
              </button>
              <button
                type="button"
                className={`choice-tile ${lightPreset === "rgb-laser" ? "active" : ""}`}
                onClick={() => setLightPreset("rgb-laser")}
              >
                RGB 激光
              </button>
            </div>
            <div className="callout">
              <strong>色散评估：</strong>
              {rainbow.summary}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
