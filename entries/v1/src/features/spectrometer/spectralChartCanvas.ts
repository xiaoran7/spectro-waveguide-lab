import { wavelengthToRgb } from "../../physics/wavelengthColor";

export interface SpectralWaterfallOptions {
  len: number;
  getX: (idx: number) => number;
  getVal: (idx: number) => number;
  getWl: (idx: number) => number | null;
  chartTop: number;
  chartHeight: number;
  baselineY: number;
  topAlpha?: number;
  midStopOffset?: number;
  midDarkAlpha?: number;
  bottomDarkAlpha?: number;
  backgroundRgb?: readonly [number, number, number];
  horizontalStops?: number;
  drawTopLine?: boolean;
  lineWidth?: number;
}

/**
 * Ensures the canvas backing store matches cssW * dpr by cssH * dpr,
 * avoiding costly backing-store reallocations when dimensions and DPR are unchanged.
 */
export function ensureCanvasBackingSize(
  canvas: HTMLCanvasElement,
  cssW: number,
  cssH: number,
  dpr: number
): void {
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (canvas.width !== targetW) {
    canvas.width = targetW;
  }
  if (canvas.height !== targetH) {
    canvas.height = targetH;
  }
}

export function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders a spectral waterfall fill under a spectrum curve using a constant
 * number of CanvasGradient allocations (1 horizontal spectral gradient + 1
 * vertical darkroom fade gradient, plus 1 optional horizontal polyline gradient)
 * regardless of sample count.
 */
export function drawSpectralWaterfall(
  ctx: CanvasRenderingContext2D,
  options: SpectralWaterfallOptions
): void {
  const {
    len,
    getX,
    getVal,
    getWl,
    chartTop,
    chartHeight,
    baselineY,
    topAlpha = 0.46,
    midStopOffset = 0.65,
    midDarkAlpha = 0.7,
    bottomDarkAlpha = 0.95,
    backgroundRgb = [12, 12, 14] as const,
    horizontalStops = 32,
    drawTopLine = true,
    lineWidth = 2.1
  } = options;

  if (len < 2) return;

  const firstX = getX(0);
  const lastX = getX(len - 1);
  const xMin = Math.min(firstX, lastX);
  const xMax = Math.max(firstX, lastX);
  const spanW = xMax - xMin;
  if (spanW < 1) return;

  // 1. Clipped horizontal spectral fill + single vertical fade
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(firstX, baselineY);
  for (let i = 0; i < len; i++) {
    const x = getX(i);
    const y = baselineY - Math.min(1, Math.max(0, getVal(i))) * chartHeight;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(lastX, baselineY);
  ctx.closePath();
  ctx.clip();

  const horizGrad = ctx.createLinearGradient(xMin, 0, xMax, 0);
  for (let s = 0; s <= horizontalStops; s++) {
    const idx = Math.round((s / horizontalStops) * (len - 1));
    const stopPos = Math.min(1, Math.max(0, (getX(idx) - xMin) / spanW));
    const wl = getWl(idx);
    let r = 228;
    let g = 228;
    let b = 231;
    if (wl !== null && wl >= 380 && wl <= 780) {
      const rgb = wavelengthToRgb(wl, 1);
      r = rgb.r;
      g = rgb.g;
      b = rgb.b;
    }
    horizGrad.addColorStop(stopPos, `rgba(${r},${g},${b},${topAlpha})`);
  }
  ctx.fillStyle = horizGrad;
  ctx.fillRect(xMin, chartTop, spanW, baselineY - chartTop);

  const [bgR, bgG, bgB] = backgroundRgb;
  const vertFade = ctx.createLinearGradient(0, chartTop, 0, baselineY);
  vertFade.addColorStop(0, `rgba(${bgR},${bgG},${bgB},0)`);
  if (midStopOffset > 0 && midStopOffset < 1) {
    vertFade.addColorStop(midStopOffset, `rgba(${bgR},${bgG},${bgB},${midDarkAlpha})`);
  }
  vertFade.addColorStop(1, `rgba(${bgR},${bgG},${bgB},${bottomDarkAlpha})`);
  ctx.fillStyle = vertFade;
  ctx.fillRect(xMin, chartTop, spanW, baselineY - chartTop);

  ctx.restore();

  if (!drawTopLine) return;

  // 2. Crisp spectral-tinted top polyline with bright highlight visibility
  const lineGrad = ctx.createLinearGradient(xMin, 0, xMax, 0);
  const lineStops = 16;
  for (let s = 0; s <= lineStops; s++) {
    const idx = Math.round((s / lineStops) * (len - 1));
    const stopPos = Math.min(1, Math.max(0, (getX(idx) - xMin) / spanW));
    const wl = getWl(idx);
    if (wl !== null && wl >= 380 && wl <= 780) {
      const rgb = wavelengthToRgb(wl, 1);
      // Blend 32% toward white so deep violet & red remain crisp on dark canvas
      const rr = Math.round(rgb.r + (255 - rgb.r) * 0.32);
      const gg = Math.round(rgb.g + (255 - rgb.g) * 0.32);
      const bb = Math.round(rgb.b + (255 - rgb.b) * 0.32);
      lineGrad.addColorStop(stopPos, `rgb(${rr},${gg},${bb})`);
    } else {
      lineGrad.addColorStop(stopPos, "#f4f4f5");
    }
  }
  ctx.beginPath();
  for (let i = 0; i < len; i++) {
    const x = getX(i);
    const y = baselineY - Math.min(1, Math.max(0, getVal(i))) * chartHeight;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}
