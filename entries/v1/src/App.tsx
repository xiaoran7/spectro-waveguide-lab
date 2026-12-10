import {
  Aperture,
  ChartPolar,
  Eyeglasses,
  PauseCircle,
  PlayCircle,
  Scan,
  Waveform
} from "@phosphor-icons/react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { BrandMark } from "./components/BrandMark";
import { ThemeToggle } from "./components/ThemeToggle";
import {
  DEFAULT_SPECTROMETER_CONFIG,
  DEFAULT_WAVEGUIDE_CONFIG
} from "./data/opticalCatalog";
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
  Icon: typeof Aperture;
}> = [
  { id: "spectrometer", label: "光谱实验台", Icon: Aperture },
  { id: "resolution", label: "分辨能力", Icon: Waveform },
  { id: "identifier", label: "未知识别", Icon: Scan },
  { id: "optimization", label: "验证与优化", Icon: ChartPolar },
  { id: "waveguide", label: "AR 光波导", Icon: Eyeglasses }
];

export function App() {
  const [activeTab, setActiveTab] = useState<LabTabId>("spectrometer");
  const [config, setConfig] = useState<SpectrometerConfig>(DEFAULT_SPECTROMETER_CONFIG);
  const [wgConfig, setWgConfig] = useState<WaveguideConfig>(DEFAULT_WAVEGUIDE_CONFIG);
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
    <MotionConfig reducedMotion="user">
      <div className="studio-shell">
        <header className="studio-header">
          <div className="studio-brand">
            <BrandMark />
            <h1 className="brand-name">SpectroLab</h1>
            <span className="brand-divider" aria-hidden="true" />
            <span className="brand-meta">
              {config.grooveDensityPerMm} 条/mm · L {config.screenDistanceMm} mm
            </span>
          </div>

          <nav className="studio-nav" aria-label="实验模块导航">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`studio-nav-btn ${isActive ? "active" : ""}`}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setActiveTab(id)}
                >
                  {isActive ? (
                    <motion.span
                      layoutId="studio-nav-pill"
                      className="studio-nav-pill-bg"
                      transition={{ type: "spring", stiffness: 500, damping: 36 }}
                    />
                  ) : null}
                  <span className="studio-nav-label">
                    <Icon size={17} weight={isActive ? "duotone" : "regular"} />
                    <span>{label}</span>
                  </span>
                </button>
              );
            })}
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
              {motionEnabled ? (
                <PauseCircle size={19} weight="duotone" />
              ) : (
                <PlayCircle size={19} weight="duotone" />
              )}
            </button>
            <ThemeToggle />
          </div>
        </header>

        <main ref={mainRef} className="studio-main">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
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
                <OptimizationView
                  config={config}
                  wgConfig={wgConfig}
                  onApplyPreset={handleApplyPreset}
                />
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
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </MotionConfig>
  );
}
