import { Camera, DownloadSimple, Sparkle } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibleCanvas } from "../../components/AccessibleCanvas";
import { ChoiceTileButton } from "../../components/ChoiceTileButton";
import { Frac, MathEq, Sqrt, Var } from "../../components/FormulaMath";
import { HelpTip } from "../../components/HelpTip";
import { LiveStatusRegion } from "../../components/LiveStatusRegion";
import { SliderControl } from "../../components/SliderControl";
import { DOUBLET_PRESETS, ENGINEERING_PRESETS } from "../../data/spectraDb";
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
  const [phaseHover, setPhaseHover] = useState<{ g: number; slit: number } | null>(null);
  const [liveStatus, setLiveStatus] = useState("");

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phaseCanvasRef = useRef<HTMLCanvasElement>(null);
  const phaseBgCacheRef = useRef<HTMLCanvasElement | null>(null);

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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 314;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 58;
    const padR = 24;
    const stripTop = 18;
    const stripH = 48;
    const plotTop = 94;
    const plotH = 166;
    const baselineY = plotTop + plotH;
    const plotW = cssW - padL - padR;

    const samples = analysis.samples;
    if (samples.length < 2) return;

    ctx.fillStyle = "#040406";
    ctx.fillRect(padL, stripTop, plotW, stripH);
    const midWl = (preset.lambda1Nm + preset.lambda2Nm) / 2;

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const x = padL + (i / (samples.length - 1)) * plotW;
      const w = Math.max(1.5, plotW / samples.length + 0.6);
      const { r, g, b } = wavelengthToRgb(midWl, Math.min(1, s.intensity));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, stripTop + 2, w, stripH - 4);
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, stripTop, plotW, stripH);

    // Grid & Y ticks
    for (let g = 0; g <= 4; g++) {
      const y = plotTop + (plotH * g) / 4;
      ctx.strokeStyle = g === 4 ? "rgba(255, 255, 255, 0.18)" : "rgba(255, 255, 255, 0.065)";
      ctx.lineWidth = 1;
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
    ctx.translate(15, plotTop + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#71717a";
    ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("相对光强 I / I₀", 0, 0);
    ctx.restore();

    // Rayleigh 0.81 reference line
    const rayleighY = plotTop + plotH * (1 - 0.81);
    ctx.strokeStyle = "rgba(52, 211, 153, 0.45)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, rayleighY);
    ctx.lineTo(padL + plotW, rayleighY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(52, 211, 153, 0.88)";
    ctx.font = '500 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "right";
    ctx.fillText("瑞利判据波谷线 (0.81)", padL + plotW - 6, rayleighY - 5);

    // Individual physically broadened component curves (lambda1 & lambda2) as dashed overlays
    const drawComponentCurve = (vals: number[], stroke: string, fill: string) => {
      if (vals.length !== samples.length) return;
      ctx.beginPath();
      for (let i = 0; i < vals.length; i++) {
        const x = padL + (i / (vals.length - 1)) * plotW;
        const y = baselineY - Math.min(1, Math.max(0, vals[i])) * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.lineTo(padL + plotW, baselineY);
      ctx.lineTo(padL, baselineY);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };

    drawComponentCurve(analysis.component1, "rgba(56, 189, 248, 0.82)", "rgba(56, 189, 248, 0.08)");
    drawComponentCurve(analysis.component2, "rgba(251, 146, 60, 0.85)", "rgba(251, 146, 60, 0.08)");

    // Solid summed waveform + vertical spectral gradient fill
    const strokeCol = wavelengthToCss(midWl);
    const { r: sr, g: sg, b: sb } = wavelengthToRgb(midWl, 1);
    const sumGrad = ctx.createLinearGradient(0, plotTop, 0, baselineY);
    sumGrad.addColorStop(0, `rgba(${sr},${sg},${sb},0.34)`);
    sumGrad.addColorStop(1, `rgba(${sr},${sg},${sb},0.02)`);

    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const x = padL + (i / (samples.length - 1)) * plotW;
      const y = baselineY - Math.min(1, samples[i].intensity) * plotH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.lineTo(padL + plotW, baselineY);
    ctx.lineTo(padL, baselineY);
    ctx.closePath();
    ctx.fillStyle = sumGrad;
    ctx.fill();

    // Mark exact positions of lambda1, lambda2 and valley dip contrast callout
    const minPos = samples[0].positionMm;
    const maxPos = samples[samples.length - 1].positionMm;
    const posSpan = Math.max(1e-6, maxPos - minPos);
    const posToX = (mm: number) => padL + ((mm - minPos) / posSpan) * plotW;

    if (analysis.line1PositionMm !== null && analysis.line2PositionMm !== null) {
      const x1 = posToX(analysis.line1PositionMm);
      const x2 = posToX(analysis.line2PositionMm);
      ctx.font = '500 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
      for (const [lx, col, label, align] of [
        [x1, "rgba(56, 189, 248, 0.92)", `λ₁ ${analysis.lambda1Nm} nm`, "right"],
        [x2, "rgba(251, 146, 60, 0.95)", `λ₂ ${analysis.lambda2Nm} nm`, "left"]
      ] as const) {
        if (lx >= padL && lx <= padL + plotW) {
          ctx.strokeStyle = col;
          ctx.setLineDash([2, 3]);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(lx, plotTop + 4);
          ctx.lineTo(lx, baselineY);
          ctx.stroke();
          ctx.setLineDash([]);

          const tw = ctx.measureText(label).width + 10;
          const tx = align === "right" ? lx - tw - 6 : lx + 6;
          const clampedTx = Math.max(padL + 2, Math.min(padL + plotW - tw - 2, tx));
          const ty = plotTop + 4;
          ctx.fillStyle = "rgba(12, 12, 16, 0.88)";
          ctx.fillRect(clampedTx, ty, tw, 16);
          ctx.strokeStyle = col;
          ctx.lineWidth = 0.9;
          ctx.strokeRect(clampedTx, ty, tw, 16);
          ctx.fillStyle = col;
          ctx.textAlign = "center";
          ctx.fillText(label, clampedTx + tw / 2, ty + 11.5);
        }
      }

      // Draw double-headed dip contrast callout right in the valley
      const midX = (x1 + x2) / 2;
      if (analysis.dipContrast > 0.025 && midX > padL + 10 && midX < padL + plotW - 10) {
        const midIdx = Math.max(
          0,
          Math.min(samples.length - 1, Math.round(((midX - padL) / plotW) * (samples.length - 1)))
        );
        const valleyI = samples[midIdx].intensity;
        const yPeak = baselineY - plotH;
        const yValley = baselineY - Math.min(1, valleyI) * plotH;
        if (yValley - yPeak > 10) {
          ctx.strokeStyle = "#fafafa";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(midX, yPeak + 2);
          ctx.lineTo(midX, yValley - 2);
          ctx.stroke();

          ctx.fillStyle = "#fafafa";
          ctx.beginPath();
          ctx.arc(midX, yValley, 3.2, 0, Math.PI * 2);
          ctx.fill();

          const badgeText = `波谷下陷 ${(analysis.dipContrast * 100).toFixed(1)}%`;
          ctx.font = '600 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
          const bw = ctx.measureText(badgeText).width + 12;
          const bx = Math.max(padL + 6, Math.min(padL + plotW - bw - 6, midX - bw / 2));
          const by = Math.min(baselineY - 24, yValley + 7);
          ctx.fillStyle = "rgba(15, 15, 19, 0.9)";
          ctx.fillRect(bx, by, bw, 18);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
          ctx.strokeRect(bx, by, bw, 18);
          ctx.fillStyle = "#fafafa";
          ctx.textAlign = "center";
          ctx.fillText(badgeText, bx + bw / 2, by + 12.5);
        }
      }
    }

    // Inline legend in top-left of chart
    const legendY = plotTop - 10;
    ctx.font = '500 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "left";
    const items = [
      { col: strokeCol, dash: false, label: "叠加总光强" },
      { col: "#38bdf8", dash: true, label: "λ₁ 独立展宽" },
      { col: "#fb923c", dash: true, label: "λ₂ 独立展宽" }
    ];
    let lxCursor = padL;
    for (const item of items) {
      ctx.strokeStyle = item.col;
      ctx.lineWidth = 2;
      ctx.setLineDash(item.dash ? [4, 3] : []);
      ctx.beginPath();
      ctx.moveTo(lxCursor, legendY - 3);
      ctx.lineTo(lxCursor + 18, legendY - 3);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#d4d4d8";
      ctx.fillText(item.label, lxCursor + 23, legendY);
      lxCursor += 23 + ctx.measureText(item.label).width + 18;
    }

    if (samples.length <= 120) {
      ctx.fillStyle = "#fafafa";
      for (let i = 0; i < samples.length; i++) {
        const x = padL + (i / (samples.length - 1)) * plotW;
        const y = baselineY - Math.min(1, samples[i].intensity) * plotH;
        ctx.beginPath();
        ctx.arc(x, y, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = "#a1a1aa";
    ctx.font = "11px Inter, sans-serif";
    for (let t = 0; t <= 4; t++) {
      const idx = Math.round((t / 4) * (samples.length - 1));
      const s = samples[idx];
      const x = padL + (t / 4) * plotW;
      const wlTxt = s.invertedWavelengthNm ? `${s.invertedWavelengthNm.toFixed(2)} nm` : "—";
      ctx.textAlign = t === 0 ? "left" : t === 4 ? "right" : "center";
      ctx.fillText(`${s.positionMm.toFixed(2)} mm (${wlTxt})`, x, baselineY + 19);
    }

    ctx.fillStyle = "#71717a";
    ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("观察屏放大坐标 x (mm) · 反演波长 λ (nm)", padL + plotW / 2, cssH - 9);
  }, [analysis, preset]);

  // Precompute the expensive 56x28 phase-map heatmap + Rayleigh contour onto an offscreen canvas
  // ONLY when fixed optical parameters change (so dragging g/w_s or hovering runs at 120 FPS in <0.2ms!)
  const phaseBgCanvas = useMemo(() => {
    if (typeof document === "undefined") return null;
    const cssW = 860;
    const cssH = 238;
    const padL = 72;
    const padR = 24;
    const padT = 16;
    const padB = 46;
    const plotW = cssW - padL - padR;
    const plotH = cssH - padT - padB;
    const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;

    const off = phaseBgCacheRef.current ?? document.createElement("canvas");
    phaseBgCacheRef.current = off;
    off.width = cssW * dpr;
    off.height = cssH * dpr;
    const ctx = off.getContext("2d");
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, cssW, cssH);

    const midWl = (preset.lambda1Nm + preset.lambda2Nm) / 2;
    const deltaWl = Math.abs(preset.lambda2Nm - preset.lambda1Nm);
    const cols = 56;
    const rows = 28;
    const cellW = plotW / cols;
    const cellH = plotH / rows;

    const baseCfg = {
      ...config,
      illuminatedWidthMm: config.illuminatedWidthMm,
      screenDistanceMm: config.screenDistanceMm,
      detectorWidthMm: config.detectorWidthMm,
      detectorPixels: config.detectorPixels
    };

    for (let cx = 0; cx < cols; cx++) {
      const g = PHASE_G_MIN + ((cx + 0.5) / cols) * (PHASE_G_MAX - PHASE_G_MIN);
      for (let cy = 0; cy < rows; cy++) {
        const slit = PHASE_SLIT_MIN + ((cy + 0.5) / rows) * (PHASE_SLIT_MAX - PHASE_SLIT_MIN);
        const br = computeBroadeningBreakdown(midWl, order, {
          ...baseCfg,
          grooveDensityPerMm: g,
          slitWidthMm: slit
        });
        const ratio = br.totalFwhmNm / Math.max(1e-6, deltaWl);
        let color: string;
        if (br.linearDispersionMmPerNm <= 0) {
          color = "rgba(63, 63, 70, 0.35)";
        } else if (ratio < 0.85) {
          const strength = Math.max(0.26, Math.min(0.76, 1 - ratio * 0.52));
          color = `rgba(16, 185, 129, ${strength.toFixed(2)})`;
        } else if (ratio < 1.15) {
          color = "rgba(245, 158, 11, 0.48)";
        } else {
          const depth = Math.min(0.52, 0.16 + (ratio - 1.15) * 0.11);
          color = `rgba(225, 29, 72, ${depth.toFixed(2)})`;
        }
        ctx.fillStyle = color;
        ctx.fillRect(padL + cx * cellW, padT + cy * cellH, cellW + 0.6, cellH + 0.6);
      }
    }

    const contourPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 60; i++) {
      const g = PHASE_G_MIN + (i / 60) * (PHASE_G_MAX - PHASE_G_MIN);
      const evalRatio = (s: number) => {
        const br = computeBroadeningBreakdown(midWl, order, {
          ...baseCfg,
          grooveDensityPerMm: g,
          slitWidthMm: s
        });
        return br.linearDispersionMmPerNm <= 0 ? 99 : br.totalFwhmNm / Math.max(1e-6, deltaWl);
      };
      const rLow = evalRatio(PHASE_SLIT_MIN);
      const rHigh = evalRatio(PHASE_SLIT_MAX);
      if (rLow <= 1.0 && rHigh >= 1.0) {
        let lo = PHASE_SLIT_MIN;
        let hi = PHASE_SLIT_MAX;
        for (let iter = 0; iter < 12; iter++) {
          const mid = (lo + hi) / 2;
          if (evalRatio(mid) < 1.0) lo = mid;
          else hi = mid;
        }
        const sCrit = (lo + hi) / 2;
        contourPts.push({
          x: padL + ((g - PHASE_G_MIN) / (PHASE_G_MAX - PHASE_G_MIN)) * plotW,
          y: padT + ((sCrit - PHASE_SLIT_MIN) / (PHASE_SLIT_MAX - PHASE_SLIT_MIN)) * plotH
        });
      }
    }

    if (contourPts.length >= 2) {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
      ctx.lineWidth = 2;
      ctx.shadowColor = "rgba(255, 255, 255, 0.5)";
      ctx.shadowBlur = 5;
      ctx.beginPath();
      contourPts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();

      const labelPt = contourPts[Math.floor(contourPts.length * 0.62)];
      const tag = "瑞利界线 (FWHM = Δλ)";
      ctx.font = '600 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
      const tw = ctx.measureText(tag).width + 12;
      const lx = Math.max(padL + 6, Math.min(padL + plotW - tw - 6, labelPt.x - tw / 2));
      const ly = Math.max(padT + 4, Math.min(padT + plotH - 22, labelPt.y - 22));
      ctx.fillStyle = "rgba(12, 12, 16, 0.88)";
      ctx.fillRect(lx, ly, tw, 18);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
      ctx.strokeRect(lx, ly, tw, 18);
      ctx.fillStyle = "#fafafa";
      ctx.textAlign = "center";
      ctx.fillText(tag, lx + tw / 2, ly + 12.5);
    }

    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.strokeRect(padL, padT, plotW, plotH);

    ctx.fillStyle = "#a1a1aa";
    ctx.font = "11px Inter, sans-serif";
    [300, 500, 700, 900, 1000].forEach((g, idx, arr) => {
      const x = padL + ((g - PHASE_G_MIN) / (PHASE_G_MAX - PHASE_G_MIN)) * plotW;
      ctx.textAlign = idx === 0 ? "left" : idx === arr.length - 1 ? "right" : "center";
      ctx.fillText(`${g} 条/mm`, x, padT + plotH + 17);
    });
    [0.05, 0.2, 0.4, 0.6].forEach((s) => {
      const y = padT + ((s - PHASE_SLIT_MIN) / (PHASE_SLIT_MAX - PHASE_SLIT_MIN)) * plotH;
      ctx.textAlign = "right";
      ctx.fillText(`${s.toFixed(2)} mm`, padL - 8, y + 4);
    });

    ctx.fillStyle = "#71717a";
    ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("光栅刻线密度 g (条/mm)", padL + plotW / 2, cssH - 9);
    ctx.save();
    ctx.translate(16, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("入射狭缝 wₛ (mm)", 0, 0);
    ctx.restore();

    return off;
  }, [
    preset,
    order,
    config.illuminatedWidthMm,
    config.screenDistanceMm,
    config.detectorWidthMm,
    config.detectorPixels
  ]);

  useEffect(() => {
    const canvas = phaseCanvasRef.current;
    if (!canvas || !phaseBgCanvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = 860;
    const cssH = 238;
    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(phaseBgCanvas, 0, 0, cssW, cssH);

    const padL = 72;
    const padR = 24;
    const padT = 16;
    const padB = 46;
    const plotW = cssW - padL - padR;
    const plotH = cssH - padT - padB;
    const midWl = (preset.lambda1Nm + preset.lambda2Nm) / 2;
    const deltaWl = Math.abs(preset.lambda2Nm - preset.lambda1Nm);

    const clampedG = Math.max(PHASE_G_MIN, Math.min(PHASE_G_MAX, config.grooveDensityPerMm));
    const clampedSlit = Math.max(PHASE_SLIT_MIN, Math.min(PHASE_SLIT_MAX, config.slitWidthMm));
    const curX = padL + ((clampedG - PHASE_G_MIN) / (PHASE_G_MAX - PHASE_G_MIN)) * plotW;
    const curY = padT + ((clampedSlit - PHASE_SLIT_MIN) / (PHASE_SLIT_MAX - PHASE_SLIT_MIN)) * plotH;

    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, padT + plotH);
    ctx.moveTo(padL, curY);
    ctx.lineTo(padL + plotW, curY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#09090b";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(curX, curY, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (phaseHover) {
      const hBr = computeBroadeningBreakdown(midWl, order, {
        ...config,
        grooveDensityPerMm: phaseHover.g,
        slitWidthMm: phaseHover.slit
      });
      const hx = padL + ((phaseHover.g - PHASE_G_MIN) / (PHASE_G_MAX - PHASE_G_MIN)) * plotW;
      const hy = padT + ((phaseHover.slit - PHASE_SLIT_MIN) / (PHASE_SLIT_MAX - PHASE_SLIT_MIN)) * plotH;
      const ratio = hBr.totalFwhmNm / Math.max(1e-6, deltaWl);
      const stateStr = ratio < 0.85 ? "可清晰分辨" : ratio < 1.15 ? "临界" : "混叠";
      const txt1 = `g = ${phaseHover.g} 条/mm · wₛ = ${phaseHover.slit.toFixed(2)} mm`;
      const txt2 = `FWHM = ${hBr.totalFwhmNm.toFixed(3)} nm · ${stateStr}`;
      const bw = 204;
      const bh = 40;
      const bx = hx + 12 + bw > padL + plotW ? hx - 12 - bw : hx + 12;
      const by = Math.max(padT + 4, Math.min(padT + plotH - bh - 4, hy - bh / 2));
      ctx.fillStyle = "rgba(12, 12, 16, 0.93)";
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = "#fafafa";
      ctx.font = '600 11px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.textAlign = "left";
      ctx.fillText(txt1, bx + 9, by + 16);
      ctx.fillStyle = ratio < 0.85 ? "#34d399" : ratio < 1.15 ? "#fbbf24" : "#fb7185";
      ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.fillText(txt2, bx + 9, by + 32);
    }
  }, [phaseBgCanvas, preset, order, config, phaseHover]);

  const pointerToPhaseParams = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 860;
    const y = ((e.clientY - rect.top) / rect.height) * 238;
    const padL = 72;
    const padR = 24;
    const padT = 16;
    const padB = 46;
    const plotW = 860 - padL - padR;
    const plotH = 238 - padT - padB;
    const fx = Math.max(0, Math.min(1, (x - padL) / plotW));
    const fy = Math.max(0, Math.min(1, (y - padT) / plotH));
    return {
      g: Math.round((PHASE_G_MIN + fx * (PHASE_G_MAX - PHASE_G_MIN)) / 10) * 10,
      slit: Math.round((PHASE_SLIT_MIN + fy * (PHASE_SLIT_MAX - PHASE_SLIT_MIN)) * 100) / 100
    };
  };

  const applyPhasePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { g, slit } = pointerToPhaseParams(e);
    onConfigChange({ ...config, grooveDensityPerMm: g, slitWidthMm: slit });
  };

  const handlePhaseKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (e.key === "Escape") {
      setPhaseHover(null);
      e.currentTarget.blur();
      setLiveStatus("已退出二维分辨相图键盘调节");
      return;
    }

    let nextG = Math.max(PHASE_G_MIN, Math.min(PHASE_G_MAX, config.grooveDensityPerMm));
    let nextSlit = Math.max(PHASE_SLIT_MIN, Math.min(PHASE_SLIT_MAX, config.slitWidthMm));
    const gStep = e.key === "PageUp" || e.key === "PageDown" ? 100 : e.shiftKey ? 50 : 10;
    const slitStep = e.key === "PageUp" || e.key === "PageDown" ? 0.1 : e.shiftKey ? 0.05 : 0.01;
    let handled = true;

    if (e.key === "ArrowRight") {
      nextG = Math.min(PHASE_G_MAX, nextG + gStep);
    } else if (e.key === "ArrowLeft") {
      nextG = Math.max(PHASE_G_MIN, nextG - gStep);
    } else if (e.key === "ArrowDown") {
      nextSlit = Math.min(PHASE_SLIT_MAX, Math.round((nextSlit + slitStep) * 100) / 100);
    } else if (e.key === "ArrowUp") {
      nextSlit = Math.max(PHASE_SLIT_MIN, Math.round((nextSlit - slitStep) * 100) / 100);
    } else if (e.key === "PageUp") {
      nextG = Math.min(PHASE_G_MAX, nextG + gStep);
    } else if (e.key === "PageDown") {
      nextG = Math.max(PHASE_G_MIN, nextG - gStep);
    } else if (e.key === "Home") {
      nextG = PHASE_G_MIN;
    } else if (e.key === "End") {
      nextG = PHASE_G_MAX;
    } else {
      handled = false;
    }

    if (!handled) return;
    e.preventDefault();
    const nextCfg = { ...config, grooveDensityPerMm: nextG, slitWidthMm: nextSlit };
    onConfigChange(nextCfg);
    const nextAnalysis = analyzeDoubletResolution(preset.lambda1Nm, preset.lambda2Nm, nextCfg, order);
    setLiveStatus(
      `相图工作点：g = ${nextG} 条/mm，狭缝 wₛ = ${nextSlit.toFixed(2)} mm，分辨状态：${nextAnalysis.statusLabel}，有效 FWHM ${nextAnalysis.effectiveFwhmNm.toFixed(3)} nm`
    );
  };

  const handleApplySodiumOptimal = () => {
    const sodiumPreset = ENGINEERING_PRESETS.find((p) => p.id === "high-res-sodium");
    if (sodiumPreset) {
      onConfigChange({ ...sodiumPreset.config });
    }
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
      `g = ${config.grooveDensityPerMm} 条/mm，W = ${config.illuminatedWidthMm.toFixed(1)} mm，wₛ = ${config.slitWidthMm.toFixed(2)} mm，L = ${config.screenDistanceMm} mm，m = ${order}`
    );
  };

  const statusTone =
    analysis.status === "resolved" ? "ok" : analysis.status === "marginal" ? "warn" : "danger";

  return (
    <div className="studio-container">
      <div className="view-toolbar">
        <div className="seg-group" role="tablist" aria-label="双谱线预设">
          {DOUBLET_PRESETS.map((d) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={doubletId === d.id}
              className={`seg-btn ${doubletId === d.id ? "active" : ""}`}
              onClick={() => setDoubletId(d.id)}
            >
              {d.name.split("（")[0]}
            </button>
          ))}
        </div>

        <div className="row-inline">
          <button type="button" className="btn btn-primary btn-sm" onClick={handleApplySodiumOptimal}>
            <Sparkle size={16} weight="duotone" />
            <span>钠双线高分辨预设</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleExportPng}>
            <Camera size={16} weight="duotone" />
            <span>导出报告图</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleExportResolutionCsv}>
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
                <span>分辨状态</span>
                <HelpTip
                  title="瑞利判据与波谷对比度"
                  body="等强度双峰叠加时，若两峰中间波谷相对峰值下陷 ≥ 19%（谷值 ≤ 0.81）且像素跨越 ≥ 2 px，满足瑞利可分辨判据。"
                  formula={
                    <MathEq>
                      <Var>C</Var> = <Frac num={<><Var sub="peak">I</Var> − <Var sub="dip">I</Var></>} den={<Var sub="peak">I</Var>} /> ≥ 0.19
                    </MathEq>
                  }
                  liveCalc={`当前波谷下陷 ${(analysis.dipContrast * 100).toFixed(1)}%，跨度 ${analysis.pixelSeparation.toFixed(1)} px → ${analysis.statusLabel}`}
                  condition="等强双峰高斯卷积近似，兼顾探测器奈奎斯特采样下限（≥ 2 px）。"
                />
              </span>
              <div style={{ marginTop: 2 }}>
                <span className={`status-chip ${statusTone}`}>
                  <span className="status-dot" />
                  {analysis.statusLabel}
                </span>
              </div>
              <span className="metric-cell-sub">
                波谷对比度 {(analysis.dipContrast * 100).toFixed(1)}%
              </span>
            </div>
            <div className="metric-cell">
              <span className="metric-cell-label">
                <span>理论 R / 需求 R</span>
                <HelpTip
                  title="光栅理论分辨本领"
                  body="分辨相邻波长 Δλ 所需最低分辨本领为 λ/Δλ；光栅固有理论分辨本领等于衍射级次与总有效刻线数之积。"
                  formula={
                    <MathEq>
                      <Var sub="ideal">R</Var> = |<Var>m</Var>|<Var>N</Var> ≥ <Frac num="λ" den="Δλ" />
                    </MathEq>
                  }
                  liveCalc={`|${order}| × ${Math.round(config.grooveDensityPerMm * config.illuminatedWidthMm)} = ${Math.round(analysis.theoreticalResolvingPower)}（需求 ${Math.round(analysis.requiredResolvingPower)}）`}
                  condition="固有分辨极限与屏距 L 无关，仅由级次 m、刻线密度 g 与有效宽度 W 决定。"
                />
              </span>
              <strong className="metric-cell-value">
                {Math.round(analysis.theoreticalResolvingPower)} /{" "}
                {Math.round(analysis.requiredResolvingPower)}
              </strong>
              <span className="metric-cell-sub">
                {analysis.theoreticalResolvingPower >= analysis.requiredResolvingPower
                  ? "固有分辨本领达标"
                  : "固有分辨本领不足"}
              </span>
            </div>
            <div className="metric-cell">
              <span className="metric-cell-label">
                <span>有效 FWHM</span>
                <HelpTip
                  title="三源综合仪器展宽模型"
                  body="总半高全宽由光栅衍射、入射狭缝宽度与 CCD 像素间距三项展宽按方和根合成。"
                  formula={
                    <MathEq>
                      Δλ<sub>eff</sub> ={" "}
                      <Sqrt>
                        Δλ<sub>diff</sub>
                        <sup>2</sup> + Δλ<sub>slit</sub>
                        <sup>2</sup> + Δλ<sub>px</sub>
                        <sup>2</sup>
                      </Sqrt>
                    </MathEq>
                  }
                  liveCalc={`√(${broadening.diffractionFwhmNm.toFixed(3)}² + ${broadening.slitFwhmNm.toFixed(3)}² + ${broadening.pixelFwhmNm.toFixed(3)}²) = ${analysis.effectiveFwhmNm.toFixed(3)} nm`}
                  condition="独立高斯展宽卷积近似；实际需有效 FWHM < Δλ 才可清晰分离。"
                />
              </span>
              <strong className="metric-cell-value">{analysis.effectiveFwhmNm.toFixed(3)} nm</strong>
              <span className="metric-cell-sub">间隔 Δλ = {analysis.deltaLambdaNm.toFixed(1)} nm</span>
            </div>
            <div className="metric-cell">
              <span className="metric-cell-label">屏上间隔</span>
              <strong className="metric-cell-value">{analysis.spatialSeparationMm.toFixed(3)} mm</strong>
              <span className="metric-cell-sub">跨越 {analysis.pixelSeparation.toFixed(1)} px</span>
            </div>
          </div>

          <section className="panel" style={{ padding: 16 }}>
            <div className="panel-header" style={{ marginBottom: 10 }}>
              <h2 className="panel-title">
                双谱线放大轮廓（{preset.lambda1Nm} / {preset.lambda2Nm} nm）
              </h2>
              <span className="panel-hint">
                衍射 {broadening.diffractionFwhmNm.toFixed(3)} · 狭缝{" "}
                {broadening.slitFwhmNm.toFixed(3)} · 像素 {broadening.pixelFwhmNm.toFixed(3)} nm
              </span>
            </div>
            <div className="viewport-frame">
              <AccessibleCanvas
                ref={canvasRef}
                label={`双谱线放大轮廓图（${preset.lambda1Nm} 与 ${preset.lambda2Nm} nm，状态：${analysis.statusLabel}）`}
                description={`双谱线 ${preset.name}，间隔 Δλ = ${analysis.deltaLambdaNm.toFixed(1)} nm，有效 FWHM = ${analysis.effectiveFwhmNm.toFixed(3)} nm（衍射 ${broadening.diffractionFwhmNm.toFixed(3)}、狭缝 ${broadening.slitFwhmNm.toFixed(3)}、像素 ${broadening.pixelFwhmNm.toFixed(3)} nm），判定结果：${analysis.statusLabel}。`}
              />
            </div>
          </section>

          <section className="panel" style={{ padding: 16 }}>
            <div className="panel-header" style={{ marginBottom: 10 }}>
              <div className="panel-title-wrap">
                <h2 className="panel-title">二维分辨相图（g × wₛ）</h2>
                <HelpTip
                  title="点击或拖拽工作点"
                  body="绿区代表可清晰分辨，黄区临界，红区混叠；拖动图中白色圆点或使用方向键可实时跨越物理分辨边界。"
                />
              </div>
              <div className="row-inline">
                <span className="status-chip ok">
                  <span className="status-dot" />
                  可分辨
                </span>
                <span className="status-chip warn">
                  <span className="status-dot" />
                  临界
                </span>
                <span className="status-chip danger">
                  <span className="status-dot" />
                  混叠
                </span>
              </div>
            </div>
            <div className="viewport-frame">
              <AccessibleCanvas
                ref={phaseCanvasRef}
                interactive
                label={`二维分辨相图（当前工作点 g = ${config.grooveDensityPerMm} 条/mm，wₛ = ${config.slitWidthMm.toFixed(2)} mm，${analysis.statusLabel}）`}
                description={`横轴光栅刻线密度 g（${PHASE_G_MIN} 至 ${PHASE_G_MAX} 条/mm），纵轴入射狭缝 wₛ（${PHASE_SLIT_MIN.toFixed(2)} 至 ${PHASE_SLIT_MAX.toFixed(2)} mm），当前状态：${analysis.statusLabel}。按左右方向键调节 g，按上下方向键调节 wₛ，Shift+方向键粗调，Home/End 跳至最小或最大刻线密度，Escape 退出。`}
                style={{ cursor: draggingPhase ? "grabbing" : "crosshair" }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDraggingPhase(true);
                  applyPhasePointer(e);
                }}
                onPointerMove={(e) => {
                  setPhaseHover(pointerToPhaseParams(e));
                  if (draggingPhase) applyPhasePointer(e);
                }}
                onPointerLeave={() => {
                  if (!draggingPhase) setPhaseHover(null);
                }}
                onPointerUp={(e) => {
                  if (draggingPhase) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                    setDraggingPhase(false);
                  }
                }}
                onPointerCancel={() => setDraggingPhase(false)}
                onKeyDown={handlePhaseKeyDown}
              />
              <LiveStatusRegion message={liveStatus} throttleMs={280} />
            </div>
          </section>

          <section className="panel">
            <div className="panel-header" style={{ marginBottom: 10 }}>
              <div className="panel-title-wrap">
                <h2 className="panel-title">物理辨析：拉远屏距 L 不改变光栅固有分辨本领 R</h2>
                <HelpTip
                  title="核心答辩考点"
                  body="L 增大提高空间线色散 dx/dλ，可缓解狭缝和像素颗粒限制，但光栅衍射极限 R = |m|N 仅取决于级次与有效刻线数。"
                />
              </div>
            </div>
            <div className="two-col">
              <div className="callout">
                <strong>短屏距 L = 120 mm</strong>
                <div>
                  R = {Math.round(distanceComparison.shortL.theoreticalResolvingPower)} · 线色散{" "}
                  {distanceComparison.shortL.linearDispersionMmPerNm.toFixed(3)} mm/nm · 狭缝展宽{" "}
                  {distanceComparison.shortL.slitFwhmNm.toFixed(3)} nm
                </div>
              </div>
              <div className="callout">
                <strong>长屏距 L = 280 mm</strong>
                <div>
                  R = {Math.round(distanceComparison.longL.theoreticalResolvingPower)}（不变）· 线色散{" "}
                  {distanceComparison.longL.linearDispersionMmPerNm.toFixed(3)} mm/nm（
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

        <aside className="inspector" aria-label="分辨能力参数">
          <div className="inspector-section">
            <span className="inspector-heading">衍射级次与光栅</span>
            <div className="choice-grid-2">
              {[1, 2].map((m) => (
                <ChoiceTileButton
                  key={m}
                  active={order === m}
                  onClick={() => setOrder(m)}
                >
                  第 {m} 级（R × {m}）
                </ChoiceTileButton>
              ))}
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
              label="照明宽度 W"
              value={config.illuminatedWidthMm}
              min={0.5}
              max={15}
              step={0.5}
              formatValue={(v) => `${v.toFixed(1)} mm`}
              onChange={(v) => onConfigChange({ ...config, illuminatedWidthMm: v })}
            />
          </div>

          <div className="inspector-section">
            <span className="inspector-heading">狭缝与采样</span>
            <SliderControl
              label="入射狭缝 wₛ"
              value={config.slitWidthMm}
              min={0.05}
              max={1.0}
              step={0.01}
              formatValue={(v) => `${v.toFixed(2)} mm`}
              onChange={(v) => onConfigChange({ ...config, slitWidthMm: v })}
            />
            <SliderControl
              label="观察屏距 L"
              value={config.screenDistanceMm}
              min={100}
              max={300}
              step={5}
              unit="mm"
              onChange={(v) => onConfigChange({ ...config, screenDistanceMm: v })}
            />
            <SliderControl
              label="采样像素"
              value={config.detectorPixels}
              min={256}
              max={2048}
              step={128}
              unit="px"
              onChange={(v) => onConfigChange({ ...config, detectorPixels: v })}
            />
          </div>

          <div className="inspector-section">
            <div className="callout">
              <strong>当前双线：</strong>
              {preset.note}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
