// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SPECTROMETER_CONFIG } from "../src/data/opticalCatalog";
import { PhotoCalibratorPanel } from "../src/features/identifier/PhotoCalibratorPanel";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function createMockContext2D(): CanvasRenderingContext2D {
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
    arc: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    clearRect: noop,
    fillText: noop,
    createImageData: (w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4)
    }),
    putImageData: noop,
    drawImage: noop
  } as unknown as CanvasRenderingContext2D;
}

describe("PhotoCalibratorPanel keyboard and single-pointer accessibility", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;
  let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (contextId: string) {
      if (contextId !== "2d") return null;
      return createMockContext2D();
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
  });

  it("moves calibration markers via keyboard with 1px, 10px, and Home/End clamped steps", () => {
    act(() => {
      root = createRoot(container);
      root.render(<PhotoCalibratorPanel idConfig={DEFAULT_SPECTROMETER_CONFIG} />);
    });

    const markerA = container.querySelector<HTMLDivElement>('[role="slider"][aria-label="标定游标 A"]');
    const markerB = container.querySelector<HTMLDivElement>('[role="slider"][aria-label="标定游标 B"]');
    expect(markerA).not.toBeNull();
    expect(markerB).not.toBeNull();

    // Bounds are clamped to 2%..98% of photoWidth (600 => 12..588)
    expect(markerA!.getAttribute("aria-valuemin")).toBe("12");
    expect(markerA!.getAttribute("aria-valuemax")).toBe("588");
    expect(markerB!.getAttribute("aria-valuemin")).toBe("12");
    expect(markerB!.getAttribute("aria-valuemax")).toBe("588");
    expect(markerA!.style.width).toBe("var(--a11y-target-min)");
    expect(markerB!.style.width).toBe("var(--a11y-target-min)");

    const initialA = Number(markerA!.getAttribute("aria-valuenow"));
    expect(markerA!.getAttribute("aria-valuetext")).toContain(`${initialA} px`);

    // ArrowRight (+1)
    act(() => {
      markerA!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(Number(markerA!.getAttribute("aria-valuenow"))).toBe(initialA + 1);
    expect(markerA!.getAttribute("aria-valuetext")).toContain(`${initialA + 1} px`);

    // ArrowLeft (-1)
    act(() => {
      markerA!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    expect(Number(markerA!.getAttribute("aria-valuenow"))).toBe(initialA);

    // Shift+ArrowRight (+10)
    act(() => {
      markerA!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true })
      );
    });
    expect(Number(markerA!.getAttribute("aria-valuenow"))).toBe(initialA + 10);

    // PageDown (-10)
    act(() => {
      markerA!.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
    });
    expect(Number(markerA!.getAttribute("aria-valuenow"))).toBe(initialA);

    // PageUp (+10)
    act(() => {
      markerA!.dispatchEvent(new KeyboardEvent("keydown", { key: "PageUp", bubbles: true }));
    });
    expect(Number(markerA!.getAttribute("aria-valuenow"))).toBe(initialA + 10);

    // Home -> min (12), End -> max (588)
    act(() => {
      markerA!.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    });
    expect(Number(markerA!.getAttribute("aria-valuenow"))).toBe(12);

    act(() => {
      markerB!.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    });
    expect(Number(markerB!.getAttribute("aria-valuenow"))).toBe(588);
  });

  it("synchronizes single-pointer -1 px / +1 px buttons and pixel inputs with the sliders", () => {
    act(() => {
      root = createRoot(container);
      root.render(<PhotoCalibratorPanel idConfig={DEFAULT_SPECTROMETER_CONFIG} />);
    });

    const markerA = container.querySelector<HTMLDivElement>('[role="slider"][aria-label="标定游标 A"]')!;
    const markerB = container.querySelector<HTMLDivElement>('[role="slider"][aria-label="标定游标 B"]')!;
    const inputA = container.querySelector<HTMLInputElement>("#cal-a-px")!;
    const inputB = container.querySelector<HTMLInputElement>("#cal-b-px")!;
    const decA = container.querySelector<HTMLButtonElement>('button[aria-label="标定点 A 像素 -1 px"]')!;
    const incA = container.querySelector<HTMLButtonElement>('button[aria-label="标定点 A 像素 +1 px"]')!;
    const incB = container.querySelector<HTMLButtonElement>('button[aria-label="标定点 B 像素 +1 px"]')!;

    const initialA = Number(markerA.getAttribute("aria-valuenow"));
    const initialB = Number(markerB.getAttribute("aria-valuenow"));
    expect(Number(inputA.value)).toBe(initialA);
    expect(Number(inputB.value)).toBe(initialB);

    act(() => {
      incA.click();
    });
    expect(Number(markerA.getAttribute("aria-valuenow"))).toBe(initialA + 1);
    expect(Number(inputA.value)).toBe(initialA + 1);

    act(() => {
      decA.click();
    });
    expect(Number(markerA.getAttribute("aria-valuenow"))).toBe(initialA);
    expect(Number(inputA.value)).toBe(initialA);

    act(() => {
      incB.click();
    });
    expect(Number(markerB.getAttribute("aria-valuenow"))).toBe(initialB + 1);
    expect(Number(inputB.value)).toBe(initialB + 1);
  });

  it("buffers direct typing in pixel inputs without premature clamping and commits on Enter or blur", () => {
    act(() => {
      root = createRoot(container);
      root.render(<PhotoCalibratorPanel idConfig={DEFAULT_SPECTROMETER_CONFIG} />);
    });

    const markerA = container.querySelector<HTMLDivElement>('[role="slider"][aria-label="标定游标 A"]')!;
    const markerB = container.querySelector<HTMLDivElement>('[role="slider"][aria-label="标定游标 B"]')!;
    const inputA = container.querySelector<HTMLInputElement>("#cal-a-px")!;
    const inputB = container.querySelector<HTMLInputElement>("#cal-b-px")!;

    const setInputValue = (input: HTMLInputElement, nextValue: string) => {
      const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      valueSetter?.call(input, nextValue);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };

    const blurInput = (input: HTMLInputElement) => {
      input.focus();
      input.blur();
    };

    const initialA = Number(markerA.getAttribute("aria-valuenow"));
    const initialB = Number(markerB.getAttribute("aria-valuenow"));

    // Typing "1" then "6" for valid coordinate 16 (minCalPx = 12) must not clamp "1" to "12"
    act(() => {
      setInputValue(inputA, "1");
    });
    expect(inputA.value).toBe("1");
    expect(Number(markerA.getAttribute("aria-valuenow"))).toBe(initialA);

    act(() => {
      setInputValue(inputA, "16");
    });
    expect(inputA.value).toBe("16");
    expect(Number(markerA.getAttribute("aria-valuenow"))).toBe(initialA);

    // Commit via Enter
    act(() => {
      inputA.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(inputA.value).toBe("16");
    expect(Number(markerA.getAttribute("aria-valuenow"))).toBe(16);

    // Keyboard stepping on slider keeps pixel input synchronized
    act(() => {
      markerA.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(Number(markerA.getAttribute("aria-valuenow"))).toBe(17);
    expect(inputA.value).toBe("17");

    // Empty input is allowed during editing and reverts to committed value on blur
    act(() => {
      setInputValue(inputA, "");
    });
    expect(inputA.value).toBe("");
    act(() => {
      blurInput(inputA);
    });
    expect(inputA.value).toBe("17");
    expect(Number(markerA.getAttribute("aria-valuenow"))).toBe(17);

    // Out-of-range low value on input A clamps to minCalPx (12) on blur
    act(() => {
      setInputValue(inputA, "5");
    });
    expect(inputA.value).toBe("5");
    act(() => {
      blurInput(inputA);
    });
    expect(inputA.value).toBe("12");
    expect(Number(markerA.getAttribute("aria-valuenow"))).toBe(12);

    // Even when already at minCalPx (12), typing "5" and blurring resets input display to "12"
    act(() => {
      setInputValue(inputA, "5");
    });
    expect(inputA.value).toBe("5");
    act(() => {
      blurInput(inputA);
    });
    expect(inputA.value).toBe("12");

    // Same buffered behavior for input B: typing "1" then "6" -> 16 on blur, and > max clamps to 588
    act(() => {
      setInputValue(inputB, "1");
    });
    expect(inputB.value).toBe("1");
    expect(Number(markerB.getAttribute("aria-valuenow"))).toBe(initialB);

    act(() => {
      setInputValue(inputB, "16");
    });
    expect(inputB.value).toBe("16");
    act(() => {
      blurInput(inputB);
    });
    expect(inputB.value).toBe("16");
    expect(Number(markerB.getAttribute("aria-valuenow"))).toBe(16);

    // Escape reverts draft without changing committed coordinate
    act(() => {
      setInputValue(inputB, "999");
    });
    expect(inputB.value).toBe("999");
    act(() => {
      inputB.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(inputB.value).toBe("16");
    expect(Number(markerB.getAttribute("aria-valuenow"))).toBe(16);

    // Out-of-range high value commits to maxCalPx (588) on Enter
    act(() => {
      setInputValue(inputB, "999");
    });
    act(() => {
      inputB.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(inputB.value).toBe("588");
    expect(Number(markerB.getAttribute("aria-valuenow"))).toBe(588);
  });
});
