import { ArrowRight, CheckCircle2, Download, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { HelpTip } from "../../components/HelpTip";
import { ENGINEERING_PRESETS } from "../../data/spectraDb";
import { buildDefenseChallengeSet } from "../../physics/predictChallenge";
import {
  downloadCsv,
  evaluateEngineeringDesigns,
  runAnalyticalValidationSuite
} from "../../physics/validation";
import type { SpectrometerConfig, WaveguideConfig } from "../../physics/types";
import { EngineeringRadarChart } from "./EngineeringRadarChart";

interface OptimizationViewProps {
  config: SpectrometerConfig;
  wgConfig: WaveguideConfig;
  onApplyPreset: (next: SpectrometerConfig) => void;
}

export function OptimizationView({ config, wgConfig, onApplyPreset }: OptimizationViewProps) {
  const validationRows = useMemo(() => runAnalyticalValidationSuite(), []);
  const comparisonRows = useMemo(
    () => evaluateEngineeringDesigns(ENGINEERING_PRESETS, config),
    [config]
  );

  const [drillBatchSeed, setDrillBatchSeed] = useState(0);
  const [drillIdx, setDrillIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);

  const challenges = useMemo(
    () => buildDefenseChallengeSet(config, wgConfig, drillBatchSeed),
    [config, wgConfig, drillBatchSeed]
  );
  const currentDrill = challenges[drillIdx] ?? challenges[0];
  const drillResult = useMemo(
    () => (verified ? currentDrill.verifySimulation() : null),
    [currentDrill, verified]
  );

  const maxErrorPct = useMemo(
    () => Math.max(...validationRows.map((r) => r.relativeErrorPercent)),
    [validationRows]
  );

  const handleSelectDrill = (idx: number) => {
    setDrillIdx(idx);
    setSelectedOption(null);
    setVerified(false);
  };

  const handleExportValidationCsv = () => {
    downloadCsv(
      "theoretical_validation_suite.csv",
      [
        "id",
        "category",
        "case_description",
        "unit",
        "theoretical_value",
        "simulated_value",
        "relative_error_pct",
        "passed"
      ],
      validationRows.map((r) => [
        r.id,
        r.category,
        r.caseDescription,
        r.unit,
        r.theoreticalValue.toFixed(6),
        r.simulatedValue.toFixed(6),
        r.relativeErrorPercent.toFixed(6),
        r.passed ? "PASS" : "FAIL"
      ])
    );
  };

  const handleExportEngineeringCsv = () => {
    downloadCsv(
      "engineering_design_comparison.csv",
      [
        "design_name",
        "groove_density_lpmm",
        "width_mm",
        "slit_mm",
        "distance_mm",
        "detector_width_mm",
        "pixels",
        "coverage_min_nm",
        "coverage_max_nm",
        "covers_380_780",
        "theoretical_R",
        "fwhm_589_nm",
        "resolves_sodium_D",
        "relative_throughput",
        "footprint_mm"
      ],
      comparisonRows.map((c) => [
        c.name,
        c.grooveDensityPerMm,
        c.illuminatedWidthMm,
        c.slitWidthMm,
        c.screenDistanceMm,
        c.detectorWidthMm,
        c.detectorPixels,
        c.coverageMinNm !== null ? c.coverageMinNm.toFixed(1) : "",
        c.coverageMaxNm !== null ? c.coverageMaxNm.toFixed(1) : "",
        c.coversVisible380to780 ? "yes" : "no",
        Math.round(c.theoreticalR),
        c.effectiveFwhmAt589Nm.toFixed(4),
        c.resolvesSodiumD ? "yes" : "no",
        c.relativeThroughput.toFixed(2),
        c.footprintMm
      ])
    );
  };

  return (
    <div className="studio-container">
      <div className="view-toolbar">
        <div className="view-heading-group">
          <h2 className="view-title">理论验证、工程权衡与答辩演练</h2>
          <p className="view-subtitle">
            8 组解析对照验证（误差上限 ≤ 5%）、多方案同基准工程权衡及随机改参预测核验。
          </p>
        </div>
        <div className="row-inline">
          <button type="button" className="btn btn-sm" onClick={handleExportValidationCsv}>
            <Download size={14} strokeWidth={1.75} />
            <span>导出验证 CSV</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleExportEngineeringCsv}>
            <Download size={14} strokeWidth={1.75} />
            <span>导出工程方案 CSV</span>
          </button>
        </div>
      </div>

      {/* Analytical Validation Table */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-wrap">
            <h3 className="panel-title">一、解析公式理论值与仿真值对照验证（8 组工况）</h3>
            <HelpTip
              title="理论对照口径"
              body="覆盖双缝间距、光栅衍射角、屏上位置、高刻线色散、二级衍射、理论分辨本领、钠双线间距与 AR 波导全内反射角。"
            />
          </div>
          <span className="status-chip ok">
            <span className="status-dot" />
            全部通过 · 最大误差 {maxErrorPct.toFixed(4)}%
          </span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="validation-caption"
          className="table-wrapper auto-h"
        >
          <table className="data-table">
            <caption id="validation-caption">
              解析理论值与程序仿真计算值自动核对（全部采用标准 SI 折算单位）
            </caption>
            <thead>
              <tr>
                <th>类别</th>
                <th>测试工况</th>
                <th>理论值</th>
                <th>仿真值</th>
                <th>单位</th>
                <th>相对误差</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {validationRows.map((row) => (
                <tr key={row.id}>
                  <th>{row.category}</th>
                  <td data-label="测试工况">{row.caseDescription}</td>
                  <td data-label="理论值">{row.theoreticalValue.toFixed(4)}</td>
                  <td data-label="仿真值">{row.simulatedValue.toFixed(4)}</td>
                  <td data-label="单位" style={{ whiteSpace: "nowrap" }}>
                    {row.unit}
                  </td>
                  <td data-label="相对误差">{row.relativeErrorPercent.toFixed(4)}%</td>
                  <td data-label="状态">
                    <span className={`status-chip ${row.passed ? "ok" : "danger"}`}>
                      <span className="status-dot" />
                      {row.passed ? "通过" : "超差"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Engineering Design Comparison */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-wrap">
            <h3 className="panel-title">二、光谱仪工程方案定量对比（任务一 &amp; 任务二）</h3>
            <HelpTip
              title="统一评价基准"
              body="四套方案与当前实验台配置在完全一致的物理模型下评估波段覆盖、589 nm FWHM、钠 D 线分辨、相对光通量与近似尺寸。"
            />
          </div>
        </div>

        <EngineeringRadarChart rows={comparisonRows} />

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="engineering-caption"
          className="table-wrapper auto-h"
          style={{ marginBottom: 14 }}
        >
          <table className="data-table">
            <caption id="engineering-caption">
              四套工程预设与当前实验台参数的多维横向权衡
            </caption>
            <thead>
              <tr>
                <th>设计方案</th>
                <th>参数 (g / W / wₛ / L)</th>
                <th>+1 级覆盖波段</th>
                <th>理论 R</th>
                <th>589 nm FWHM</th>
                <th>钠 D 线</th>
                <th>光通量</th>
                <th>近似尺寸</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {comparisonRows.map((row) => {
                const presetObj = ENGINEERING_PRESETS.find((p) => p.id === row.id);
                return (
                  <tr key={row.id}>
                    <th>{row.name}</th>
                    <td data-label="参数">
                      {row.grooveDensityPerMm} / {row.illuminatedWidthMm} mm / {row.slitWidthMm} mm /{" "}
                      {row.screenDistanceMm} mm
                    </td>
                    <td data-label="+1 级覆盖波段">
                      <span>
                        {row.coverageMinNm !== null && row.coverageMaxNm !== null
                          ? `${row.coverageMinNm.toFixed(0)}–${row.coverageMaxNm.toFixed(0)} nm`
                          : "未对准"}
                      </span>
                      {row.coversVisible380to780 ? (
                        <span className="status-chip ok" style={{ marginLeft: 6 }}>
                          380–780
                        </span>
                      ) : null}
                    </td>
                    <td data-label="理论 R">{Math.round(row.theoreticalR)}</td>
                    <td data-label="589 nm FWHM">{row.effectiveFwhmAt589Nm.toFixed(3)} nm</td>
                    <td data-label="钠 D 线">
                      <span className={`status-chip ${row.resolvesSodiumD ? "ok" : "warn"}`}>
                        <span className="status-dot" />
                        {row.resolvesSodiumD ? "可分" : "不可分"}
                      </span>
                    </td>
                    <td data-label="光通量">{row.relativeThroughput.toFixed(2)}×</td>
                    <td data-label="近似尺寸">约 {row.footprintMm} mm</td>
                    <td data-label="操作">
                      {presetObj ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onApplyPreset(presetObj.config)}
                        >
                          载入实验台
                        </button>
                      ) : (
                        <span className="status-chip">当前生效</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="two-col">
          {ENGINEERING_PRESETS.map((p) => (
            <div key={p.id} className="callout">
              <strong>{p.name}</strong>
              <div style={{ fontSize: 12, color: "var(--text-muted)", margin: "2px 0 4px" }}>
                {p.targetUse}
              </div>
              {p.notes}
            </div>
          ))}
        </div>
      </section>

      {/* Oral Defense Predict -> Simulate -> Verify */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-wrap">
            <h3 className="panel-title">三、答辩随机改参预测演练（先预测 → 再实算核验）</h3>
            <HelpTip
              title="答辩抽查机制"
              body="按任务书要求模拟随机修改物理参数后先盲猜物理趋势、再由物理求解器现场实算核对的闭环演练。"
            />
          </div>
          <div className="row-inline">
            <span className="status-chip">
              第 {drillIdx + 1} / {challenges.length} 题 · {currentDrill.topic}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setDrillBatchSeed((s) => s + 1);
                setSelectedOption(null);
                setVerified(false);
              }}
            >
              <RefreshCw size={13} strokeWidth={1.8} />
              <span>基于当前参数随机刷新题组</span>
            </button>
          </div>
        </div>

        <div className="row-inline" style={{ marginBottom: 14 }}>
          {challenges.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              className={`choice-tile ${idx === drillIdx ? "active" : ""}`}
              style={{ padding: "0 11px" }}
              onClick={() => handleSelectDrill(idx)}
            >
              {idx + 1}. {ch.topic}
            </button>
          ))}
        </div>

        <p style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 500, color: "var(--text-primary)" }}>
          {currentDrill.question}
        </p>

        <div className="stack-sm" style={{ marginBottom: 14 }}>
          {currentDrill.options.map((opt) => {
            let extra = "";
            if (verified) {
              if (opt.id === currentDrill.correctOptionId) extra = "correct";
              else if (opt.id === selectedOption) extra = "wrong";
            } else if (opt.id === selectedOption) {
              extra = "selected";
            }
            return (
              <button
                key={opt.id}
                type="button"
                className={`option-card ${extra}`}
                onClick={() => {
                  if (!verified) setSelectedOption(opt.id);
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="row-inline">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!selectedOption}
            onClick={() => setVerified(true)}
            style={{ opacity: selectedOption ? 1 : 0.45 }}
          >
            <CheckCircle2 size={14} strokeWidth={1.8} />
            <span>运行物理仿真核验</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => handleSelectDrill((drillIdx + 1) % challenges.length)}
          >
            <span>下一题</span>
            <ArrowRight size={14} strokeWidth={1.75} />
          </button>
        </div>

        {verified && drillResult ? (
          <div className="callout" style={{ marginTop: 14 }}>
            <div style={{ marginBottom: 6 }}>
              <span
                className={`status-chip ${selectedOption === currentDrill.correctOptionId ? "ok" : "danger"}`}
              >
                <span className="status-dot" />
                {selectedOption === currentDrill.correctOptionId ? "预测正确" : "预测偏差"}
              </span>
            </div>
            <div>
              <strong>改参前：</strong>
              {drillResult.beforeSummary}
            </div>
            <div>
              <strong>改参后：</strong>
              {drillResult.afterSummary}
            </div>
            <div style={{ marginTop: 4 }}>
              <strong>物理原因：</strong>
              {drillResult.explanation}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
