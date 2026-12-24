import { X } from "@phosphor-icons/react";

export interface ScenePopoverCloseButtonProps {
  /** Descriptive accessible name for the close button (e.g. "关闭快捷切换光源面板"). */
  label: string;
  onClick: () => void;
}

export function ScenePopoverCloseButton({ label, onClick }: ScenePopoverCloseButtonProps) {
  const accessibleLabel = label.trim();
  if (!accessibleLabel) {
    throw new Error("ScenePopoverCloseButton requires a non-empty label prop.");
  }

  return (
    <button
      type="button"
      className="scene-close-btn"
      aria-label={accessibleLabel}
      onClick={onClick}
    >
      <X size={13} weight="bold" aria-hidden="true" />
    </button>
  );
}
