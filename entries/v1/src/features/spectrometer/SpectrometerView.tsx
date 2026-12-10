import { useEffect, useMemo, useRef, useState } from "react";
import { HelpTip } from "../../components/HelpTip";
import { CameraIcon, DownloadIcon } from "../../components/LabIcons";
import { SliderControl } from "../../components/SliderControl";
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
  const [sourceId, setSourceId] = useState<string>("mercury");
  const [overlaySourceId, setOverlaySourceId] = useState<string>("none");
  const [blackbodyTempK, setBlackbodyTempK] = useState<number>(2900);
  const [useCustomMix, setUseCustomMix] = useState(false);
  const [customLines, setCustomLines] = useState([
    { wavelengthNm: 450, intensity: 0.85 },
    { wavelengthNm: 532, intensity: 1.0 },
    { wavelengthNm: 635, intensity: 0.9 }
  ]);

  // Absorption mode state
  const [absorptionId, setAbsorptionId] = useState<string>("fraunhofer-solar");
  const [absorptionTempK, setAbsorptionTempK] = useState<number>(5600);

  // Monochromatic finite-N controls
  const [monoWavelengthNm, setMonoWavelengthNm] = useState(532);
  const [coherentSlitN, setCoherentSlitN] = useState(12);
  const [showSingleEnvelope, setShowSingleEnvelope] = useState(true);

  // Double-slit controls
  const [dsWavelengthNm, setDsWavelengthNm] = useState(550);
  const [dsSeparationMm, setDsSeparationMm] = useState(0.5);
  const [dsSlitWidthMm, setDsSlitWidthMm] = useState(0.08);
  const [dsDistanceMm, setDsDistanceMm] = useState(1000);
  const [dsEnvelope, setDsEnvelope] = useState(true);

  // Hover probe index for synchronized ray highlighting
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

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
    if (mode === "multi-wavelength") {
      return simResult.samples[hoverIdx]?.invertedWavelengthNm ?? null;
    }
    if (mode === "absorption") {
      return absorptionSamples[hoverIdx]?.wavelengthNm ?? null;
    }
    return null;
  }, [hoverIdx, mode, simResult.samples, absorptionSamples]);

  // Render darkroom spectrum strip & interactive intensity curve
  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 880;
    const cssH = 300;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#060b14";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 56;
    const padR = 24;
    const bandTop = 18;
    const bandH = 58;
    const chartTop = 98;
    const chartH = 162;
    const plotW = cssW - padL - padR;

    // Darkroom spectrum strip
    ctx.fillStyle = "#02050b";
    ctx.fillRect(padL, bandTop, plotW, bandH);

    if (mode === "multi-wavelength") {
      const samples = simResult.samples;
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        if (s.intensity < 0.008) continue;
        const x0 = padL + (i / samples.length) * plotW;
        const w = Math.max(1.3, plotW / samples.length + 0.5);
        const wl = s.invertedWavelengthNm;
        if (wl !== null && wl >= 380 && wl <= 780) {
          const { r, g, b } = wavelengthToRgb(wl, Math.min(1, s.intensity));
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
        const w = Math.max(1.5, plotW / absorptionSamples.length + 0.6);
        const { r, g, b } = wavelengthToRgb(s.wavelengthNm, Math.min(1, s.transmittedIntensity));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x0, bandTop + 2, w, bandH - 4);
      }
      // Mark absorption dark-line labels above strip
      ctx.fillStyle = "#cbd5e1";
      ctx.font = '500 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.textAlign = "center";
      for (const line of absorptionMedium.lines) {
        const lx = padL + ((line.wavelengthNm - 380) / 400) * plotW;
        ctx.fillStyle = "rgba(248, 250, 252, 0.7)";
        ctx.fillRect(lx - 0.5, bandTop - 5, 1, 7);
        ctx.fillText(line.label, lx, bandTop - 7);
      }
    } else if (mode === "monochromatic") {
      for (let i = 0; i < monoCoherentProfile.length; i++) {
        const p = monoCoherentProfile[i];
        if (p.intensity < 0.01) continue;
        const x0 = padL + (i / monoCoherentProfile.length) * plotW;
        const w = Math.max(1.3, plotW / monoCoherentProfile.length + 0.5);
        ctx.fillStyle = wavelengthToCss(monoWavelengthNm, 1, p.intensity);
        ctx.fillRect(x0, bandTop + 2, w, bandH - 4);
      }
    } else {
      for (let i = 0; i < doubleSlitSamples.length; i++) {
        const p = doubleSlitSamples[i];
        const x0 = padL + (i / doubleSlitSamples.length) * plotW;
        const w = Math.max(1.3, plotW / doubleSlitSamples.length + 0.5);
        ctx.fillStyle = wavelengthToCss(dsWavelengthNm, 1, p.intensity);
        ctx.fillRect(x0, bandTop + 2, w, bandH - 4);
      }
    }

    ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
    ctx.strokeRect(padL, bandTop, plotW, bandH);

    // Y grid & labels
    ctx.strokeStyle = "rgba(148, 163, 184, 0.13)";
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = chartTop + (chartH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();

      ctx.fillStyle = "#94a3b8";
      ctx.font = "11.5px Inter, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText((1 - g * 0.25).toFixed(2), padL - 9, y + 4);
    }

    const drawCurve = (
      len: number,
      getVal: (idx: number) => number,
      strokeColor: string,
      fillAlpha = 0.18,
      dashed = false
    ) => {
      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const x = padL + (i / Math.max(1, len - 1)) * plotW;
        const y = chartTop + chartH - Math.min(1, Math.max(0, getVal(i))) * chartH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = dashed ? 1.5 : 2.1;
      ctx.setLineDash(dashed ? [5, 4] : []);
      ctx.stroke();
      ctx.setLineDash([]);

      if (fillAlpha > 0) {
        ctx.lineTo(padL + plotW, chartTop + chartH);
        ctx.lineTo(padL, chartTop + chartH);
        ctx.closePath();
        ctx.fillStyle = strokeColor.startsWith("rgb(")
          ? strokeColor.replace("rgb(", "rgba(").replace(")", `, ${fillAlpha})`)
          : `rgba(56, 189, 248, ${fillAlpha})`;
        ctx.fill();
      }
    };

    if (mode === "multi-wavelength") {
      if (overlayResult) {
        drawCurve(
          overlayResult.samples.length,
          (i) => overlayResult.samples[i].intensity,
          "rgba(251, 191, 36, 0.85)",
          0,
          true
        );
      }
      drawCurve(simResult.samples.length, (i) => simResult.samples[i].intensity, "#38bdf8", 0.16);

      const ticks = 5;
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11.5px Inter, sans-serif";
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
    } else if (mode === "absorption") {
      // Continuum dashed reference + absorbed transmitted solid curve
      drawCurve(
        absorptionSamples.length,
        (i) => absorptionSamples[i].continuum,
        "rgba(148, 163, 184, 0.65)",
        0,
        true
      );
      drawCurve(
        absorptionSamples.length,
        (i) => absorptionSamples[i].transmittedIntensity,
        "#38bdf8",
        0.2
      );
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11.5px Inter, sans-serif";
      [380, 460, 540, 620, 700, 780].forEach((wl, i, arr) => {
        const x = padL + ((wl - 380) / 400) * plotW;
        ctx.textAlign = i === 0 ? "left" : i === arr.length - 1 ? "right" : "center";
        ctx.fillText(`${wl} nm`, x, chartTop + chartH + 22);
      });
    } else if (mode === "monochromatic") {
      drawCurve(
        monoCoherentProfile.length,
        (i) => monoCoherentProfile[i].intensity,
        wavelengthToCss(monoWavelengthNm),
        0.22
      );
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11.5px Inter, sans-serif";
      [-45, -30, -15, 0, 15, 30, 45].forEach((deg, i, arr) => {
        const x = padL + ((deg + 52) / 104) * plotW;
        ctx.textAlign = i === 0 ? "left" : i === arr.length - 1 ? "right" : "center";
        ctx.fillText(`${deg}°`, x, chartTop + chartH + 22);
      });
    } else {
      if (dsEnvelope) {
        drawCurve(
          doubleSlitSamples.length,
          (i) => doubleSlitSamples[i].envelope,
          "rgba(248, 250, 252, 0.45)",
          0,
          true
        );
      }
      drawCurve(
        doubleSlitSamples.length,
        (i) => doubleSlitSamples[i].intensity,
        wavelengthToCss(dsWavelengthNm),
        0.22
      );
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11.5px Inter, sans-serif";
      [-5, -2.5, 0, 2.5, 5].forEach((mm, i, arr) => {
        const x = padL + ((mm + 5) / 10) * plotW;
        ctx.textAlign = i === 0 ? "left" : i === arr.length - 1 ? "right" : "center";
        ctx.fillText(`${mm.toFixed(1)} mm`, x, chartTop + chartH + 22);
      });
    }

    // Hover crosshair across darkroom strip & intensity curve
    const probeLen =
      mode === "multi-wavelength"
        ? simResult.samples.length
        : mode === "absorption"
          ? absorptionSamples.length
          : 0;
    if (hoverIdx !== null && probeLen > 1 && hoverIdx >= 0 && hoverIdx < probeLen) {
      const x = padL + (hoverIdx / (probeLen - 1)) * plotW;
      const val =
        mode === "multi-wavelength"
          ? simResult.samples[hoverIdx].intensity
          : absorptionSamples[hoverIdx].transmittedIntensity;
      const y = chartTop + chartH - Math.min(1, val) * chartH;

      ctx.strokeStyle = "rgba(248, 250, 252, 0.65)";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.1;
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
  }, [
    mode,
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

  const handleChartPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const probeLen =
      mode === "multi-wavelength"
        ? simResult.samples.length
        : mode === "absorption"
          ? absorptionSamples.length
          : 0;
    if (probeLen === 0) {
      setHoverIdx(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * 880;
    const padL = 56;
    const plotW = 880 - 56 - 24;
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
        ? `条件：d = ${dsSeparationMm.toFixed(2)} mm，a = ${dsSlitWidthMm.toFixed(2)} mm，L = ${dsDistanceMm} mm，Δx = ${dsFringeSpacing.toFixed(3)} mm`
        : `条件：g = ${config.grooveDensityPerMm} 条/mm，W = ${config.illuminatedWidthMm.toFixed(1)} mm，wₛ = ${config.slitWidthMm.toFixed(2)} mm，L = ${config.screenDistanceMm} mm`;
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
    <div className="page-wrap">
      <div className="page-header">
        <div>
          <h2 className="page-title">虚拟光谱仪实验台</h2>
          <p className="page-lead">
            支持在光路画布中直接拖拽狭缝、观察屏距与探测器窗口，实时演算出射光路、暗室光谱带及光强曲线。
          </p>
        </div>
        <div className="row-wrap">
          <div className="segmented" role="tablist" aria-label="光学实验模式">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "multi-wavelength"}
              className={`seg-btn ${mode === "multi-wavelength" ? "active" : ""}`}
              onClick={() => {
                setMode("multi-wavelength");
                setHoverIdx(null);
              }}
            >
              多波长发射分光
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "absorption"}
              className={`seg-btn ${mode === "absorption" ? "active" : ""}`}
              onClick={() => {
                setMode("absorption");
                setHoverIdx(null);
              }}
            >
              吸收光谱（暗线）
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "monochromatic"}
              className={`seg-btn ${mode === "monochromatic" ? "active" : ""}`}
              onClick={() => {
                setMode("monochromatic");
                setHoverIdx(null);
              }}
            >
              有限缝数衍射
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "double-slit"}
              className={`seg-btn ${mode === "double-slit" ? "active" : ""}`}
              onClick={() => {
                setMode("double-slit");
                setHoverIdx(null);
              }}
            >
              双缝干涉
            </button>
          </div>
          <button type="button" className="btn" onClick={handleExportPng}>
            <CameraIcon />
            <span>导出报告图</span>
          </button>
          <button type="button" className="btn" onClick={handleExportCsv}>
            <DownloadIcon />
            <span>导出 CSV</span>
          </button>
        </div>
      </div>

      <div className="workspace-grid">
        {/* Left Control Column */}
        <section className="card control-stack">
          <div className="card-header" style={{ marginBottom: 4 }}>
            <div className="card-title-group">
              <h3 className="card-title">仪器参数配置</h3>
              <HelpTip
                title="核心物理方程"
                body="垂直入射光栅主极大满足 d·sinθ = mλ，屏上坐标 x = L·tanθ；双缝远场小角条纹间距 Δx = λL/d。右侧二维光路图可直接拖动狭缝、观察屏和蓝色探测器窗。"
              />
            </div>
          </div>

          {mode === "multi-wavelength" ? (
            <>
              <div className="field-group">
                <div className="field-label-row">
                  <label htmlFor="source-select">主光源选择</label>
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
                          style={{ flex: 1, minWidth: 110 }}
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

              <div className="field-group">
                <label htmlFor="overlay-select" className="field-label-row">
                  <span>叠加参考光源对比（黄色虚线）</span>
                </label>
                <select
                  id="overlay-select"
                  className="select-input"
                  value={overlaySourceId}
                  onChange={(e) => setOverlaySourceId(e.target.value)}
                >
                  <option value="none">不叠加对比光源</option>
                  {ALL_SOURCES.map((src) => (
                    <option key={src.id} value={src.id}>
                      叠加：{src.shortName}
                    </option>
                  ))}
                </select>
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
                onChange={(v) => onConfigChange({ ...config, grooveDensityPerMm: v })}
              />

              <SliderControl
                label="有效照明宽度 W"
                value={config.illuminatedWidthMm}
                min={1}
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
                <div className="preset-grid-4">
                  {[-1, 0, 1, 2].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`choice-btn ${config.orders.includes(m) ? "active" : ""}`}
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
                <span>启用单缝衍射包络调制（拓展）</span>
              </label>

              <button type="button" className="btn btn-primary" onClick={handleAutoCenter}>
                自动对准 +1 级可见光（380–780 nm）
              </button>
            </>
          ) : mode === "absorption" ? (
            <>
              <div className="field-group">
                <label htmlFor="absorption-select" className="field-label-row">
                  吸收介质选择
                </label>
                <select
                  id="absorption-select"
                  className="select-input"
                  value={absorptionId}
                  onChange={(e) => setAbsorptionId(e.target.value)}
                >
                  {ABSORPTION_MEDIA.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <SliderControl
                label="背景连续光源黑体温度 T"
                value={absorptionTempK}
                min={2600}
                max={6500}
                step={100}
                unit="K"
                onChange={setAbsorptionTempK}
              />

              <SliderControl
                label="光谱仪刻线密度 g"
                value={config.grooveDensityPerMm}
                min={300}
                max={1000}
                step={10}
                unit="条/mm"
                onChange={(v) => onConfigChange({ ...config, grooveDensityPerMm: v })}
              />

              <SliderControl
                label="入射狭缝宽度 wₛ"
                value={config.slitWidthMm}
                min={0.05}
                max={0.6}
                step={0.01}
                formatValue={(v) => `${v.toFixed(2)} mm`}
                onChange={(v) => onConfigChange({ ...config, slitWidthMm: v })}
              />

              <div className="note-box">
                <strong>基尔霍夫吸收定律：</strong>
                低温气体原子会精确吸收与其发射特征波长完全一致的光子，在连续光谱背景上形成清晰暗线（虚线为未吸收前的连续谱）。
              </div>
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
                label="参与相干叠加缝数 N"
                value={coherentSlitN}
                min={2}
                max={60}
                step={1}
                unit="缝"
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
                <span>显示单缝衍射包络（虚线）</span>
              </label>
            </>
          )}
        </section>

        {/* Right Interactive Optical Bench & Readouts */}
        <div className="control-stack" style={{ gap: 18 }}>
          <div className={mode === "double-slit" ? "metrics-grid-3" : "metrics-grid-4"}>
            {mode === "double-slit" ? (
              <>
                <div className="metric-card">
                  <span className="metric-label">理论条纹间距 Δx</span>
                  <strong className="metric-value">{dsFringeSpacing.toFixed(3)} mm</strong>
                  <span className="metric-sub">公式 λL / d</span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">10 mm 屏内亮纹</span>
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
                  <span className="metric-label">理论分辨本领 R</span>
                  <strong className="metric-value">
                    {Math.round(simResult.broadeningAt550Nm.theoreticalResolvingPower)}
                  </strong>
                  <span className="metric-sub">
                    FWHM {simResult.broadeningAt550Nm.totalFwhmNm.toFixed(2)} nm
                  </span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">+1 级探测波段</span>
                  <strong className="metric-value">
                    {simResult.wavelengthCoverageNm
                      ? `${simResult.wavelengthCoverageNm[0].toFixed(0)}–${simResult.wavelengthCoverageNm[1].toFixed(0)} nm`
                      : "未对准"}
                  </strong>
                  <span className="metric-sub">
                    相对进光量 {simResult.relativeThroughput.toFixed(2)}×
                  </span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">550 nm 线色散</span>
                  <strong className="metric-value">
                    {simResult.broadeningAt550Nm.linearDispersionMmPerNm.toFixed(3)} mm/nm
                  </strong>
                  <span className="metric-sub">
                    步长 {(config.detectorWidthMm / (config.detectorPixels - 1)).toFixed(3)} mm
                  </span>
                </div>
              </>
            )}
          </div>

          <section className="card" style={{ padding: 18 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <div className="card-title-group">
                <h3 className="card-title">可交互二维分光光路实验台</h3>
                {mode !== "double-slit" ? (
                  <span className="pill pill-interactive">可直接拖动狭缝 / 观察屏 / 探测器</span>
                ) : null}
              </div>
              <span className="pill pill-brand">
                {mode === "double-slit"
                  ? "杨氏双缝远场干涉"
                  : mode === "absorption"
                    ? absorptionMedium.name.split("（")[0]
                    : mode === "monochromatic"
                      ? `λ=${monoWavelengthNm} nm · N=${coherentSlitN}`
                      : activeSource.shortName}
              </span>
            </div>
            <div className="canvas-stage">
              <OpticalBenchCanvas
                mode={mode}
                config={config}
                activeSource={activeSource}
                absorptionMedium={absorptionMedium}
                monoWavelengthNm={monoWavelengthNm}
                dsWavelengthNm={dsWavelengthNm}
                hoveredWavelengthNm={hoveredWavelengthNm}
                motionEnabled={motionEnabled}
                onConfigChange={onConfigChange}
              />
            </div>
          </section>

          <section className="card" style={{ padding: 18 }}>
            <div className="card-header" style={{ marginBottom: 12 }}>
              <h3 className="card-title">
                {mode === "double-slit"
                  ? "双缝干涉条纹与光强分布"
                  : mode === "absorption"
                    ? "暗室吸收光谱带与透射率曲线（虚线为连续背景）"
                    : mode === "monochromatic"
                      ? "多缝光栅衍射角分布与主极大锐化"
                      : "暗室彩色光谱带与探测器光强—波长曲线"}
              </h3>
              <span className="metric-sub">
                {mode === "multi-wavelength" || mode === "absorption"
                  ? "悬停曲线可双向高亮光路射线并读数"
                  : ""}
              </span>
            </div>
            <div className="canvas-stage">
              <canvas
                ref={spectrumCanvasRef}
                onPointerMove={handleChartPointerMove}
                onPointerLeave={() => setHoverIdx(null)}
              />
              {mode === "multi-wavelength" ? (
                <div className="canvas-readout">
                  <span>数据源：{activeSource.sourceRef}</span>
                  <span>
                    {hoveredMulti
                      ? `像素 #${hoveredMulti.pixelIndex} · x = ${hoveredMulti.positionMm.toFixed(2)} mm · λ = ${hoveredMulti.invertedWavelengthNm ? `${hoveredMulti.invertedWavelengthNm.toFixed(2)} nm` : "—"} · 光强 ${hoveredMulti.intensity.toFixed(3)}`
                      : "移动鼠标至曲线处查看精确波长与光强"}
                  </span>
                </div>
              ) : mode === "absorption" ? (
                <div className="canvas-readout">
                  <span>数据源：{absorptionMedium.sourceRef}</span>
                  <span>
                    {hoveredAbs
                      ? `λ = ${hoveredAbs.wavelengthNm.toFixed(1)} nm · 透射率 T = ${(hoveredAbs.transmittance * 100).toFixed(1)}% · 透射光强 ${hoveredAbs.transmittedIntensity.toFixed(3)}`
                      : "移动鼠标至暗线处读取波长与吸收透射率"}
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
