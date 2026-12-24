import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AccessibleCanvas } from "../../components/AccessibleCanvas";
import { LiveStatusRegion } from "../../components/LiveStatusRegion";
import type { AbsorptionMedium, AbsorptionSample } from "../../physics/absorptionAndPhoto";
import type {
  DoubleSlitSample,
  SpectrometerSimulationResult,
  SpectrumSource
} from "../../physics/types";
import { wavelengthToCss, wavelengthToRgb } from "../../physics/wavelengthColor";
import type { BenchMode } from "./OpticalBenchCanvas";
import {
  drawRoundedBox,
  drawSpectralWaterfall,
  ensureCanvasBackingSize
} from "./spectralChartCanvas";

export interface MonoCoherentPoint {
  angleDeg: number;
  positionMm: number;
  intensity: number;
}

export interface SpectrumChartPanelProps {
  mode: BenchMode;
  activeSource: SpectrumSource;
  simResult: SpectrometerSimulationResult;
  overlayResult: SpectrometerSimulationResult | null;
  absorptionSamples: AbsorptionSample[];
  absorptionMedium: AbsorptionMedium;
  monoCoherentProfile: MonoCoherentPoint[];
  doubleSlitSamples: DoubleSlitSample[];
  monoWavelengthNm: number;
  dsWavelengthNm: number;
  dsEnvelope: boolean;
  coherentSlitN?: number;
  grooveDensityPerMm?: number;
  screenDistanceMm?: number;
  staticCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  onHoverWavelengthChange?: (wavelengthNm: number | null) => void;
}

const CSS_W = 880;
const CSS_H = 318;
const PAD_L = 58;
const PAD_R = 24;
const BAND_TOP = 22;
const BAND_H = 52;
const CHART_TOP = 104;
const CHART_H = 162;
const BASELINE_Y = CHART_TOP + CHART_H;
const PLOT_W = CSS_W - PAD_L - PAD_R;

interface PlacedPeak {
  idx: number;
  x: number;
  y: number;
  wl: number;
  intensity: number;
  tag: string;
  tier: number;
}

export const SpectrumChartPanel = memo(function SpectrumChartPanel({
  mode,
  activeSource,
  simResult,
  overlayResult,
  absorptionSamples,
  absorptionMedium,
  monoCoherentProfile,
  doubleSlitSamples,
  monoWavelengthNm,
  dsWavelengthNm,
  dsEnvelope,
  coherentSlitN,
  grooveDensityPerMm,
  screenDistanceMm,
  staticCanvasRef,
  onHoverWavelengthChange
}: SpectrumChartPanelProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [probeStatus, setProbeStatus] = useState<string>("");
  const internalBaseRef = useRef<HTMLCanvasElement>(null);
  const baseCanvasRef = staticCanvasRef ?? internalBaseRef;
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);

  const forwardHoverToParent = Boolean(onHoverWavelengthChange);

  // Reset hover state cleanly on mode change or 2D/3D view switch
  useEffect(() => {
    setHoverIdx(null);
  }, [mode, forwardHoverToParent]);

  const hoveredWavelengthNm = useMemo(() => {
    if (hoverIdx === null) return null;
    if (mode === "multi-wavelength") return simResult.samples[hoverIdx]?.invertedWavelengthNm ?? null;
    if (mode === "absorption") return absorptionSamples[hoverIdx]?.wavelengthNm ?? null;
    return null;
  }, [hoverIdx, mode, simResult.samples, absorptionSamples]);

  // Forward hovered wavelength to parent ONLY when callback is provided (2D mode)
  useEffect(() => {
    if (!onHoverWavelengthChange) return;
    onHoverWavelengthChange(hoveredWavelengthNm);
  }, [hoveredWavelengthNm, onHoverWavelengthChange]);

  // Memoize peak detection, sorting, and 2-tier label placement so hover never re-scans samples
  const placedPeaks = useMemo<PlacedPeak[]>(() => {
    if (mode !== "multi-wavelength") return [];
    const samples = simResult.samples;
    if (samples.length < 7) return [];

    const detectedPeaks: Array<Omit<PlacedPeak, "tier">> = [];
    for (let i = 3; i < samples.length - 3; i++) {
      const cur = samples[i].intensity;
      if (cur < 0.14) continue;
      let isMax = true;
      for (let k = -3; k <= 3; k++) {
        if (k !== 0 && samples[i + k].intensity > cur) {
          isMax = false;
          break;
        }
      }
      const wl = samples[i].invertedWavelengthNm;
      if (!isMax || wl === null || wl < 360 || wl > 820) continue;

      const matchLine = activeSource.lines?.find((l) => Math.abs(l.wavelengthNm - wl) <= 3.0);
      const shortSymbol = matchLine?.label ? matchLine.label.split(" ")[0] : "";
      const tag = shortSymbol ? `${shortSymbol} ${wl.toFixed(1)}` : `${wl.toFixed(1)} nm`;
      detectedPeaks.push({
        idx: i,
        x: PAD_L + (i / (samples.length - 1)) * PLOT_W,
        y: BASELINE_Y - Math.min(1, cur) * CHART_H,
        wl,
        intensity: cur,
        tag
      });
    }
    detectedPeaks.sort((a, b) => b.intensity - a.intensity);

    const placed: PlacedPeak[] = [];
    for (const pk of detectedPeaks) {
      if (placed.length >= 6) break;
      const tooCloseSameTier = (tier: number) =>
        placed.some((p) => p.tier === tier && Math.abs(p.x - pk.x) < 76);
      if (!tooCloseSameTier(0)) {
        placed.push({ ...pk, tier: 0 });
      } else if (
        placed.every((p) => Math.abs(p.x - pk.x) >= 24) &&
        !tooCloseSameTier(1)
      ) {
        placed.push({ ...pk, tier: 1 });
      }
    }
    return placed;
  }, [mode, simResult.samples, activeSource.lines]);

  // Layer 1: Static base spectrum chart (redraws ONLY when mode or simulation inputs change)
  useEffect(() => {
    const canvas = baseCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    ensureCanvasBackingSize(canvas, CSS_W, CSS_H, dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, CSS_W, CSS_H);

    // 1. Darkroom Simulated Spectral Band Strip
    ctx.fillStyle = "#040406";
    ctx.fillRect(PAD_L, BAND_TOP, PLOT_W, BAND_H);

    if (mode === "multi-wavelength") {
      const samples = simResult.samples;
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        if (s.intensity < 0.006) continue;
        const x0 = PAD_L + (i / samples.length) * PLOT_W;
        const w = Math.max(1.4, PLOT_W / samples.length + 0.6);
        const wl = s.invertedWavelengthNm;
        if (wl !== null && wl >= 380 && wl <= 780) {
          const { r, g, b } = wavelengthToRgb(wl, Math.min(1, s.intensity));
          if (s.intensity > 0.35) {
            ctx.fillStyle = `rgba(${r},${g},${b},${(0.28 * Math.min(1, s.intensity)).toFixed(2)})`;
            ctx.fillRect(x0 - 2.2, BAND_TOP + 2, w + 4.4, BAND_H - 4);
          }
          ctx.fillStyle = `rgb(${r},${g},${b})`;
        } else {
          const lum = Math.round(240 * Math.min(1, s.intensity));
          ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
        }
        ctx.fillRect(x0, BAND_TOP + 2, w, BAND_H - 4);
      }
    } else if (mode === "absorption") {
      for (let i = 0; i < absorptionSamples.length; i++) {
        const s = absorptionSamples[i];
        const x0 = PAD_L + (i / absorptionSamples.length) * PLOT_W;
        const w = Math.max(1.6, PLOT_W / absorptionSamples.length + 0.6);
        const { r, g, b } = wavelengthToRgb(s.wavelengthNm, Math.min(1, s.transmittedIntensity));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x0, BAND_TOP + 2, w, BAND_H - 4);
      }
      ctx.font = '500 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.textAlign = "center";
      let lastLabelX = -100;
      for (const line of absorptionMedium.lines) {
        const lx = PAD_L + ((line.wavelengthNm - 380) / 400) * PLOT_W;
        ctx.fillStyle = "rgba(250, 250, 250, 0.72)";
        ctx.fillRect(lx - 0.5, BAND_TOP - 5, 1, 7);
        if (lx - lastLabelX >= 36) {
          ctx.fillText(line.label, lx, BAND_TOP - 7);
          lastLabelX = lx;
        }
      }
    } else if (mode === "monochromatic") {
      for (let i = 0; i < monoCoherentProfile.length; i++) {
        const p = monoCoherentProfile[i];
        if (p.intensity < 0.008) continue;
        const x0 = PAD_L + (i / monoCoherentProfile.length) * PLOT_W;
        const w = Math.max(1.4, PLOT_W / monoCoherentProfile.length + 0.6);
        ctx.fillStyle = wavelengthToCss(monoWavelengthNm, 1, p.intensity);
        ctx.fillRect(x0, BAND_TOP + 2, w, BAND_H - 4);
      }
    } else {
      for (let i = 0; i < doubleSlitSamples.length; i++) {
        const p = doubleSlitSamples[i];
        const x0 = PAD_L + (i / doubleSlitSamples.length) * PLOT_W;
        const w = Math.max(1.4, PLOT_W / doubleSlitSamples.length + 0.6);
        ctx.fillStyle = wavelengthToCss(dsWavelengthNm, 1, p.intensity);
        ctx.fillRect(x0, BAND_TOP + 2, w, BAND_H - 4);
      }
    }

    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD_L, BAND_TOP, PLOT_W, BAND_H);

    // 2. Scientific Grid + Y Axis Ticks & Physical Title
    for (let g = 0; g <= 4; g++) {
      const y = CHART_TOP + (CHART_H * g) / 4;
      ctx.strokeStyle = g === 4 ? "rgba(255, 255, 255, 0.18)" : "rgba(255, 255, 255, 0.065)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(PAD_L, y);
      ctx.lineTo(PAD_L + PLOT_W, y);
      ctx.stroke();

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText((1 - g * 0.25).toFixed(2), PAD_L - 9, y + 4);
    }

    ctx.save();
    ctx.translate(15, CHART_TOP + CHART_H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#71717a";
    ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(mode === "absorption" ? "相对透射光强 T·I" : "相对光强 I / I₀", 0, 0);
    ctx.restore();

    const drawSimpleCurve = (
      len: number,
      getVal: (idx: number) => number,
      strokeColor: string,
      fillAlpha = 0,
      dashed = false
    ) => {
      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const x = PAD_L + (i / Math.max(1, len - 1)) * PLOT_W;
        const y = BASELINE_Y - Math.min(1, Math.max(0, getVal(i))) * CHART_H;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = dashed ? 1.45 : 2.1;
      ctx.setLineDash(dashed ? [5, 4] : []);
      ctx.stroke();
      ctx.setLineDash([]);

      if (fillAlpha > 0) {
        ctx.lineTo(PAD_L + PLOT_W, BASELINE_Y);
        ctx.lineTo(PAD_L, BASELINE_Y);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, CHART_TOP, 0, BASELINE_Y);
        const topCol = strokeColor.startsWith("rgb(")
          ? strokeColor.replace("rgb(", "rgba(").replace(")", `, ${fillAlpha})`)
          : `rgba(244, 244, 245, ${fillAlpha})`;
        const botCol = strokeColor.startsWith("rgb(")
          ? strokeColor.replace("rgb(", "rgba(").replace(")", ", 0.02)")
          : "rgba(244, 244, 245, 0.02)";
        grad.addColorStop(0, topCol);
        grad.addColorStop(1, botCol);
        ctx.fillStyle = grad;
        ctx.fill();
      }
    };

    // 3. Mode-Specific Curves, Memoized Peak Callouts & Axes
    let xAxisTitle = "";
    if (mode === "multi-wavelength") {
      xAxisTitle = "观察屏坐标 x (mm) · 一级反演波长 λ (nm)";
      if (overlayResult) {
        drawSimpleCurve(
          overlayResult.samples.length,
          (i) => overlayResult.samples[i].intensity,
          "rgba(251, 191, 36, 0.85)",
          0,
          true
        );
      }
      const len = simResult.samples.length;
      drawSpectralWaterfall(ctx, {
        len,
        getX: (i) => PAD_L + (i / Math.max(1, len - 1)) * PLOT_W,
        getVal: (i) => simResult.samples[i].intensity,
        getWl: (i) => simResult.samples[i].invertedWavelengthNm,
        chartTop: CHART_TOP,
        chartHeight: CHART_H,
        baselineY: BASELINE_Y,
        topAlpha: 0.46,
        midStopOffset: 0.65,
        midDarkAlpha: 0.7,
        bottomDarkAlpha: 0.95,
        drawTopLine: true
      });

      ctx.font = '500 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
      for (const pk of placedPeaks) {
        const col = wavelengthToCss(pk.wl, 1);
        const tw = ctx.measureText(pk.tag).width + 18;
        const bx = Math.max(PAD_L + 2, Math.min(PAD_L + PLOT_W - tw - 2, pk.x - tw / 2));
        const by = Math.max(CHART_TOP - 22, pk.y - (pk.tier === 0 ? 25 : 44));

        ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pk.x, pk.y - 3);
        ctx.lineTo(pk.x, by + 17);
        ctx.stroke();

        drawRoundedBox(ctx, bx, by, tw, 17, 5);
        ctx.fillStyle = "rgba(12, 12, 16, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
        ctx.stroke();

        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(bx + 7, by + 8.5, 2.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#e4e4e7";
        ctx.textAlign = "left";
        ctx.fillText(pk.tag, bx + 13, by + 12);
      }

      const ticks = 5;
      ctx.fillStyle = "#a1a1aa";
      ctx.font = "11px Inter, sans-serif";
      for (let t = 0; t <= ticks; t++) {
        const idx = Math.round((t / ticks) * (simResult.samples.length - 1));
        const s = simResult.samples[idx];
        const x = PAD_L + (t / ticks) * PLOT_W;
        const wlText =
          s.invertedWavelengthNm !== null && s.invertedWavelengthNm <= 1200
            ? `${s.invertedWavelengthNm.toFixed(0)} nm`
            : "—";
        ctx.textAlign = t === 0 ? "left" : t === ticks ? "right" : "center";
        ctx.fillText(`${s.positionMm.toFixed(1)} mm (${wlText})`, x, BASELINE_Y + 19);
      }
    } else if (mode === "absorption") {
      xAxisTitle = "光谱波长 λ (nm)";
      drawSimpleCurve(
        absorptionSamples.length,
        (i) => absorptionSamples[i].continuum,
        "rgba(161, 161, 170, 0.55)",
        0,
        true
      );
      const len = absorptionSamples.length;
      drawSpectralWaterfall(ctx, {
        len,
        getX: (i) => PAD_L + (i / Math.max(1, len - 1)) * PLOT_W,
        getVal: (i) => absorptionSamples[i].transmittedIntensity,
        getWl: (i) => absorptionSamples[i].wavelengthNm,
        chartTop: CHART_TOP,
        chartHeight: CHART_H,
        baselineY: BASELINE_Y,
        topAlpha: 0.46,
        midStopOffset: 0.65,
        midDarkAlpha: 0.7,
        bottomDarkAlpha: 0.95,
        drawTopLine: true
      });
      ctx.fillStyle = "#a1a1aa";
      ctx.font = "11px Inter, sans-serif";
      [380, 460, 540, 620, 700, 780].forEach((wl, i, arr) => {
        const x = PAD_L + ((wl - 380) / 400) * PLOT_W;
        ctx.textAlign = i === 0 ? "left" : i === arr.length - 1 ? "right" : "center";
        ctx.fillText(`${wl} nm`, x, BASELINE_Y + 19);
      });
    } else if (mode === "monochromatic") {
      xAxisTitle = "光栅衍射角 θ (°)";
      drawSimpleCurve(
        monoCoherentProfile.length,
        (i) => monoCoherentProfile[i].intensity,
        wavelengthToCss(monoWavelengthNm),
        0.34
      );
      ctx.fillStyle = "#a1a1aa";
      ctx.font = "11px Inter, sans-serif";
      [-45, -30, -15, 0, 15, 30, 45].forEach((deg, i, arr) => {
        const x = PAD_L + ((deg + 52) / 104) * PLOT_W;
        ctx.textAlign = i === 0 ? "left" : i === arr.length - 1 ? "right" : "center";
        ctx.fillText(`${deg}°`, x, BASELINE_Y + 19);
      });
    } else {
      xAxisTitle = "观察屏横向坐标 x (mm)";
      if (dsEnvelope) {
        drawSimpleCurve(
          doubleSlitSamples.length,
          (i) => doubleSlitSamples[i].envelope,
          "rgba(244, 244, 245, 0.45)",
          0,
          true
        );
      }
      drawSimpleCurve(
        doubleSlitSamples.length,
        (i) => doubleSlitSamples[i].intensity,
        wavelengthToCss(dsWavelengthNm),
        0.34
      );
      ctx.fillStyle = "#a1a1aa";
      ctx.font = "11px Inter, sans-serif";
      [-5, -2.5, 0, 2.5, 5].forEach((mm, i, arr) => {
        const x = PAD_L + ((mm + 5) / 10) * PLOT_W;
        ctx.textAlign = i === 0 ? "left" : i === arr.length - 1 ? "right" : "center";
        ctx.fillText(`${mm.toFixed(1)} mm`, x, BASELINE_Y + 19);
      });
    }

    // X-axis physical title
    ctx.fillStyle = "#71717a";
    ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(xAxisTitle, PAD_L + PLOT_W / 2, CSS_H - 9);
  }, [
    baseCanvasRef,
    mode,
    activeSource,
    simResult,
    overlayResult,
    absorptionSamples,
    absorptionMedium,
    monoCoherentProfile,
    doubleSlitSamples,
    monoWavelengthNm,
    dsWavelengthNm,
    dsEnvelope,
    placedPeaks
  ]);

  // Layer 2: Transparent hover overlay canvas (draws ONLY crosshair, probe dot & tooltip card)
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    ensureCanvasBackingSize(canvas, CSS_W, CSS_H, dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CSS_W, CSS_H);

    const probeLen =
      mode === "multi-wavelength"
        ? simResult.samples.length
        : mode === "absorption"
          ? absorptionSamples.length
          : mode === "monochromatic"
            ? monoCoherentProfile.length
            : doubleSlitSamples.length;

    if (hoverIdx === null || probeLen <= 1 || hoverIdx < 0 || hoverIdx >= probeLen) {
      return;
    }

    const x = PAD_L + (hoverIdx / (probeLen - 1)) * PLOT_W;
    let val = 0;
    let swatchColor = "#ffffff";
    let line1 = "";
    let line2 = "";

    if (mode === "multi-wavelength") {
      const s = simResult.samples[hoverIdx];
      val = s.intensity;
      if (s.invertedWavelengthNm && s.invertedWavelengthNm >= 380 && s.invertedWavelengthNm <= 780) {
        swatchColor = wavelengthToCss(s.invertedWavelengthNm, 1);
      }
      line1 = s.invertedWavelengthNm
        ? `λ = ${s.invertedWavelengthNm.toFixed(2)} nm`
        : `x = ${s.positionMm.toFixed(2)} mm`;
      line2 = `x = ${s.positionMm.toFixed(2)} mm · I = ${s.intensity.toFixed(3)}`;
    } else if (mode === "absorption") {
      const s = absorptionSamples[hoverIdx];
      val = s.transmittedIntensity;
      swatchColor = wavelengthToCss(s.wavelengthNm, 1);
      line1 = `λ = ${s.wavelengthNm.toFixed(1)} nm`;
      line2 = `透射率 T = ${(s.transmittance * 100).toFixed(1)}% · I = ${s.transmittedIntensity.toFixed(2)}`;
    } else if (mode === "monochromatic") {
      const s = monoCoherentProfile[hoverIdx];
      val = s.intensity;
      swatchColor = wavelengthToCss(monoWavelengthNm, 1);
      line1 = `θ = ${s.angleDeg.toFixed(2)}°`;
      line2 = `x = ${s.positionMm.toFixed(1)} mm · I = ${s.intensity.toFixed(3)}`;
    } else {
      const s = doubleSlitSamples[hoverIdx];
      val = s.intensity;
      swatchColor = wavelengthToCss(dsWavelengthNm, 1);
      line1 = `x = ${s.positionMm.toFixed(3)} mm`;
      line2 = `I = ${s.intensity.toFixed(3)} · 包络 ${s.envelope.toFixed(2)}`;
    }

    const y = BASELINE_Y - Math.min(1, Math.max(0, val)) * CHART_H;

    ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, BAND_TOP);
    ctx.lineTo(x, BASELINE_Y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Glowing probe dot
    ctx.fillStyle = swatchColor;
    ctx.beginPath();
    ctx.arc(x, y, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Floating dark-glass tooltip card
    const cardW = 196;
    const cardH = 46;
    const flipLeft = x + 14 + cardW > PAD_L + PLOT_W;
    const cardX = flipLeft ? x - 14 - cardW : x + 14;
    const cardY = Math.max(CHART_TOP + 4, Math.min(BASELINE_Y - cardH - 6, y - cardH / 2));

    drawRoundedBox(ctx, cardX, cardY, cardW, cardH, 8);
    ctx.fillStyle = "rgba(14, 14, 18, 0.94)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = swatchColor;
    ctx.beginPath();
    ctx.arc(cardX + 13, cardY + 15, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fafafa";
    ctx.font = '600 12px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(line1, cardX + 23, cardY + 19);

    ctx.fillStyle = "#a1a1aa";
    ctx.font = '400 11px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.fillText(line2, cardX + 11, cardY + 36);
  }, [
    hoverIdx,
    mode,
    simResult.samples,
    absorptionSamples,
    monoCoherentProfile,
    doubleSlitSamples,
    monoWavelengthNm,
    dsWavelengthNm
  ]);

  const formatProbeStatus = (idx: number): string => {
    if (mode === "multi-wavelength") {
      const s = simResult.samples[idx];
      if (!s) return "";
      const wlText = s.invertedWavelengthNm ? `${s.invertedWavelengthNm.toFixed(2)} nm` : "未映射";
      return `像素 #${s.pixelIndex}，位置 ${s.positionMm.toFixed(2)} mm，反演波长 ${wlText}，相对光强 ${s.intensity.toFixed(3)}`;
    }
    if (mode === "absorption") {
      const s = absorptionSamples[idx];
      if (!s) return "";
      return `波长 ${s.wavelengthNm.toFixed(1)} nm，透射率 ${(s.transmittance * 100).toFixed(1)}%`;
    }
    if (mode === "monochromatic") {
      const s = monoCoherentProfile[idx];
      if (!s) return "";
      return `衍射角 ${s.angleDeg.toFixed(2)}°，归一化光强 ${s.intensity.toFixed(3)}`;
    }
    const s = doubleSlitSamples[idx];
    if (!s) return "";
    return `屏位置 ${s.positionMm.toFixed(2)} mm，相对光强 ${s.intensity.toFixed(3)}`;
  };

  const handleChartKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    const probeLen =
      mode === "multi-wavelength"
        ? simResult.samples.length
        : mode === "absorption"
          ? absorptionSamples.length
          : mode === "monochromatic"
            ? monoCoherentProfile.length
            : doubleSlitSamples.length;
    if (probeLen === 0) return;

    if (e.key === "Escape") {
      setHoverIdx(null);
      setProbeStatus("已清除光谱波长探针");
      return;
    }

    let nextIdx: number | null = null;
    const coarse = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      nextIdx = hoverIdx === null ? Math.floor(probeLen / 2) : Math.min(probeLen - 1, hoverIdx + coarse);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      nextIdx = hoverIdx === null ? Math.floor(probeLen / 2) : Math.max(0, hoverIdx - coarse);
    } else if (e.key === "PageUp") {
      nextIdx = hoverIdx === null ? Math.floor(probeLen / 2) : Math.min(probeLen - 1, hoverIdx + 25);
    } else if (e.key === "PageDown") {
      nextIdx = hoverIdx === null ? Math.floor(probeLen / 2) : Math.max(0, hoverIdx - 25);
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = probeLen - 1;
    }

    if (nextIdx === null) return;
    e.preventDefault();
    setHoverIdx(nextIdx);
    const msg = formatProbeStatus(nextIdx);
    if (msg) setProbeStatus(msg);
  };

  const handleChartPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const probeLen =
      mode === "multi-wavelength"
        ? simResult.samples.length
        : mode === "absorption"
          ? absorptionSamples.length
          : mode === "monochromatic"
            ? monoCoherentProfile.length
            : doubleSlitSamples.length;
    if (probeLen <= 1) {
      setHoverIdx(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * CSS_W;
    const frac = (relX - PAD_L) / PLOT_W;
    if (frac < 0 || frac > 1) {
      setHoverIdx(null);
      return;
    }
    setHoverIdx(Math.round(frac * (probeLen - 1)));
  };

  const hoveredMulti =
    hoverIdx !== null && mode === "multi-wavelength" ? simResult.samples[hoverIdx] : null;
  const hoveredAbs =
    hoverIdx !== null && mode === "absorption" ? absorptionSamples[hoverIdx] : null;

  const chartLabel =
    mode === "double-slit"
      ? `双缝干涉条纹与光强分布曲线（λ = ${dsWavelengthNm} nm）`
      : mode === "absorption"
        ? `吸收光谱带与透射率曲线（介质 ${absorptionMedium.name}）`
        : mode === "monochromatic"
          ? `有限缝数衍射角分布曲线（λ = ${monoWavelengthNm} nm${coherentSlitN !== undefined ? `，N = ${coherentSlitN} 缝` : ""}）`
          : `暗室光谱带与光强波长曲线（光源 ${activeSource.name}，覆盖 ${simResult.wavelengthCoverageNm ? `${simResult.wavelengthCoverageNm[0].toFixed(0)} 至 ${simResult.wavelengthCoverageNm[1].toFixed(0)} nm` : "未对准"}）`;

  const chartDescription =
    mode === "multi-wavelength"
      ? `当前光源 ${activeSource.name}${grooveDensityPerMm !== undefined ? `，g = ${grooveDensityPerMm} 条/mm` : ""}${screenDistanceMm !== undefined ? `，L = ${screenDistanceMm} mm` : ""}，理论分辨本领 ${Math.round(simResult.broadeningAt550Nm.theoreticalResolvingPower)}。使用左右方向键步进波长探针，Shift+方向键快进，PageUp/PageDown 大步进，Home/End 跳至首尾像素，Escape 清除探针。`
      : mode === "absorption"
        ? `当前吸收介质 ${absorptionMedium.name}，使用左右方向键查询各波长透射率，Shift+方向键快进，Home/End 跳至首尾，Escape 清除探针。`
        : `当前模式光谱曲线，使用左右方向键探测采样点数值，Shift+方向键快进，Home/End 跳至首尾，Escape 清除探针。`;

  return (
    <div className="viewport-frame">
      <div className="spectrum-canvas-stack">
        <canvas ref={baseCanvasRef} data-testid="spectrum-base-canvas" aria-hidden="true" />
        <AccessibleCanvas
          ref={overlayCanvasRef}
          interactive
          className="spectrum-overlay-canvas"
          data-testid="spectrum-hover-canvas"
          label={chartLabel}
          description={chartDescription}
          onPointerMove={handleChartPointerMove}
          onPointerLeave={() => setHoverIdx(null)}
          onKeyDown={handleChartKeyDown}
        />
      </div>
      <LiveStatusRegion message={probeStatus} throttleMs={280} />
      {mode === "multi-wavelength" ? (
        <div className="viewport-footer">
          <span>{activeSource.sourceRef}</span>
          <span>
            {hoveredMulti ? (
              <>
                <strong>#{hoveredMulti.pixelIndex}</strong> · x ={" "}
                {hoveredMulti.positionMm.toFixed(2)} mm · λ ={" "}
                <strong>
                  {hoveredMulti.invertedWavelengthNm
                    ? `${hoveredMulti.invertedWavelengthNm.toFixed(2)} nm`
                    : "—"}
                </strong>{" "}
                · I = {hoveredMulti.intensity.toFixed(3)}
              </>
            ) : (
              "悬停曲线查看精确波长与光强"
            )}
          </span>
        </div>
      ) : mode === "absorption" ? (
        <div className="viewport-footer">
          <span>{absorptionMedium.sourceRef}</span>
          <span>
            {hoveredAbs ? (
              <>
                λ = <strong>{hoveredAbs.wavelengthNm.toFixed(1)} nm</strong> · 透射率{" "}
                <strong>{(hoveredAbs.transmittance * 100).toFixed(1)}%</strong>
              </>
            ) : (
              "悬停暗线读取波长与吸收透射率"
            )}
          </span>
        </div>
      ) : null}
    </div>
  );
});
