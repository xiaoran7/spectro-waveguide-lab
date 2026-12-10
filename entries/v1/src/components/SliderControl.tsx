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
  const inputId = useId();
  const displayValue = formatValue ? formatValue(value) : `${value}${unit ? ` ${unit}` : ""}`;

  return (
    <div className="field-group">
      <div className="field-label-row">
        <span className="field-label-left">
          <label htmlFor={inputId}>{label}</label>
          {helpTitle && helpBody ? <HelpTip title={helpTitle} body={helpBody} /> : null}
        </span>
        <span className="field-value">{displayValue}</span>
      </div>
      <input
        id={inputId}
        className="range-input"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}
