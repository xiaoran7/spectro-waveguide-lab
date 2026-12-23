import { useEffect, useRef } from "react";
import { AccessibleCanvas } from "../../components/AccessibleCanvas";
import type { EyeBoxHudMetrics, WaveguideLightPreset } from "../../physics/waveguide";

interface EyeBoxHudCanvasProps {
  metrics: EyeBoxHudMetrics;
  refractiveIndex: number;
  multiLayerMode: boolean;
  lightPreset: WaveguideLightPreset;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
}

/**
 * First-person AR smart-glasses Eye-Box retinal preview driven directly by physical
 * RGB FOV channel windows, lateral chromatic dispersion shifts, linewidth blur, and rainbow glare.
 */
export function EyeBoxHudCanvas({
  metrics,
  refractiveIndex,
  multiLayerMode,
  lightPreset,
  canvasRef: externalRef
}: EyeBoxHudCanvasProps) {
  const internalRef = useRef<HTMLCanvasElement>(null);
  const canvasRef = externalRef ?? internalRef;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 260;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Neutral twilight street scene seen through transparent AR waveguide lens
    const sky = ctx.createLinearGradient(0, 0, 0, cssH);
    sky.addColorStop(0, "#0b0b0e");
    sky.addColorStop(0.55, "#15161c");
    sky.addColorStop(1, "#0b0b0e");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle urban skyline silhouette & road perspective lines for depth reference
    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    const buildings = [
      [24, 96, 56, 94],
      [92, 70, 62, 120],
      [172, 112, 48, 78],
      [626, 86, 58, 104],
      [698, 66, 68, 124],
      [780, 104, 54, 86]
    ];
    for (const [bx, by, bw, bh] of buildings) {
      ctx.fillRect(bx, by, bw, bh);
    }

    // Road perspective converging to center horizon
    const horizonY = 186;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(cssW, horizonY);
    ctx.moveTo(cssW * 0.5 - 32, horizonY);
    ctx.lineTo(cssW * 0.16, cssH);
    ctx.moveTo(cssW * 0.5 + 32, horizonY);
    ctx.lineTo(cssW * 0.84, cssH);
    ctx.stroke();

    // Glasses frame subtle rounded vignette rim
    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(14, 14, cssW - 28, cssH - 28, 22);
    ctx.stroke();

    // 2. Stray ambient rainbow glare artifact when rainbowGlareFactor is high
    if (metrics.rainbowGlareFactor > 0.15) {
      const glareAlpha = Math.min(0.32, (metrics.rainbowGlareFactor - 0.1) * 0.34);
      const rbGrad = ctx.createLinearGradient(cssW * 0.18, 24, cssW * 0.82, 150);
      rbGrad.addColorStop(0, "rgba(0,0,0,0)");
      rbGrad.addColorStop(0.2, `rgba(99, 102, 241, ${glareAlpha})`);
      rbGrad.addColorStop(0.38, `rgba(56, 189, 248, ${glareAlpha})`);
      rbGrad.addColorStop(0.55, `rgba(34, 197, 94, ${glareAlpha})`);
      rbGrad.addColorStop(0.72, `rgba(250, 204, 21, ${glareAlpha})`);
      rbGrad.addColorStop(0.86, `rgba(239, 68, 68, ${glareAlpha})`);
      rbGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rbGrad;
      ctx.fillRect(20, 20, cssW - 40, cssH - 40);
    }

    // 3. Draw physical R, G, B HUD channels independently clipped to their respective FOV viewports
    const padX = 54;
    const viewW = cssW - padX * 2;
    const degToPx = viewW / 80; // full preview spans ±40 deg eye FOV

    const drawHudVector = (color: string, dxPx: number, blurPx: number) => {
      ctx.save();
      ctx.translate(dxPx, 0);
      if (blurPx > 0.4 && "filter" in ctx) {
        ctx.filter = `blur(${Math.min(6, blurPx).toFixed(2)}px)`;
      }
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      const cx = cssW / 2;
      const cy = 128;

      // Center optical reticle + navigation turn chevron
      ctx.beginPath();
      ctx.arc(cx, cy, 42, -Math.PI * 0.78, Math.PI * 0.78);
      ctx.stroke();

      // Forward-right AR navigation arrow
      ctx.beginPath();
      ctx.moveTo(cx, cy + 20);
      ctx.lineTo(cx, cy - 12);
      ctx.lineTo(cx + 16, cy - 12);
      ctx.moveTo(cx + 8, cy - 20);
      ctx.lineTo(cx + 17, cy - 12);
      ctx.lineTo(cx + 8, cy - 4);
      ctx.stroke();

      // Left telemetry readout card (tests left-edge FOV cutoff / color fringing)
      ctx.strokeRect(cx - 235, 62, 134, 72);
      ctx.font = '600 18px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.textAlign = "left";
      ctx.fillText("120 m", cx - 221, 90);
      ctx.font = '500 12.5px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.fillText("前方右转进入主路", cx - 221, 114);

      // Right telemetry readout card (tests right-edge FOV cutoff / color fringing)
      ctx.strokeRect(cx + 102, 62, 134, 72);
      ctx.font = '600 18px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.fillText("24 km/h", cx + 116, 90);
      ctx.font = '500 12.5px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.fillText("AR 波导实景导航", cx + 116, 114);

      // Bottom horizontal angle ruler across FOV
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx - 250, 198);
      ctx.lineTo(cx + 250, 198);
      for (let tick = -250; tick <= 250; tick += 50) {
        ctx.moveTo(cx + tick, 193);
        ctx.lineTo(cx + tick, 203);
      }
      ctx.stroke();

      ctx.restore();
    };

    const blurPx = metrics.linewidthBlurDeg * degToPx * 0.22;

    const channels: Array<{
      viewport: [number, number] | null;
      color: string;
      shiftPx: number;
    }> = [
      {
        viewport: metrics.channelViewports.red,
        color: "rgba(255, 72, 72, 0.92)",
        shiftPx: metrics.redShiftDeg * degToPx
      },
      {
        viewport: metrics.channelViewports.green,
        color: "rgba(68, 255, 118, 0.92)",
        shiftPx: 0
      },
      {
        viewport: metrics.channelViewports.blue,
        color: "rgba(72, 148, 255, 0.92)",
        shiftPx: metrics.blueShiftDeg * degToPx
      }
    ];

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const ch of channels) {
      if (!ch.viewport) continue;
      const x0 = padX + ch.viewport[0] * viewW;
      const x1 = padX + ch.viewport[1] * viewW;
      if (x1 <= x0 + 2) continue;

      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, 22, x1 - x0, cssH - 44);
      ctx.clip();
      drawHudVector(ch.color, ch.shiftPx, blurPx);
      ctx.restore();
    }
    ctx.restore();

    // 4. Overlay dashed white bracket showing shared full-color common FOV region
    const validAll =
      metrics.channelViewports.blue &&
      metrics.channelViewports.green &&
      metrics.channelViewports.red;
    if (validAll) {
      const cMin = Math.max(
        metrics.channelViewports.blue![0],
        metrics.channelViewports.green![0],
        metrics.channelViewports.red![0]
      );
      const cMax = Math.min(
        metrics.channelViewports.blue![1],
        metrics.channelViewports.green![1],
        metrics.channelViewports.red![1]
      );
      if (cMax > cMin + 0.01) {
        const bx0 = padX + cMin * viewW;
        const bx1 = padX + cMax * viewW;
        ctx.strokeStyle = "rgba(248, 250, 252, 0.42)";
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.2;
        ctx.strokeRect(bx0, 28, bx1 - bx0, cssH - 56);
        ctx.setLineDash([]);

        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.beginPath();
        ctx.roundRect((bx0 + bx1) / 2 - 76, 18, 152, 22, 999);
        ctx.fill();
        ctx.fillStyle = "#f8fafc";
        ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(`有效全彩视野框 ${metrics.commonFovDeg.toFixed(1)}°`, (bx0 + bx1) / 2, 33);
      }
    }

    // Bottom eye-box telemetry bar inside canvas
    ctx.fillStyle = "#94a3b8";
    ctx.font = '500 11.5px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(
      `n₂ = ${refractiveIndex.toFixed(2)} · ${multiLayerMode ? "三层 R/G/B 分色" : "单层统一周期"} · ${lightPreset === "broadband-led" ? "宽带白光 LED" : lightPreset === "micro-oled" ? "Micro-OLED" : "窄带 RGB 激光"}`,
      24,
      cssH - 22
    );
    ctx.textAlign = "right";
    ctx.fillStyle = metrics.visualQualityScore >= 75 ? "#34d399" : metrics.visualQualityScore >= 45 ? "#fbbf24" : "#fb7185";
    ctx.fillText(`综合视效评分 ${metrics.visualQualityScore} / 100`, cssW - 24, cssH - 22);
  }, [canvasRef, metrics, refractiveIndex, multiLayerMode, lightPreset]);

  const lightLabel =
    lightPreset === "broadband-led"
      ? "宽带白光 LED"
      : lightPreset === "micro-oled"
        ? "Micro-OLED"
        : "窄带 RGB 激光";
  const label = `人眼视角 AR 视网膜成像模拟（视效评分 ${metrics.visualQualityScore} / 100，公共视场角 ${metrics.commonFovDeg.toFixed(1)}°）`;
  const description = `${label}。基底折射率 n₂ = ${refractiveIndex.toFixed(2)}，${multiLayerMode ? "三层 R/G/B 分色" : "单层统一周期"}，光源 ${lightLabel}。`;

  return <AccessibleCanvas ref={canvasRef} label={label} description={description} />;
}
