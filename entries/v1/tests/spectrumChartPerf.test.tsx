// @vitest-environment happy-dom
import { act, memo } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SPECTROMETER_CONFIG } from "../src/data/opticalCatalog";
import type { SpectrometerConfig } from "../src/physics/types";

// Configure React 19 act environment flag
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let threeDRenderCount = 0;
let benchRenderCount = 0;
let lastBenchHoveredWavelength: number | null = null;

vi.mock("../src/features/three/Spectrometer3DCanvas", () => ({
  Spectrometer3DCanvas: memo(function MockSpectrometer3DCanvas() {
    threeDRenderCount += 1;
    return <div data-testid="mock-3d-canvas" />;
  })
}));

vi.mock("../src/features/spectrometer/OpticalBenchCanvas", () => ({
  OpticalBenchCanvas: memo(function MockOpticalBenchCanvas({
    hoveredWavelengthNm
  }: {
    hoveredWavelengthNm: number | null;
  }) {
    benchRenderCount += 1;
    lastBenchHoveredWavelength = hoveredWavelengthNm;
    return <div data-testid="mock-2d-canvas" data-hovered-wl={hoveredWavelengthNm ?? ""} />;
  })
}));

import { IdentifierView } from "../src/features/identifier/IdentifierView";
import { SpectrometerView } from "../src/features/spectrometer/SpectrometerView";
import * as gratingModule from "../src/physics/grating";

interface CanvasStats {
  createLinearGradientCalls: number;
  fillRectCalls: number;
  clearRectCalls: number;
  strokeCalls: number;
  widthAssignments: number;
  heightAssignments: number;
}

function createMockContext2D(stats: CanvasStats): CanvasRenderingContext2D {
  const noop = () => {};
  const mockCtx = {
    save: noop,
    restore: noop,
    setTransform: noop,
    translate: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    clip: noop,
    fill: noop,
    strokeRect: noop,
    setLineDash: noop,
    fillText: noop,
    measureText: (text: string) => ({ width: text.length * 6.5 }),
    createLinearGradient: () => {
      stats.createLinearGradientCalls += 1;
      return { addColorStop: noop } as unknown as CanvasGradient;
    },
    fillRect: () => {
      stats.fillRectCalls += 1;
    },
    clearRect: () => {
      stats.clearRectCalls += 1;
    },
    stroke: () => {
      stats.strokeCalls += 1;
    }
  };
  return mockCtx as unknown as CanvasRenderingContext2D;
}

describe("Spectrum chart hover isolation, memoization, and constant-gradient waterfall", () => {
  const canvasStatsMap = new WeakMap<HTMLCanvasElement, CanvasStats>();
  const canvasCtxMap = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();
  let container: HTMLDivElement;
  let root: Root | null = null;
  let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;
  let originalWidthDesc: PropertyDescriptor | undefined;
  let originalHeightDesc: PropertyDescriptor | undefined;

  function getStats(canvas: HTMLCanvasElement): CanvasStats {
    let stats = canvasStatsMap.get(canvas);
    if (!stats) {
      stats = {
        createLinearGradientCalls: 0,
        fillRectCalls: 0,
        clearRectCalls: 0,
        strokeCalls: 0,
        widthAssignments: 0,
        heightAssignments: 0
      };
      canvasStatsMap.set(canvas, stats);
    }
    return stats;
  }

  beforeEach(() => {
    threeDRenderCount = 0;
    benchRenderCount = 0;
    lastBenchHoveredWavelength = null;

    container = document.createElement("div");
    document.body.appendChild(container);

    Object.defineProperty(window, "devicePixelRatio", {
      value: 2,
      configurable: true
    });

    originalGetContext = HTMLCanvasElement.prototype.getContext;
    originalWidthDesc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width");
    originalHeightDesc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "height");

    const widthStore = new WeakMap<HTMLCanvasElement, number>();
    const heightStore = new WeakMap<HTMLCanvasElement, number>();

    Object.defineProperty(HTMLCanvasElement.prototype, "width", {
      configurable: true,
      get() {
        return widthStore.get(this) ?? 300;
      },
      set(val: number) {
        getStats(this).widthAssignments += 1;
        widthStore.set(this, Math.floor(val));
      }
    });

    Object.defineProperty(HTMLCanvasElement.prototype, "height", {
      configurable: true,
      get() {
        return heightStore.get(this) ?? 150;
      },
      set(val: number) {
        getStats(this).heightAssignments += 1;
        heightStore.set(this, Math.floor(val));
      }
    });

    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      contextId: string
    ) {
      if (contextId !== "2d") return null;
      let ctx = canvasCtxMap.get(this);
      if (!ctx) {
        ctx = createMockContext2D(getStats(this));
        canvasCtxMap.set(this, ctx);
      }
      return ctx;
    } as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container.remove();
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    if (originalWidthDesc) {
      Object.defineProperty(HTMLCanvasElement.prototype, "width", originalWidthDesc);
    }
    if (originalHeightDesc) {
      Object.defineProperty(HTMLCanvasElement.prototype, "height", originalHeightDesc);
    }
  });

  const config2048: SpectrometerConfig = {
    ...DEFAULT_SPECTROMETER_CONFIG,
    detectorPixels: 2048
  };

  it("triggers zero SpectrometerView and Spectrometer3DCanvas re-renders and zero static redraws on 3D hover", () => {
    const viewRenderSpy = vi.spyOn(gratingModule, "gratingPeriodNm");
    const onConfigChange = vi.fn();

    act(() => {
      root = createRoot(container);
      root.render(
        <SpectrometerView
          config={config2048}
          motionEnabled={false}
          onConfigChange={onConfigChange}
        />
      );
    });

    const baseCanvas = container.querySelector<HTMLCanvasElement>('[data-testid="spectrum-base-canvas"]');
    const hoverCanvas = container.querySelector<HTMLCanvasElement>('[data-testid="spectrum-hover-canvas"]');
    expect(baseCanvas).not.toBeNull();
    expect(hoverCanvas).not.toBeNull();

    const baseStats = getStats(baseCanvas!);
    const hoverStats = getStats(hoverCanvas!);

    // Static redraw at detectorPixels: 2048 allocates <= 4 gradients
    expect(baseStats.createLinearGradientCalls).toBeGreaterThan(0);
    expect(baseStats.createLinearGradientCalls).toBeLessThanOrEqual(4);
    expect(baseStats.widthAssignments).toBe(1);
    expect(baseStats.heightAssignments).toBe(1);

    // Mock bounding rect for pointer coordinate mapping
    hoverCanvas!.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 880,
        height: 318,
        right: 880,
        bottom: 318,
        x: 0,
        y: 0,
        toJSON: () => {}
      }) as DOMRect;

    const initialViewRenderCalls = viewRenderSpy.mock.calls.length;
    const initial3DRenders = threeDRenderCount;
    const initialBaseFillRects = baseStats.fillRectCalls;
    const initialBaseGrads = baseStats.createLinearGradientCalls;
    const initialHoverClears = hoverStats.clearRectCalls;
    const initialHoverWidthAssigns = hoverStats.widthAssignments;

    // Sweep pointer across the plot area multiple times in default 3D mode
    for (const clientX of [180, 320, 460, 620, 740]) {
      act(() => {
        hoverCanvas!.dispatchEvent(
          new PointerEvent("pointermove", { bubbles: true, clientX, clientY: 180 })
        );
      });
    }

    // Zero re-renders of SpectrometerView and Spectrometer3DCanvas
    expect(viewRenderSpy.mock.calls.length).toBe(initialViewRenderCalls);
    expect(threeDRenderCount).toBe(initial3DRenders);

    // Zero static canvas redraws or backing-store reallocations
    expect(baseStats.fillRectCalls).toBe(initialBaseFillRects);
    expect(baseStats.createLinearGradientCalls).toBe(initialBaseGrads);
    expect(baseStats.widthAssignments).toBe(1);
    expect(baseStats.heightAssignments).toBe(1);

    // Hover overlay canvas updated without reallocating backing store
    expect(hoverStats.clearRectCalls).toBeGreaterThan(initialHoverClears);
    expect(hoverStats.widthAssignments).toBe(initialHoverWidthAssigns);
    expect(hoverStats.heightAssignments).toBe(initialHoverWidthAssigns);

    // Footer readout shows active hovered pixel readout
    const footer = container.querySelector(".viewport-footer");
    expect(footer?.textContent).toContain("#");
    expect(footer?.textContent).toContain("nm");

    // Pointer leave clears hover cleanly with zero parent/3D re-renders
    act(() => {
      hoverCanvas!.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
    });
    expect(viewRenderSpy.mock.calls.length).toBe(initialViewRenderCalls);
    expect(threeDRenderCount).toBe(initial3DRenders);
    expect(footer?.textContent).toContain("悬停曲线查看精确波长与光强");

    viewRenderSpy.mockRestore();
  });

  it("highlights rays in 2D mode without redrawing static canvas and resets hover on view/tab switch", () => {
    const onConfigChange = vi.fn();

    act(() => {
      root = createRoot(container);
      root.render(
        <SpectrometerView
          config={config2048}
          motionEnabled={false}
          onConfigChange={onConfigChange}
        />
      );
    });

    // Switch to 2D drag mode
    const btn2D = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("2D 拖拽")
    );
    expect(btn2D).toBeDefined();
    act(() => {
      btn2D!.click();
    });

    const baseCanvas = container.querySelector<HTMLCanvasElement>('[data-testid="spectrum-base-canvas"]')!;
    const hoverCanvas = container.querySelector<HTMLCanvasElement>('[data-testid="spectrum-hover-canvas"]')!;
    hoverCanvas.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 880,
        height: 318,
        right: 880,
        bottom: 318,
        x: 0,
        y: 0,
        toJSON: () => {}
      }) as DOMRect;

    const baseStats = getStats(baseCanvas);
    const baseFillBeforeHover = baseStats.fillRectCalls;
    const baseGradsBeforeHover = baseStats.createLinearGradientCalls;
    const benchRendersBeforeHover = benchRenderCount;

    // Hover in 2D mode -> updates OpticalBenchCanvas hoveredWavelengthNm without redrawing static canvas
    act(() => {
      hoverCanvas.dispatchEvent(
        new PointerEvent("pointermove", { bubbles: true, clientX: 440, clientY: 180 })
      );
    });

    expect(lastBenchHoveredWavelength).not.toBeNull();
    expect(benchRenderCount).toBeGreaterThan(benchRendersBeforeHover);
    expect(baseStats.fillRectCalls).toBe(baseFillBeforeHover);
    expect(baseStats.createLinearGradientCalls).toBe(baseGradsBeforeHover);

    // Switching back to 3D and then 2D must reset hover state cleanly (no stale wavelength)
    const btn3D = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("3D 实验室")
    )!;
    act(() => {
      btn3D.click();
    });
    act(() => {
      btn2D!.click();
    });
    expect(lastBenchHoveredWavelength).toBeNull();
  });

  it("allocates <= 4 gradients and skips canvas reallocation on revealed toggle in IdentifierView at 2048 pixels", () => {
    act(() => {
      root = createRoot(container);
      root.render(<IdentifierView config={config2048} />);
    });

    const canvas = container.querySelector<HTMLCanvasElement>("canvas");
    expect(canvas).not.toBeNull();
    const stats = getStats(canvas!);

    expect(stats.createLinearGradientCalls).toBeGreaterThan(0);
    expect(stats.createLinearGradientCalls).toBeLessThanOrEqual(4);
    expect(stats.widthAssignments).toBe(1);
    expect(stats.heightAssignments).toBe(1);

    const gradsBeforeToggle = stats.createLinearGradientCalls;
    const revealBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("揭晓真实标签")
    );
    expect(revealBtn).toBeDefined();

    act(() => {
      revealBtn!.click();
    });

    // Backing store not reallocated when size and DPR are unchanged
    expect(stats.widthAssignments).toBe(1);
    expect(stats.heightAssignments).toBe(1);
    // Redraw after toggle still allocates <= 4 gradients
    expect(stats.createLinearGradientCalls - gradsBeforeToggle).toBeLessThanOrEqual(4);
  });
});
