import * as Slider from "@radix-ui/react-slider";
import { useId } from "react";
import { HelpTip } from "./HelpTip";

interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  formatValue?: (val: number) => string;
  helpTitle?: string;
  helpBody?: string;
  onChange: (nextValue: number) => void;
}

/** Modern Radix UI Slider with thin precision track and crisp shadow thumb. */
export function SliderControl({
  label,
  value,
  min,
  max,
  step,
  unit = "",
  formatValue,
  helpTitle,
  helpBody,
  onChange
}: SliderControlProps) {
  const labelId = useId();
  const displayValue = formatValue ? formatValue(value) : `${value}${unit ? ` ${unit}` : ""}`;

  return (
    <div className="slider-field">
      <div className="slider-header">
        <span id={labelId} className="slider-label">
          <span>{label}</span>
          {helpTitle && helpBody ? <HelpTip title={helpTitle} body={helpBody} /> : null}
        </span>
        <span className="slider-value">{displayValue}</span>
      </div>
      <Slider.Root
        className="rx-slider-root"
        aria-labelledby={labelId}
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={(vals) => {
          if (typeof vals[0] === "number") {
            onChange(vals[0]);
          }
        }}
      >
        <Slider.Track className="rx-slider-track">
          <Slider.Range className="rx-slider-range" />
        </Slider.Track>
        <Slider.Thumb className="rx-slider-thumb" />
      </Slider.Root>
    </div>
  );
}
