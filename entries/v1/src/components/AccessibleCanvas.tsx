import { forwardRef, useId, type CanvasHTMLAttributes } from "react";

export interface AccessibleCanvasProps
  extends Omit<CanvasHTMLAttributes<HTMLCanvasElement>, "aria-label" | "role"> {
  /** Concise accessible name exposed via aria-label (WCAG 2.2 SC 1.1.1 / ARIA6). */
  label: string;
  /** Detailed text summary linked via aria-describedby (ARIA15 / G92 / G95). */
  description?: string;
  /** Fallback text inside <canvas> for assistive technologies and non-canvas contexts. */
  fallbackText?: string;
  /**
   * Set to true only for interactive canvases that accept keyboard commands.
   * Interactive canvases get role="application" and tabIndex={0};
   * read-only charts get role="img" and remain non-focusable.
   */
  interactive?: boolean;
}

export const AccessibleCanvas = forwardRef<HTMLCanvasElement, AccessibleCanvasProps>(
  function AccessibleCanvas(
    {
      label,
      description,
      fallbackText,
      interactive = false,
      className,
      tabIndex,
      "aria-describedby": externalDescribedBy,
      ...rest
    },
    ref
  ) {
    const descId = useId();
    const resolvedFallback = fallbackText ?? description ?? label;
    const describedBy = [description ? descId : null, externalDescribedBy]
      .filter(Boolean)
      .join(" ");

    const mergedClassName = [
      "accessible-canvas",
      interactive ? "accessible-canvas-interactive" : null,
      className
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <>
        <canvas
          ref={ref}
          role={interactive ? "application" : "img"}
          tabIndex={interactive ? (tabIndex ?? 0) : tabIndex}
          aria-label={label}
          aria-describedby={describedBy || undefined}
          className={mergedClassName}
          {...rest}
        >
          {resolvedFallback}
        </canvas>
        {description ? (
          <p id={descId} className="sr-only">
            {description}
          </p>
        ) : null}
      </>
    );
  }
);
