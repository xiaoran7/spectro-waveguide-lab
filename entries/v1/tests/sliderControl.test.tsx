import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SliderControl } from "../src/components/SliderControl";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getTagWithAttr(html: string, attrPattern: RegExp): string {
  const tags = html.match(/<[^>]+>/g) ?? [];
  const found = tags.find((tag) => attrPattern.test(tag));
  if (!found) {
    throw new Error(`No tag matched ${attrPattern} in markup:\n${html}`);
  }
  return found;
}

function getAttr(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`\\b${escapeRegExp(name)}="([^"]*)"`));
  return match ? match[1] : null;
}

describe("SliderControl accessibility", () => {
  it("labels Slider.Thumb via isolated text-only span and exposes aria-valuetext when HelpTip is present", () => {
    const html = renderToStaticMarkup(
      <SliderControl
        label="光栅刻线密度"
        value={600}
        min={300}
        max={1200}
        step={50}
        unit="lines/mm"
        helpTitle="光栅刻线密度"
        helpBody="单位长度内的刻线数决定光栅常数 d = 1 / N。"
        onChange={() => {}}
      />
    );

    const sliderRootTag = getTagWithAttr(html, /\bclass="[^"]*\brx-slider-root\b/);
    expect(getAttr(sliderRootTag, "aria-labelledby")).toBeNull();

    const sliderThumbTag = getTagWithAttr(html, /\brole="slider"/);
    const labelId = getAttr(sliderThumbTag, "aria-labelledby");
    expect(labelId).toBeTruthy();
    expect(getAttr(sliderThumbTag, "aria-valuetext")).toBe("600 lines/mm");
    expect(getAttr(sliderThumbTag, "aria-valuemin")).toBe("300");
    expect(getAttr(sliderThumbTag, "aria-valuemax")).toBe("1200");
    expect(getAttr(sliderThumbTag, "tabindex")).toBe("0");

    // The referenced id must be on the isolated text-only label span (excluding HelpTip).
    const labelSpanMatch = html.match(
      new RegExp(`<span id="${escapeRegExp(labelId!)}">([^<]*)</span>`)
    );
    expect(labelSpanMatch).not.toBeNull();
    expect(labelSpanMatch?.[1]).toBe("光栅刻线密度");

    // The outer .slider-label span must not carry the id.
    const outerLabelTag = getTagWithAttr(html, /\bclass="slider-label"/);
    expect(getAttr(outerLabelTag, "id")).toBeNull();

    // HelpTip button retains its own accessible name and remains a separate button element.
    const helpBtnTag = getTagWithAttr(html, /\bclass="[^"]*\bhelp-btn\b/);
    expect(getAttr(helpBtnTag, "aria-label")).toBe("查看 光栅刻线密度 物理原理与公式");
  });

  it("labels Slider.Thumb and formats aria-valuetext when HelpTip is absent", () => {
    const html = renderToStaticMarkup(
      <SliderControl
        label="目标波长"
        value={589}
        min={380}
        max={780}
        step={0.5}
        formatValue={(v) => `${v.toFixed(1)} nm`}
        onChange={() => {}}
      />
    );

    const sliderRootTag = getTagWithAttr(html, /\bclass="[^"]*\brx-slider-root\b/);
    expect(getAttr(sliderRootTag, "aria-labelledby")).toBeNull();

    const sliderThumbTag = getTagWithAttr(html, /\brole="slider"/);
    const labelId = getAttr(sliderThumbTag, "aria-labelledby");
    expect(labelId).toBeTruthy();
    expect(getAttr(sliderThumbTag, "aria-valuetext")).toBe("589.0 nm");
    expect(getAttr(sliderThumbTag, "aria-valuemin")).toBe("380");
    expect(getAttr(sliderThumbTag, "aria-valuemax")).toBe("780");
    expect(getAttr(sliderThumbTag, "tabindex")).toBe("0");

    const labelSpanMatch = html.match(
      new RegExp(`<span id="${escapeRegExp(labelId!)}">([^<]*)</span>`)
    );
    expect(labelSpanMatch).not.toBeNull();
    expect(labelSpanMatch?.[1]).toBe("目标波长");
    expect(html).not.toContain("help-btn");
  });
});
