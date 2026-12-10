import {
  Activity,
  Glasses,
  Pause,
  Play,
  ScanSearch,
  SlidersHorizontal,
  Sparkles,
  Waves
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ThemeToggle } from "./components/ThemeToggle";
import { IdentifierView } from "./features/identifier/IdentifierView";
import { OptimizationView } from "./features/optimization/OptimizationView";
import { ResolutionView } from "./features/resolution/ResolutionView";
import { SpectrometerView } from "./features/spectrometer/SpectrometerView";
import { WaveguideView } from "./features/waveguide/WaveguideView";
import type { SpectrometerConfig, WaveguideConfig } from "./physics/types";
import type { WaveguideLightPreset } from "./physics/waveguide";

type LabTabId = "spectrometer" | "resolution" | "identifier" | "optimization" | "waveguide";

const NAV_ITEMS: Array<{
  id: LabTabId;
  label: string;
  Icon: typeof Waves;
}> = [
  { id: "spectrometer", label: "光谱实验台", Icon: Waves },
  { id: "resolution", label: "分辨能力", Icon: Activity },
  { id: "identifier", label: "未知识别", Icon: ScanSearch },
  { id: "optimization", label: "验证与优化", Icon: SlidersHorizontal },
  { id: "waveguide", label: "AR 光波导", Icon: Glasses }
];

const INITIAL_CONFIG: SpectrometerConfig = {
  grooveDensityPerMm: 600,
  illuminatedWidthMm: 6,
  slitWidthMm: 0.08,
  screenDistanceMm: 200,
  detectorWidthMm: 78,
  detectorCenterMm: 76,
  detectorPixels: 1536,
  orders: [0, 1]
};

const INITIAL_WG_CONFIG: WaveguideConfig = {
  gratingPeriodNm: 420,
  substrateRefractiveIndex: 1.8,
  substrateThicknessMm: 0.75,
  propagationLengthMm: 22,
  incidentAngleDeg: 0,
  order: 1,
  multiLayerMode: false
};

export function App() {
  const [activeTab, setActiveTab] = useState<LabTabId>("spectrometer");
  const [config, setConfig] = useState<SpectrometerConfig>(INITIAL_CONFIG);
  const [wgConfig, setWgConfig] = useState<WaveguideConfig>(INITIAL_WG_CONFIG);
  const [wgLightPreset, setWgLightPreset] = useState<WaveguideLightPreset>("broadband-led");
  const [motionEnabled, setMotionEnabled] = useState<boolean>(true);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [activeTab]);

  const handleApplyPreset = (next: SpectrometerConfig) => {
    setConfig(next);
    setActiveTab("spectrometer");
  };

  return (
    <div className="studio-shell">
      <header className="studio-header">
        <div className="studio-brand">
          <span className="brand-mark" aria-hidden="true">
            <Sparkles size={16} strokeWidth={1.9} />
          </span>
          <h1 className="brand-name">SpectroLab</h1>
          <span className="brand-divider" aria-hidden="true" />
          <span className="brand-meta">
            {config.grooveDensityPerMm} 条/mm · L {config.screenDistanceMm} mm
          </span>
        </div>

        <nav className="studio-nav" aria-label="实验模块导航">
          {NAV_ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`studio-nav-btn ${activeTab === id ? "active" : ""}`}
              aria-current={activeTab === id ? "page" : undefined}
              onClick={() => setActiveTab(id)}
            >
              <Icon size={15} strokeWidth={1.75} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="studio-actions">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-pressed={motionEnabled}
            onClick={() => setMotionEnabled((m) => !m)}
            title={motionEnabled ? "暂停光束流动动效" : "开启光束流动动效"}
            aria-label={motionEnabled ? "暂停光束流动动效" : "开启光束流动动效"}
          >
            {motionEnabled ? <Pause size={15} strokeWidth={1.75} /> : <Play size={15} strokeWidth={1.75} />}
          </button>
          <ThemeToggle />
        </div>
      </header>

      <main ref={mainRef} className="studio-main">
        {activeTab === "spectrometer" ? (
          <SpectrometerView
            config={config}
            motionEnabled={motionEnabled}
            onConfigChange={setConfig}
          />
        ) : null}
        {activeTab === "resolution" ? (
          <ResolutionView config={config} onConfigChange={setConfig} />
        ) : null}
        {activeTab === "identifier" ? <IdentifierView config={config} /> : null}
        {activeTab === "optimization" ? (
          <OptimizationView config={config} onApplyPreset={handleApplyPreset} />
        ) : null}
        {activeTab === "waveguide" ? (
          <WaveguideView
            wgConfig={wgConfig}
            lightPreset={wgLightPreset}
            motionEnabled={motionEnabled}
            onWgConfigChange={setWgConfig}
            onLightPresetChange={setWgLightPreset}
          />
        ) : null}
      </main>
    </div>
  );
}
