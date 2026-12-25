import {
  Camera,
  Crosshair,
  Cube,
  DownloadSimple,
  Plus,
  Stack,
  Trash
} from "@phosphor-icons/react";
import { useCallback, useMemo, useRef, useState } from "react";
import { ChoiceTileButton } from "../../components/ChoiceTileButton";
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
import { wavelengthToCss } from "../../physics/wavelengthColor";
import type { SpectrometerConfig, SpectrumSource } from "../../physics/types";
import { Spectrometer3DCanvas } from "../three/Spectrometer3DCanvas";
import { OpticalBenchCanvas, type BenchMode } from "./OpticalBenchCanvas";
import { SpectrumChartPanel } from "./SpectrumChartPanel";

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

  const [hoveredWavelengthNm, setHoveredWavelengthNm] = useState<number | null>(null);
  const [liveStatus, setLiveStatus] = useState<string>("");
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);

  const available3DSources = useMemo(
    () =>
      ALL_SOURCES.slice(0, 7).map((s) => ({
        id: s.id,
        shortName: s.shortName
      })),
    []
  );

  const handle3DSourceChange = useCallback((id: string) => {
    setUseCustomMix(false);
    setSourceId(id);
  }, []);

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
                setHoveredWavelengthNm(null);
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
                  onClick={() => {
                    setViewDim("3d");
                    setHoveredWavelengthNm(null);
                  }}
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
                  onClick={() => {
                    setViewDim("2d");
                    setHoveredWavelengthNm(null);
                  }}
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
                  availableSources={available3DSources}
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
                  onSourceChange={handle3DSourceChange}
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
            <LiveStatusRegion message={liveStatus} throttleMs={280} />
            <SpectrumChartPanel
              mode={mode}
              activeSource={activeSource}
              simResult={simResult}
              overlayResult={overlayResult}
              absorptionSamples={absorptionSamples}
              absorptionMedium={absorptionMedium}
              monoCoherentProfile={monoCoherentProfile}
              doubleSlitSamples={doubleSlitSamples}
              monoWavelengthNm={monoWavelengthNm}
              dsWavelengthNm={dsWavelengthNm}
              dsEnvelope={dsEnvelope}
              coherentSlitN={coherentSlitN}
              grooveDensityPerMm={config.grooveDensityPerMm}
              screenDistanceMm={config.screenDistanceMm}
              staticCanvasRef={spectrumCanvasRef}
              onHoverWavelengthChange={viewDim === "2d" ? setHoveredWavelengthNm : undefined}
            />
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
                      <ChoiceTileButton
                        key={m}
                        active={config.orders.includes(m)}
                        onClick={() => toggleOrder(m)}
                      >
                        {m > 0 ? `+${m}` : `${m}`}
                      </ChoiceTileButton>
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
