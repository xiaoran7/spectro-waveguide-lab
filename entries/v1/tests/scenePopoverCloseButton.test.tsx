// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScenePopoverCloseButton } from "../src/components/ScenePopoverCloseButton";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("ScenePopoverCloseButton", () => {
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

  it("renders a native button with .scene-close-btn, required aria-label, and decorative aria-hidden icon", () => {
    const html = renderToStaticMarkup(
      <ScenePopoverCloseButton label="关闭快捷切换光源面板" onClick={() => {}} />
    );

    expect(html).toContain('type="button"');
    expect(html).toContain('class="scene-close-btn"');
    expect(html).toContain('aria-label="关闭快捷切换光源面板"');
    expect(html).toContain('aria-hidden="true"');
  });

  it("invokes onClick when activated", () => {
    const onClick = vi.fn();

    act(() => {
      root = createRoot(container);
      root.render(<ScenePopoverCloseButton label="关闭波导基底与结构面板" onClick={onClick} />);
    });

    const button = container.querySelector<HTMLButtonElement>("button.scene-close-btn");
    expect(button).not.toBeNull();
    expect(button!.getAttribute("aria-label")).toBe("关闭波导基底与结构面板");

    act(() => {
      button!.click();
    });

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("throws if given an empty or whitespace-only label", () => {
    expect(() =>
      renderToStaticMarkup(<ScenePopoverCloseButton label="   " onClick={() => {}} />)
    ).toThrow(/non-empty label/i);
  });
});
