import { Camera, Sparkle } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef } from "react";
import { AccessibleCanvas } from "../../components/AccessibleCanvas";
import { EXTRA_SOURCES, REFERENCE_SOURCES } from "../../data/spectraDb";
import { runNoiseRobustnessSweep } from "../../physics/identifier";
import { exportReportCanvasPng } from "../../physics/validation";
import type { SpectrometerConfig } from "../../physics/types";

interface NoiseRobustnessChartProps {
  config: SpectrometerConfig;
}

const UNKNOWN_POOL = EXTRA_SOURCES.filter((s) => s.id.endsWith("-unknown"));

export function NoiseRobustnessChart({ config }: NoiseRobustnessChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const sweep = useMemo(
    () => runNoiseRobustnessSweep(config, REFERENCE_SOURCES, UNKNOWN_POOL, 202612, 16),
    [
      config.grooveDensityPerMm,
      config.illuminatedWidthMm,
      config.slitWidthMm,
      config.screenDistanceMm,
      config.detectorWidthMm,
      config.detectorCenterMm,
      config.detectorPixels
    ]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = 540;
    const cssH = 232;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 52;
    const padR = 24;
    const padT = 26;
    const padB = 42;
    const plotW = cssW - padL - padR;
    const plotH = cssH - padT - padB;
    const baseY = padT + plotH;

    // Grid & Y labels
    for (let g = 0; g <= 4; g++) {
      const y = padT + (plotH * g) / 4;
      ctx.strokeStyle = g === 4 ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.065)";
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = "#a1a1aa";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(`${100 - g * 25}%`, padL - 8, y + 4);
    }

    // 80% Task Book target threshold line
    const targetY = padT + plotH * 0.2;
    ctx.strokeStyle = "rgba(251, 191, 36, 0.45)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, targetY);
    ctx.lineTo(padL + plotW, targetY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(251, 191, 36, 0.85)";
    ctx.font = '500 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "right";
    ctx.fillText("任务书达标线 (80%)", padL + plotW - 4, targetY - 5);

    const xAt = (idx: number) => padL + (idx / Math.max(1, sweep.length - 1)) * plotW;
    const yAt = (acc: number) => baseY - Math.min(1, Math.max(0, acc)) * plotH;

    // Draw Raw noisy curve (dashed slate/amber)
    ctx.beginPath();
    sweep.forEach((pt, idx) => {
      const x = xAt(idx);
      const y = yAt(pt.rawAccuracy);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw Savitzky-Golay denoised curve (vivid emerald with soft gradient fill)
    ctx.beginPath();
    sweep.forEach((pt, idx) => {
      const x = xAt(idx);
      const y = yAt(pt.denoisedAccuracy);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.lineTo(xAt(sweep.length - 1), baseY);
    ctx.lineTo(xAt(0), baseY);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, padT, 0, baseY);
    grad.addColorStop(0, "rgba(52, 211, 153, 0.24)");
    grad.addColorStop(1, "rgba(52, 211, 153, 0.01)");
    ctx.fillStyle = grad;
    ctx.fill();

    // Points & X axis ticks
    sweep.forEach((pt, idx) => {
      const x = xAt(idx);
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.arc(x, yAt(pt.rawAccuracy), 3.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#34d399";
      ctx.beginPath();
      ctx.arc(x, yAt(pt.denoisedAccuracy), 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#09090b";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = idx === 0 ? "left" : idx === sweep.length - 1 ? "right" : "center";
      ctx.fillText(`${Math.round(pt.noiseStd * 100)}%`, x, baseY + 17);
    });

    // Legend & Axis titles
    ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "left";
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(padL, 12);
    ctx.lineTo(padL + 16, 12);
    ctx.stroke();
    ctx.fillStyle = "#e4e4e7";
    ctx.fillText("SG 多项式降噪后", padL + 22, 16);

    ctx.strokeStyle = "#94a3b8";
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(padL + 132, 12);
    ctx.lineTo(padL + 148, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#a1a1aa";
    ctx.fillText("原始含噪信号", padL + 154, 16);

    ctx.fillStyle = "#71717a";
    ctx.textAlign = "center";
    ctx.fillText("高斯白噪声标准差 σ（相对峰值光强）", padL + plotW / 2, cssH - 8);
  }, [sweep]);

  const highNoise = sweep[sweep.length - 1];

  return (
    <div className="stack-sm">
      <div className="panel-header" style={{ marginBottom: 4 }}>
        <span className="inspector-heading">
          <Sparkle size={14} weight="duotone" style={{ marginRight: 4 }} />
          噪声鲁棒性对比（每档 16 次独立盲测）
        </span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() =>
            exportReportCanvasPng(
              canvasRef.current,
              "report_noise_robustness_sg_denoising.png",
              "未知光源识别噪声鲁棒性对比（原始含噪 vs 5点 Savitzky-Golay 降噪）",
              `每档 16 次独立盲测（含未知拒识），标定偏移 ±0.06 mm，g=${config.grooveDensityPerMm} 条/mm`
            )
          }
        >
          <Camera size={14} weight="duotone" />
          <span>导出鲁棒性图</span>
        </button>
      </div>
      <div className="viewport-frame">
        <AccessibleCanvas
          ref={canvasRef}
          label={`未知光源识别噪声鲁棒性对比折线图（12% 强噪声下原始准确率 ${(highNoise.rawAccuracy * 100).toFixed(1)}%，Savitzky-Golay 降噪后 ${(highNoise.denoisedAccuracy * 100).toFixed(1)}%）`}
          description={`对比 5 档噪声下原始含噪识别与 5 点 Savitzky-Golay 降噪识别的准确率（每档 16 次独立盲测，g = ${config.grooveDensityPerMm} 条/mm）。12% 强噪声下原始准确率 ${(highNoise.rawAccuracy * 100).toFixed(1)}%，降噪后提升至 ${(highNoise.denoisedAccuracy * 100).toFixed(1)}%。`}
        />
      </div>
      <div className="callout">
        <strong>12% 强噪声实测：</strong>
        原始准确率 {(highNoise.rawAccuracy * 100).toFixed(1)}% → Savitzky-Golay 降噪后{" "}
        <strong>{(highNoise.denoisedAccuracy * 100).toFixed(1)}%</strong>（平滑保留特征峰心与峰高，显著抑制误检）。
      </div>
    </div>
  );
}
