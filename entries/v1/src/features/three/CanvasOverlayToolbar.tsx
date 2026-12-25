import { Tag } from "@phosphor-icons/react";
import type { CSSProperties, ReactNode } from "react";

export interface CameraPresetOption<TPreset extends string> {
  key: TPreset;
  label: string;
}

const TOOLBAR_STYLE: CSSProperties = {
  position: "absolute", top: 12, left: 12, right: 12,
  display: "flex", flexWrap: "wrap", justifyContent: "space-between",
  gap: 8, pointerEvents: "none", zIndex: 10
};

const PRESET_STRIP_STYLE: CSSProperties = {
  display: "inline-flex", gap: 3, padding: 3, borderRadius: 9,
  background: "rgba(9, 9, 11, 0.8)", backdropFilter: "blur(10px)",
  border: "1px solid rgba(255, 255, 255, 0.12)", pointerEvents: "auto"
};

export interface CanvasOverlayToggleButtonProps {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  borderAlpha?: number;
  activeBackground?: string;
  fontWeight?: number;
}

export function CanvasOverlayToggleButton({
  active, onClick, icon, label,
  borderAlpha = 0.14, activeBackground = "rgba(250, 250, 250, 0.92)", fontWeight = 500
}: CanvasOverlayToggleButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      style={{
        height: 32, padding: "0 10px", borderRadius: 9,
        border: `1px solid rgba(255, 255, 255, ${borderAlpha})`,
        background: active ? activeBackground : "rgba(9, 9, 11, 0.78)",
        color: active ? "#09090b" : "#d4d4d8",
        fontSize: 12, fontWeight, cursor: "pointer",
        display: "inline-flex", alignItems: "center", gap: 5
      }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export interface CanvasOverlayToolbarProps<TPreset extends string> {
  presets: readonly CameraPresetOption<TPreset>[];
  activePreset: TPreset;
  onSelectPreset: (preset: TPreset) => void;
  showPins: boolean;
  onTogglePins: () => void;
  pinsActiveLabel?: string;
  pinsInactiveLabel?: string;
  pinsPosition?: "start" | "end";
  children?: ReactNode;
}

export function CanvasOverlayToolbar<TPreset extends string>({
  presets, activePreset, onSelectPreset, showPins, onTogglePins,
  pinsActiveLabel = "就近调参标", pinsInactiveLabel = "显示标点", pinsPosition = "start", children
}: CanvasOverlayToolbarProps<TPreset>) {
  const pinsButton = (
    <CanvasOverlayToggleButton
      active={showPins}
      onClick={onTogglePins}
      icon={<Tag size={14} weight="duotone" />}
      label={showPins ? pinsActiveLabel : pinsInactiveLabel}
    />
  );

  return (
    <div style={TOOLBAR_STYLE}>
      <div style={PRESET_STRIP_STYLE}>
        {presets.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={activePreset === key}
            onClick={() => onSelectPreset(key)}
            style={{
              height: 26, padding: "0 10px", borderRadius: 6, border: "none",
              fontSize: 12, fontWeight: 500, cursor: "pointer",
              background: activePreset === key ? "#fafafa" : "transparent",
              color: activePreset === key ? "#09090b" : "#a1a1aa"
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div style={{ display: "inline-flex", gap: 6, pointerEvents: "auto" }}>
        {pinsPosition === "start" ? pinsButton : null}
        {children}
        {pinsPosition === "end" ? pinsButton : null}
      </div>
    </div>
  );
}
