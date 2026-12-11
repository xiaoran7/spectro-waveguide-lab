// src/shared/BrandMark.tsx
// Faithful vector recreation of SpectroLab's bespoke optical prism dispersion emblem
// (entries/v1/src/components/BrandMark.tsx) with optional progressive beam draw progress [0..1].

import React from 'react';

export const BrandMarkSvg: React.FC<{
  size?: number;
  beamProgress?: number; // 0..1 progressive incident + refracted beam draw
  prismProgress?: number; // 0..1 prism outline draw
  idSuffix?: string;
}> = ({ size = 120, beamProgress = 1, prismProgress = 1, idSuffix = 'a' }) => {
  const pPrism = Math.max(0, Math.min(1, prismProgress));
  const pBeam = Math.max(0, Math.min(1, beamProgress));
  const inBeam = Math.min(1, pBeam * 2.2);
  const outBeam = Math.max(0, Math.min(1, (pBeam - 0.35) / 0.65));

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={`sl-bg-${idSuffix}`} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#202027" />
          <stop offset="100%" stopColor="#09090d" />
        </linearGradient>
        <linearGradient id={`sl-prism-${idSuffix}`} x1="15" y1="7" x2="15" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(255,255,255,0.34)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.08)" />
        </linearGradient>
      </defs>
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="8.5"
        fill={`url(#sl-bg-${idSuffix})`}
        stroke="rgba(255,255,255,0.18)"
        strokeWidth="1"
      />
      {/* Incident white beam */}
      {inBeam > 0.01 && (
        <path
          d="M4.5 18.5L12.6 15.2"
          stroke="#f8fafc"
          strokeWidth="1.65"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={1 - inBeam}
        />
      )}
      {/* Refracted R/G/B/V dispersion fan */}
      {outBeam > 0.01 && (
        <>
          <path
            d="M18.4 14.3L27.5 11.4"
            stroke="#f87171"
            strokeWidth="1.45"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={1 - outBeam}
          />
          <path
            d="M18.8 15.6L27.5 15.1"
            stroke="#fbbf24"
            strokeWidth="1.45"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={1 - outBeam}
          />
          <path
            d="M19.1 16.9L27.5 18.8"
            stroke="#34d399"
            strokeWidth="1.45"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={1 - outBeam}
          />
          <path
            d="M19.5 18.2L27.5 22.6"
            stroke="#60a5fa"
            strokeWidth="1.45"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={1 - outBeam}
          />
        </>
      )}
      {/* Optical prism glass silhouette */}
      <path
        d="M15.4 7.4L22.2 22.4H8.6L15.4 7.4Z"
        fill={`url(#sl-prism-${idSuffix})`}
        fillOpacity={pPrism}
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="1.25"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={1 - pPrism}
      />
    </svg>
  );
};
