/**
 * Monochrome thin-stroke inline SVG icons with semantic hover-triggered independent paths.
 */

export function BrandPrismIcon() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="11 4 4 19 18 19" />
      <line x1="15.5" y1="11" x2="21.5" y2="8.5" />
      <line x1="16.5" y1="14" x2="22" y2="14" />
      <line x1="17.5" y1="17" x2="21.5" y2="19.5" />
    </svg>
  );
}

export function BenchIcon() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="2.5" y1="12" x2="9" y2="12" />
      <line x1="10" y1="5" x2="10" y2="19" />
      <line className="icon-part icon-ray-1" x1="10.5" y1="11" x2="21" y2="6" />
      <line x1="10.5" y1="12" x2="21" y2="12" />
      <line className="icon-part icon-ray-2" x1="10.5" y1="13" x2="21" y2="18" />
    </svg>
  );
}

export function ResolutionIcon() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="3" y1="19" x2="21" y2="19" />
      <path className="icon-part icon-peak-left" d="M4.5 19 C7 19 7.8 6 9.5 6 C11.2 6 11.6 15 12 16" />
      <path className="icon-part icon-peak-right" d="M12 16 C12.4 15 12.8 6 14.5 6 C16.2 6 17 19 19.5 19" />
    </svg>
  );
}

export function IdentifyIcon() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle className="icon-part icon-scan-ring" cx="11" cy="11" r="6.5" />
      <path d="M8 12.5 L9.8 9 L11.5 13 L13.4 10.5" />
      <line x1="16" y1="16" x2="20.5" y2="20.5" />
    </svg>
  );
}

export function OptimizationIcon() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="3" y1="20" x2="21" y2="20" />
      <rect className="icon-part icon-bar-1" x="5" y="11" width="3.5" height="9" rx="1" />
      <rect className="icon-part icon-bar-2" x="10.25" y="6" width="3.5" height="14" rx="1" />
      <rect className="icon-part icon-bar-1" x="15.5" y="9" width="3.5" height="11" rx="1" />
    </svg>
  );
}

export function WaveguideIcon() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="7" width="19" height="10" rx="2.5" />
      <polyline className="icon-part icon-wave-bounce" points="5 7 9.5 17 14 7 18.5 17" />
    </svg>
  );
}

export function DownloadIcon() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path className="icon-part icon-dl-arrow" d="M12 4v11m0 0l-4-4m4 4l4-4" />
      <path d="M4 18.5v1A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-1" />
    </svg>
  );
}

export function SunIcon() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <g className="icon-part icon-theme-rays">
        <line x1="12" y1="2.5" x2="12" y2="5" />
        <line x1="12" y1="19" x2="12" y2="21.5" />
        <line x1="2.5" y1="12" x2="5" y2="12" />
        <line x1="19" y1="12" x2="21.5" y2="12" />
        <line x1="5.3" y1="5.3" x2="7.1" y2="7.1" />
        <line x1="16.9" y1="16.9" x2="18.7" y2="18.7" />
        <line x1="18.7" y1="5.3" x2="16.9" y2="7.1" />
        <line x1="7.1" y1="16.9" x2="5.3" y2="18.7" />
      </g>
    </svg>
  );
}

export function MoonIcon() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z" />
    </svg>
  );
}

export function CameraIcon() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8.5A2 2 0 0 1 6 6.5h2.2l1.3-2h5l1.3 2H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <circle className="icon-part icon-lens-ring" cx="12" cy="13" r="3.2" />
    </svg>
  );
}

export function PlayMotionIcon({ playing }: { playing: boolean }) {
  return playing ? (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  ) : (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="7 5 19 12 7 19 7 5" />
    </svg>
  );
}
