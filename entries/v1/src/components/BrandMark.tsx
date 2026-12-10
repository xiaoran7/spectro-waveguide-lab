/** Bespoke optical prism dispersion emblem for SpectroLab. */
export function BrandMark() {
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ flexShrink: 0, display: "block" }}
    >
      <defs>
        <linearGradient id="sl-bg" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1e1e24" />
          <stop offset="100%" stopColor="#0b0b0e" />
        </linearGradient>
        <linearGradient id="sl-prism" x1="15" y1="7" x2="15" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(255,255,255,0.28)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.06)" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8.5" fill="url(#sl-bg)" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
      {/* Incident white beam */}
      <path d="M4.5 18.5L12.6 15.2" stroke="#f8fafc" strokeWidth="1.65" strokeLinecap="round" />
      {/* Refracted R/G/B/V dispersion fan */}
      <path d="M18.4 14.3L27.5 11.4" stroke="#f87171" strokeWidth="1.45" strokeLinecap="round" />
      <path d="M18.8 15.6L27.5 15.1" stroke="#fbbf24" strokeWidth="1.45" strokeLinecap="round" />
      <path d="M19.1 16.9L27.5 18.8" stroke="#34d399" strokeWidth="1.45" strokeLinecap="round" />
      <path d="M19.5 18.2L27.5 22.6" stroke="#60a5fa" strokeWidth="1.45" strokeLinecap="round" />
      {/* Optical prism glass silhouette */}
      <path
        d="M15.4 7.4L22.2 22.4H8.6L15.4 7.4Z"
        fill="url(#sl-prism)"
        stroke="rgba(255,255,255,0.78)"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
    </svg>
  );
}
