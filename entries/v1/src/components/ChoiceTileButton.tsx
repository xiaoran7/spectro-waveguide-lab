import type { ButtonHTMLAttributes, ReactNode } from "react";

export interface ChoiceTileButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "aria-pressed"> {
  active: boolean;
  children: ReactNode;
}

export function ChoiceTileButton({
  active,
  className,
  children,
  ...rest
}: ChoiceTileButtonProps) {
  const classes = ["choice-tile", active ? "active" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      className={classes}
      aria-pressed={active}
      {...rest}
    >
      {children}
    </button>
  );
}

export type OptionCardStatus = "correct" | "wrong";

export interface OptionCardButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "aria-pressed"> {
  selected: boolean;
  status?: OptionCardStatus;
  children: ReactNode;
}

export function OptionCardButton({
  selected,
  status,
  className,
  children,
  ...rest
}: OptionCardButtonProps) {
  const stateClass = status ?? (selected ? "selected" : "");
  const classes = ["option-card", stateClass, className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      className={classes}
      aria-pressed={selected}
      {...rest}
    >
      {children}
    </button>
  );
}
