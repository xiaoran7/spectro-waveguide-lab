import { useEffect, useRef, useState } from "react";

export interface LiveStatusRegionProps {
  /** Status message to announce politely without moving focus (WCAG 2.2 SC 4.1.3 / ARIA22). */
  message: string;
  /** Throttle window in milliseconds (recommended 250–400 ms) to avoid flooding screen readers. */
  throttleMs?: number;
  /** Defaults to "sr-only" so announcements stay visually unobtrusive. */
  className?: string;
  id?: string;
}

/**
 * Shared polite live status region with configurable throttling and duplicate suppression.
 */
export function LiveStatusRegion({
  message,
  throttleMs = 300,
  className = "sr-only",
  id
}: LiveStatusRegionProps) {
  const [announced, setAnnounced] = useState("");
  const lastAnnouncedRef = useRef("");
  const lastTimeRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const normalized = message.trim();
    if (!normalized || normalized === lastAnnouncedRef.current) {
      return;
    }

    const commit = (text: string) => {
      lastAnnouncedRef.current = text;
      lastTimeRef.current = Date.now();
      setAnnounced(text);
    };

    const elapsed = Date.now() - lastTimeRef.current;
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (elapsed >= throttleMs) {
      commit(normalized);
    } else {
      const waitMs = Math.max(0, throttleMs - elapsed);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (normalized !== lastAnnouncedRef.current) {
          commit(normalized);
        }
      }, waitMs);
    }

    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [message, throttleMs]);

  return (
    <div id={id} role="status" aria-live="polite" aria-atomic="true" className={className}>
      {announced}
    </div>
  );
}
