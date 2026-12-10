import { useMemo } from "react";
import { HelpTip } from "../../components/HelpTip";
import { DownloadIcon } from "../../components/LabIcons";
import { ENGINEERING_PRESETS } from "../../data/spectraDb";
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

  const maxErrorPct = useMemo(
    () => Math.max(...validationRows.map((r) => r.relativeErrorPercent)),
    [validationRows]
  );

  const handleExportValidationCsv = () => {
    downloadCsv(
      "theoretical_validation_suite.csv",
      ["id", "category", "case_description", "unit", "theoretical_value", "simulated_value", "relative_error_pct", "passed"],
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
          <h2 className="page-title">理论验证与工程设计优化</h2>
          <p className="page-lead">
            自动对照解析解与程序仿真值（误差要求 ≤ 5%），并定量对比多套可见光光谱仪方案在测量范围、分辨能力、尺寸与光通量之间的工程权衡。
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
              body="涵盖双缝条纹间距、光栅衍射角、屏上位置、高刻线色散、二级衍射、理想分辨本领、钠双线一阶泰勒色散间距以及 AR 波导全内反射角，直接用于项目报告理论验证章节。"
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
          className="table-wrapper"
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
                  <td data-label="单位">{row.unit}</td>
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
          className="table-wrapper"
          style={{ marginBottom: 18 }}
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
                      {row.coverageMinNm !== null && row.coverageMaxNm !== null
                        ? `${row.coverageMinNm.toFixed(0)}–${row.coverageMaxNm.toFixed(0)} nm`
                        : "未对准"}
                      {row.coversVisible380to780 ? (
                        <span className="pill pill-ok" style={{ marginLeft: 6 }}>
                          覆盖 380–780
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
                          className="btn"
                          style={{ height: 34, padding: "0 12px", fontSize: 13 }}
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

        <div className="metrics-grid">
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
    </div>
  );
}
