import { useMemo, useState } from "react";
import {
  computeGratingLinePosition,
  computeWaveguideCoupling,
  theoreticalResolvingPower
} from "./physics/grating";

const MODULES = [
  { id: "bench", label: "虚拟光谱仪实验台", status: "计划中 · 核心任务 1–2" },
  { id: "resolution", label: "分辨能力与双谱线", status: "计划中 · 核心任务 4" },
  { id: "identify", label: "未知光源智能识别", status: "计划中 · 核心任务 5–6" },
  { id: "waveguide", label: "AR 衍射光波导拓展", status: "计划中 · 创新拓展模块" }
] as const;

export function App() {
  const [wavelengthNm, setWavelengthNm] = useState(532);
  const [grooveDensity, setGrooveDensity] = useState(600);
  const [distanceMm, setDistanceMm] = useState(200);
  const [widthMm, setWidthMm] = useState(2);

  const gratingResult = useMemo(
    () => computeGratingLinePosition(wavelengthNm, 1, grooveDensity, distanceMm),
    [wavelengthNm, grooveDensity, distanceMm]
  );

  const resolvingPower = useMemo(
    () => theoreticalResolvingPower(1, grooveDensity, widthMm),
    [grooveDensity, widthMm]
  );

  const waveguidePreview = useMemo(
    () => computeWaveguideCoupling(wavelengthNm, 1, 420, 1.8, 0),
    [wavelengthNm]
  );

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <span className="brand-mark">SWL</span>
          <div>
            <h1>Spectro-Waveguide Lab</h1>
            <p>智能光谱分析仪虚拟实验室 · AR 衍射光波导拓展平台</p>
          </div>
        </div>
        <span className="badge">v0.1.0 Scaffold</span>
      </header>

      <main className="content">
        <section className="hero-card">
          <h2>物理引擎已就绪，开始模块迭代</h2>
          <p>
            仓库骨架与核心光栅/波导物理求解器已初始化。后续将围绕双缝干涉、多缝光栅分光、NIST
            特征光谱库、未知光源识别以及 AR 衍射光波导色散与彩虹效应逐步构建完整实验台。
          </p>
          <div className="module-grid">
            {MODULES.map((mod) => (
              <div key={mod.id} className="module-card">
                <strong>{mod.label}</strong>
                <span>{mod.status}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="preview-card">
          <div className="preview-header">
            <h3>物理内核实时探针（第 1 级衍射 &amp; 波导耦合预检）</h3>
            <span className="formula">d sin θ = mλ · n₂ sin θₘ − n₁ sin θᵢ = mλ/d</span>
          </div>

          <div className="controls">
            <label>
              <span>波长 λ: {wavelengthNm} nm</span>
              <input
                type="range"
                min={380}
                max={780}
                step={1}
                value={wavelengthNm}
                onChange={(e) => setWavelengthNm(Number(e.target.value))}
              />
            </label>
            <label>
              <span>刻线密度: {grooveDensity} 条/mm</span>
              <input
                type="range"
                min={300}
                max={1000}
                step={10}
                value={grooveDensity}
                onChange={(e) => setGrooveDensity(Number(e.target.value))}
              />
            </label>
            <label>
              <span>光栅至屏距 L: {distanceMm} mm</span>
              <input
                type="range"
                min={100}
                max={300}
                step={5}
                value={distanceMm}
                onChange={(e) => setDistanceMm(Number(e.target.value))}
              />
            </label>
            <label>
              <span>有效照明宽度 W: {widthMm.toFixed(1)} mm</span>
              <input
                type="range"
                min={0.5}
                max={10}
                step={0.5}
                value={widthMm}
                onChange={(e) => setWidthMm(Number(e.target.value))}
              />
            </label>
          </div>

          <div className="metrics">
            <div className="metric">
              <span>+1 级衍射角 θ</span>
              <strong>
                {gratingResult.valid && gratingResult.thetaDeg !== null
                  ? `${gratingResult.thetaDeg.toFixed(2)}°`
                  : "超出衍射极限"}
              </strong>
            </div>
            <div className="metric">
              <span>屏上位置 x (+1 级)</span>
              <strong>
                {gratingResult.valid && gratingResult.screenPositionMm !== null
                  ? `${gratingResult.screenPositionMm.toFixed(2)} mm`
                  : "不可观测"}
              </strong>
            </div>
            <div className="metric">
              <span>理论分辨本领 R = |m|N</span>
              <strong>{Math.round(resolvingPower)}</strong>
            </div>
            <div className="metric">
              <span>AR 波导 (d=420 nm, n=1.8)</span>
              <strong>
                {waveguidePreview.trappedByTir && waveguidePreview.thetaDeg !== null
                  ? `全内反射导通 (${waveguidePreview.thetaDeg.toFixed(1)}°)`
                  : waveguidePreview.diffracted
                    ? "未满足 TIR 临界角"
                    : "截止 (|sin θ| ≥ 1)"}
              </strong>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
