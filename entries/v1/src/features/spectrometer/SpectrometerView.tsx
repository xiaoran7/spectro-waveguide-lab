import { useEffect, useMemo, useRef, useState } from "react";
import { HelpTip } from "../../components/HelpTip";
import { DownloadIcon } from "../../components/LabIcons";
import { SliderControl } from "../../components/SliderControl";
import { ALL_SOURCES } from "../../data/spectraDb";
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
import { downloadCsv } from "../../physics/validation";
import { wavelengthToCss, wavelengthToRgb } from "../../physics/wavelengthColor";
import type { SpectrometerConfig, SpectrumSource } from "../../physics/types";

type BenchMode = "multi-wavelength" | "monochromatic" | "double-slit";

interface SpectrometerViewProps {
  config: SpectrometerConfig;
  onConfigChange: (next: SpectrometerConfig) => void;
}

export function SpectrometerView({ config, onConfigChange }: SpectrometerViewProps) {
  const [mode, setMode] = useState<BenchMode>("multi-wavelength");
  const [sourceId, setSourceId] = useState<string>("mercury");
  const [blackbodyTempK, setBlackbodyTempK] = useState<number>(2900);
  const [customLines, setCustomLines] = useState([
    { wavelengthNm: 455, intensity: 0.85 },
    { wavelengthNm: 532, intensity: 1.0 },
    { wavelengthNm: 635, intensity: 0.9 }
  ]);
  const [useCustomMix, setUseCustomMix] = useState(false);

  // Monochromatic finite-N coherent diffraction controls
  const [monoWavelengthNm, setMonoWavelengthNm] = useState(532);
  const [coherentSlitN, setCoherentSlitN] = useState(12);
  const [showSingleEnvelope, setShowSingleEnvelope] = useState(true);

  // Double-slit controls
  const [dsWavelengthNm, setDsWavelengthNm] = useState(550);
  const [dsSeparationMm, setDsSeparationMm] = useState(0.5);
  const [dsSlitWidthMm, setDsSlitWidthMm] = useState(0.08);
  const [dsDistanceMm, setDsDistanceMm] = useState(1000);
  const [dsEnvelope, setDsEnvelope] = useState(true);

  // Hover probe index for spectrum chart
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const opticalCanvasRef = useRef<HTMLCanvasElement>(null);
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
    if (base.id === "incandescent") {
      return { ...base, temperatureK: blackbodyTempK };
    }
    return base;
  }, [sourceId, blackbodyTempK, useCustomMix, customLines]);

  const simResult = useMemo(
    () =>
      simulateSpectrometer(activeSource, {
        ...config,
        includeEnvelope: showSingleEnvelope
      }),
    [activeSource, config, showSingleEnvelope]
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

  // Draw 2D optical bench ray diagram
  useEffect(() => {
    const canvas = opticalCanvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 260;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Darkroom backdrop
    ctx.fillStyle = "#080d18";
    ctx.fillRect(0, 0, cssW, cssH);

    // Optical axis
    const axisY = cssH * 0.56;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(30, axisY);
    ctx.lineTo(cssW - 30, axisY);
    ctx.stroke();
    ctx.setLineDash([]);

    const sourceX = 64;
    const slitX = 160;
    const lensX = 250;
    const gratingX = 365;
    const screenX = 780;

    // Source glow + beam to slit & collimating lens
    const beamColor =
      mode === "double-slit"
        ? wavelengthToCss(dsWavelengthNm, 0.85)
        : mode === "monochromatic"
          ? wavelengthToCss(monoWavelengthNm, 0.85)
          : "rgba(226, 232, 240, 0.85)";

    const grad = ctx.createRadialGradient(sourceX, axisY, 3, sourceX, axisY, 26);
    grad.addColorStop(0, beamColor);
    grad.addColorStop(1, "rgba(8, 13, 24, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sourceX, axisY, 26, 0, Math.PI * 2);
    ctx.fill();

    // Diverging rays from slit to collimating lens, then parallel to grating
    ctx.strokeStyle = beamColor;
    ctx.lineWidth = 1.6;
    const halfBeam = mode === "double-slit" ? 16 : Math.min(34, 12 + config.illuminatedWidthMm * 1.8);
    ctx.beginPath();
    ctx.moveTo(sourceX, axisY);
    ctx.lineTo(slitX, axisY);
    ctx.moveTo(slitX, axisY);
    ctx.lineTo(lensX, axisY - halfBeam);
    ctx.lineTo(gratingX, axisY - halfBeam);
    ctx.moveTo(slitX, axisY);
    ctx.lineTo(lensX, axisY + halfBeam);
    ctx.lineTo(gratingX, axisY + halfBeam);
    ctx.moveTo(slitX, axisY);
    ctx.lineTo(gratingX, axisY);
    ctx.stroke();

    // Entrance slit plate
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 4;
    const slitGap = Math.max(3, Math.min(12, config.slitWidthMm * 18));
    ctx.beginPath();
    ctx.moveTo(slitX, axisY - 46);
    ctx.lineTo(slitX, axisY - slitGap);
    ctx.moveTo(slitX, axisY + slitGap);
    ctx.lineTo(slitX, axisY + 46);
    ctx.stroke();

    // Collimating lens (biconvex contour)
    ctx.strokeStyle = "rgba(125, 211, 252, 0.85)";
    ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(lensX, axisY, 9, 46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Grating or Double-Slit plate
    ctx.strokeStyle = "#c4b5fd";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gratingX, axisY - 52);
    ctx.lineTo(gratingX, axisY + 52);
    ctx.stroke();
    if (mode !== "double-slit") {
      ctx.strokeStyle = "rgba(226, 232, 240, 0.55)";
      ctx.lineWidth = 1;
      for (let y = axisY - 46; y <= axisY + 46; y += 7) {
        ctx.beginPath();
        ctx.moveTo(gratingX - 4, y);
        ctx.lineTo(gratingX + 4, y);
        ctx.stroke();
      }
    }

    // Observation screen & active detector window
    ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(screenX, 24);
    ctx.lineTo(screenX, cssH - 24);
    ctx.stroke();

    const maxDisplayMm = Math.max(120, config.detectorCenterMm + config.detectorWidthMm * 0.7);
    const mmToY = (mm: number) => {
      // Positive x maps upward on the screen for clear visual reading
      const px = axisY - (mm / maxDisplayMm) * (axisY - 28);
      return Math.max(22, Math.min(cssH - 22, px));
    };

    if (mode === "multi-wavelength") {
      const detLow = config.detectorCenterMm - config.detectorWidthMm / 2;
      const detHigh = config.detectorCenterMm + config.detectorWidthMm / 2;
      const yTop = mmToY(detHigh);
      const yBot = mmToY(detLow);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(screenX, yTop);
      ctx.lineTo(screenX, yBot);
      ctx.stroke();

      // Draw diffracted rays from grating to screen
      const rayWavelengths =
        activeSource.lines && activeSource.lines.length > 0
          ? activeSource.lines.map((l) => ({ wl: l.wavelengthNm, intensity: l.intensity }))
          : [410, 455, 500, 545, 590, 635, 690, 740].map((wl) => ({ wl, intensity: 0.75 }));

      for (const order of config.orders) {
        for (const item of rayWavelengths) {
          const pos = computeGratingLinePosition(
            item.wl,
            order,
            config.grooveDensityPerMm,
            config.screenDistanceMm,
            [detLow, detHigh]
          );
          if (!pos.valid || pos.screenPositionMm === null) {
            continue;
          }
          const targetY = mmToY(pos.screenPositionMm);
          ctx.strokeStyle =
            order === 0
              ? "rgba(241, 245, 249, 0.42)"
              : wavelengthToCss(item.wl, pos.inDetectorRange ? 0.85 : 0.28, item.intensity);
          ctx.lineWidth = pos.inDetectorRange ? 1.8 : 1.1;
          ctx.setLineDash(pos.inDetectorRange ? [] : [4, 4]);
          ctx.beginPath();
          ctx.moveTo(gratingX, axisY);
          ctx.lineTo(screenX, targetY);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
    } else if (mode === "monochromatic") {
      for (const m of [-2, -1, 0, 1, 2]) {
        const pos = computeGratingLinePosition(
          monoWavelengthNm,
          m,
          config.grooveDensityPerMm,
          config.screenDistanceMm
        );
        if (!pos.valid || pos.screenPositionMm === null) {
          continue;
        }
        const y = mmToY(pos.screenPositionMm);
        ctx.strokeStyle = wavelengthToCss(monoWavelengthNm, m === 0 ? 0.95 : 0.8);
        ctx.lineWidth = m === 0 ? 2.2 : 1.6;
        ctx.beginPath();
        ctx.moveTo(gratingX, axisY);
        ctx.lineTo(screenX, y);
        ctx.stroke();

        ctx.fillStyle = "#cbd5e1";
        ctx.font = "11px Inter, sans-serif";
        ctx.fillText(`m=${m > 0 ? `+${m}` : m}`, screenX + 8, y + 4);
      }
    } else {
      // Double-slit interference fan
      for (let m = -3; m <= 3; m++) {
        const y = axisY - m * 24;
        ctx.strokeStyle = wavelengthToCss(dsWavelengthNm, Math.max(0.25, 0.92 - Math.abs(m) * 0.16));
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(gratingX, axisY - 10);
        ctx.lineTo(screenX, y);
        ctx.moveTo(gratingX, axisY + 10);
        ctx.lineTo(screenX, y);
        ctx.stroke();
      }
    }

    // Component labels
    ctx.fillStyle = "#94a3b8";
    ctx.font = "12px Inter, HarmonyOS Sans SC, Microsoft YaHei UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("光源", sourceX, cssH - 14);
    ctx.fillText("狭缝", slitX, cssH - 14);
    ctx.fillText("准直镜", lensX, cssH - 14);
    ctx.fillText(mode === "double-slit" ? "双缝" : "衍射光栅", gratingX, cssH - 14);
    ctx.fillText(mode === "multi-wavelength" ? "探测器窗口 (蓝)" : "观察屏", screenX - 24, cssH - 14);
  }, [
    mode,
    activeSource,
    config,
    dsWavelengthNm,
    monoWavelengthNm,
    showSingleEnvelope
  ]);

  // Draw darkroom spectral band + intensity curve
  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 290;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#080d18";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 54;
    const padR = 24;
    const bandTop = 18;
    const bandH = 54;
    const chartTop = 94;
    const chartH = 160;
    const plotW = cssW - padL - padR;

    // 1. Darkroom spectrum strip
    ctx.fillStyle = "#03060d";
    ctx.fillRect(padL, bandTop, plotW, bandH);

    if (mode === "multi-wavelength") {
      const samples = simResult.samples;
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const x0 = padL + (i / samples.length) * plotW;
        const w = Math.max(1.2, plotW / samples.length + 0.5);
        const wl = s.invertedWavelengthNm;
        if (s.intensity < 0.008) {
          continue;
        }
        if (wl !== null && wl >= 380 && wl <= 780) {
          const { r, g, b } = wavelengthToRgb(wl, Math.min(1, s.intensity));
          ctx.fillStyle = `rgb(${r},${g},${b})`;
        } else {
          // 0th order or out-of-visible white glow
          const lum = Math.round(240 * Math.min(1, s.intensity));
          ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
        }
        ctx.fillRect(x0, bandTop + 2, w, bandH - 4);
      }
    } else if (mode === "monochromatic") {
      const pts = monoCoherentProfile;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (p.intensity < 0.01) {
          continue;
        }
        const x0 = padL + (i / pts.length) * plotW;
        const w = Math.max(1.2, plotW / pts.length + 0.5);
        ctx.fillStyle = wavelengthToCss(monoWavelengthNm, 1, p.intensity);
        ctx.fillRect(x0, bandTop + 2, w, bandH - 4);
      }
    } else {
      const pts = doubleSlitSamples;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const x0 = padL + (i / pts.length) * plotW;
        const w = Math.max(1.2, plotW / pts.length + 0.5);
        ctx.fillStyle = wavelengthToCss(dsWavelengthNm, 1, p.intensity);
        ctx.fillRect(x0, bandTop + 2, w, bandH - 4);
      }
    }

    ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
    ctx.strokeRect(padL, bandTop, plotW, bandH);

    // 2. Grid lines & axes
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = chartTop + (chartH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();

      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText((1 - g * 0.25).toFixed(2), padL - 8, y + 4);
    }

    // 3. Plot intensity curve
    const drawCurve = (
      len: number,
      getVal: (idx: number) => number,
      strokeColor: string,
      fillAlpha = 0.2
    ) => {
      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const x = padL + (i / Math.max(1, len - 1)) * plotW;
        const y = chartTop + chartH - Math.min(1, Math.max(0, getVal(i))) * chartH;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.lineTo(padL + plotW, chartTop + chartH);
      ctx.lineTo(padL, chartTop + chartH);
      ctx.closePath();
      ctx.fillStyle = strokeColor.startsWith("rgb(")
        ? strokeColor.replace("rgb(", "rgba(").replace(")", `, ${fillAlpha})`)
        : `rgba(56, 189, 248, ${fillAlpha})`;
      ctx.fill();
    };

    if (mode === "multi-wavelength") {
      drawCurve(simResult.samples.length, (i) => simResult.samples[i].intensity, "#38bdf8", 0.18);
      // X-axis ticks (position mm & inverted nm, edge-aligned to avoid clipping)
      const ticks = 5;
      ctx.fillStyle = "#94a3b8";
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
        ctx.fillText(`${s.positionMm.toFixed(1)} mm (${wlText})`, x, chartTop + chartH + 22);
      }

      // Hover crosshair
      if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < simResult.samples.length) {
        const x = padL + (hoverIdx / Math.max(1, simResult.samples.length - 1)) * plotW;
        const y = chartTop + chartH - Math.min(1, simResult.samples[hoverIdx].intensity) * chartH;
        ctx.strokeStyle = "rgba(248, 250, 252, 0.65)";
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, bandTop);
        ctx.lineTo(x, chartTop + chartH);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (mode === "monochromatic") {
      drawCurve(
        monoCoherentProfile.length,
        (i) => monoCoherentProfile[i].intensity,
        wavelengthToCss(monoWavelengthNm),
        0.22
      );
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "center";
      for (const deg of [-45, -30, -15, 0, 15, 30, 45]) {
        const x = padL + ((deg + 52) / 104) * plotW;
        ctx.fillText(`${deg}°`, x, chartTop + chartH + 22);
      }
    } else {
      // Optional envelope dashed overlay
      if (dsEnvelope) {
        ctx.beginPath();
        for (let i = 0; i < doubleSlitSamples.length; i++) {
          const x = padL + (i / (doubleSlitSamples.length - 1)) * plotW;
          const y = chartTop + chartH - doubleSlitSamples[i].envelope * chartH;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = "rgba(248, 250, 252, 0.45)";
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      drawCurve(
        doubleSlitSamples.length,
        (i) => doubleSlitSamples[i].intensity,
        wavelengthToCss(dsWavelengthNm),
        0.24
      );
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "center";
      for (const mm of [-5, -2.5, 0, 2.5, 5]) {
        const x = padL + ((mm + 5) / 10) * plotW;
        ctx.fillText(`${mm.toFixed(1)} mm`, x, chartTop + chartH + 22);
      }
    }
  }, [
    mode,
    simResult,
    monoCoherentProfile,
    doubleSlitSamples,
    monoWavelengthNm,
    dsWavelengthNm,
    dsEnvelope,
    hoverIdx
  ]);

  const handleChartPointerMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (mode !== "multi-wavelength") {
      setHoverIdx(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * 860;
    const padL = 54;
    const plotW = 860 - 54 - 24;
    const frac = (relX - padL) / plotW;
    if (frac < 0 || frac > 1) {
      setHoverIdx(null);
      return;
    }
    setHoverIdx(Math.round(frac * (simResult.samples.length - 1)));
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

  const hoveredSample =
    hoverIdx !== null && mode === "multi-wavelength" ? simResult.samples[hoverIdx] : null;

  const toggleOrder = (m: number) => {
    const exists = config.orders.includes(m);
    const next = exists
      ? config.orders.filter((o) => o !== m)
      : [...config.orders, m].sort((a, b) => a - b);
    onConfigChange({ ...config, orders: next.length > 0 ? next : [1] });
  };

  return (
    <div className="page-wrap">
      <div className="page-header">
        <div>
          <h2 className="page-title">虚拟光谱仪实验台</h2>
          <p className="page-lead">
            基于双缝干涉与多缝衍射光栅方程实时计算光路、暗室光谱带及探测器光强分布。
          </p>
        </div>
        <div className="row-wrap">
          <div className="segmented" role="tablist" aria-label="光学实验模式">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "multi-wavelength"}
              className={`seg-btn ${mode === "multi-wavelength" ? "active" : ""}`}
              onClick={() => setMode("multi-wavelength")}
            >
              多波长光栅分光
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "monochromatic"}
              className={`seg-btn ${mode === "monochromatic" ? "active" : ""}`}
              onClick={() => setMode("monochromatic")}
            >
              单色光栅与有限缝数
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "double-slit"}
              className={`seg-btn ${mode === "double-slit" ? "active" : ""}`}
              onClick={() => setMode("double-slit")}
            >
              双缝干涉实验
            </button>
          </div>
          <button type="button" className="btn" onClick={handleExportCsv}>
            <DownloadIcon />
            <span>导出原始 CSV</span>
          </button>
        </div>
      </div>

      <div className="workspace-grid">
        {/* Left Control Panel */}
        <section className="card control-stack">
          <div className="card-header" style={{ marginBottom: 4 }}>
            <div className="card-title-group">
              <h3 className="card-title">仪器参数配置</h3>
              <HelpTip
                title="核心物理方程"
                body="垂直入射光栅主极大满足 d·sinθ = mλ，屏上坐标 x = L·tanθ；双缝远场小角条纹间距 Δx = λL/d。只有 |mλ/d| < 1 且落入探测器窗口的谱线才可被测得。"
              />
            </div>
          </div>

          {mode === "multi-wavelength" ? (
            <>
              <div className="field-group">
                <div className="field-label-row">
                  <label htmlFor="source-select">光源选择</label>
                  <label className="checkbox-row" style={{ minHeight: 24, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={useCustomMix}
                      onChange={(e) => setUseCustomMix(e.target.checked)}
                    />
                    <span>自定义混合</span>
                  </label>
                </div>
                {!useCustomMix ? (
                  <select
                    id="source-select"
                    className="select-input"
                    value={sourceId}
                    onChange={(e) => setSourceId(e.target.value)}
                  >
                    {ALL_SOURCES.map((src) => (
                      <option key={src.id} value={src.id}>
                        {src.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="control-stack" style={{ gap: 10 }}>
                    {customLines.map((line, idx) => (
                      <div key={idx} className="row-wrap" style={{ justifyContent: "space-between" }}>
                        <span
                          className="pill"
                          style={{
                            background: wavelengthToCss(line.wavelengthNm, 0.2),
                            color: "var(--text-primary)"
                          }}
                        >
                          谱线 {idx + 1}：{line.wavelengthNm} nm
                        </span>
                        <input
                          type="range"
                          className="range-input"
                          style={{ flex: 1, minWidth: 120 }}
                          min={380}
                          max={780}
                          step={1}
                          value={line.wavelengthNm}
                          onChange={(e) => {
                            const next = [...customLines];
                            next[idx] = { ...next[idx], wavelengthNm: Number(e.target.value) };
                            setCustomLines(next);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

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

              <SliderControl
                label="光栅刻线密度 g"
                value={config.grooveDensityPerMm}
                min={300}
                max={1000}
                step={10}
                unit="条/mm"
                helpTitle="光栅常数 d = 1/g"
                helpBody="刻线越密，光栅常数 d 越小，色散角度越大，但高衍射级次也越容易触发 |mλ/d| ≥ 1 而截止。"
                onChange={(v) => onConfigChange({ ...config, grooveDensityPerMm: v })}
              />

              <SliderControl
                label="有效照明宽度 W"
                value={config.illuminatedWidthMm}
                min={1}
                max={15}
                step={0.5}
                unit="mm"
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
                helpTitle="狭缝宽度权衡"
                helpBody="狭缝变宽会提高进光通量与抗噪能力，但几何展宽会变粗并降低实际光谱分辨率。"
                onChange={(v) => onConfigChange({ ...config, slitWidthMm: v })}
              />

              <SliderControl
                label="光栅至观察屏距离 L"
                value={config.screenDistanceMm}
                min={100}
                max={300}
                step={5}
                unit="mm"
                onChange={(v) => onConfigChange({ ...config, screenDistanceMm: v })}
              />

              <SliderControl
                label="探测器有效宽度"
                value={config.detectorWidthMm}
                min={20}
                max={140}
                step={2}
                unit="mm"
                onChange={(v) => onConfigChange({ ...config, detectorWidthMm: v })}
              />

              <SliderControl
                label="探测器中心位置"
                value={config.detectorCenterMm}
                min={0}
                max={220}
                step={1}
                unit="mm"
                onChange={(v) => onConfigChange({ ...config, detectorCenterMm: v })}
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

              <div className="field-group">
                <span className="field-label-row">显示衍射级次 m</span>
                <div className="row-wrap">
                  {[-1, 0, 1, 2].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`seg-btn ${config.orders.includes(m) ? "active" : ""}`}
                      style={{ border: "1px solid var(--border-subtle)" }}
                      onClick={() => toggleOrder(m)}
                    >
                      {m > 0 ? `+${m} 级` : `${m} 级`}
                    </button>
                  ))}
                </div>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={showSingleEnvelope}
                  onChange={(e) => setShowSingleEnvelope(e.target.checked)}
                />
                <span>启用单缝衍射包络调制（拓展模型）</span>
              </label>

              <button type="button" className="btn btn-primary" onClick={handleAutoCenter}>
                自动对准 +1 级可见光（380–780 nm）
              </button>
            </>
          ) : mode === "monochromatic" ? (
            <>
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
                label="光栅刻线密度 g"
                value={config.grooveDensityPerMm}
                min={300}
                max={1000}
                step={10}
                unit="条/mm"
                onChange={(v) => onConfigChange({ ...config, grooveDensityPerMm: v })}
              />
              <SliderControl
                label="参与相干叠加的缝数 N"
                value={coherentSlitN}
                min={2}
                max={60}
                step={1}
                unit="缝"
                helpTitle="有限缝数相干叠加"
                helpBody="观察 N 从 2 缝增加到 60 缝时，主极大峰宽按 1/N 迅速锐化，次极大被大幅压低。"
                onChange={setCoherentSlitN}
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
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={showSingleEnvelope}
                  onChange={(e) => setShowSingleEnvelope(e.target.checked)}
                />
                <span>叠加单缝衍射包络 sinc²(α)</span>
              </label>
            </>
          ) : (
            <>
              <SliderControl
                label="入射单色光波长 λ"
                value={dsWavelengthNm}
                min={380}
                max={780}
                step={1}
                unit="nm"
                onChange={setDsWavelengthNm}
              />
              <SliderControl
                label="双缝中心间距 d"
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
                label="双缝至屏距 L"
                value={dsDistanceMm}
                min={300}
                max={2000}
                step={50}
                unit="mm"
                onChange={setDsDistanceMm}
              />
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={dsEnvelope}
                  onChange={(e) => setDsEnvelope(e.target.checked)}
                />
                <span>显示单缝衍射包络调制（虚线）</span>
              </label>
            </>
          )}
        </section>

        {/* Right Optical Bench & Spectral Readouts */}
        <div className="control-stack" style={{ gap: 20 }}>
          <div className="metrics-grid">
            {mode === "double-slit" ? (
              <>
                <div className="metric-card">
                  <span className="metric-label">理论条纹间距 Δx = λL/d</span>
                  <strong className="metric-value">{dsFringeSpacing.toFixed(3)} mm</strong>
                  <span className="metric-sub">远场小角近似</span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">10 mm 屏内亮纹数</span>
                  <strong className="metric-value">
                    {Math.floor(10 / Math.max(0.01, dsFringeSpacing))} 条
                  </strong>
                  <span className="metric-sub">含中央 0 级明纹</span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">缺级比 d / a</span>
                  <strong className="metric-value">{(dsSeparationMm / dsSlitWidthMm).toFixed(2)}</strong>
                  <span className="metric-sub">整数比位置发生缺级</span>
                </div>
              </>
            ) : (
              <>
                <div className="metric-card">
                  <span className="metric-label">光栅常数 d</span>
                  <strong className="metric-value">
                    {gratingPeriodNm(config.grooveDensityPerMm).toFixed(1)} nm
                  </strong>
                  <span className="metric-sub">{config.grooveDensityPerMm} 条/mm</span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">理论分辨本领 R (+1 级)</span>
                  <strong className="metric-value">
                    {Math.round(simResult.broadeningAt550Nm.theoreticalResolvingPower)}
                  </strong>
                  <span className="metric-sub">
                    有效 FWHM: {simResult.broadeningAt550Nm.totalFwhmNm.toFixed(2)} nm
                  </span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">+1 级探测覆盖波段</span>
                  <strong className="metric-value">
                    {simResult.wavelengthCoverageNm
                      ? `${simResult.wavelengthCoverageNm[0].toFixed(0)}–${simResult.wavelengthCoverageNm[1].toFixed(0)} nm`
                      : "未对准"}
                  </strong>
                  <span className="metric-sub">
                    相对进光通量 {simResult.relativeThroughput.toFixed(2)}×
                  </span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">550 nm 线色散 dx/dλ</span>
                  <strong className="metric-value">
                    {simResult.broadeningAt550Nm.linearDispersionMmPerNm.toFixed(3)} mm/nm
                  </strong>
                  <span className="metric-sub">
                    像素步长 {(config.detectorWidthMm / (config.detectorPixels - 1)).toFixed(3)} mm
                  </span>
                </div>
              </>
            )}
          </div>

          <section className="card" style={{ padding: 18 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <h3 className="card-title">二维分光光路实时视图</h3>
              <span className="pill pill-brand">
                {mode === "double-slit"
                  ? "杨氏双缝远场干涉"
                  : mode === "monochromatic"
                    ? `单色光 ${monoWavelengthNm} nm · N=${coherentSlitN} 缝相干`
                    : activeSource.shortName}
              </span>
            </div>
            <div className="canvas-stage">
              <canvas ref={opticalCanvasRef} />
            </div>
          </section>

          <section className="card" style={{ padding: 18 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <h3 className="card-title">
                {mode === "double-slit"
                  ? "双缝干涉条纹与光强分布"
                  : mode === "monochromatic"
                    ? "多缝光栅衍射角分布与主极大锐化"
                    : "暗室光谱带与探测器光强—波长曲线"}
              </h3>
              <span className="metric-sub">
                {mode === "multi-wavelength" ? "移动鼠标至曲线上方可实时查询任意点波长与光强" : ""}
              </span>
            </div>
            <div className="canvas-stage">
              <canvas
                ref={spectrumCanvasRef}
                onMouseMove={handleChartPointerMove}
                onMouseLeave={() => setHoverIdx(null)}
              />
              {mode === "multi-wavelength" ? (
                <div className="canvas-readout">
                  <span>
                    数据来源：{activeSource.sourceRef}
                  </span>
                  <span>
                    {hoveredSample
                      ? `探针读数：像素 #${hoveredSample.pixelIndex} · x = ${hoveredSample.positionMm.toFixed(2)} mm · 反演 λ = ${hoveredSample.invertedWavelengthNm ? `${hoveredSample.invertedWavelengthNm.toFixed(2)} nm` : "—"} · 光强 ${hoveredSample.intensity.toFixed(3)}`
                      : "悬停曲线查看像素坐标与反演波长"}
                  </span>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
