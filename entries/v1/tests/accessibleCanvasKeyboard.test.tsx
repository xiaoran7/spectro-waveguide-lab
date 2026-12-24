// @vitest-environment happy-dom
import { act, memo } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SPECTROMETER_CONFIG } from "../src/data/opticalCatalog";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let threeDRenderCount = 0;

vi.mock("../src/features/three/Spectrometer3DCanvas", () => ({
  Spectrometer3DCanvas: memo(function MockSpectrometer3DCanvas() {
    threeDRenderCount += 1;
    return <div data-testid="mock-3d-canvas" />;
  })
}));

vi.mock("../src/features/spectrometer/OpticalBenchCanvas", () => ({
  OpticalBenchCanvas: memo(function MockOpticalBenchCanvas() {
    return <div data-testid="mock-2d-canvas" />;
  })
}));

import { IdentifierView } from "../src/features/identifier/IdentifierView";
import { SpectrometerView } from "../src/features/spectrometer/SpectrometerView";

function createMockContext2D(onDraw: () => void): CanvasRenderingContext2D {
  const noop = () => {};
  return {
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
    createLinearGradient: () => ({ addColorStop: noop }) as unknown as CanvasGradient,
    fillRect: () => onDraw(),
    clearRect: noop,
    stroke: noop
  } as unknown as CanvasRenderingContext2D;
}

describe("Layered spectrum overlay keyboard probing and blind-test live announcements", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;
  let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;
  const drawCounts = new WeakMap<HTMLCanvasElement, number>();

  beforeEach(() => {
    threeDRenderCount = 0;
    container = document.createElement("div");
    document.body.appendChild(container);
    originalGetContext = HTMLCanvasElement.prototype.getContext;

    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      contextId: string
    ) {
      if (contextId !== "2d") return null;
      return createMockContext2D(() => {
        drawCounts.set(this, (drawCounts.get(this) ?? 0) + 1);
      });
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
    vi.useRealTimers();
  });

  it("supports keyboard probing on the interactive overlay canvas without redrawing base canvas or 3D bench", () => {
    vi.useFakeTimers();
    const onConfigChange = vi.fn();

    act(() => {
      root = createRoot(container);
      root.render(
        <SpectrometerView
          config={DEFAULT_SPECTROMETER_CONFIG}
          motionEnabled={false}
          onConfigChange={onConfigChange}
        />
      );
    });

    const baseCanvas = container.querySelector<HTMLCanvasElement>('[data-testid="spectrum-base-canvas"]');
    const hoverCanvas = container.querySelector<HTMLCanvasElement>('[data-testid="spectrum-hover-canvas"]');
    expect(baseCanvas).not.toBeNull();
    expect(hoverCanvas).not.toBeNull();

    // Base canvas is decorative backing layer; overlay canvas is interactive application
    expect(baseCanvas!.getAttribute("aria-hidden")).toBe("true");
    expect(hoverCanvas!.getAttribute("role")).toBe("application");
    expect(hoverCanvas!.getAttribute("tabindex")).toBe("0");
    expect(hoverCanvas!.getAttribute("aria-label")).toContain("暗室光谱带");
    const descId = hoverCanvas!.getAttribute("aria-describedby");
    expect(descId).toBeTruthy();
    expect(document.getElementById(descId!)?.textContent).toContain("方向键");

    const baseDrawsBefore = drawCounts.get(baseCanvas!) ?? 0;
    const threeDRendersBefore = threeDRenderCount;

    // Step probe with ArrowRight, Shift+ArrowRight, End, Escape
    act(() => {
      hoverCanvas!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    act(() => {
      vi.advanceTimersByTime(350);
    });

    const liveRegions = Array.from(container.querySelectorAll('[role="status"][aria-live="polite"]'));
    expect(liveRegions.some((el) => el.textContent?.includes("像素 #"))).toBe(true);

    // Zero base canvas redraws and zero 3D bench re-renders during keyboard probe
    expect(drawCounts.get(baseCanvas!) ?? 0).toBe(baseDrawsBefore);
    expect(threeDRenderCount).toBe(threeDRendersBefore);

    act(() => {
      hoverCanvas!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(liveRegions.some((el) => el.textContent?.includes("已清除光谱波长探针"))).toBe(true);
    expect(drawCounts.get(baseCanvas!) ?? 0).toBe(baseDrawsBefore);
    expect(threeDRenderCount).toBe(threeDRendersBefore);
  });

  it("announces drawing a new blind-test sample in IdentifierView without shifting focus", () => {
    vi.useFakeTimers();

    act(() => {
      root = createRoot(container);
      root.render(<IdentifierView config={DEFAULT_SPECTROMETER_CONFIG} />);
    });

    const drawBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("抽取下一组盲盒")
    );
    expect(drawBtn).toBeDefined();
    drawBtn!.focus();
    expect(document.activeElement).toBe(drawBtn);

    act(() => {
      drawBtn!.click();
    });
    act(() => {
      vi.advanceTimersByTime(350);
    });

    const liveRegion = container.querySelector('[role="status"][aria-live="polite"]');
    expect(liveRegion?.textContent).toContain("已抽取第 2 组未知光源盲盒样本");
    expect(document.activeElement).toBe(drawBtn);
  });
});
