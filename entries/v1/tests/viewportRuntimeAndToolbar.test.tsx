// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CanvasOverlayToggleButton,
  CanvasOverlayToolbar,
  type CameraPresetOption
} from "../src/features/three/CanvasOverlayToolbar";
import {
  CAMERA_GLIDE_LERP,
  CAMERA_GLIDE_SNAP_EPSILON,
  bindViewportListeners,
  stepCameraPresetGlide,
  stepOpticalPulses,
  updateProjectedFloatingPins
} from "../src/features/three/threeStudio";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("Shared 3D viewport runtime helpers", () => {
  it("steps camera preset glide with 0.11 lerp and snaps to null within 0.025", () => {
    const camera = new THREE.PerspectiveCamera(40, 2, 0.1, 100);
    camera.position.set(0, 0, 10);
    const controls = { target: new THREE.Vector3(0, 0, 0) };
    const goal = {
      pos: new THREE.Vector3(10, 0, 10),
      target: new THREE.Vector3(2, 0, 0)
    };

    const step1 = stepCameraPresetGlide(camera, controls, goal);
    expect(step1.active).toBe(true);
    expect(step1.nextGoal).toBe(goal);
    expect(camera.position.x).toBeCloseTo(10 * CAMERA_GLIDE_LERP, 6);
    expect(controls.target.x).toBeCloseTo(2 * CAMERA_GLIDE_LERP, 6);

    // Move just inside the 0.025 snap threshold
    camera.position.set(10 - CAMERA_GLIDE_SNAP_EPSILON * 0.5, 0, 10);
    controls.target.set(2 - CAMERA_GLIDE_SNAP_EPSILON * 0.5, 0, 0);
    const snap = stepCameraPresetGlide(camera, controls, goal);
    expect(snap.active).toBe(true);
    expect(snap.nextGoal).toBeNull();
    expect(camera.position.equals(goal.pos)).toBe(true);
    expect(controls.target.equals(goal.target)).toBe(true);

    // Null goal is a no-op
    expect(stepCameraPresetGlide(camera, controls, null)).toEqual({
      active: false,
      nextGoal: null
    });
  });

  it("projects floating pins, syncs focus/a11y attributes, and recovers focus when a focused pin hides", () => {
    const container = document.createElement("div");
    Object.defineProperty(container, "clientWidth", { value: 800, configurable: true });
    const canvas = document.createElement("canvas");
    canvas.tabIndex = 0;
    canvas.classList.add("accessible-canvas", "accessible-canvas-interactive");
    container.appendChild(canvas);
    document.body.appendChild(container);

    const camera = new THREE.PerspectiveCamera(45, 800 / 440, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();

    const createInitialPin = () => {
      const btn = document.createElement("button");
      btn.hidden = true;
      btn.disabled = true;
      btn.tabIndex = -1;
      btn.setAttribute("aria-hidden", "true");
      btn.style.opacity = "0";
      container.appendChild(btn);
      return btn;
    };

    const centerEl = createInitialPin();
    const edgeEl = createInitialPin();
    const hiddenEl = createInitialPin();
    const unrelatedBtn = document.createElement("button");
    document.body.appendChild(unrelatedBtn);

    try {
      const anchors = {
        center: new THREE.Vector3(0, 0, 0),
        edge: new THREE.Vector3(8, 0, 0),
        hud: new THREE.Vector3(0, 0, 0)
      };
      const pinElements = { center: centerEl, edge: edgeEl, hud: hiddenEl };

      // Focus an unrelated button to ensure hiding non-focused pins does not steal focus
      unrelatedBtn.focus();
      expect(document.activeElement).toBe(unrelatedBtn);

      updateProjectedFloatingPins({
        container,
        camera,
        canvasHeight: 440,
        anchors,
        pinElements,
        showPins: true,
        isPinVisible: (key) => key !== "hud"
      });

      expect(document.activeElement).toBe(unrelatedBtn);

      expect(centerEl.hidden).toBe(false);
      expect(centerEl.disabled).toBe(false);
      expect(centerEl.tabIndex).toBe(0);
      expect(centerEl.getAttribute("aria-hidden")).toBeNull();
      expect(centerEl.style.opacity).toBe("1");
      expect(centerEl.style.pointerEvents).toBe("auto");
      expect(parseFloat(centerEl.style.left)).toBeCloseTo(400, 1);
      expect(parseFloat(centerEl.style.top)).toBeCloseTo(220, 1);

      expect(edgeEl.hidden).toBe(true);
      expect(edgeEl.disabled).toBe(true);
      expect(edgeEl.tabIndex).toBe(-1);
      expect(edgeEl.getAttribute("aria-hidden")).toBe("true");
      expect(edgeEl.style.opacity).toBe("0");
      expect(edgeEl.style.pointerEvents).toBe("none");

      expect(hiddenEl.hidden).toBe(true);
      expect(hiddenEl.disabled).toBe(true);
      expect(hiddenEl.tabIndex).toBe(-1);
      expect(hiddenEl.getAttribute("aria-hidden")).toBe("true");
      expect(hiddenEl.style.opacity).toBe("0");
      expect(hiddenEl.style.pointerEvents).toBe("none");

      // Focus the visible center pin, then hide all pins and verify focus recovers to the canvas
      centerEl.focus();
      expect(document.activeElement).toBe(centerEl);

      updateProjectedFloatingPins({
        container,
        camera,
        canvasHeight: 440,
        anchors,
        pinElements,
        showPins: false
      });

      expect(document.activeElement).toBe(canvas);
      expect(centerEl.hidden).toBe(true);
      expect(centerEl.disabled).toBe(true);
      expect(centerEl.tabIndex).toBe(-1);
      expect(centerEl.getAttribute("aria-hidden")).toBe("true");
      expect(centerEl.style.opacity).toBe("0");
      expect(centerEl.style.pointerEvents).toBe("none");

      // Re-showing pins restores visibility and keyboard focusability
      updateProjectedFloatingPins({
        container,
        camera,
        canvasHeight: 440,
        anchors,
        pinElements,
        showPins: true,
        isPinVisible: (key) => key !== "hud"
      });

      expect(centerEl.hidden).toBe(false);
      expect(centerEl.disabled).toBe(false);
      expect(centerEl.tabIndex).toBe(0);
      expect(centerEl.getAttribute("aria-hidden")).toBeNull();
      expect(centerEl.style.opacity).toBe("1");
      expect(centerEl.style.pointerEvents).toBe("auto");
    } finally {
      container.remove();
      unrelatedBtn.remove();
    }
  });

  it("delegates pulse animation when motion is enabled and hides pulses under reduced motion", () => {
    const pulses = [{ mesh: { visible: false } }, { mesh: { visible: false } }];
    const onAnimate = vi.fn((items: readonly { mesh: { visible: boolean } }[]) => {
      for (const item of items) item.mesh.visible = true;
    });

    expect(stepOpticalPulses(pulses, true, onAnimate, false)).toBe(true);
    expect(onAnimate).toHaveBeenCalledTimes(1);
    expect(pulses.every((p) => p.mesh.visible)).toBe(true);

    // Reduced motion hides visible pulses and requests one cleanup frame
    expect(stepOpticalPulses(pulses, true, onAnimate, true)).toBe(true);
    expect(onAnimate).toHaveBeenCalledTimes(1);
    expect(pulses.every((p) => !p.mesh.visible)).toBe(true);

    // Subsequent reduced-motion frames do not trigger redundant renders
    expect(stepOpticalPulses(pulses, true, onAnimate, true)).toBe(false);
    expect(stepOpticalPulses(pulses, false, onAnimate, false)).toBe(false);
  });

  it("wires ResizeObserver and viewport listeners and cleans them all up on teardown", () => {
    const container = document.createElement("div");
    Object.defineProperty(container, "clientWidth", { value: 920, configurable: true });
    const domElement = document.createElement("canvas");

    let observedCallback: ResizeObserverCallback | null = null;
    const observe = vi.fn();
    const disconnect = vi.fn();
    const OriginalResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        observedCallback = cb;
      }
      observe = observe;
      unobserve = vi.fn();
      disconnect = disconnect;
    } as unknown as typeof ResizeObserver;

    try {
      const listeners = new Map<string, Set<() => void>>();
      const controls = {
        addEventListener: vi.fn((type: "start" | "change", fn: () => void) => {
          if (!listeners.has(type)) listeners.set(type, new Set());
          listeners.get(type)!.add(fn);
        }),
        removeEventListener: vi.fn((type: "start" | "change", fn: () => void) => {
          listeners.get(type)?.delete(fn);
        })
      };
      const resize = vi.fn();
      const onControlStart = vi.fn();
      const onControlChange = vi.fn();
      const onResize = vi.fn();
      const onPointerDown = vi.fn();
      const onPointerMove = vi.fn();
      const onPointerUp = vi.fn();
      const onKeyDown = vi.fn();

      const unbind = bindViewportListeners({
        container,
        domElement,
        studio: { resize },
        canvasHeight: 440,
        controls,
        onControlStart,
        onControlChange,
        onResize,
        onPointerDown,
        onPointerMove,
        onPointerUp,
        onKeyDown
      });

      expect(observe).toHaveBeenCalledWith(container);
      observedCallback!([], {} as ResizeObserver);
      expect(resize).toHaveBeenCalledWith(920, 440);
      expect(onResize).toHaveBeenCalledTimes(1);

      domElement.dispatchEvent(new KeyboardEvent("keydown", { key: "]" }));
      expect(onKeyDown).toHaveBeenCalledTimes(1);

      unbind();
      expect(disconnect).toHaveBeenCalledTimes(1);
      expect(controls.removeEventListener).toHaveBeenCalledWith("start", onControlStart);
      expect(controls.removeEventListener).toHaveBeenCalledWith("change", onControlChange);

      domElement.dispatchEvent(new KeyboardEvent("keydown", { key: "]" }));
      expect(onKeyDown).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });
});

describe("CanvasOverlayToolbar", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container.remove();
  });

  it("renders camera presets, pin toggle, and scene-specific toggle children in order", () => {
    const presets: readonly CameraPresetOption<"orbit" | "top">[] = [
      { key: "orbit", label: "3D 全景" },
      { key: "top", label: "俯视光路" }
    ];
    const onSelectPreset = vi.fn();
    const onTogglePins = vi.fn();
    const onToggleExtra = vi.fn();

    act(() => {
      root = createRoot(container);
      root.render(
        <CanvasOverlayToolbar
          presets={presets}
          activePreset="orbit"
          onSelectPreset={onSelectPreset}
          showPins={true}
          onTogglePins={onTogglePins}
          pinsActiveLabel="就近调参"
          pinsPosition="end"
        >
          <CanvasOverlayToggleButton
            active={false}
            onClick={onToggleExtra}
            icon={<span data-testid="extra-icon" />}
            label="空间虚像：关"
            borderAlpha={0.16}
          />
        </CanvasOverlayToolbar>
      );
    });

    const buttons = Array.from(container.querySelectorAll("button"));
    expect(buttons.map((b) => b.textContent)).toEqual([
      "3D 全景",
      "俯视光路",
      "空间虚像：关",
      "就近调参"
    ]);
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual([
      "true",
      "false",
      "false",
      "true"
    ]);

    act(() => {
      buttons[1].click();
      buttons[2].click();
      buttons[3].click();
    });

    expect(onSelectPreset).toHaveBeenCalledWith("top");
    expect(onToggleExtra).toHaveBeenCalledTimes(1);
    expect(onTogglePins).toHaveBeenCalledTimes(1);

    act(() => {
      root!.render(
        <CanvasOverlayToolbar
          presets={presets}
          activePreset="top"
          onSelectPreset={onSelectPreset}
          showPins={false}
          onTogglePins={onTogglePins}
          pinsActiveLabel="就近调参"
          pinsPosition="end"
        >
          <CanvasOverlayToggleButton
            active={true}
            onClick={onToggleExtra}
            icon={<span data-testid="extra-icon" />}
            label="空间虚像：开"
            borderAlpha={0.16}
          />
        </CanvasOverlayToolbar>
      );
    });

    const updatedButtons = Array.from(container.querySelectorAll("button"));
    expect(updatedButtons.map((b) => b.getAttribute("aria-pressed"))).toEqual([
      "false",
      "true",
      "true",
      "false"
    ]);
  });
});
