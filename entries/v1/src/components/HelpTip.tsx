import { Question } from "@phosphor-icons/react";
import * as Popover from "@radix-ui/react-popover";
import type { ReactNode } from "react";

export interface HelpTipProps {
  title: string;
  body: string;
  /** Typeset mathematical formula (use FormulaMath components or clean Unicode). */
  formula?: ReactNode;
  /** Live substituted numerical evaluation from current parameters. */
  liveCalc?: string;
  /** Physical assumptions, applicable conditions, or model limitations. */
  condition?: string;
  /** Compact glass trigger style for dark 3D viewports. */
  variant?: "default" | "viewport";
}

/** Modern Radix Popover physics principle & formula card tucked cleanly behind a duotone `?` button. */
export function HelpTip({
  title,
  body,
  formula,
  liveCalc,
  condition,
  variant = "default"
}: HelpTipProps) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={`help-btn ${variant === "viewport" ? "help-btn-viewport" : ""}`}
          aria-label={`查看 ${title} 物理原理与公式`}
          onClick={(e) => e.stopPropagation()}
        >
          <Question size={14} weight="duotone" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={`rx-popover-content ${formula || liveCalc || condition ? "rx-popover-rich" : ""}`}
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={14}
          onClick={(e) => e.stopPropagation()}
        >
          <strong>{title}</strong>
          <p className="popover-body">{body}</p>
          {formula ? <div className="formula-box">{formula}</div> : null}
          {liveCalc ? (
            <div className="formula-live">
              <span className="formula-live-tag">实时数值代入</span>
              <span>{liveCalc}</span>
            </div>
          ) : null}
          {condition ? (
            <div className="formula-cond">
              <span>适用条件与边界：</span>
              {condition}
            </div>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
