import {
  Camera,
  Crosshair,
  Cube,
  DownloadSimple,
  Plus,
  Stack,
  Trash
} from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibleCanvas } from "../../components/AccessibleCanvas";
import { Frac, MathEq, Sqrt, Var } from "../../components/FormulaMath";
import { HelpTip } from "../../components/HelpTip";
import { LiveStatusRegion } from "../../components/LiveStatusRegion";
import { SliderControl } from "../../components/SliderControl";
import { StudioSelect, StudioSwitch } from "../../components/StudioPrimitives";
import { ALL_SOURCES } from "../../data/spectraDb";
import {
  ABSORPTION_MEDIA,
  simulateAbsorptionSpectrum
} from "../../physics/absorptionAndPhoto";
import {
  computeGratingLinePosition,
  doubleSlitFringeSpacingMm,
  gratingPeriodNm,
  multiSlitCoherentIntensity,
  simulateDoubleSlitProfile
} from "../../physics/grating";
import {
  recommendedDetectorCenterMm,
  simulateSpectrometer
} from "../../physics/spectrometer";
import { downloadCsv, exportReportCanvasPng } from "../../physics/validation";
import { wavelengthToCss, wavelengthToRgb } from "../../physics/wavelengthColor";
import type { SpectrometerConfig, SpectrumSource } from "../../physics/types";
import { Spectrometer3DCanvas } from "../three/Spectrometer3DCanvas";
import { OpticalBenchCanvas, type BenchMode } from "./OpticalBenchCanvas";

interface SpectrometerViewProps {
  config: SpectrometerConfig;
  motionEnabled: boolean;
  onConfigChange: (next: SpectrometerConfig) => void;
}

export function SpectrometerView({
  config,
  motionEnabled,
  onConfigChange
}: SpectrometerViewProps) {
  const [mode, setMode] = useState<BenchMode>("multi-wavelength");
  const [viewDim, setViewDim] = useState<"3d" | "2d">("3d");
  const [sourceId, setSourceId] = useState<string>("mercury");
  const [overlaySourceId, setOverlaySourceId] = useState<string>("none");
  const [blackbodyTempK, setBlackbodyTempK] = useState<number>(2900);
  const [useCustomMix, setUseCustomMix] = useState(false);
  const [customLines, setCustomLines] = useState([
    { wavelengthNm: 450, intensity: 0.85 },
    { wavelengthNm: 532, intensity: 1.0 },
    { wavelengthNm: 635, intensity: 0.9 }
  ]);

  const [absorptionId, setAbsorptionId] = useState<string>("fraunhofer-solar");
  const [absorptionTempK, setAbsorptionTempK] = useState<number>(5600);

  const [monoWavelengthNm, setMonoWavelengthNm] = useState(532);
  const [coherentSlitN, setCoherentSlitN] = useState(12);
  const [showSingleEnvelope, setShowSingleEnvelope] = useState(true);

  const [dsWavelengthNm, setDsWavelengthNm] = useState(550);
  const [dsSeparationMm, setDsSeparationMm] = useState(0.5);
  const [dsSlitWidthMm, setDsSlitWidthMm] = useState(0.08);
  const [dsDistanceMm, setDsDistanceMm] = useState(1000);
  const [dsEnvelope, setDsEnvelope] = useState(true);

  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [liveStatus, setLiveStatus] = useState<string>("");
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);

  const activeSource: SpectrumSource = useMemo(() => {
    if (useCustomMix) {
      return {
        id: "custom-mix",
        name: "自定义混合光谱",
        shortName: "自定义混合",
        kind: "hybrid",
        sourceRef: "用户自定义多波长混合测试光源",
        inReferenceDb: false,
        lines: customLines.map((l, idx) => ({
          wavelengthNm: l.wavelengthNm,
          intensity: l.intensity,
          label: `L${idx + 1} (${l.wavelengthNm} nm)`
        }))
      };
    }
    const base = ALL_SOURCES.find((s) => s.id === sourceId) ?? ALL_SOURCES[0];
    return base.id === "incandescent" ? { ...base, temperatureK: blackbodyTempK } : base;
  }, [sourceId, blackbodyTempK, useCustomMix, customLines]);

  const overlaySource = useMemo(
    () => (overlaySourceId === "none" ? null : ALL_SOURCES.find((s) => s.id === overlaySourceId) ?? null),
    [overlaySourceId]
  );

  const absorptionMedium =
    ABSORPTION_MEDIA.find((m) => m.id === absorptionId) ?? ABSORPTION_MEDIA[0];

  const simResult = useMemo(
    () =>
      simulateSpectrometer(activeSource, {
        ...config,
        includeEnvelope: showSingleEnvelope
      }),
    [activeSource, config, showSingleEnvelope]
  );

  const overlayResult = useMemo(
    () =>
      overlaySource && mode === "multi-wavelength"
        ? simulateSpectrometer(overlaySource, { ...config, includeEnvelope: showSingleEnvelope })
        : null,
    [overlaySource, mode, config, showSingleEnvelope]
  );

  const absorptionSamples = useMemo(
    () =>
      simulateAbsorptionSpectrum(
        absorptionMedium,
        absorptionTempK,
        simResult.broadeningAt550Nm.totalFwhmNm,
        401
      ),
    [absorptionMedium, absorptionTempK, simResult.broadeningAt550Nm.totalFwhmNm]
  );

  const doubleSlitSamples = useMemo(
    () =>
      simulateDoubleSlitProfile({
        wavelengthNm: dsWavelengthNm,
        slitSeparationMm: dsSeparationMm,
        slitWidthMm: dsSlitWidthMm,
        screenDistanceMm: dsDistanceMm,
        screenWidthMm: 10,
        includeSingleSlitEnvelope: dsEnvelope,
        samples: 600
      }),
    [dsWavelengthNm, dsSeparationMm, dsSlitWidthMm, dsDistanceMm, dsEnvelope]
  );

  const dsFringeSpacing = useMemo(
    () => doubleSlitFringeSpacingMm(dsWavelengthNm, dsSeparationMm, dsDistanceMm),
    [dsWavelengthNm, dsSeparationMm, dsDistanceMm]
  );

  const monoCoherentProfile = useMemo(() => {
    const dNm = gratingPeriodNm(config.grooveDensityPerMm);
    const pts: Array<{ angleDeg: number; positionMm: number; intensity: number }> = [];
    const maxAngle = 52;
    const count = 640;
    for (let i = 0; i < count; i++) {
      const angleDeg = -maxAngle + (2 * maxAngle * i) / (count - 1);
      const rad = (angleDeg * Math.PI) / 180;
      const intensity = multiSlitCoherentIntensity(
        Math.sin(rad),
        monoWavelengthNm,
        dNm,
        coherentSlitN,
        0.3,
        showSingleEnvelope
      );
      pts.push({
        angleDeg,
        positionMm: config.screenDistanceMm * Math.tan(rad),
        intensity
      });
    }
    return pts;
  }, [config.grooveDensityPerMm, config.screenDistanceMm, monoWavelengthNm, coherentSlitN, showSingleEnvelope]);

  const hoveredWavelengthNm = useMemo(() => {
    if (hoverIdx === null) return null;
    if (mode === "multi-wavelength") return simResult.samples[hoverIdx]?.invertedWavelengthNm ?? null;
    if (mode === "absorption") return absorptionSamples[hoverIdx]?.wavelengthNm ?? null;
    return null;
  }, [hoverIdx, mode, simResult.samples, absorptionSamples]);

  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 880;
    const cssH = 318;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 58;
    const padR = 24;
    const bandTop = 22;
    const bandH = 52;
    const chartTop = 104;
    const chartH = 162;
    const baselineY = chartTop + chartH;
    const plotW = cssW - padL - padR;

    const drawRoundedBox = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    // 1. Darkroom Simulated Spectral Band Strip
    ctx.fillStyle = "#040406";
    ctx.fillRect(padL, bandTop, plotW, bandH);

    if (mode === "multi-wavelength") {
      const samples = simResult.samples;
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        if (s.intensity < 0.006) continue;
        const x0 = padL + (i / samples.length) * plotW;
        const w = Math.max(1.4, plotW / samples.length + 0.6);
        const wl = s.invertedWavelengthNm;
        if (wl !== null && wl >= 380 && wl <= 780) {
          const { r, g, b } = wavelengthToRgb(wl, Math.min(1, s.intensity));
          if (s.intensity > 0.35) {
            ctx.fillStyle = `rgba(${r},${g},${b},${(0.28 * Math.min(1, s.intensity)).toFixed(2)})`;
            ctx.fillRect(x0 - 2.2, bandTop + 2, w + 4.4, bandH - 4);
          }
          ctx.fillStyle = `rgb(${r},${g},${b})`;
        } else {
          const lum = Math.round(240 * Math.min(1, s.intensity));
          ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
        }
        ctx.fillRect(x0, bandTop + 2, w, bandH - 4);
      }
    } else if (mode === "absorption") {
      for (let i = 0; i < absorptionSamples.length; i++) {
        const s = absorptionSamples[i];
        const x0 = padL + (i / absorptionSamples.length) * plotW;
        const w = Math.max(1.6, plotW / absorptionSamples.length + 0.6);
        const { r, g, b } = wavelengthToRgb(s.wavelengthNm, Math.min(1, s.transmittedIntensity));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x0, bandTop + 2, w, bandH - 4);
      }
      ctx.font = '500 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.textAlign = "center";
      let lastLabelX = -100;
      for (const line of absorptionMedium.lines) {
        const lx = padL + ((line.wavelengthNm - 380) / 400) * plotW;
        ctx.fillStyle = "rgba(250, 250, 250, 0.72)";
        ctx.fillRect(lx - 0.5, bandTop - 5, 1, 7);
        if (lx - lastLabelX >= 36) {
          ctx.fillText(line.label, lx, bandTop - 7);
          lastLabelX = lx;
        }
      }
    } else if (mode === "monochromatic") {
      for (let i = 0; i < monoCoherentProfile.length; i++) {
        const p = monoCoherentProfile[i];
        if (p.intensity < 0.008) continue;
        const x0 = padL + (i / monoCoherentProfile.length) * plotW;
        const w = Math.max(1.4, plotW / monoCoherentProfile.length + 0.6);
        ctx.fillStyle = wavelengthToCss(monoWavelengthNm, 1, p.intensity);
        ctx.fillRect(x0, bandTop + 2, w, bandH - 4);
      }
    } else {
      for (let i = 0; i < doubleSlitSamples.length; i++) {
        const p = doubleSlitSamples[i];
        const x0 = padL + (i / doubleSlitSamples.length) * plotW;
        const w = Math.max(1.4, plotW / doubleSlitSamples.length + 0.6);
        ctx.fillStyle = wavelengthToCss(dsWavelengthNm, 1, p.intensity);
        ctx.fillRect(x0, bandTop + 2, w, bandH - 4);
      }
    }

    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, bandTop, plotW, bandH);

    // 2. Scientific Grid + Y Axis Ticks & Physical Title
    for (let g = 0; g <= 4; g++) {
      const y = chartTop + (chartH * g) / 4;
      ctx.strokeStyle = g === 4 ? "rgba(255, 255, 255, 0.18)" : "rgba(255, 255, 255, 0.065)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText((1 - g * 0.25).toFixed(2), padL - 9, y + 4);
    }

    ctx.save();
    ctx.translate(15, chartTop + chartH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#71717a";
    ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(mode === "absorption" ? "相对透射光强 T·I" : "相对光强 I / I₀", 0, 0);
    ctx.restore();

    // Helper: true physical per-column spectral gradient waterfall fill under the curve
    const drawSpectralWaterfall = (
      len: number,
      getVal: (idx: number) => number,
      getWl: (idx: number) => number | null
    ) => {
      if (len < 2) return;
      const colStep = 2;
      for (let px = 0; px < plotW; px += colStep) {
        const frac = px / Math.max(1, plotW);
        const fIdx = frac * (len - 1);
        const i0 = Math.floor(fIdx);
        const i1 = Math.min(len - 1, i0 + 1);
        const t = fIdx - i0;
        const val = Math.min(1, Math.max(0, getVal(i0) * (1 - t) + getVal(i1) * t));
        if (val < 0.008) continue;

        const yTop = baselineY - val * chartH;
        const wl = getWl(Math.round(fIdx));
        let r = 228;
        let g = 228;
        let b = 231;
        if (wl !== null && wl >= 380 && wl <= 780) {
          const rgb = wavelengthToRgb(wl, 1);
          r = rgb.r;
          g = rgb.g;
          b = rgb.b;
        }
        const grad = ctx.createLinearGradient(0, yTop, 0, baselineY);
        grad.addColorStop(0, `rgba(${r},${g},${b},0.46)`);
        grad.addColorStop(0.65, `rgba(${r},${g},${b},0.14)`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0.02)`);
        ctx.fillStyle = grad;
        ctx.fillRect(padL + px, yTop, colStep + 0.5, baselineY - yTop);
      }

      // Crisp spectral-tinted top polyline with bright highlight visibility
      const lineGrad = ctx.createLinearGradient(padL, 0, padL + plotW, 0);
      const stops = 16;
      for (let s = 0; s <= stops; s++) {
        const frac = s / stops;
        const idx = Math.round(frac * (len - 1));
        const wl = getWl(idx);
        if (wl !== null && wl >= 380 && wl <= 780) {
          const rgb = wavelengthToRgb(wl, 1);
          // Blend 32% toward white so deep violet & red remain crisp on dark canvas
          const rr = Math.round(rgb.r + (255 - rgb.r) * 0.32);
          const gg = Math.round(rgb.g + (255 - rgb.g) * 0.32);
          const bb = Math.round(rgb.b + (255 - rgb.b) * 0.32);
          lineGrad.addColorStop(frac, `rgb(${rr},${gg},${bb})`);
        } else {
          lineGrad.addColorStop(frac, "#f4f4f5");
        }
      }
      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const x = padL + (i / (len - 1)) * plotW;
        const y = baselineY - Math.min(1, Math.max(0, getVal(i))) * chartH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 2.1;
      ctx.stroke();
    };

    const drawSimpleCurve = (
      len: number,
      getVal: (idx: number) => number,
      strokeColor: string,
      fillAlpha = 0,
      dashed = false
    ) => {
      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const x = padL + (i / Math.max(1, len - 1)) * plotW;
        const y = baselineY - Math.min(1, Math.max(0, getVal(i))) * chartH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = dashed ? 1.45 : 2.1;
      ctx.setLineDash(dashed ? [5, 4] : []);
      ctx.stroke();
      ctx.setLineDash([]);

      if (fillAlpha > 0) {
        ctx.lineTo(padL + plotW, baselineY);
        ctx.lineTo(padL, baselineY);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, chartTop, 0, baselineY);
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

    // 3. Mode-Specific Curves, Auto Peak Callouts & Axes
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
      drawSpectralWaterfall(
        simResult.samples.length,
        (i) => simResult.samples[i].intensity,
        (i) => simResult.samples[i].invertedWavelengthNm
      );

      // Auto-detect real simulated local peaks & place non-overlapping callout badges
      const samples = simResult.samples;
      const detectedPeaks: Array<{ idx: number; x: number; y: number; wl: number; intensity: number; tag: string }> = [];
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
          x: padL + (i / (samples.length - 1)) * plotW,
          y: baselineY - Math.min(1, cur) * chartH,
          wl,
          intensity: cur,
          tag
        });
      }
      detectedPeaks.sort((a, b) => b.intensity - a.intensity);
      const placedPeaks: Array<(typeof detectedPeaks)[number] & { tier: number }> = [];
      for (const pk of detectedPeaks) {
        if (placedPeaks.length >= 6) break;
        const tooCloseSameTier = (tier: number) =>
          placedPeaks.some((p) => p.tier === tier && Math.abs(p.x - pk.x) < 76);
        if (!tooCloseSameTier(0)) {
          placedPeaks.push({ ...pk, tier: 0 });
        } else if (
          placedPeaks.every((p) => Math.abs(p.x - pk.x) >= 24) &&
          !tooCloseSameTier(1)
        ) {
          placedPeaks.push({ ...pk, tier: 1 });
        }
      }
      ctx.font = '500 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
      for (const pk of placedPeaks) {
        const col = wavelengthToCss(pk.wl, 1);
        const tw = ctx.measureText(pk.tag).width + 18;
        const bx = Math.max(padL + 2, Math.min(padL + plotW - tw - 2, pk.x - tw / 2));
        const by = Math.max(chartTop - 22, pk.y - (pk.tier === 0 ? 25 : 44));

        ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pk.x, pk.y - 3);
        ctx.lineTo(pk.x, by + 17);
        ctx.stroke();

        drawRoundedBox(bx, by, tw, 17, 5);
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
        const x = padL + (t / ticks) * plotW;
        const wlText =
          s.invertedWavelengthNm !== null && s.invertedWavelengthNm <= 1200
            ? `${s.invertedWavelengthNm.toFixed(0)} nm`
            : "—";
        ctx.textAlign = t === 0 ? "left" : t === ticks ? "right" : "center";
        ctx.fillText(`${s.positionMm.toFixed(1)} mm (${wlText})`, x, baselineY + 19);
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
      drawSpectralWaterfall(
        absorptionSamples.length,
        (i) => absorptionSamples[i].transmittedIntensity,
        (i) => absorptionSamples[i].wavelengthNm
      );
      ctx.fillStyle = "#a1a1aa";
      ctx.font = "11px Inter, sans-serif";
      [380, 460, 540, 620, 700, 780].forEach((wl, i, arr) => {
        const x = padL + ((wl - 380) / 400) * plotW;
        ctx.textAlign = i === 0 ? "left" : i === arr.length - 1 ? "right" : "center";
        ctx.fillText(`${wl} nm`, x, baselineY + 19);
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
        const x = padL + ((deg + 52) / 104) * plotW;
        ctx.textAlign = i === 0 ? "left" : i === arr.length - 1 ? "right" : "center";
        ctx.fillText(`${deg}°`, x, baselineY + 19);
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
        const x = padL + ((mm + 5) / 10) * plotW;
        ctx.textAlign = i === 0 ? "left" : i === arr.length - 1 ? "right" : "center";
        ctx.fillText(`${mm.toFixed(1)} mm`, x, baselineY + 19);
      });
    }

    // X-axis physical title
    ctx.fillStyle = "#71717a";
    ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(xAxisTitle, padL + plotW / 2, cssH - 9);

    // 4. Interactive Crosshair + Floating Dark-Glass Probe Card (all 4 modes)
    const probeLen =
      mode === "multi-wavelength"
        ? simResult.samples.length
        : mode === "absorption"
          ? absorptionSamples.length
          : mode === "monochromatic"
            ? monoCoherentProfile.length
            : doubleSlitSamples.length;

    if (hoverIdx !== null && probeLen > 1 && hoverIdx >= 0 && hoverIdx < probeLen) {
      const x = padL + (hoverIdx / (probeLen - 1)) * plotW;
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

      const y = baselineY - Math.min(1, Math.max(0, val)) * chartH;

      ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, bandTop);
      ctx.lineTo(x, baselineY);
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
      const flipLeft = x + 14 + cardW > padL + plotW;
      const cardX = flipLeft ? x - 14 - cardW : x + 14;
      const cardY = Math.max(chartTop + 4, Math.min(baselineY - cardH - 6, y - cardH / 2));

      drawRoundedBox(cardX, cardY, cardW, cardH, 8);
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
    }
  }, [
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
    hoverIdx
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
      setLiveStatus("已清除光谱波长探针");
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
    if (msg) setLiveStatus(msg);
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
    if (probeLen === 0) {
      setHoverIdx(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * 880;
    const padL = 58;
    const plotW = 880 - 58 - 24;
    const frac = (relX - padL) / plotW;
    if (frac < 0 || frac > 1) {
      setHoverIdx(null);
      return;
    }
    setHoverIdx(Math.round(frac * (probeLen - 1)));
  };

  const handleAutoCenter = () => {
    const center = recommendedDetectorCenterMm(
      config.grooveDensityPerMm,
      config.screenDistanceMm,
      380,
      780
    );
    const pMin = computeGratingLinePosition(380, 1, config.grooveDensityPerMm, config.screenDistanceMm);
    const pMax = computeGratingLinePosition(780, 1, config.grooveDensityPerMm, config.screenDistanceMm);
    const idealWidth =
      pMin.valid && pMax.valid && pMin.screenPositionMm !== null && pMax.screenPositionMm !== null
        ? Math.min(160, Math.max(30, Math.ceil((pMax.screenPositionMm - pMin.screenPositionMm) * 1.12)))
        : config.detectorWidthMm;
    onConfigChange({
      ...config,
      detectorCenterMm: Math.round(center * 10) / 10,
      detectorWidthMm: idealWidth
    });
  };

  const handleExportCsv = () => {
    if (mode === "multi-wavelength") {
      downloadCsv(
        `spectrum_${activeSource.id}_${config.grooveDensityPerMm}lpmm.csv`,
        ["pixel_index", "position_mm", "inverted_wavelength_nm", "normalized_intensity"],
        simResult.samples.map((s) => [
          s.pixelIndex,
          s.positionMm.toFixed(4),
          s.invertedWavelengthNm !== null ? s.invertedWavelengthNm.toFixed(3) : "",
          s.intensity.toFixed(6)
        ])
      );
    } else if (mode === "absorption") {
      downloadCsv(
        `absorption_${absorptionMedium.id}.csv`,
        ["wavelength_nm", "continuum_intensity", "transmittance", "transmitted_intensity"],
        absorptionSamples.map((s) => [
          s.wavelengthNm.toFixed(2),
          s.continuum.toFixed(5),
          s.transmittance.toFixed(5),
          s.transmittedIntensity.toFixed(5)
        ])
      );
    } else if (mode === "double-slit") {
      downloadCsv(
        `double_slit_${dsWavelengthNm}nm_d${dsSeparationMm}mm.csv`,
        ["position_mm", "angle_deg", "intensity", "single_slit_envelope"],
        doubleSlitSamples.map((s) => [
          s.positionMm.toFixed(4),
          s.angleDeg.toFixed(4),
          s.intensity.toFixed(6),
          s.envelope.toFixed(6)
        ])
      );
    } else {
      downloadCsv(
        `grating_coherent_${monoWavelengthNm}nm_N${coherentSlitN}.csv`,
        ["angle_deg", "position_mm", "normalized_intensity"],
        monoCoherentProfile.map((p) => [
          p.angleDeg.toFixed(4),
          p.positionMm.toFixed(4),
          p.intensity.toFixed(6)
        ])
      );
    }
  };

  const handleExportPng = () => {
    const title =
      mode === "multi-wavelength"
        ? `虚拟光谱仪实测光谱：${activeSource.name}`
        : mode === "absorption"
          ? `基尔霍夫吸收光谱模拟：${absorptionMedium.name}`
          : mode === "monochromatic"
            ? `有限缝数光栅衍射（λ = ${monoWavelengthNm} nm，N = ${coherentSlitN}）`
            : `杨氏双缝干涉强度分布（λ = ${dsWavelengthNm} nm）`;
    const cond =
      mode === "double-slit"
        ? `d = ${dsSeparationMm.toFixed(2)} mm，a = ${dsSlitWidthMm.toFixed(2)} mm，L = ${dsDistanceMm} mm，Δx = ${dsFringeSpacing.toFixed(3)} mm`
        : `g = ${config.grooveDensityPerMm} 条/mm，W = ${config.illuminatedWidthMm.toFixed(1)} mm，wₛ = ${config.slitWidthMm.toFixed(2)} mm，L = ${config.screenDistanceMm} mm`;
    exportReportCanvasPng(spectrumCanvasRef.current, `report_${mode}.png`, title, cond);
  };

  const toggleOrder = (m: number) => {
    const exists = config.orders.includes(m);
    const next = exists
      ? config.orders.filter((o) => o !== m)
      : [...config.orders, m].sort((a, b) => a - b);
    onConfigChange({ ...config, orders: next.length > 0 ? next : [1] });
  };

  const hoveredMulti =
    hoverIdx !== null && mode === "multi-wavelength" ? simResult.samples[hoverIdx] : null;
  const hoveredAbs =
    hoverIdx !== null && mode === "absorption" ? absorptionSamples[hoverIdx] : null;

  return (
    <div className="studio-container">
      <div className="view-toolbar">
        <div className="seg-group" role="tablist" aria-label="光学实验模式">
          {(
            [
              ["multi-wavelength", "多波长发射"],
              ["absorption", "吸收暗线"],
              ["monochromatic", "有限缝数衍射"],
              ["double-slit", "双缝干涉"]
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              className={`seg-btn ${mode === id ? "active" : ""}`}
              onClick={() => {
                setMode(id);
                setHoverIdx(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="row-inline">
          <button type="button" className="btn btn-sm" onClick={handleExportPng}>
            <Camera size={16} weight="duotone" />
            <span>导出报告图</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
            <DownloadSimple size={16} weight="duotone" />
            <span>导出 CSV</span>
          </button>
        </div>
      </div>

      <div className="workbench-split">
        {/* Left Main Optical Stage */}
        <div className="stage-column">
          <div className={`metric-strip ${mode === "double-slit" ? "cols-3" : ""}`}>
            {mode === "double-slit" ? (
              <>
                <div className="metric-cell">
                  <span className="metric-cell-label">
                    <span>条纹间距 Δx = λL/d</span>
                    <HelpTip
                      title="杨氏双缝干涉条纹间距"
                      body="两相干子波在远场屏上相遇产生等间距明暗条纹，叠加单缝衍射包络后出现多级调制与缺级。"
                      formula={
                        <MathEq>
                          Δ<Var>x</Var> = <Frac num={<>λ<Var>L</Var></>} den={<Var>d</Var>} /> ，{" "}
                          <Var>I</Var>(θ) = <Var sub="0">I</Var> cos<sup>2</sup>β · sinc<sup>2</sup>α
                        </MathEq>
                      }
                      liveCalc={`λ=${dsWavelengthNm} nm，L=${dsDistanceMm} mm，d=${dsSeparationMm.toFixed(2)} mm → Δx = ${dsFringeSpacing.toFixed(3)} mm`}
                      condition="远场小角近似（λ ≪ d ≪ L），单色相干平行光垂直入射。"
                    />
                  </span>
                  <strong className="metric-cell-value">{dsFringeSpacing.toFixed(3)} mm</strong>
                  <span className="metric-cell-sub">远场小角近似</span>
                </div>
                <div className="metric-cell">
                  <span className="metric-cell-label">10 mm 屏内明纹</span>
                  <strong className="metric-cell-value">
                    {Math.floor(10 / Math.max(0.01, dsFringeSpacing))} 条
                  </strong>
                  <span className="metric-cell-sub">含中央 0 级</span>
                </div>
                <div className="metric-cell">
                  <span className="metric-cell-label">
                    <span>缺级比 d / a</span>
                    <HelpTip
                      title="双缝干涉缺级条件"
                      body="当双缝干涉主极大恰好落在单缝衍射极小位置（sinθ = kλ/a）时，该级明纹强度被包络调制为零。"
                      formula={
                        <MathEq>
                          <Var>m</Var> = <Var>k</Var> · <Frac num={<Var>d</Var>} den={<Var>a</Var>} /> （<Var>k</Var> = ±1, ±2…）
                        </MathEq>
                      }
                      liveCalc={`d/a = ${dsSeparationMm.toFixed(2)} / ${dsSlitWidthMm.toFixed(2)} = ${(dsSeparationMm / dsSlitWidthMm).toFixed(2)}`}
                      condition="当 d/a 为整数时，第 ±(d/a)、±2(d/a) 级干涉明纹缺级。"
                    />
                  </span>
                  <strong className="metric-cell-value">
                    {(dsSeparationMm / dsSlitWidthMm).toFixed(2)}
                  </strong>
                  <span className="metric-cell-sub">整数比发生缺级</span>
                </div>
              </>
            ) : (
              <>
                <div className="metric-cell">
                  <span className="metric-cell-label">
                    <span>光栅常数 d</span>
                    <HelpTip
                      title="多缝衍射光栅方程"
                      body="相邻刻线间距 d = 10⁶ / g 决定各波长主极大的衍射角分布。"
                      formula={
                        <MathEq>
                          <Var>d</Var> sinθ = <Var>m</Var>λ ， <Var>x</Var> = <Var>L</Var> tanθ
                        </MathEq>
                      }
                      liveCalc={`g = ${config.grooveDensityPerMm} 条/mm → d = ${gratingPeriodNm(config.grooveDensityPerMm).toFixed(1)} nm`}
                      condition="平行光垂直入射；需满足 |mλ/d| < 1 才存在实衍射级次。"
                    />
                  </span>
                  <strong className="metric-cell-value">
                    {gratingPeriodNm(config.grooveDensityPerMm).toFixed(1)} nm
                  </strong>
                  <span className="metric-cell-sub">{config.grooveDensityPerMm} 条/mm</span>
                </div>
                <div className="metric-cell">
                  <span className="metric-cell-label">
                    <span>理论分辨本领 R</span>
                    <HelpTip
                      title="光栅分辨本领与综合仪器展宽"
                      body="理论分辨本领仅取决于衍射级次与有效刻线数；真实光谱线宽由衍射、狭缝与像素三项展宽按高斯卷积合成。"
                      formula={
                        <MathEq>
                          <Var>R</Var> = |<Var>m</Var>|<Var>N</Var> ， Δλ<sub>eff</sub> ={" "}
                          <Sqrt>
                            Δλ<sub>diff</sub>
                            <sup>2</sup> + Δλ<sub>slit</sub>
                            <sup>2</sup> + Δλ<sub>px</sub>
                            <sup>2</sup>
                          </Sqrt>
                        </MathEq>
                      }
                      liveCalc={`N = ${Math.round(config.grooveDensityPerMm * config.illuminatedWidthMm)} 条 → R = ${Math.round(simResult.broadeningAt550Nm.theoreticalResolvingPower)}；有效 FWHM = ${simResult.broadeningAt550Nm.totalFwhmNm.toFixed(3)} nm`}
                      condition="拉远屏距 L 不会提高光栅固有 R，仅放大线色散以缓解狭缝与像素限制。"
                    />
                  </span>
                  <strong className="metric-cell-value">
                    {Math.round(simResult.broadeningAt550Nm.theoreticalResolvingPower)}
                  </strong>
                  <span className="metric-cell-sub">
                    FWHM {simResult.broadeningAt550Nm.totalFwhmNm.toFixed(2)} nm
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-cell-label">
                    <span>+1 级采集波段</span>
                    <HelpTip
                      title="探测器有限窗口波长覆盖"
                      body="由 CCD 传感器边界坐标 xₘᵢₙ、xₘₐₓ 经光栅方程反演得到有效采集波段，超出窗口的谱线自动截断。"
                      formula={
                        <MathEq>
                          λ(<Var>x</Var>) = <Frac num={<Var>d</Var>} den={<Var>m</Var>} /> sin(arctan(
                          <Frac num={<Var>x</Var>} den={<Var>L</Var>} />))
                        </MathEq>
                      }
                      liveCalc={
                        simResult.wavelengthCoverageNm
                          ? `探测窗 [${(config.detectorCenterMm - config.detectorWidthMm / 2).toFixed(1)}, ${(config.detectorCenterMm + config.detectorWidthMm / 2).toFixed(1)}] mm → ${simResult.wavelengthCoverageNm[0].toFixed(0)}–${simResult.wavelengthCoverageNm[1].toFixed(0)} nm`
                          : "当前窗口未覆盖 +1 级光谱"
                      }
                      condition="可见光全覆盖目标需涵盖 380–780 nm。"
                    />
                  </span>
                  <strong className="metric-cell-value">
                    {simResult.wavelengthCoverageNm
                      ? `${simResult.wavelengthCoverageNm[0].toFixed(0)}–${simResult.wavelengthCoverageNm[1].toFixed(0)} nm`
                      : "未对准"}
                  </strong>
                  <span className="metric-cell-sub">
                    相对进光 {simResult.relativeThroughput.toFixed(2)}×
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-cell-label">
                    <span>{Math.round(simResult.broadeningAt550Nm.wavelengthNm)} nm 线色散</span>
                    <HelpTip
                      title="观察屏空间线色散率"
                      body="单位波长差在观察屏上展开的物理距离，与屏距 L 成正比、随衍射角增大按 1/cos³θ 非线性放大。"
                      formula={
                        <MathEq>
                          <Frac num="dx" den="dλ" /> ={" "}
                          <Frac
                            num={<><Var>m</Var><Var>L</Var></>}
                            den={<><Var>d</Var> cos<sup>3</sup>θ</>}
                          />
                        </MathEq>
                      }
                      liveCalc={`当前线色散 ${simResult.broadeningAt550Nm.linearDispersionMmPerNm.toFixed(3)} mm/nm，像素间距 ${(config.detectorWidthMm / (config.detectorPixels - 1)).toFixed(3)} mm`}
                      condition="由 x = L tanθ 对 λ 严格求导得出，未做小角线性化简化。"
                    />
                  </span>
                  <strong className="metric-cell-value">
                    {simResult.broadeningAt550Nm.linearDispersionMmPerNm.toFixed(3)} mm/nm
                  </strong>
                  <span className="metric-cell-sub">
                    像素 {(config.detectorWidthMm / (config.detectorPixels - 1)).toFixed(3)} mm
                  </span>
                </div>
              </>
            )}
          </div>

          <section className="panel" style={{ padding: 16 }}>
            <div className="panel-header" style={{ marginBottom: 10 }}>
              <div className="panel-title-wrap">
                <h2 className="panel-title">
                  {viewDim === "3d" ? "3D 精密光学实验台（WebGL）" : "二维分光光路实验台"}
                </h2>
                <HelpTip
                  title="3D / 2D 光学实验台"
                  body="3D 视图支持 360° 自由环绕与多机位观察动态狭缝、玻璃透镜、移动观测屏与彩色体积光束；切至 2D 视图可直接在画布拖拽狭缝、屏距与蓝色探测器窗。"
                />
              </div>
              <div className="seg-group" role="tablist" aria-label="维度切换">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewDim === "3d"}
                  className={`seg-btn ${viewDim === "3d" ? "active" : ""}`}
                  style={{ height: 28, padding: "0 10px", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5 }}
                  onClick={() => setViewDim("3d")}
                >
                  <Cube size={15} weight="duotone" />
                  <span>3D 实验室</span>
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
                  <span>2D 拖拽</span>
                </button>
              </div>
            </div>
            <div className="viewport-frame">
              {viewDim === "3d" ? (
                <Spectrometer3DCanvas
                  mode={mode}
                  config={config}
                  activeSource={activeSource}
                  sourceId={sourceId}
                  availableSources={ALL_SOURCES.slice(0, 7).map((s) => ({
                    id: s.id,
                    shortName: s.shortName
                  }))}
                  absorptionMedium={absorptionMedium}
                  simResult={simResult}
                  absorptionSamples={absorptionSamples}
                  doubleSlitSamples={doubleSlitSamples}
                  monoWavelengthNm={monoWavelengthNm}
                  dsWavelengthNm={dsWavelengthNm}
                  dsSeparationMm={dsSeparationMm}
                  dsDistanceMm={dsDistanceMm}
                  motionEnabled={motionEnabled}
                  onConfigChange={onConfigChange}
                  onSourceChange={(id) => {
                    setUseCustomMix(false);
                    setSourceId(id);
                  }}
                  onStatusChange={setLiveStatus}
                />
              ) : (
                <OpticalBenchCanvas
                  mode={mode}
                  config={config}
                  activeSource={activeSource}
                  absorptionMedium={absorptionMedium}
                  monoWavelengthNm={monoWavelengthNm}
                  dsWavelengthNm={dsWavelengthNm}
                  dsSeparationMm={dsSeparationMm}
                  dsDistanceMm={dsDistanceMm}
                  hoveredWavelengthNm={hoveredWavelengthNm}
                  motionEnabled={motionEnabled}
                  onConfigChange={onConfigChange}
                  onStatusChange={setLiveStatus}
                />
              )}
            </div>
          </section>

          <section className="panel" style={{ padding: 16 }}>
            <div className="panel-header" style={{ marginBottom: 10 }}>
              <h2 className="panel-title">
                {mode === "double-slit"
                  ? "双缝干涉条纹与光强分布"
                  : mode === "absorption"
                    ? "吸收光谱带与透射率曲线"
                    : mode === "monochromatic"
                      ? "有限缝数衍射角分布"
                      : "暗室光谱带与光强—波长曲线"}
              </h2>
              <span className="panel-hint">
                {mode === "multi-wavelength" || mode === "absorption"
                  ? "移动指针或按左右方向键探测波长"
                  : ""}
              </span>
            </div>
            <div className="viewport-frame">
              <AccessibleCanvas
                ref={spectrumCanvasRef}
                interactive
                label={
                  mode === "double-slit"
                    ? `双缝干涉条纹与光强分布曲线（λ = ${dsWavelengthNm} nm）`
                    : mode === "absorption"
                      ? `吸收光谱带与透射率曲线（介质 ${absorptionMedium.name}）`
                      : mode === "monochromatic"
                        ? `有限缝数衍射角分布曲线（λ = ${monoWavelengthNm} nm，N = ${coherentSlitN} 缝）`
                        : `暗室光谱带与光强波长曲线（光源 ${activeSource.name}，覆盖 ${simResult.wavelengthCoverageNm ? `${simResult.wavelengthCoverageNm[0].toFixed(0)} 至 ${simResult.wavelengthCoverageNm[1].toFixed(0)} nm` : "未对准"}）`
                }
                description={
                  mode === "multi-wavelength"
                    ? `当前光源 ${activeSource.name}，g = ${config.grooveDensityPerMm} 条/mm，L = ${config.screenDistanceMm} mm，理论分辨本领 ${Math.round(simResult.broadeningAt550Nm.theoreticalResolvingPower)}。使用左右方向键步进波长探针，Shift+方向键快进，Home/End 跳至首尾像素，Escape 清除探针。`
                    : mode === "absorption"
                      ? `当前吸收介质 ${absorptionMedium.name}，使用左右方向键查询各波长透射率，Home/End 跳至首尾，Escape 清除探针。`
                      : `当前模式光谱曲线，使用左右方向键探测采样点数值，Home/End 跳至首尾，Escape 清除探针。`
                }
                onPointerMove={handleChartPointerMove}
                onPointerLeave={() => setHoverIdx(null)}
                onKeyDown={handleChartKeyDown}
              />
              <LiveStatusRegion message={liveStatus} throttleMs={280} />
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
          </section>
        </div>

        {/* Right Modern Radix Inspector */}
        <aside className="inspector" aria-label="光谱仪参数检查器">
          {mode === "multi-wavelength" ? (
            <>
              <div className="inspector-section">
                <div className="inspector-heading">
                  <span>光源配置</span>
                  <HelpTip
                    title="多光源模型"
                    body="原子发射谱取自 NIST ASD 特征波长；白炽灯采用普朗克黑体辐射近似；白光 LED 为蓝芯 + 荧光粉双高斯模型。"
                  />
                </div>
                <StudioSwitch
                  label="自定义多波长混合"
                  checked={useCustomMix}
                  onCheckedChange={setUseCustomMix}
                />
                {!useCustomMix ? (
                  <StudioSelect
                    label="主光源"
                    value={sourceId}
                    onValueChange={setSourceId}
                    options={ALL_SOURCES.map((s) => ({ value: s.id, label: s.name }))}
                  />
                ) : (
                  <div className="stack-sm">
                    {customLines.map((line, idx) => (
                      <div key={idx} className="stack-sm" style={{ gap: 6, paddingBottom: 6, borderBottom: "1px solid var(--border-hairline)" }}>
                        <div className="slider-header">
                          <span className="slider-label">
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: 999,
                                background: wavelengthToCss(line.wavelengthNm)
                              }}
                            />
                            谱线 {idx + 1}
                          </span>
                          {customLines.length > 1 ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              style={{ width: 24, height: 24 }}
                              aria-label={`删除谱线 ${idx + 1}`}
                              onClick={() =>
                                setCustomLines((prev) => prev.filter((_, i) => i !== idx))
                              }
                            >
                              <Trash size={14} weight="duotone" />
                            </button>
                          ) : null}
                        </div>
                        <SliderControl
                          label="波长 λ"
                          value={line.wavelengthNm}
                          min={380}
                          max={780}
                          step={1}
                          unit="nm"
                          onChange={(v) => {
                            const next = [...customLines];
                            next[idx] = { ...next[idx], wavelengthNm: v };
                            setCustomLines(next);
                          }}
                        />
                        <SliderControl
                          label="相对光强"
                          value={line.intensity}
                          min={0.1}
                          max={1.0}
                          step={0.05}
                          formatValue={(v) => v.toFixed(2)}
                          onChange={(v) => {
                            const next = [...customLines];
                            next[idx] = { ...next[idx], intensity: v };
                            setCustomLines(next);
                          }}
                        />
                      </div>
                    ))}
                    {customLines.length < 8 ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-full"
                        onClick={() =>
                          setCustomLines((prev) => [
                            ...prev,
                            { wavelengthNm: Math.min(760, 420 + prev.length * 48), intensity: 0.8 }
                          ])
                        }
                      >
                        <Plus size={14} weight="bold" />
                        <span>添加一条特征谱线</span>
                      </button>
                    ) : null}
                  </div>
                )}

                {!useCustomMix && sourceId === "incandescent" ? (
                  <SliderControl
                    label="黑体等效色温 T"
                    value={blackbodyTempK}
                    min={2000}
                    max={6500}
                    step={50}
                    unit="K"
                    onChange={setBlackbodyTempK}
                  />
                ) : null}

                <StudioSelect
                  label="叠加对比光源（虚线）"
                  value={overlaySourceId}
                  onValueChange={setOverlaySourceId}
                  options={[
                    { value: "none", label: "不叠加" },
                    ...ALL_SOURCES.map((s) => ({ value: s.id, label: `叠加：${s.shortName}` }))
                  ]}
                />
              </div>

              <div className="inspector-section">
                <span className="inspector-heading">光栅与狭缝</span>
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
                  min={1}
                  max={15}
                  step={0.5}
                  formatValue={(v) => `${v.toFixed(1)} mm`}
                  onChange={(v) => onConfigChange({ ...config, illuminatedWidthMm: v })}
                />
                <SliderControl
                  label="入射狭缝 wₛ"
                  value={config.slitWidthMm}
                  min={0.05}
                  max={1.0}
                  step={0.01}
                  formatValue={(v) => `${v.toFixed(2)} mm`}
                  onChange={(v) => onConfigChange({ ...config, slitWidthMm: v })}
                />
                <div className="slider-field">
                  <span className="slider-label">衍射级次 m</span>
                  <div className="choice-grid-4">
                    {[-1, 0, 1, 2].map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`choice-tile ${config.orders.includes(m) ? "active" : ""}`}
                        onClick={() => toggleOrder(m)}
                      >
                        {m > 0 ? `+${m}` : `${m}`}
                      </button>
                    ))}
                  </div>
                </div>
                <StudioSwitch
                  label="单缝衍射包络调制"
                  checked={showSingleEnvelope}
                  onCheckedChange={setShowSingleEnvelope}
                />
              </div>

              <div className="inspector-section">
                <span className="inspector-heading">探测器几何</span>
                <SliderControl
                  label="观察屏距离 L"
                  value={config.screenDistanceMm}
                  min={100}
                  max={300}
                  step={5}
                  unit="mm"
                  onChange={(v) => onConfigChange({ ...config, screenDistanceMm: v })}
                />
                <SliderControl
                  label="传感器宽度"
                  value={config.detectorWidthMm}
                  min={20}
                  max={140}
                  step={2}
                  unit="mm"
                  onChange={(v) => onConfigChange({ ...config, detectorWidthMm: v })}
                />
                <SliderControl
                  label="传感器中心"
                  value={config.detectorCenterMm}
                  min={0}
                  max={220}
                  step={1}
                  unit="mm"
                  onChange={(v) => onConfigChange({ ...config, detectorCenterMm: v })}
                />
                <SliderControl
                  label="采样像素数"
                  value={config.detectorPixels}
                  min={256}
                  max={2048}
                  step={128}
                  unit="px"
                  onChange={(v) => onConfigChange({ ...config, detectorPixels: v })}
                />
                <button type="button" className="btn btn-primary btn-full" onClick={handleAutoCenter}>
                  <Crosshair size={16} weight="duotone" />
                  <span>自动对准 380–780 nm</span>
                </button>
              </div>
            </>
          ) : mode === "absorption" ? (
            <div className="inspector-section">
              <span className="inspector-heading">吸收光谱配置</span>
              <StudioSelect
                label="吸收介质"
                value={absorptionId}
                onValueChange={setAbsorptionId}
                options={ABSORPTION_MEDIA.map((m) => ({ value: m.id, label: m.name }))}
              />
              <SliderControl
                label="连续背景黑体温度 T"
                value={absorptionTempK}
                min={2600}
                max={6500}
                step={100}
                unit="K"
                onChange={setAbsorptionTempK}
              />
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
                label="狭缝宽度 wₛ"
                value={config.slitWidthMm}
                min={0.05}
                max={0.6}
                step={0.01}
                formatValue={(v) => `${v.toFixed(2)} mm`}
                onChange={(v) => onConfigChange({ ...config, slitWidthMm: v })}
              />
              <div className="callout">
                <strong>基尔霍夫吸收定律：</strong>
                低温气体原子吸收与其发射波长一致的光子，在连续黑体背景（虚线）中形成清晰暗线。
              </div>
            </div>
          ) : mode === "monochromatic" ? (
            <div className="inspector-section">
              <span className="inspector-heading">多缝相干参数</span>
              <SliderControl
                label="单色光波长 λ"
                value={monoWavelengthNm}
                min={380}
                max={780}
                step={1}
                unit="nm"
                onChange={setMonoWavelengthNm}
              />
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
                label="相干叠加缝数 N"
                value={coherentSlitN}
                min={2}
                max={60}
                step={1}
                unit="缝"
                onChange={setCoherentSlitN}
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
              <StudioSwitch
                label="叠加单缝衍射包络"
                checked={showSingleEnvelope}
                onCheckedChange={setShowSingleEnvelope}
              />
            </div>
          ) : (
            <div className="inspector-section">
              <span className="inspector-heading">杨氏双缝参数</span>
              <SliderControl
                label="单色波长 λ"
                value={dsWavelengthNm}
                min={380}
                max={780}
                step={1}
                unit="nm"
                onChange={setDsWavelengthNm}
              />
              <SliderControl
                label="双缝间距 d"
                value={dsSeparationMm}
                min={0.15}
                max={1.5}
                step={0.05}
                formatValue={(v) => `${v.toFixed(2)} mm`}
                onChange={setDsSeparationMm}
              />
              <SliderControl
                label="单缝宽度 a"
                value={dsSlitWidthMm}
                min={0.02}
                max={Math.min(0.4, dsSeparationMm * 0.8)}
                step={0.01}
                formatValue={(v) => `${v.toFixed(2)} mm`}
                onChange={setDsSlitWidthMm}
              />
              <SliderControl
                label="屏距 L"
                value={dsDistanceMm}
                min={300}
                max={2000}
                step={50}
                unit="mm"
                onChange={setDsDistanceMm}
              />
              <StudioSwitch
                label="显示单缝包络（虚线）"
                checked={dsEnvelope}
                onCheckedChange={setDsEnvelope}
              />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
