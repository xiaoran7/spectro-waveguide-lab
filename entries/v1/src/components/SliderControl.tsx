import * as Slider from "@radix-ui/react-slider";
import { useId, type ReactNode } from "react";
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
  helpFormula?: ReactNode;
  helpLiveCalc?: string;
  helpCondition?: string;
  onChange: (nextValue: number) => void;
}

/** Modern Radix UI Slider with thin precision track, crisp shadow thumb, and optional physics formula popover. */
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
  helpFormula,
  helpLiveCalc,
  helpCondition,
  onChange
}: SliderControlProps) {
  const labelId = useId();
  const displayValue = formatValue ? formatValue(value) : `${value}${unit ? ` ${unit}` : ""}`;

  return (
    <div className="slider-field">
      <div className="slider-header">
        <span className="slider-label">
          <span id={labelId}>{label}</span>
          {helpTitle && helpBody ? (
            <HelpTip
              title={helpTitle}
              body={helpBody}
              formula={helpFormula}
              liveCalc={helpLiveCalc}
              condition={helpCondition}
            />
          ) : null}
        </span>
        <span className="slider-value">{displayValue}</span>
      </div>
      <Slider.Root
        className="rx-slider-root"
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
        <Slider.Thumb
          className="rx-slider-thumb"
          aria-labelledby={labelId}
          aria-valuetext={displayValue}
        />
      </Slider.Root>
    </div>
  );
}
