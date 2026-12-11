// src/shared/FlashCut.tsx
// Optical neutral-white flash cut straddling hard scene transitions (10 frames total).

import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { CLAMP } from './tokens';

export const FlashCut: React.FC<{ duration?: number; tint?: 'optical' | 'prism' }> = ({
  duration = 10,
  tint = 'optical',
}) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, duration * 0.4, duration], [0, 0.84, 0], CLAMP);
  const bg =
    tint === 'prism'
      ? 'radial-gradient(ellipse at 50% 48%, rgba(255,255,255,0.98), rgba(147,197,253,0.48) 52%, transparent 82%)'
      : 'radial-gradient(ellipse at 50% 48%, rgba(255,255,255,0.98), rgba(244,244,245,0.52) 55%, transparent 82%)';

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        zIndex: 90,
        opacity: o,
        background: bg,
      }}
    />
  );
};
