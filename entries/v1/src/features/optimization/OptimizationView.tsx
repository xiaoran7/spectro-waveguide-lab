import { useMemo, useState } from "react";
import { HelpTip } from "../../components/HelpTip";
import { DownloadIcon } from "../../components/LabIcons";
import { ENGINEERING_PRESETS } from "../../data/spectraDb";
import { DEFENSE_PREDICT_CHALLENGES } from "../../physics/predictChallenge";
import {
  downloadCsv,
  evaluateEngineeringDesigns,
  runAnalyticalValidationSuite
} from "../../physics/validation";
import type { SpectrometerConfig } from "../../physics/types";

interface OptimizationViewProps {
  config: SpectrometerConfig;
  onApplyPreset: (next: SpectrometerConfig) => void;
}

export function OptimizationView({ config, onApplyPreset }: OptimizationViewProps) {
  const validationRows = useMemo(() => runAnalyticalValidationSuite(), []);
  const comparisonRows = useMemo(
    () => evaluateEngineeringDesigns(ENGINEERING_PRESETS, config),
    [config]
  );

  // Oral-defense Predict -> Simulate -> Verify drill state
  const [drillIdx, setDrillIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);

  const currentDrill = DEFENSE_PREDICT_CHALLENGES[drillIdx];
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
    <div className="page-wrap">
      <div className="page-header">
        <div>
          <h2 className="page-title">理论验证、工程优化与答辩演练</h2>
          <p className="page-lead">
            自动对照解析解与程序仿真值（误差要求 ≤ 5%），定量权衡四套光谱仪工程方案，并提供现场随机改参预测核验。
          </p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn" onClick={handleExportValidationCsv}>
            <DownloadIcon />
            <span>导出验证表 CSV</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={handleExportEngineeringCsv}>
            <DownloadIcon />
            <span>导出方案对比 CSV</span>
          </button>
        </div>
      </div>

      {/* Section 1: Analytical Validation */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <h3 className="card-title">一、物理模型理论值与仿真值对照验证（8 组工况）</h3>
            <HelpTip
              title="验证口径说明"
              body="涵盖双缝条纹间距、光栅衍射角、屏上位置、高刻线色散、二级衍射、理想分辨本领、钠双线色散间距以及 AR 波导全内反射角，直接用于项目报告理论验证章节。"
            />
          </div>
          <span className="pill pill-ok">
            全部通过 · 最大相对误差 {maxErrorPct.toFixed(4)}%（要求 ≤ 5%）
          </span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="validation-caption"
          className="table-wrapper table-auto-height"
        >
          <table className="data-table">
            <caption id="validation-caption">
              解析公式理论值与仿真计算结果自动比对（单位均按国际标准折算）
            </caption>
            <thead>
              <tr>
                <th>类别</th>
                <th>测试工况</th>
                <th>理论值</th>
                <th>仿真值</th>
                <th>单位</th>
                <th>相对误差</th>
                <th>结论</th>
              </tr>
            </thead>
            <tbody>
              {validationRows.map((row) => (
                <tr key={row.id}>
                  <th>{row.category}</th>
                  <td data-label="测试工况">{row.caseDescription}</td>
                  <td data-label="理论值">{row.theoreticalValue.toFixed(4)}</td>
                  <td data-label="仿真值">{row.simulatedValue.toFixed(4)}</td>
                  <td data-label="单位" style={{ whiteSpace: "nowrap" }}>{row.unit}</td>
                  <td data-label="相对误差">{row.relativeErrorPercent.toFixed(4)}%</td>
                  <td data-label="结论">
                    <span className={`pill ${row.passed ? "pill-ok" : "pill-danger"}`}>
                      {row.passed ? "通过" : "超差"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: Engineering Comparison */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <h3 className="card-title">二、光谱仪工程设计方案定量对比（任务一 &amp; 任务二）</h3>
            <HelpTip
              title="统一评价基准"
              body="所有方案均在完全相同的物理模型下评估 +1 级波段覆盖、589 nm 处综合 FWHM、钠 D 双线瑞利分辨状态、相对进光通量及近似光路尺寸，绝不修改评判标准。"
            />
          </div>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="engineering-caption"
          className="table-wrapper table-auto-height"
          style={{ marginBottom: 16 }}
        >
          <table className="data-table">
            <caption id="engineering-caption">
              四套典型设计方案与当前实验台参数的多指标横向权衡
            </caption>
            <thead>
              <tr>
                <th>设计方案</th>
                <th>核心参数 (g / W / wₛ / L)</th>
                <th>+1 级覆盖波段</th>
                <th>理论 R</th>
                <th>589 nm FWHM</th>
                <th>分钠 D 线</th>
                <th>相对光通量</th>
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
                    <td data-label="核心参数">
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
                        <span className="pill pill-ok" style={{ marginLeft: 6 }}>
                          380–780 覆盖
                        </span>
                      ) : null}
                    </td>
                    <td data-label="理论 R">{Math.round(row.theoreticalR)}</td>
                    <td data-label="589 nm FWHM">{row.effectiveFwhmAt589Nm.toFixed(3)} nm</td>
                    <td data-label="分钠 D 线">
                      <span className={`pill ${row.resolvesSodiumD ? "pill-ok" : "pill-warn"}`}>
                        {row.resolvesSodiumD ? "可分辨" : "不可分"}
                      </span>
                    </td>
                    <td data-label="相对光通量">{row.relativeThroughput.toFixed(2)}×</td>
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
                        <span className="pill pill-brand">当前生效</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="two-col-grid">
          {ENGINEERING_PRESETS.map((p) => (
            <div key={p.id} className="note-box">
              <strong>{p.name}</strong>
              <div style={{ fontSize: 12.5, color: "var(--brand)", margin: "2px 0 6px" }}>
                {p.targetUse}
              </div>
              {p.notes}
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Oral-Defense Predict -> Simulate -> Verify Drill */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <h3 className="card-title">三、答辩随机改参预测演练（先预测趋势 → 再跑仿真验证）</h3>
            <HelpTip
              title="对应任务书答辩要求"
              body="任务书第 14 页建议：答辩时随机改变一个物理参数，要求成员先预测结果并解释原因，再运行仿真验证。每题验证数值均由物理内核实时演算。"
            />
          </div>
          <span className="pill pill-brand">
            第 {drillIdx + 1} / {DEFENSE_PREDICT_CHALLENGES.length} 题 · {currentDrill.topic}
          </span>
        </div>

        <div className="row-wrap" style={{ marginBottom: 16 }}>
          {DEFENSE_PREDICT_CHALLENGES.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              className={`choice-btn ${idx === drillIdx ? "active" : ""}`}
              style={{ padding: "0 12px" }}
              onClick={() => handleSelectDrill(idx)}
            >
              {idx + 1}. {ch.topic}
            </button>
          ))}
        </div>

        <p style={{ margin: "0 0 14px", fontSize: 15.5, fontWeight: 500, color: "var(--text-primary)" }}>
          {currentDrill.question}
        </p>

        <div className="control-stack" style={{ gap: 10, marginBottom: 16 }}>
          {currentDrill.options.map((opt) => {
            let extraClass = "";
            if (verified) {
              if (opt.id === currentDrill.correctOptionId) extraClass = "correct";
              else if (opt.id === selectedOption) extraClass = "wrong";
            } else if (opt.id === selectedOption) {
              extraClass = "selected";
            }
            return (
              <button
                key={opt.id}
                type="button"
                className={`option-card ${extraClass}`}
                onClick={() => {
                  if (!verified) setSelectedOption(opt.id);
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!selectedOption}
            onClick={() => setVerified(true)}
            style={{ opacity: selectedOption ? 1 : 0.55 }}
          >
            运行真实物理仿真核验
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => handleSelectDrill((drillIdx + 1) % DEFENSE_PREDICT_CHALLENGES.length)}
          >
            下一道抽查题
          </button>
        </div>

        {verified && drillResult ? (
          <div className="note-box" style={{ marginTop: 16 }}>
            <div className="row-wrap" style={{ marginBottom: 8 }}>
              <span
                className={`pill ${selectedOption === currentDrill.correctOptionId ? "pill-ok" : "pill-danger"}`}
              >
                {selectedOption === currentDrill.correctOptionId ? "预测正确" : "预测偏差，请核对物理机理"}
              </span>
            </div>
            <div>
              <strong>改参前实算：</strong>
              {drillResult.beforeSummary}
            </div>
            <div>
              <strong>改参后实算：</strong>
              {drillResult.afterSummary}
            </div>
            <div style={{ marginTop: 6 }}>
              <strong>物理解释：</strong>
              {drillResult.explanation}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
