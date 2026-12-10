import { CaretDown, Check } from "@phosphor-icons/react";
import * as Select from "@radix-ui/react-select";
import * as Switch from "@radix-ui/react-switch";
import { useId } from "react";

interface StudioSelectOption {
  value: string;
  label: string;
}

interface StudioSelectProps {
  label?: string;
  value: string;
  options: StudioSelectOption[];
  onValueChange: (value: string) => void;
  ariaLabel?: string;
}

export function StudioSelect({
  label,
  value,
  options,
  onValueChange,
  ariaLabel
}: StudioSelectProps) {
  const triggerId = useId();

  return (
    <div className="slider-field">
      {label ? (
        <label htmlFor={triggerId} className="slider-label">
          {label}
        </label>
      ) : null}
      <Select.Root value={value} onValueChange={onValueChange}>
        <Select.Trigger
          id={triggerId}
          className="rx-select-trigger"
          aria-label={ariaLabel ?? label}
        >
          <Select.Value />
          <Select.Icon asChild>
            <CaretDown size={15} weight="duotone" style={{ opacity: 0.72, flexShrink: 0 }} />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content className="rx-select-content" position="popper" sideOffset={5}>
            <Select.Viewport>
              {options.map((opt) => (
                <Select.Item key={opt.value} value={opt.value} className="rx-select-item">
                  <Select.ItemIndicator className="rx-select-indicator">
                    <Check size={14} weight="bold" />
                  </Select.ItemIndicator>
                  <Select.ItemText>{opt.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}

interface StudioSwitchProps {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export function StudioSwitch({ label, checked, onCheckedChange }: StudioSwitchProps) {
  const switchId = useId();
  return (
    <div className="switch-row">
      <label htmlFor={switchId} className="switch-label">
        {label}
      </label>
      <Switch.Root
        id={switchId}
        className="rx-switch-root"
        checked={checked}
        onCheckedChange={onCheckedChange}
      >
        <Switch.Thumb className="rx-switch-thumb" />
      </Switch.Root>
    </div>
  );
}
