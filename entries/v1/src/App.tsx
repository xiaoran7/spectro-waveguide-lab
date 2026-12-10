import { useState } from "react";
import {
  BenchIcon,
  BrandPrismIcon,
  IdentifyIcon,
  OptimizationIcon,
  ResolutionIcon,
  WaveguideIcon
} from "./components/LabIcons";
import { ThemeToggle } from "./components/ThemeToggle";
import { IdentifierView } from "./features/identifier/IdentifierView";
import { OptimizationView } from "./features/optimization/OptimizationView";
import { ResolutionView } from "./features/resolution/ResolutionView";
import { SpectrometerView } from "./features/spectrometer/SpectrometerView";
import { WaveguideView } from "./features/waveguide/WaveguideView";
import type { SpectrometerConfig } from "./physics/types";

type LabTabId = "spectrometer" | "resolution" | "identifier" | "optimization" | "waveguide";

const NAV_ITEMS: Array<{ id: LabTabId; label: string; Icon: () => React.JSX.Element }> = [
  { id: "spectrometer", label: "光谱仪实验台", Icon: BenchIcon },
  { id: "resolution", label: "分辨能力实验", Icon: ResolutionIcon },
  { id: "identifier", label: "未知光源识别", Icon: IdentifyIcon },
  { id: "optimization", label: "验证与工程优化", Icon: OptimizationIcon },
  { id: "waveguide", label: "AR 衍射光波导", Icon: WaveguideIcon }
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

export function App() {
  const [activeTab, setActiveTab] = useState<LabTabId>("spectrometer");
  const [config, setConfig] = useState<SpectrometerConfig>(INITIAL_CONFIG);

  const handleApplyPreset = (next: SpectrometerConfig) => {
    setConfig(next);
    setActiveTab("spectrometer");
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-brand">
          <span className="brand-badge">
            <BrandPrismIcon />
          </span>
          <h1 className="brand-title">Spectro-Waveguide Lab</h1>
          <span className="brand-tag">Entry v1 · 课题四 + AR 光波导</span>
        </div>

        <div className="header-actions">
          <ThemeToggle />
        </div>
      </header>

      <div className="app-body">
        <nav className="app-sidebar" aria-label="实验室模块导航">
          {NAV_ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`nav-item ${activeTab === id ? "active" : ""}`}
              aria-current={activeTab === id ? "page" : undefined}
              onClick={() => setActiveTab(id)}
            >
              <Icon />
              <span>{label}</span>
            </button>
          ))}

          <div className="sidebar-footer">
            当前光栅：{config.grooveDensityPerMm} 条/mm · L = {config.screenDistanceMm} mm · 狭缝{" "}
            {config.slitWidthMm.toFixed(2)} mm
          </div>
        </nav>

        <main className="app-main">
          {activeTab === "spectrometer" ? (
            <SpectrometerView config={config} onConfigChange={setConfig} />
          ) : null}
          {activeTab === "resolution" ? (
            <ResolutionView config={config} onConfigChange={setConfig} />
          ) : null}
          {activeTab === "identifier" ? <IdentifierView config={config} /> : null}
          {activeTab === "optimization" ? (
            <OptimizationView config={config} onApplyPreset={handleApplyPreset} />
          ) : null}
          {activeTab === "waveguide" ? <WaveguideView /> : null}
        </main>
      </div>
    </div>
  );
}
