import { useEffect, useId, useRef, useState } from "react";

let beforeToggleGuardInstalled = false;

function ensurePopoverHintFallback() {
  if (beforeToggleGuardInstalled || typeof document === "undefined") {
    return;
  }
  beforeToggleGuardInstalled = true;
  const probe = document.createElement("div");
  probe.setAttribute("popover", "hint");
  if ((probe as unknown as { popover?: string }).popover !== "hint") {
    document.addEventListener(
      "beforetoggle",
      (event) => {
        const target = event.target as HTMLElement | null;
        const toggleEvent = event as Event & { newState?: string };
        if (
          target &&
          toggleEvent.newState === "open" &&
          target.getAttribute("popover") === "hint" &&
          document.querySelector(`[popovertarget="${CSS.escape(target.id)}"]`)
        ) {
          target.setAttribute("popover", "auto");
        }
      },
      true
    );
  }
}

interface HelpTipProps {
  title: string;
  body: string;
}

/**
 * Progressive-disclosure inline "?" toggletip built on native popover="hint"
 * with interestfor + popovertargetaction="show" and automatic aria-expanded sync.
 */
export function HelpTip({ title, body }: HelpTipProps) {
  const id = useId();
  const popId = `help-${id.replace(/:/g, "")}`;
  const popRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    ensurePopoverHintFallback();
    const el = popRef.current;
    if (!el) {
      return;
    }
    const onToggle = (ev: Event) => {
      const te = ev as Event & { newState?: string };
      setExpanded(te.newState === "open");
    };
    el.addEventListener("toggle", onToggle);
    return () => el.removeEventListener("toggle", onToggle);
  }, []);

  const triggerProps: Record<string, string | boolean> = {
    interestfor: popId,
    popovertarget: popId,
    popovertargetaction: "show",
    "aria-label": `查看 ${title} 说明`,
    "aria-expanded": expanded
  };

  return (
    <>
      <button type="button" className="help-trigger" {...triggerProps}>
        ?
      </button>
      <div
        ref={popRef}
        id={popId}
        role="tooltip"
        className="help-popover"
        {...({ popover: "hint" } as Record<string, string>)}
      >
        <strong>{title}</strong>
        <span>{body}</span>
      </div>
    </>
  );
}
