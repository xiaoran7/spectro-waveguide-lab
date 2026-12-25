// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChoiceTileButton, OptionCardButton } from "../src/components/ChoiceTileButton";
import { EngineeringRadarChart } from "../src/features/optimization/EngineeringRadarChart";
import type { EngineeringComparisonRow } from "../src/physics/types";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("ChoiceTileButton and OptionCardButton", () => {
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

  it("renders ChoiceTileButton with type='button', aria-pressed, and conditional .active class", () => {
    const activeHtml = renderToStaticMarkup(
      <ChoiceTileButton active={true} onClick={() => {}}>
        单层波导
      </ChoiceTileButton>
    );
    expect(activeHtml).toContain('type="button"');
    expect(activeHtml).toContain('class="choice-tile active"');
    expect(activeHtml).toContain('aria-pressed="true"');
    expect(activeHtml).toContain("单层波导");

    const inactiveHtml = renderToStaticMarkup(
      <ChoiceTileButton active={false} onClick={() => {}}>
        三层分色
      </ChoiceTileButton>
    );
    expect(inactiveHtml).toContain('type="button"');
    expect(inactiveHtml).toContain('class="choice-tile"');
    expect(inactiveHtml).not.toContain("active");
    expect(inactiveHtml).toContain('aria-pressed="false"');
  });

  it("forwards onClick, style, className, and children on ChoiceTileButton", () => {
    const onClick = vi.fn();

    act(() => {
      root = createRoot(container);
      root.render(
        <ChoiceTileButton
          active={true}
          className="custom-tile"
          style={{ height: 28, fontSize: 12 }}
          onClick={onClick}
        >
          <span>+1</span>
        </ChoiceTileButton>
      );
    });

    const button = container.querySelector<HTMLButtonElement>("button.choice-tile");
    expect(button).not.toBeNull();
    expect(button!.type).toBe("button");
    expect(button!.classList.contains("active")).toBe(true);
    expect(button!.classList.contains("custom-tile")).toBe(true);
    expect(button!.getAttribute("aria-pressed")).toBe("true");
    expect(button!.style.height).toBe("28px");
    expect(button!.style.fontSize).toBe("12px");
    expect(button!.textContent).toBe("+1");

    act(() => {
      button!.click();
    });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders OptionCardButton with type='button', aria-pressed, and selected/correct/wrong classes", () => {
    const unselectedHtml = renderToStaticMarkup(
      <OptionCardButton selected={false} onClick={() => {}}>
        选项 A
      </OptionCardButton>
    );
    expect(unselectedHtml).toContain('type="button"');
    expect(unselectedHtml).toContain('class="option-card"');
    expect(unselectedHtml).toContain('aria-pressed="false"');

    const selectedHtml = renderToStaticMarkup(
      <OptionCardButton selected={true} onClick={() => {}}>
        选项 B
      </OptionCardButton>
    );
    expect(selectedHtml).toContain('class="option-card selected"');
    expect(selectedHtml).toContain('aria-pressed="true"');

    const correctSelectedHtml = renderToStaticMarkup(
      <OptionCardButton selected={true} status="correct" onClick={() => {}}>
        选项 B
      </OptionCardButton>
    );
    expect(correctSelectedHtml).toContain('class="option-card correct"');
    expect(correctSelectedHtml).toContain('aria-pressed="true"');

    const correctUnselectedHtml = renderToStaticMarkup(
      <OptionCardButton selected={false} status="correct" onClick={() => {}}>
        选项 C
      </OptionCardButton>
    );
    expect(correctUnselectedHtml).toContain('class="option-card correct"');
    expect(correctUnselectedHtml).toContain('aria-pressed="false"');

    const wrongHtml = renderToStaticMarkup(
      <OptionCardButton selected={true} status="wrong" onClick={() => {}}>
        选项 A
      </OptionCardButton>
    );
    expect(wrongHtml).toContain('class="option-card wrong"');
    expect(wrongHtml).toContain('aria-pressed="true"');
  });

  it("forwards onClick, style, and children on OptionCardButton", () => {
    const onClick = vi.fn();

    act(() => {
      root = createRoot(container);
      root.render(
        <OptionCardButton selected={false} style={{ marginTop: 4 }} onClick={onClick}>
          提高刻线密度
        </OptionCardButton>
      );
    });

    const button = container.querySelector<HTMLButtonElement>("button.option-card");
    expect(button).not.toBeNull();
    expect(button!.type).toBe("button");
    expect(button!.getAttribute("aria-pressed")).toBe("false");
    expect(button!.style.marginTop).toBe("4px");
    expect(button!.textContent).toBe("提高刻线密度");

    act(() => {
      button!.click();
    });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("exposes aria-pressed on EngineeringRadarChart series lock buttons without changing on hover", () => {
    const rows: EngineeringComparisonRow[] = [
      {
        id: "balanced",
        name: "均衡教学版",
        targetUse: "通用教学",
        grooveDensityPerMm: 600,
        illuminatedWidthMm: 8,
        slitWidthMm: 0.15,
        screenDistanceMm: 120,
        detectorWidthMm: 36,
        detectorPixels: 1024,
        coverageMinNm: 380,
        coverageMaxNm: 780,
        coversVisible380to780: true,
        theoreticalR: 4800,
        effectiveFwhmAt589Nm: 0.45,
        resolvesSodiumD: true,
        relativeThroughput: 1.0,
        footprintMm: 180,
        notes: "均衡配置"
      },
      {
        id: "high-res",
        name: "高分辨钠双线版",
        targetUse: "高分辨",
        grooveDensityPerMm: 900,
        illuminatedWidthMm: 10,
        slitWidthMm: 0.08,
        screenDistanceMm: 160,
        detectorWidthMm: 36,
        detectorPixels: 1024,
        coverageMinNm: 410,
        coverageMaxNm: 740,
        coversVisible380to780: false,
        theoreticalR: 9000,
        effectiveFwhmAt589Nm: 0.22,
        resolvesSodiumD: true,
        relativeThroughput: 0.55,
        footprintMm: 220,
        notes: "高分辨配置"
      }
    ];

    act(() => {
      root = createRoot(container);
      root.render(<EngineeringRadarChart rows={rows} />);
    });

    const seriesButtons = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).filter(
      (b) => b.textContent?.includes("均衡教学版") || b.textContent?.includes("高分辨钠双线版")
    );
    expect(seriesButtons).toHaveLength(2);
    expect(seriesButtons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false"]);

    // Transient hover must not alter aria-pressed
    act(() => {
      seriesButtons[0].dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    expect(seriesButtons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false"]);

    // Clicking locks the series and flips aria-pressed to "true"
    act(() => {
      seriesButtons[0].click();
    });
    expect(seriesButtons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);

    // Clicking again unlocks it back to "false"
    act(() => {
      seriesButtons[0].click();
    });
    expect(seriesButtons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false"]);
  });
});
