import { memo, useEffect, useRef, useState } from "react";
import { AccessibleCanvas } from "../../components/AccessibleCanvas";
import { computeGratingLinePosition, doubleSlitFringeSpacingMm } from "../../physics/grating";
import { wavelengthToCss } from "../../physics/wavelengthColor";
import type { AbsorptionMedium } from "../../physics/absorptionAndPhoto";
import type { SpectrometerConfig, SpectrumSource } from "../../physics/types";

export type BenchMode = "multi-wavelength" | "absorption" | "monochromatic" | "double-slit";

interface OpticalBenchCanvasProps {
  mode: BenchMode;
  config: SpectrometerConfig;
  activeSource: SpectrumSource;
  absorptionMedium: AbsorptionMedium;
  monoWavelengthNm: number;
  dsWavelengthNm: number;
  dsSeparationMm: number;
  dsDistanceMm: number;
  hoveredWavelengthNm: number | null;
  motionEnabled: boolean;
  onConfigChange: (next: SpectrometerConfig) => void;
  onStatusChange?: (message: string) => void;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
}

type DragTarget = "slit" | "screen" | "detector" | null;
type ActiveBenchTarget = Exclude<DragTarget, null>;

const TARGET_LABELS: Record<ActiveBenchTarget, string> = {
  screen: "观察屏距 L",
  slit: "入射狭缝宽度 wₛ",
  detector: "探测器中心位置"
};

const CSS_W = 880;
const CSS_H = 280;
const AXIS_Y = CSS_H * 0.56;
const SOURCE_X = 62;
const SLIT_X = 166;
const LENS_X = 256;
const GRATING_X = 360;

/** Maps physical screen distance L (100–300 mm) to real movable X coordinate on the bench. */
function distanceToScreenX(L: number): number {
  const frac = (Math.max(100, Math.min(300, L)) - 100) / 200;
  return 535 + frac * 265; // [535, 800]
}

function screenXToDistance(x: number): number {
  const frac = Math.max(0, Math.min(1, (x - 535) / 265));
  return Math.round((100 + frac * 200) / 5) * 5;
}

export const OpticalBenchCanvas = memo(function OpticalBenchCanvas({
  mode,
  config,
  activeSource,
  absorptionMedium,
  monoWavelengthNm,
  dsWavelengthNm,
  dsSeparationMm,
  dsDistanceMm,
  hoveredWavelengthNm,
  motionEnabled,
  onConfigChange,
  onStatusChange,
  canvasRef: externalRef
}: OpticalBenchCanvasProps) {
  const internalRef = useRef<HTMLCanvasElement>(null);
  const canvasRef = externalRef ?? internalRef;
  const [hoverTarget, setHoverTarget] = useState<DragTarget>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const [kbTarget, setKbTarget] = useState<ActiveBenchTarget>("screen");
  const [kbFocused, setKbFocused] = useState(false);
  const dragStartRef = useRef<{ y: number; initCenterMm: number }>({ y: 0, initCenterMm: 0 });
  const phaseRef = useRef(0);

  const kbTargets: ActiveBenchTarget[] =
    mode === "double-slit"
      ? []
      : mode === "multi-wavelength"
        ? ["screen", "slit", "detector"]
        : ["screen", "slit"];
  const effectiveKbTarget: ActiveBenchTarget | null =
    kbTargets.length === 0 ? null : kbTargets.includes(kbTarget) ? kbTarget : kbTargets[0];

  const screenX = distanceToScreenX(config.screenDistanceMm);
  const maxDisplayMm = Math.max(130, config.detectorCenterMm + config.detectorWidthMm * 0.72);
  const mmToY = (mm: number) => {
    const px = AXIS_Y - (mm / maxDisplayMm) * (AXIS_Y - 30);
    return Math.max(24, Math.min(CSS_H - 28, px));
  };
  const yDeltaToMm = (dyPx: number) => (-dyPx / (AXIS_Y - 30)) * maxDisplayMm;

  const detLow = config.detectorCenterMm - config.detectorWidthMm / 2;
  const detHigh = config.detectorCenterMm + config.detectorWidthMm / 2;
  const detYTop = mmToY(detHigh);
  const detYBot = mmToY(detLow);

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CSS_W,
      y: ((e.clientY - rect.top) / rect.height) * CSS_H
    };
  };

  const hitTest = (x: number, y: number): DragTarget => {
    if (mode === "double-slit") {
      return null;
    }
    // Detector window handle along screenX
    if (
      mode === "multi-wavelength" &&
      Math.abs(x - screenX) <= 18 &&
      y >= detYTop - 10 &&
      y <= detYBot + 10
    ) {
      return "detector";
    }
    // Screen distance rail handle
    if (Math.abs(x - screenX) <= 22 && y >= 20 && y <= CSS_H - 16) {
      return "screen";
    }
    // Entrance slit handle
    if (Math.abs(x - SLIT_X) <= 18 && Math.abs(y - AXIS_Y) <= 56) {
      return "slit";
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toCanvasCoords(e);
    const target = hitTest(pt.x, pt.y);
    if (!target) {
      return;
    }
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragTarget(target);
    dragStartRef.current = { y: pt.y, initCenterMm: config.detectorCenterMm };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toCanvasCoords(e);
    if (!dragTarget) {
      setHoverTarget(hitTest(pt.x, pt.y));
      return;
    }
    if (dragTarget === "screen") {
      const nextL = screenXToDistance(pt.x);
      if (nextL !== config.screenDistanceMm) {
        onConfigChange({ ...config, screenDistanceMm: nextL });
      }
    } else if (dragTarget === "slit") {
      const distFromAxis = Math.abs(pt.y - AXIS_Y);
      const nextSlit = Math.max(0.05, Math.min(1.0, Math.round((distFromAxis / 36) * 100) / 100));
      onConfigChange({ ...config, slitWidthMm: nextSlit });
    } else if (dragTarget === "detector") {
      const deltaMm = yDeltaToMm(pt.y - dragStartRef.current.y);
      const nextCenter = Math.max(0, Math.min(220, Math.round(dragStartRef.current.initCenterMm + deltaMm)));
      onConfigChange({ ...config, detectorCenterMm: nextCenter });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragTarget) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDragTarget(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (!effectiveKbTarget || kbTargets.length === 0) return;

    if (e.key === "[" || e.key === "]") {
      e.preventDefault();
      const curIdx = kbTargets.indexOf(effectiveKbTarget);
      const nextIdx =
        (curIdx + (e.key === "]" ? 1 : -1) + kbTargets.length) % kbTargets.length;
      const nextTarget = kbTargets[nextIdx];
      setKbTarget(nextTarget);
      const valText =
        nextTarget === "screen"
          ? `${config.screenDistanceMm} mm`
          : nextTarget === "slit"
            ? `${config.slitWidthMm.toFixed(2)} mm`
            : `${config.detectorCenterMm.toFixed(1)} mm`;
      onStatusChange?.(
        `2D 光路已选中${TARGET_LABELS[nextTarget]}（当前 ${valText}），使用方向键微调，Shift+方向键粗调`
      );
      return;
    }

    if (e.key === "Escape") {
      setKbFocused(false);
      e.currentTarget.blur();
      onStatusChange?.("已退出 2D 光路画布键盘调节");
      return;
    }

    const isInc = e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "PageUp";
    const isDec = e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "PageDown";
    if (!isInc && !isDec) return;

    e.preventDefault();
    const dir = isInc ? 1 : -1;
    const isPage = e.key === "PageUp" || e.key === "PageDown";
    const isCoarse = e.shiftKey || isPage;

    if (effectiveKbTarget === "screen") {
      const step = isPage ? 25 : isCoarse ? 20 : 5;
      const nextL = Math.max(100, Math.min(300, config.screenDistanceMm + dir * step));
      if (nextL !== config.screenDistanceMm) {
        onConfigChange({ ...config, screenDistanceMm: nextL });
      }
      onStatusChange?.(`屏距 L = ${nextL} mm`);
    } else if (effectiveKbTarget === "slit") {
      const step = isCoarse ? 0.1 : 0.02;
      const nextSlit = Math.max(
        0.05,
        Math.min(1.0, Math.round((config.slitWidthMm + dir * step) * 100) / 100)
      );
      if (nextSlit !== config.slitWidthMm) {
        onConfigChange({ ...config, slitWidthMm: nextSlit });
      }
      onStatusChange?.(`入射狭缝宽度 wₛ = ${nextSlit.toFixed(2)} mm`);
    } else if (effectiveKbTarget === "detector") {
      const step = isPage ? 15 : isCoarse ? 10 : 2;
      const nextCenter = Math.max(0, Math.min(220, Math.round(config.detectorCenterMm + dir * step)));
      if (nextCenter !== config.detectorCenterMm) {
        onConfigChange({ ...config, detectorCenterMm: nextCenter });
      }
      onStatusChange?.(`探测器中心 = ${nextCenter.toFixed(1)} mm`);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animate = motionEnabled && !prefersReduced;
    let rafId = 0;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== CSS_W * dpr || canvas.height !== CSS_H * dpr) {
        canvas.width = CSS_W * dpr;
        canvas.height = CSS_H * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Subtle neutral darkroom optical bench grid
      ctx.fillStyle = "#0c0c0e";
      ctx.fillRect(0, 0, CSS_W, CSS_H);

      ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
      ctx.lineWidth = 1;
      for (let gx = 40; gx < CSS_W; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, CSS_H);
        ctx.stroke();
      }
      for (let gy = 40; gy < CSS_H; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(CSS_W, gy);
        ctx.stroke();
      }

      // Optical bench rail at bottom
      ctx.fillStyle = "rgba(30, 41, 59, 0.85)";
      ctx.fillRect(42, CSS_H - 30, CSS_W - 74, 8);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
      ctx.strokeRect(42, CSS_H - 30, CSS_W - 74, 8);

      // Principal optical axis
      ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(36, AXIS_Y);
      ctx.lineTo(CSS_W - 24, AXIS_Y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Distance bracket L between grating and screen
      const highlightedTarget = dragTarget ?? hoverTarget ?? (kbFocused ? effectiveKbTarget : null);
      ctx.strokeStyle =
        highlightedTarget === "screen"
          ? "#38bdf8"
          : "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 1.2;
      const bracketY = CSS_H - 42;
      ctx.beginPath();
      ctx.moveTo(GRATING_X, bracketY - 4);
      ctx.lineTo(GRATING_X, bracketY + 4);
      ctx.moveTo(GRATING_X, bracketY);
      ctx.lineTo(screenX, bracketY);
      ctx.moveTo(screenX, bracketY - 4);
      ctx.lineTo(screenX, bracketY + 4);
      ctx.stroke();
      ctx.fillStyle =
        highlightedTarget === "screen" ? "#7dd3fc" : "#94a3b8";
      ctx.font = '500 11.5px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(`L = ${config.screenDistanceMm} mm（左右可拖）`, (GRATING_X + screenX) / 2, bracketY - 6);

      // Source lamp housing & glow
      const beamColor =
        mode === "double-slit"
          ? wavelengthToCss(dsWavelengthNm, 0.9)
          : mode === "monochromatic"
            ? wavelengthToCss(monoWavelengthNm, 0.9)
            : "rgba(241, 245, 249, 0.88)";

      const lampGrad = ctx.createRadialGradient(SOURCE_X, AXIS_Y, 4, SOURCE_X, AXIS_Y, 34);
      lampGrad.addColorStop(0, beamColor);
      lampGrad.addColorStop(1, "rgba(12, 12, 14, 0)");
      ctx.fillStyle = lampGrad;
      ctx.beginPath();
      ctx.arc(SOURCE_X, AXIS_Y, 34, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#1e293b";
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(SOURCE_X - 24, AXIS_Y - 18, 30, 36, 7);
      ctx.fill();
      ctx.stroke();

      // Optional gas/liquid absorption cell in absorption mode
      if (mode === "absorption") {
        const cellX = 112;
        ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(cellX - 18, AXIS_Y - 26, 36, 52, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#7dd3fc";
        ctx.font = '500 11px Inter, "HarmonyOS Sans SC", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("吸收池", cellX, AXIS_Y - 33);
      }

      // Collimated beam cone from source -> slit -> lens -> grating
      const halfBeam =
        mode === "double-slit" ? 16 : Math.min(40, 12 + config.illuminatedWidthMm * 2.1);

      ctx.fillStyle =
        mode === "double-slit"
          ? wavelengthToCss(dsWavelengthNm, 0.12)
          : mode === "monochromatic"
            ? wavelengthToCss(monoWavelengthNm, 0.12)
            : "rgba(226, 232, 240, 0.08)";
      ctx.beginPath();
      ctx.moveTo(SLIT_X, AXIS_Y);
      ctx.lineTo(LENS_X, AXIS_Y - halfBeam);
      ctx.lineTo(GRATING_X, AXIS_Y - halfBeam);
      ctx.lineTo(GRATING_X, AXIS_Y + halfBeam);
      ctx.lineTo(LENS_X, AXIS_Y + halfBeam);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = beamColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(SOURCE_X + 6, AXIS_Y);
      ctx.lineTo(SLIT_X, AXIS_Y);
      ctx.moveTo(SLIT_X, AXIS_Y);
      ctx.lineTo(LENS_X, AXIS_Y - halfBeam);
      ctx.lineTo(GRATING_X, AXIS_Y - halfBeam);
      ctx.moveTo(SLIT_X, AXIS_Y);
      ctx.lineTo(LENS_X, AXIS_Y + halfBeam);
      ctx.lineTo(GRATING_X, AXIS_Y + halfBeam);
      ctx.stroke();

      // Animated energy pulse along incident axis
      if (animate) {
        const p = (phaseRef.current * 0.9) % 1;
        const px = SLIT_X + p * (GRATING_X - SLIT_X);
        ctx.fillStyle = beamColor;
        ctx.beginPath();
        ctx.arc(px, AXIS_Y, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Entrance slit jaws (draggable)
      const slitActive = highlightedTarget === "slit";
      const slitGap = Math.max(3, Math.min(18, config.slitWidthMm * 22));
      ctx.strokeStyle = slitActive ? "#38bdf8" : "#94a3b8";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(SLIT_X, AXIS_Y - 50);
      ctx.lineTo(SLIT_X, AXIS_Y - slitGap);
      ctx.moveTo(SLIT_X, AXIS_Y + slitGap);
      ctx.lineTo(SLIT_X, AXIS_Y + 50);
      ctx.stroke();

      // Slit drag knob indicator
      if (mode !== "double-slit") {
        ctx.fillStyle = slitActive ? "#38bdf8" : "#475569";
        ctx.beginPath();
        ctx.arc(SLIT_X, AXIS_Y - 52, slitActive ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Collimating glass biconvex lens
      const lensGrad = ctx.createLinearGradient(LENS_X - 10, AXIS_Y - 46, LENS_X + 10, AXIS_Y + 46);
      lensGrad.addColorStop(0, "rgba(186, 230, 253, 0.28)");
      lensGrad.addColorStop(0.5, "rgba(56, 189, 248, 0.1)");
      lensGrad.addColorStop(1, "rgba(186, 230, 253, 0.26)");
      ctx.fillStyle = lensGrad;
      ctx.strokeStyle = "rgba(125, 211, 252, 0.85)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(LENS_X, AXIS_Y, 9, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Diffraction grating or double-slit element
      ctx.strokeStyle = "#a5b4fc";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(GRATING_X, AXIS_Y - 54);
      ctx.lineTo(GRATING_X, AXIS_Y + 54);
      ctx.stroke();
      if (mode !== "double-slit") {
        ctx.strokeStyle = "rgba(226, 232, 240, 0.55)";
        ctx.lineWidth = 1;
        for (let y = AXIS_Y - 46; y <= AXIS_Y + 46; y += 6) {
          ctx.beginPath();
          ctx.moveTo(GRATING_X - 5, y);
          ctx.lineTo(GRATING_X + 5, y);
          ctx.stroke();
        }
      }

      // Diffracted rays
      const drawRayWithPulse = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        color: string,
        width: number,
        dashed: boolean,
        phaseOffset: number
      ) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(dashed ? [4, 4] : []);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (animate && !dashed) {
          const t = (phaseRef.current + phaseOffset) % 1;
          const px = x1 + (x2 - x1) * t;
          const py = y1 + (y2 - y1) * t;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(px, py, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      if (mode === "multi-wavelength" || mode === "absorption") {
        // Dynamically sample visible band 395..755 nm for continuous / absorption sources
        const continuousBandSample = Array.from({ length: 9 }, (_, i) => 395 + i * 45);
        const rays =
          mode === "absorption"
            ? continuousBandSample.map((wl) => ({
                wl,
                intensity: absorptionMedium.lines.some((l) => Math.abs(l.wavelengthNm - wl) < 12)
                  ? 0.22
                  : 0.9
              }))
            : activeSource.lines && activeSource.lines.length > 0
              ? activeSource.lines.map((l) => ({ wl: l.wavelengthNm, intensity: l.intensity }))
              : continuousBandSample.map((wl) => ({ wl, intensity: 0.78 }));

        const ordersToDraw = mode === "absorption" ? [0, 1] : config.orders;
        rays.forEach((item, rIdx) => {
          for (const order of ordersToDraw) {
            const pos = computeGratingLinePosition(
              item.wl,
              order,
              config.grooveDensityPerMm,
              config.screenDistanceMm,
              [detLow, detHigh]
            );
            if (!pos.valid || pos.screenPositionMm === null) {
              continue;
            }
            const targetY = mmToY(pos.screenPositionMm);
            const isHighlighted =
              hoveredWavelengthNm !== null &&
              order === 1 &&
              Math.abs(item.wl - hoveredWavelengthNm) < 16;

            const col =
              order === 0
                ? "rgba(241, 245, 249, 0.35)"
                : wavelengthToCss(
                    item.wl,
                    isHighlighted ? 1 : pos.inDetectorRange || mode === "absorption" ? 0.85 : 0.28,
                    isHighlighted ? 1 : item.intensity
                  );
            drawRayWithPulse(
              GRATING_X,
              AXIS_Y,
              screenX,
              targetY,
              col,
              isHighlighted ? 3.2 : pos.inDetectorRange || mode === "absorption" ? 1.85 : 1.1,
              !(pos.inDetectorRange || mode === "absorption"),
              rIdx * 0.14
            );
          }
        });
      } else if (mode === "monochromatic") {
        [-2, -1, 0, 1, 2].forEach((m, idx) => {
          const pos = computeGratingLinePosition(
            monoWavelengthNm,
            m,
            config.grooveDensityPerMm,
            config.screenDistanceMm
          );
          if (!pos.valid || pos.screenPositionMm === null) {
            return;
          }
          const y = mmToY(pos.screenPositionMm);
          drawRayWithPulse(
            GRATING_X,
            AXIS_Y,
            screenX,
            y,
            wavelengthToCss(monoWavelengthNm, m === 0 ? 0.96 : 0.84),
            m === 0 ? 2.4 : 1.8,
            false,
            idx * 0.18
          );
          ctx.fillStyle = "#cbd5e1";
          ctx.font = "500 11.5px Inter, sans-serif";
          ctx.textAlign = "left";
          ctx.fillText(`m=${m > 0 ? `+${m}` : m}`, screenX + 10, y + 4);
        });
      } else {
        // True physical double-slit interference rays scaled by Delta x = lambda * L / d across 10 mm screen
        const deltaXMm = doubleSlitFringeSpacingMm(dsWavelengthNm, dsSeparationMm, dsDistanceMm);
        const screenHalfMm = 5;
        const maxOrder = Math.min(6, Math.max(1, Math.floor(screenHalfMm / Math.max(0.05, deltaXMm))));
        for (let m = -maxOrder; m <= maxOrder; m++) {
          const fringeMm = m * deltaXMm;
          const y = AXIS_Y - (fringeMm / screenHalfMm) * (AXIS_Y - 30);
          const col = wavelengthToCss(dsWavelengthNm, Math.max(0.24, 0.92 - Math.abs(m) * 0.12));
          drawRayWithPulse(GRATING_X, AXIS_Y - 9, screenX, y, col, 1.5, false, (m + maxOrder) * 0.1);
          drawRayWithPulse(GRATING_X, AXIS_Y + 9, screenX, y, col, 1.5, false, (m + maxOrder) * 0.1);
        }
      }

      // Movable observation screen track & active detector window
      const screenActive = highlightedTarget === "screen";
      ctx.strokeStyle = screenActive ? "#7dd3fc" : "rgba(148, 163, 184, 0.5)";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(screenX, 20);
      ctx.lineTo(screenX, CSS_H - 30);
      ctx.stroke();

      // Screen rail slider carriage
      ctx.fillStyle = screenActive ? "#38bdf8" : "#475569";
      ctx.beginPath();
      ctx.roundRect(screenX - 7, CSS_H - 34, 14, 15, 4);
      ctx.fill();

      if (mode === "multi-wavelength") {
        const detActive = highlightedTarget === "detector";
        ctx.strokeStyle = detActive ? "#7dd3fc" : "#38bdf8";
        ctx.lineWidth = detActive ? 7 : 5.5;
        ctx.beginPath();
        ctx.moveTo(screenX, detYTop);
        ctx.lineTo(screenX, detYBot);
        ctx.stroke();

        // Detector grab pill
        const midDetY = (detYTop + detYBot) / 2;
        ctx.fillStyle = detActive ? "#38bdf8" : "rgba(14, 165, 233, 0.85)";
        ctx.beginPath();
        ctx.roundRect(screenX + 6, midDetY - 11, 56, 22, 6);
        ctx.fill();
        ctx.fillStyle = "#082f49";
        ctx.font = '600 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("探测器", screenX + 34, midDetY + 4);
      }

      // Active drag or keyboard focus floating readout badge
      const activeBadgeTarget = dragTarget ?? (kbFocused ? effectiveKbTarget : null);
      if (activeBadgeTarget) {
        const label =
          activeBadgeTarget === "screen"
            ? `屏距 L = ${config.screenDistanceMm} mm`
            : activeBadgeTarget === "slit"
              ? `狭缝宽度 wₛ = ${config.slitWidthMm.toFixed(2)} mm`
              : `探测器中心 = ${config.detectorCenterMm.toFixed(1)} mm`;
        ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(CSS_W / 2 - 96, 12, 192, 28, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f8fafc";
        ctx.font = '500 12px Inter, "HarmonyOS Sans SC", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(label, CSS_W / 2, 30);
      }

      // Bottom component captions
      ctx.fillStyle = "#94a3b8";
      ctx.font = '500 12px Inter, "HarmonyOS Sans SC", "Microsoft YaHei UI", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("光源", SOURCE_X, CSS_H - 9);
      ctx.fillText("狭缝(上下拖)", SLIT_X, CSS_H - 9);
      ctx.fillText("准直镜", LENS_X, CSS_H - 9);
      ctx.fillText(mode === "double-slit" ? "双缝" : "衍射光栅", GRATING_X, CSS_H - 9);
      ctx.fillText("观察屏/CCD", screenX, CSS_H - 9);

      if (animate) {
        phaseRef.current = (phaseRef.current + 0.008) % 1;
        rafId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [
    canvasRef,
    mode,
    config,
    activeSource,
    absorptionMedium,
    monoWavelengthNm,
    dsWavelengthNm,
    dsSeparationMm,
    dsDistanceMm,
    hoveredWavelengthNm,
    motionEnabled,
    dragTarget,
    hoverTarget,
    kbFocused,
    effectiveKbTarget,
    screenX,
    detLow,
    detHigh,
    detYTop,
    detYBot
  ]);

  const cursor =
    dragTarget === "screen" || hoverTarget === "screen"
      ? "ew-resize"
      : dragTarget === "slit" ||
          hoverTarget === "slit" ||
          dragTarget === "detector" ||
          hoverTarget === "detector"
        ? "ns-resize"
        : "default";

  const modeTitle =
    mode === "double-slit"
      ? `双缝干涉光路（λ = ${dsWavelengthNm} nm，缝距 ${dsSeparationMm.toFixed(2)} mm，屏距 ${dsDistanceMm} mm）`
      : mode === "absorption"
        ? `吸收光谱 2D 分光光路（介质 ${absorptionMedium.name}，g = ${config.grooveDensityPerMm} 条/mm，L = ${config.screenDistanceMm} mm）`
        : mode === "monochromatic"
          ? `单色光 2D 光栅衍射光路（λ = ${monoWavelengthNm} nm，g = ${config.grooveDensityPerMm} 条/mm，L = ${config.screenDistanceMm} mm）`
          : `2D 分光光路实验台（光源 ${activeSource.name}，g = ${config.grooveDensityPerMm} 条/mm，L = ${config.screenDistanceMm} mm，狭缝 ${config.slitWidthMm.toFixed(2)} mm）`;

  const descriptionText =
    kbTargets.length > 0
      ? `${modeTitle}。当前键盘调节目标：${effectiveKbTarget ? TARGET_LABELS[effectiveKbTarget] : "无"}。按左右方括号键 [ 或 ] 切换狭缝、屏距与探测器，按方向键或 PageUp/PageDown 调节数值，Shift+方向键粗调，按 Escape 退出。`
      : `${modeTitle}。展示双缝干涉衍射条纹光路分布。`;

  return (
    <AccessibleCanvas
      ref={canvasRef}
      interactive={kbTargets.length > 0}
      label={modeTitle}
      description={descriptionText}
      style={{ cursor }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        if (!dragTarget) setHoverTarget(null);
      }}
      onFocus={() => setKbFocused(true)}
      onBlur={() => setKbFocused(false)}
      onKeyDown={handleKeyDown}
    />
  );
});
